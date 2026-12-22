// lib/story/flat.ts
// The story backgrounds that are drawn as flat shapes instead of by the graphics chip: nineties pop and fifties atomic, and the
// bubbles and thin lines that lie over two of the others. Everything is placed on a 390 by 844 phone and moves with t, in seconds;
// r gives the story's own random numbers, asked for in the same order every frame so each shape keeps its place.
type Ctx = CanvasRenderingContext2D;
type Rng = () => number;

const TAU = Math.PI * 2;
const ink = "#1b1623";

/** One of the seven nineties shapes: squiggle, triangle, ring, zigzag, burst, dots or half circle. */
function shape(x: Ctx, k: number, s: number, c: string, c2: string) {
  x.fillStyle = c;
  x.strokeStyle = c;
  x.lineWidth = s * 0.16;
  x.lineCap = x.lineJoin = "round";
  x.beginPath();
  if (k === 0) {
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * TAU * 2.2;
      x.lineTo((i / 60 - 0.5) * s * 3, Math.sin(a) * s * 0.42);
    }
    x.lineWidth = s * 0.34;
    x.strokeStyle = ink;
    x.stroke();
    x.lineWidth = s * 0.24;
    x.strokeStyle = c;
    x.stroke();
  } else if (k === 1) {
    x.moveTo(0, -s * 0.7);
    x.lineTo(s * 0.75, s * 0.6);
    x.lineTo(-s * 0.75, s * 0.6);
    x.closePath();
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = ink;
    x.stroke();
  } else if (k === 2) {
    x.arc(0, 0, s * 0.62, 0, TAU);
    x.lineWidth = s * 0.3;
    x.stroke();
  } else if (k === 3) {
    for (let i = 0; i < 6; i++) x.lineTo((i - 2.5) * s * 0.5, (i % 2 ? 0.28 : -0.28) * s);
    x.lineWidth = s * 0.2;
    x.stroke();
  } else if (k === 4) {
    for (let i = 0; i < 24; i++) {
      const r = i % 2 ? s * 0.42 : s * (0.8 + 0.25 * Math.sin(i * 2.3));
      x.lineTo(Math.cos((i / 24) * TAU) * r, Math.sin((i / 24) * TAU) * r);
    }
    x.closePath();
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = ink;
    x.stroke();
    x.beginPath();
    x.arc(0, 0, s * 0.24, 0, TAU);
    x.fillStyle = c2;
    x.fill();
  } else if (k === 5) {
    for (let i = 0; i < 9; i++) {
      x.moveTo(((i % 3) - 1) * s * 0.5 + s * 0.09, (~~(i / 3) - 1) * s * 0.5);
      x.arc(((i % 3) - 1) * s * 0.5, (~~(i / 3) - 1) * s * 0.5, s * 0.09, 0, TAU);
    }
    x.fillStyle = ink;
    x.fill();
  } else {
    x.arc(0, 0, s * 0.7, 0, Math.PI);
    x.closePath();
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = ink;
    x.stroke();
  }
}
/** A soft, slowly changing blob, left as the current path. */
const blobPath = (x: Ctx, cx: number, cy: number, rx: number, ry: number, t: number, w: number) => {
  x.beginPath();
  for (let i = 0; i <= 80; i++) {
    const a = (i / 80) * TAU,
      k = 1 + 0.05 * Math.sin(a * 3 + t * 0.5 + w) + 0.035 * Math.sin(a * 5 - t * 0.4 + w);
    x.lineTo(cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k);
  }
  x.closePath();
};
function confetti(x: Ctx, t: number, r: Rng, c: readonly string[], spots: [number, number][], size: number) {
  spots.forEach(([a, b], i) => {
    const k = (i + ~~(r() * 7)) % 7,
      s = size + r() * 12,
      w = r() * 6;
    x.save();
    x.translate(a + 8 * Math.sin(t * 0.6 + w), b + 9 * Math.cos(t * 0.5 + w * 2));
    x.rotate((r() - 0.5) * 1.6 + 0.35 * Math.sin(t * 0.5 + w));
    shape(x, k, s, c[1 + (i % 4)], c[1 + ((i + 2) % 4)]);
    x.restore();
  });
}
/** Nineties pop: corner shapes, a diagonal, a grid with a panel, a burst, moving strips, a giant squiggle. */
function pop(x: Ctx, t: number, r: Rng, c: readonly string[], L: number) {
  x.fillStyle = c[0];
  x.fillRect(0, 0, 390, 844);
  if (L === 0) {
    x.fillStyle = c[1];
    x.beginPath();
    x.moveTo(390, 0);
    x.lineTo(120, 0);
    x.bezierCurveTo(240, 120 + 22 * Math.sin(t * 0.5), 130 + 26 * Math.sin(t * 0.4), 230, 390, 360);
    x.fill();
    x.save();
    x.beginPath();
    x.arc(45, 150, 100 + 6 * Math.sin(t * 0.7), 0, TAU);
    x.clip();
    x.fillStyle = c[2];
    x.fillRect(0, 0, 390, 400);
    x.strokeStyle = "#fffa";
    x.lineWidth = 9;
    for (let i = -8; i < 26; i++) {
      x.beginPath();
      x.moveTo(i * 26 + ((t * 12) % 26), 0);
      x.lineTo(i * 26 - 180 + ((t * 12) % 26), 400);
      x.stroke();
    }
    x.restore();
    x.fillStyle = c[3];
    x.beginPath();
    x.moveTo(0, 844);
    x.lineTo(0, 790);
    for (let i = 0; i <= 14; i++) x.lineTo(i * 30 - ((t * 10) % 60) + 0, i % 2 ? 770 : 800);
    x.lineTo(450, 844);
    x.fill();
    confetti(
      x,
      t,
      r,
      c,
      [
        [40, 300],
        [352, 300],
        [36, 430],
        [350, 455],
        [200, 82],
        [60, 760],
        [330, 745],
      ],
      26,
    );
  } else if (L === 1) {
    x.fillStyle = c[1];
    x.beginPath();
    const e = (y: number) => 330 - y * 0.78 + 20 * Math.sin(y * 0.02 + t * 0.7);
    x.moveTo(0, 0);
    for (let y = 0; y <= 560; y += 8) x.lineTo(e(y), y);
    x.lineTo(0, 560);
    x.fill();
    x.lineWidth = 26;
    x.lineJoin = "round";
    for (const [k, o] of [
      [c[2], 34],
      [c[3], 74],
    ] as const) {
      x.strokeStyle = k;
      x.beginPath();
      for (let y = -10; y <= 620; y += 7) x.lineTo(e(y) + o, y);
      x.stroke();
    }
    x.fillStyle = c[4];
    x.beginPath();
    x.moveTo(390, 844);
    for (let y = 0; y <= 560; y += 8) x.lineTo(390 - e(y) * 0.62 + 30, 844 - y * 0.42);
    x.lineTo(390, 844);
    x.save();
    x.beginPath();
    x.moveTo(390, 700);
    x.lineTo(150, 844);
    x.lineTo(390, 844);
    x.fill();
    x.restore();
    x.fillStyle = ink;
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 6; j++) {
        if (i + j < 8) continue;
        x.beginPath();
        x.arc(178 + i * 24, 716 + j * 22, 3.6 + 1.6 * Math.sin(t * 2 + i + j), 0, TAU);
        x.fill();
      }
    confetti(
      x,
      t,
      r,
      c,
      [
        [60, 90],
        [340, 330],
        [40, 790],
        [352, 110],
      ],
      27,
    );
  } else if (L === 2) {
    x.strokeStyle = "#fff";
    x.globalAlpha = 0.55;
    x.lineWidth = 2;
    for (let i = -1; i < 14; i++) {
      x.beginPath();
      x.moveTo(i * 34 + ((t * 8) % 34), 0);
      x.lineTo(i * 34 + ((t * 8) % 34), 844);
      x.stroke();
    }
    for (let i = -1; i < 27; i++) {
      x.beginPath();
      x.moveTo(0, i * 34 + ((t * 8) % 34));
      x.lineTo(390, i * 34 + ((t * 8) % 34));
      x.stroke();
    }
    x.globalAlpha = 1;
    confetti(
      x,
      t,
      r,
      c,
      [
        [50, 130],
        [330, 120],
        [190, 95],
        [40, 330],
        [352, 350],
        [60, 455],
        [330, 470],
        [50, 772],
        [195, 785],
        [335, 768],
      ],
      30,
    );
    const y = 508 + 3 * Math.sin(t * 0.8);
    x.fillStyle = ink;
    x.beginPath();
    x.roundRect(28, y - 18, 346, 222, 24);
    x.fill();
    x.fillStyle = c[1];
    x.beginPath();
    x.roundRect(18, y - 28, 346, 222, 24);
    x.fill();
    x.lineWidth = 3;
    x.strokeStyle = ink;
    x.stroke();
  } else if (L === 3) {
    x.fillStyle = c[1];
    for (let i = 0; i < 15; i++)
      for (let j = 0; j < 31; j++) {
        const d = 5.5 + 4.5 * Math.sin(j * 0.32 - t * 1.3 + i * 0.25);
        if (d > 1) {
          x.beginPath();
          x.arc(i * 28 + (j % 2 ? 14 : 0), j * 28, d, 0, TAU);
          x.fill();
        }
      }
    const star = (R: number, k: string) => {
      x.beginPath();
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * TAU + 0.06 * Math.sin(t * 0.5),
          z = i % 2 ? 0.78 : 1 + 0.1 * Math.sin(i * 2.7 + t * 0.9);
        x.lineTo(195 + Math.cos(a) * R * z * 1.05, 592 + Math.sin(a) * R * z * 0.78);
      }
      x.closePath();
      x.fillStyle = k;
      x.fill();
    };
    star(262, ink);
    star(252, c[2]);
    star(228, c[3]);
    confetti(
      x,
      t,
      r,
      c,
      [
        [45, 110],
        [345, 120],
        [40, 360],
        [356, 330],
        [60, 805],
        [340, 800],
      ],
      28,
    );
  } else if (L === 4) {
    const B: number[][] = [
      [0, 92, 1, 2],
      [92, 150, 3, 0],
      [242, 120, 2, 1],
      [362, 104, 4, 3],
      [716, 62, 1, 4],
      [778, 66, 3, 2],
    ];
    B.forEach(([y, hh, a, b], i) => {
      const s = (i % 2 ? 1 : -1) * t * 22;
      x.save();
      x.beginPath();
      x.rect(0, y, 390, hh);
      x.clip();
      x.fillStyle = c[a];
      x.fillRect(0, y, 390, hh);
      x.fillStyle = x.strokeStyle = c[b];
      const m = ((s % 60) + 60) % 60;
      if (i % 3 === 0) {
        x.lineWidth = 15;
        x.lineJoin = "miter";
        x.beginPath();
        for (let k = -3; k < 20; k++) x.lineTo(k * 30 + m, y + (k % 2 ? hh * 0.25 : hh * 0.75));
        x.stroke();
      } else if (i % 3 === 1) {
        for (let k = -2; k < 10; k++)
          for (let j = 0; j < 4; j++) {
            x.beginPath();
            x.arc(k * 60 + m + (j % 2 ? 30 : 0), y + (hh * (j + 0.5)) / 4, 9, 0, TAU);
            x.fill();
          }
      } else {
        for (let k = -3; k < 12; k++) {
          x.beginPath();
          x.moveTo(k * 60 + m, y);
          x.lineTo(k * 60 + 30 + m, y);
          x.lineTo(k * 60 - 10 + m, y + hh);
          x.lineTo(k * 60 - 40 + m, y + hh);
          x.fill();
        }
      }
      x.restore();
      x.fillStyle = ink;
      x.fillRect(0, y + hh - 2, 390, 4);
    });
    x.fillStyle = ink;
    x.fillRect(0, 714, 390, 4);
  } else {
    const path = () => {
      x.beginPath();
      for (let i = 0; i <= 120; i++) {
        const y = -40 + i * 3.95;
        x.lineTo(195 + 190 * Math.sin(y * 0.0215 + t * 0.35) * (1 - 0.12 * Math.sin(t * 0.4)), y);
      }
    };
    x.lineCap = x.lineJoin = "round";
    for (const [w, k] of [
      [92, ink],
      [84, c[1]],
      [52, c[2]],
      [20, c[3]],
    ] as const) {
      x.lineWidth = w;
      x.strokeStyle = k;
      path();
      x.stroke();
    }
    const s = 26;
    for (let i = 0; i < 8; i++) {
      const hh = (i + 1) * s * 0.6 + 6 * Math.sin(t * 1.2 + i * 0.7);
      x.fillStyle = c[1 + (i % 4)];
      x.fillRect(390 - (8 - i) * s - 0, 844 - hh, s + 1, hh);
    }
    for (let i = 0; i < 7; i++) {
      const hh = (7 - i) * s * 0.6 + 6 * Math.sin(t * 1.2 + i * 0.7 + 2);
      x.fillStyle = c[1 + ((i + 2) % 4)];
      x.fillRect(i * s, 844 - hh, s + 1, hh);
    }
    confetti(
      x,
      t,
      r,
      c,
      [
        [44, 240],
        [350, 430],
        [345, 60],
      ],
      26,
    );
  }
}
/** A starburst of lines with dots on their ends. */
const sb = (x: Ctx, a: number, b: number, s: number, rt: number, c: readonly string[], i: number, col: string, tw = 1) => {
  const n = 8;
  x.save();
  x.translate(a, b);
  x.rotate(rt);
  x.strokeStyle = col;
  x.lineWidth = 2;
  for (let j = 0; j < n; j++) {
    const l = s * (j % 2 ? 0.62 : 1) * tw,
      q = (j / n) * TAU;
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(Math.cos(q) * l, Math.sin(q) * l);
    x.stroke();
    x.beginPath();
    x.fillStyle = c[1 + ((i + j) % 3)];
    x.arc(Math.cos(q) * l, Math.sin(q) * l, s * 0.14, 0, TAU);
    x.fill();
  }
  x.restore();
};
/** A boomerang, left as the current path. */
const boom = (x: Ctx) => {
  x.beginPath();
  x.moveTo(-78, 34);
  x.quadraticCurveTo(-58, -62, 6, -66);
  x.quadraticCurveTo(72, -60, 84, 30);
  x.quadraticCurveTo(88, 52, 66, 44);
  x.quadraticCurveTo(38, -10, 4, -10);
  x.quadraticCurveTo(-34, -10, -58, 46);
  x.quadraticCurveTo(-78, 56, -78, 34);
};
/** A pointed diamond with curved sides, left as the current path. */
const eye = (x: Ctx, w: number, hh: number) => {
  x.beginPath();
  x.moveTo(0, -hh);
  x.quadraticCurveTo(w * 0.18, -hh * 0.18, w, 0);
  x.quadraticCurveTo(w * 0.18, hh * 0.18, 0, hh);
  x.quadraticCurveTo(-w * 0.18, hh * 0.18, -w, 0);
  x.quadraticCurveTo(-w * 0.18, -hh * 0.18, 0, -hh);
};
/** Fifties atomic: boomerangs, an atom, diamonds, pools, a sunburst clock, a hanging mobile. */
function atomic(x: Ctx, t: number, r: Rng, c: readonly string[], L: number, mid: boolean) {
  x.fillStyle = c[0];
  x.fillRect(0, 0, 390, 844);
  const stars = (l: number[][], s: number) =>
    l.forEach(([a, b], i) => {
      const w = r() * 6;
      sb(x, a, b, s + r() * 9, w + t * (i % 2 ? 0.16 : -0.13), c, i, c[4], 1 + 0.14 * Math.sin(t * 1.3 + w));
    });
  if (L === 0) {
    (mid
      ? [
          [70, 120, 1.2],
          [322, 150, 1.3],
          [205, 40, 0.8],
          [60, 640, 1.2],
          [325, 690, 1.25],
          [190, 800, 1],
        ]
      : [
          [70, 170, 1.25],
          [326, 215, 1.3],
          [66, 372, 1],
          [338, 398, 0.8],
          [54, 806, 0.75],
          [345, 790, 0.8],
        ]
    ).forEach(([a, b, z], i) => {
      const w = r() * 6;
      x.save();
      x.translate(a + 6 * Math.sin(t * 0.4 + w), b + 7 * Math.cos(t * 0.35 + w));
      x.rotate(w + 0.25 * Math.sin(t * 0.3 + w));
      x.scale(z, z);
      x.fillStyle = c[1 + (i % 3)];
      boom(x);
      x.fill();
      x.strokeStyle = c[4];
      x.lineWidth = 2;
      x.translate(7, -7);
      x.stroke();
      x.restore();
    });
    stars(
      mid
        ? [
            [200, 190],
            [30, 250],
            [190, 690],
            [366, 580],
            [40, 790],
          ]
        : [
            [210, 105],
            [30, 275],
            [366, 110],
            [195, 812],
          ],
      22,
    );
  } else if (L === 1) {
    x.fillStyle = c[1];
    blobPath(x, 195, 285, 205, 205, t, 1);
    x.fill();
    x.lineWidth = 5;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + t * 0.07;
      x.save();
      x.translate(195, 285);
      x.rotate(a);
      x.strokeStyle = c[i === 0 ? 0 : 1 + i];
      x.beginPath();
      x.ellipse(0, 0, 212, 82, 0, 0, TAU);
      x.stroke();
      const q = t * (0.7 + i * 0.2) + i * 2;
      x.fillStyle = c[i === 0 ? 0 : 1 + i];
      x.beginPath();
      x.arc(Math.cos(q) * 212, Math.sin(q) * 82, 15, 0, TAU);
      x.fill();
      x.restore();
    }
    stars(
      [
        [40, 80],
        [350, 85],
        [60, 790],
        [195, 770],
        [330, 790],
      ],
      24,
    );
  } else if (L === 2) {
    const W = 56,
      H = 104;
    for (let i = -1; i < 9; i++)
      for (let j = -1; j < 10; j++) {
        const X = i * W + (j % 2 ? W / 2 : 0),
          Y = (j * H) / 2 + ((t * 5) % H) - 20;
        const f = Y < 440 ? 1 : 0;
        if (!f && Y < 735) continue;
        const k = (i * 3 + j * 5 + 40) % 7;
        if (k > 4) continue;
        x.fillStyle = k === 4 ? c[4] : c[1 + (k % 3)];
        x.globalAlpha = Y > 395 && Y < 440 ? (440 - Y) / 45 : Y < 765 && Y > 700 ? (Y - 735) / 30 : 1;
        x.save();
        x.translate(X, Y);
        const z = 0.94 + 0.05 * Math.sin(t + i + j);
        x.beginPath();
        x.moveTo(0, (-H / 2) * z);
        x.lineTo((W / 2) * z, 0);
        x.lineTo(0, (H / 2) * z);
        x.lineTo((-W / 2) * z, 0);
        x.fill();
        x.restore();
      }
    x.globalAlpha = 1;
    x.strokeStyle = c[4];
    x.lineWidth = 1.5;
    x.globalAlpha = 0.4;
    for (let i = -9; i < 9; i++) {
      x.beginPath();
      x.moveTo(i * W, 0);
      x.lineTo(i * W + 232, 430);
      x.moveTo(i * W, 0);
      x.lineTo(i * W - 232, 430);
      x.stroke();
    }
    x.globalAlpha = 1;
  } else if (L === 3) {
    x.fillStyle = c[1];
    blobPath(x, 300, 180, 230, 250, t * 0.9, 2);
    x.fill();
    x.strokeStyle = c[4];
    x.lineWidth = 2.5;
    blobPath(x, 288, 192, 230, 250, t * 0.9, 2);
    x.stroke();
    x.fillStyle = c[3];
    blobPath(x, 40, 420, 130, 120, t, 5);
    x.fill();
    x.fillStyle = "#fffaf0";
    blobPath(x, 195, 596, 188, 142, t * 0.8, 0);
    x.fill();
    blobPath(x, 203, 588, 188, 142, t * 0.8, 0);
    x.stroke();
    x.fillStyle = c[2];
    blobPath(x, 330, 830, 130, 70, t, 3);
    x.fill();
    stars(
      [
        [52, 120],
        [40, 300],
        [70, 785],
      ],
      28,
    );
  } else if (L === 4) {
    x.save();
    x.translate(195, 285);
    x.rotate(t * 0.07);
    for (let i = 0; i < 24; i++) {
      x.save();
      x.rotate((i / 24) * TAU);
      const l = (i % 2 ? 250 : 420) + 14 * Math.sin(t + i);
      x.fillStyle = c[1 + (i % 3)];
      x.beginPath();
      x.moveTo(0, -13);
      x.quadraticCurveTo(l * 0.5, -9, l, 0);
      x.quadraticCurveTo(l * 0.5, 9, 0, 13);
      x.fill();
      x.restore();
    }
    x.restore();
    x.fillStyle = c[0];
    blobPath(x, 195, 594, 192, 128, t * 0.8, 4);
    x.fill();
    x.fillStyle = c[4];
    x.beginPath();
    x.arc(195, 285, 150, 0, TAU);
    x.fill();
    x.fillStyle = c[0];
    x.beginPath();
    x.arc(195, 285, 140, 0, TAU);
    x.fill();
  } else {
    x.strokeStyle = c[4];
    x.lineWidth = 2.5;
    [
      [60, 190, 1],
      [128, 390, 2],
      [262, 420, 3],
      [335, 210, 1],
      [195, 130, 2],
    ].forEach(([a, l, k], i) => {
      const s = Math.sin(t * 0.7 + i * 1.3) * 0.07;
      x.save();
      x.translate(a, -10);
      x.rotate(s);
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(0, l);
      x.stroke();
      x.translate(0, l);
      x.rotate(s * 3);
      x.fillStyle = c[k];
      if (i % 2) boom(x);
      else blobPath(x, 0, 0, 62, 48, t, i);
      x.fill();
      x.restore();
    });
    [
      [70, 806, 1],
      [195, 790, 2],
      [320, 808, 3],
    ].forEach(([a, b, k], i) => {
      x.save();
      x.translate(a, b);
      x.rotate(0.12 * Math.sin(t * 0.5 + i));
      x.fillStyle = c[k];
      eye(x, 82, 46 + 5 * Math.sin(t + i));
      x.fill();
      x.fillStyle = c[4];
      x.beginPath();
      x.arc(0, 0, 9, 0, TAU);
      x.fill();
      x.restore();
    });
    stars(
      [
        [350, 60],
        [35, 430],
      ],
      24,
    );
  }
}
/** Glass bubbles rising. */
function glass(x: Ctx, t: number, r: Rng) {
  for (let i = 0; i < 13; i++) {
    const R = 9 + r() * 30,
      sp = 7 + r() * 12,
      a = r() * 390,
      o = r() * 950;
    const y = 890 - ((t * sp + o) % 950),
      X = a + 16 * Math.sin(t * 0.4 + i);
    const al = y > 470 ? 0.35 : 1;
    x.save();
    x.globalAlpha = al;
    const g = x.createRadialGradient(X - R * 0.3, y - R * 0.4, R * 0.1, X, y, R);
    g.addColorStop(0, "#ffffff55");
    g.addColorStop(0.65, "#ffffff12");
    g.addColorStop(0.93, "#ffffff66");
    g.addColorStop(1, "#ffffff00");
    x.fillStyle = g;
    x.beginPath();
    x.arc(X, y, R, 0, TAU);
    x.fill();
    x.fillStyle = "#ffffffb0";
    x.beginPath();
    x.ellipse(X - R * 0.28, y - R * 0.5, R * 0.36, R * 0.17, -0.5, 0, TAU);
    x.fill();
    x.restore();
  }
}
/** Thin drifting lines. */
function lines(x: Ctx, t: number, r: Rng, c: readonly string[]) {
  x.strokeStyle = c[3];
  x.lineWidth = 1.3;
  for (let i = 0; i < 4; i++) {
    const a = r() * 6,
      b = 70 + r() * 380,
      f = 0.007 + r() * 0.008;
    x.beginPath();
    for (let k = -10; k <= 400; k += 6) x.lineTo(k, b + 70 * Math.sin(k * f + a + t * 0.16) + 26 * Math.sin(k * f * 2.7 - t * 0.2 + a * 2));
    x.stroke();
  }
  x.beginPath();
  for (let k = -10; k <= 400; k += 6) x.lineTo(k, 785 + 26 * Math.sin(k * 0.013 + t * 0.22 + 0));
  x.stroke();
}

