// components/decor/festive.tsx
// More moving pieces for the holiday backgrounds: a dragon, a goose, gold coins, a rainbow, a shooting star, a pot of gold
// that tips now and then, and sparklers that flare at the screen's edges. Original flat drawings, like the rest of the decor.
"use client";

import type { CSSProperties } from "react";

export const Coin = ({ size = 18 }: { size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
    <circle cx="12" cy="12" r="11" fill="#e0a800" />
    <circle cx="12" cy="12" r="8.5" fill="#ffd54a" stroke="#c98f00" strokeWidth="1.2" />
    <path d="M9 8.5l3-1.5 3 1.5M12 7v10" stroke="#c98f00" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    <path d="M6.5 9a6 6 0 0 1 3-3" stroke="#fff3b0" strokeWidth="1.4" strokeLinecap="round" fill="none" />
  </svg>
);

export const Rainbow = ({ size = 200 }: { size?: number }) => (
  <svg viewBox="0 0 200 104" width={size} height={size * 0.52} aria-hidden>
    {["#e5322d", "#ff8a2a", "#ffd54a", "#62d26f", "#3d8bfd", "#8e5bd8"].map((c, i) => (
      <path key={c} d={`M${10 + i * 9} 100a${90 - i * 9} ${90 - i * 9} 0 0 1 ${180 - i * 18} 0`} stroke={c} strokeWidth="9" fill="none" />
    ))}
    <ellipse cx="18" cy="96" rx="20" ry="9" fill="#fff" />
    <ellipse cx="182" cy="96" rx="20" ry="9" fill="#fff" />
  </svg>
);

export const Dragon = ({ size = 170 }: { size?: number }) => (
  <svg viewBox="0 0 170 60" width={size} height={size * 0.35} aria-hidden>
    <path d="M4 36c14-14 26 10 40-4s26 10 40-4 26 10 40-4" stroke="#c62828" strokeWidth="13" fill="none" strokeLinecap="round" />
    <path d="M4 36c14-14 26 10 40-4s26 10 40-4 26 10 40-4" stroke="#ffd54a" strokeWidth="4" fill="none" strokeLinecap="round" strokeDasharray="2 6" transform="translate(0 4)" />
    <path d="M12 26l4-8 4 8M36 30l4-8 4 8M60 24l4-8 4 8M84 30l4-8 4 8M108 24l4-8 4 8" fill="#ff8a2a" />
    <path d="M122 30c4-12 18-16 30-12l14 4-8 6 8 6-16 2c-8 6-22 6-28-6z" fill="#c62828" />
    <path d="M140 18l-4-12M148 18l2-12" stroke="#d4af37" strokeWidth="2.400" strokeLinecap="round" />
    <circle cx="146" cy="24" r="2.400" fill="#ffd54a" />
    <circle cx="146" cy="24" r="1" fill="#1b1b1b" />
    <path d="M152 34c6 4 12 4 16 10M150 36c2 6 6 10 6 16" stroke="#ffd54a" strokeWidth="1.600" fill="none" strokeLinecap="round" />
    <path d="M2 36l-2-8 8 2z" fill="#ff8a2a" />
  </svg>
);

export const Goose = ({ size = 34 }: { size?: number }) => (
  <svg viewBox="0 0 40 24" width={size} height={size * 0.6} aria-hidden>
    <path d="M2 14c8-2 14-2 20 0 4-6 8-10 14-10l3 2-4 2c-3 1-5 4-6 8 2 2 2 4 0 6-8 2-18 0-27-8z" fill="#5d4a3a" />
    <path d="M30 4c2-1 4-1 6 0" stroke="#1b1b1b" strokeWidth="3" strokeLinecap="round" />
    <circle cx="33" cy="5" r="1.300" fill="#f5f5f5" />
    <path className="flap" d="M12 13c2-8 8-12 12-12-2 6-4 10-8 13z" fill="#7a6552" />
  </svg>
);

/** A bright streak that crosses part of the sky and fades. */
export const ShootingStar = () => <i className="shoot block" aria-hidden />;

/** A sparkler that flares and fades now and then, standing at the bottom edge. */
export function Sparkler({ delay = 0, color = "#ffd54a" }: { delay?: number; color?: string }) {
  return (
    <span className="relative block h-16 w-6" aria-hidden>
      <i className="absolute bottom-0 left-1/2 block h-12 w-[3px] -translate-x-1/2 rounded bg-neutral-500" />
      <span className="flare absolute left-1/2 top-0 block" style={{ animationDelay: `${delay}s` } as CSSProperties}>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} className="spark-ray" style={{ "--a": `${i * 36}deg`, background: i % 3 ? color : "#fff" } as CSSProperties} />
        ))}
      </span>
    </span>
  );
}

/** A pot of gold that tips over every so often and spills a few coins, then rights itself. */
export function SpillingPot({ size = 54 }: { size?: number }) {
  return (
    <span className="relative block" style={{ width: size, height: size }} aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <span key={i} className="coin-spill absolute left-1/2 top-1/3" style={{ "--cx": `${18 + i * 14}px`, "--cy": `${-26 + (i % 2) * 10}px`, animationDelay: `${i * 0.08}s` } as CSSProperties}>
          <Coin size={14} />
        </span>
      ))}
      <span className="pot-tip block" style={{ width: size, height: size }}>
        <svg viewBox="0 0 48 48" width={size} height={size}>
          <ellipse cx="24" cy="15" rx="17" ry="6" fill="#ffd54a" />
          <circle cx="16" cy="13" r="3" fill="#ffe08a" />
          <circle cx="29" cy="12" r="3" fill="#ffe08a" />
          <path d="M6 17h36c2 14-4 25-18 25S4 31 6 17z" fill="#2b2b33" />
          <rect x="4" y="15" width="40" height="5" rx="2.500" fill="#3c3c46" />
          <path d="M12 26q2 8 8 10" stroke="#55555f" strokeWidth="2" fill="none" strokeLinecap="round" />
        </svg>
      </span>
    </span>
  );
}
