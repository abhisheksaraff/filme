// lib/story/scene.ts
// Draws a story's moving background, live, from its look and a random number, so nothing is stored but those. The graphics chip
// draws most looks on one canvas; flat shapes go on a second one over it. When a phone cannot do the first, a plain blend of the
// look's colours is shown instead.
import type { StoryStyle } from "@/lib/domain/storyStyles";
import { drawFlat } from "@/lib/story/flat";
import { fragmentFor, VERTEX, type ShaderLook } from "@/lib/story/shaders";
import { devLog } from "@/lib/devLog";

export interface SceneView {
  style: StoryStyle;
  /** Which of the look's six variants. */
  variant: number;
  /** Where the words are, so the calm part of the background lies behind them: 0 low, 1 high, 2 in the middle. */
  place: 0 | 1 | 2;
  mirror: boolean;
  seed: number;
}

interface Program {
  program: WebGLProgram;
  at: Record<"R" | "T" | "Q" | "L" | "Z" | "Y" | "C", WebGLUniformLocation | null>;
}

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** The sharpest the background is ever drawn, in dots per point; soft looks need far fewer. */
const SHARP = 2;
const SOFT = 1.25;
const LOWEST = 0.45;

export class StoryRenderer {
  private gl: WebGL2RenderingContext | null;
  private programs = new Map<ShaderLook, Program | null>();
  /** 1 is full sharpness; it goes down on a phone that cannot keep up. */
  quality = 1;

  constructor(private readonly chip: HTMLCanvasElement, private readonly flat: HTMLCanvasElement) {
    this.gl = chip.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" });
    // A phone may take the graphics chip away from a page in the background; everything is set up again when it is given back.
    chip.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.programs.clear();
    });
  }

  /** Gets a look ready ahead of time, so its first picture does not stutter. */
  prepare(style: StoryStyle): void {
    if (style.shader) this.programFor(style.shader);
  }

  private programFor(look: ShaderLook): Program | null {
    const known = this.programs.get(look);
    if (known !== undefined) return known;
    const made = this.build(look);
    if (!this.gl?.isContextLost()) this.programs.set(look, made);
    return made;
  }

  private build(look: ShaderLook): Program | null {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return null;
    const program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragmentFor(look)]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      devLog("storyPictures", `"${look}" could not be set up`, gl.getProgramInfoLog(program));
      return null;
    }
    // One triangle that covers the whole canvas.
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    const where = (name: string) => gl.getUniformLocation(program, name);
    return { program, at: { R: where("R"), T: where("T"), Q: where("Q"), L: where("L"), Z: where("Z"), Y: where("Y"), C: where("C") } };
  }

  /** Draws one moment. The size is in points; `dots` is how many dots the screen has per point. */
  draw(view: SceneView, t: number, width: number, height: number, dots: number): void {
    const { style, variant, place, mirror, seed } = view;
    const colours = style.colours[variant];
    const size = (canvas: HTMLCanvasElement, scale: number) => {
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    const ready = style.shader ? this.programFor(style.shader) : null;
    this.chip.style.visibility = ready ? "visible" : "hidden";
    if (ready && this.gl) {
      const gl = this.gl;
      size(this.chip, Math.min(dots, style.soft ? SOFT : SHARP) * this.quality);
      gl.viewport(0, 0, this.chip.width, this.chip.height);
      gl.useProgram(ready.program);
      gl.uniform2f(ready.at.R, this.chip.width, this.chip.height);
      gl.uniform1f(ready.at.T, t + (seed % 40));
      gl.uniform1f(ready.at.Q, (seed % 97) * 0.37);
      gl.uniform1i(ready.at.L, variant);
      gl.uniform1i(ready.at.Z, place);
      gl.uniform1i(ready.at.Y, mirror ? 1 : 0);
      gl.uniform3fv(ready.at.C, colours.flatMap(rgb));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    const flat = style.flat && (!style.flat.variants || style.flat.variants.includes(variant)) ? style.flat.look : null;
    const plain = style.shader !== undefined && !ready;
    this.flat.style.visibility = flat || plain ? "visible" : "hidden";
    if (!flat && !plain) return;
    size(this.flat, Math.min(dots, SHARP) * this.quality);
    const ctx = this.flat.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, this.flat.width, this.flat.height);
    if (plain) {
      const blend = ctx.createLinearGradient(0, 0, this.flat.width * 0.4, this.flat.height);
      blend.addColorStop(0, colours[1]);
      blend.addColorStop(0.55, colours[0]);
      ctx.fillStyle = blend;
      ctx.fillRect(0, 0, this.flat.width, this.flat.height);
    }
    if (flat) drawFlat(ctx, flat, { colours, variant, place, mirror, seed }, t, this.flat.width, this.flat.height);
  }

  /** Copies what was just drawn. Must follow draw() at once, as the graphics chip's canvas is cleared after it is shown. */
  copyTo(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    for (const canvas of [this.chip, this.flat]) if (canvas.style.visibility !== "hidden") ctx.drawImage(canvas, 0, 0, width, height);
  }

  /** Draws less sharply; false when it is already as low as it goes. */
  ease(): boolean {
    if (this.quality <= LOWEST) return false;
    this.quality = Math.max(LOWEST, this.quality * 0.78);
    return true;
  }

  /** Gives the graphics chip back. */
  close(): void {
    this.gl?.getExtension("WEBGL_lose_context")?.loseContext();
    this.gl = null;
    this.programs.clear();
  }
}