export type FlatLook = "pop" | "atomic" | "glass" | "lines";

/** A repeatable random number maker. */
export function seeded(seed: number): Rng {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface FlatView {
  colours: readonly string[];
  variant: number;
  /** Where the words are: 0 low, 1 high, 2 in the middle. */
  place: 0 | 1 | 2;
  mirror: boolean;
  seed: number;
}

/** Draws one frame, filling a canvas of the given size. */
export function drawFlat(x: Ctx, look: FlatLook, view: FlatView, t: number, width: number, height: number): void {
  const { colours: c, variant: L, place, mirror, seed } = view;
  const u = width / 390,
    v = height / 844;
  // A mirrored page has its left and right swapped.
  const at = (dy: number, flip = false) => x.setTransform(mirror ? -u : u, 0, 0, flip ? -v : v, mirror ? width : 0, dy * v);
  const draw = (mid = false) => {
    const r = seeded(seed);
    if (look === "pop") pop(x, t, r, c, L);
    else if (look === "atomic") atomic(x, t, r, c, L, mid);
    else if (look === "glass") glass(x, t, r);
    else lines(x, t, r, c);
  };
  const within = (top: number, tall: number) => {
    x.save();
    x.beginPath();
    x.rect(0, top, 390, tall);
    x.clip();
    draw();
    x.restore();
  };
  if (place === 1) {
    at(844, true);
    draw();
  } else if (place === 2 && !(look === "atomic" && L === 0)) {
    // Moved up so its calm part sits behind the words; what is left open at the foot is filled with its own reflection.
    at(-168);
    within(168, 676);
    at(1520, true);
    within(676, 168);
  } else {
    at(0);
    draw(place === 2);
  }
  x.setTransform(1, 0, 0, 1, 0, 0);
}
