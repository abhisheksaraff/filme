// lib/color.ts
// Background colours for stories while they load.

export interface Gradient {
  from: string;
  to: string;
}

/** A rich, dark gradient for a hue, dark enough that white text always reads on it. */
export function gradientFor(hue: number, saturation = 0.55): Gradient {
  const h = ((hue % 360) + 360) % 360;
  return { from: `hsl(${h} ${Math.round(saturation * 100)}% 30%)`, to: `hsl(${h} ${Math.round(saturation * 100)}% 12%)` };
}
