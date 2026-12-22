// components/StoryWords.tsx
// The words of a story screen: one sentence with its key part large, and at most one small sentence under it. They come in word by
// word just after the pictures, each look in its own small way (the words-… classes in globals.css). The key part is measured and
// made smaller until it fits, so no number or name is ever cut off.
"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import type { Layout } from "@/lib/story/layout";
import type { StoryPage } from "@/lib/story/pages";

/** The largest the key part may be, in hundredths of the phone's width: huge when short, stepping down for a long title. */
export function keySize(key: string, layout: Layout): number {
  const size = key.length > 50 ? 6.2 : key.length > 26 ? 7.6 : key.length > 16 ? 9.6 : key.length > 10 ? 12.6 : 15;
  return layout === "side" ? Math.min(size * 0.86, 11.5) : size;
}

/** A number and its word, or a short name, belong on one line: "100,000 hours". The narrow column only keeps numbers whole. */
export const oneLine = (key: string, layout: Layout): boolean => key.length <= 18 && (layout !== "side" || /^\d/.test(key));

/** The smallest it goes. */
const LEAST = 4.5;

const WHERE: Record<Layout, string> = {
  low: "inset-x-[7cqw] top-[60%] text-center",
  high: "inset-x-[7cqw] top-[18%] text-center",
  wall: "inset-x-[7cqw] top-1/2 -translate-y-1/2 text-center",
  around: "inset-x-[7cqw] top-1/2 -translate-y-1/2 text-center",
  side: "left-[7cqw] right-[41cqw] top-1/2 -translate-y-1/2 text-left",
};

/** One line or block of large words that shrinks until its widest part fits. */
function Fitted({ size, whole, children }: { size: number; whole: boolean; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      let now = size;
      el.style.fontSize = `${now}cqw`;
      // Widths before any movement, which offsetWidth leaves out.
      const widest = () => Math.max(...[...el.querySelectorAll<HTMLElement>(whole ? ".whole" : ".word")].map((w) => w.offsetWidth));
      while (now > LEAST && widest() > el.clientWidth) {
        now *= 0.96;
        el.style.fontSize = `${now}cqw`;
      }
    };
    fit();
    // Once more when the typeface has arrived, if it had not yet.
    let gone = false;
    void document.fonts?.ready.then(() => { if (!gone) fit(); });
    return () => {
      gone = true;
    };
  }, [size, whole]);
  return (
    <span ref={box} className="words-line block pb-[0.16em] leading-[1.1]" style={{ fontSize: `${size}cqw` }}>
      {whole ? <span className="whole inline-block whitespace-nowrap">{children}</span> : children}
    </span>
  );
}

/** The size of key words set on lines of their own. */
export const lineSize = (lines: number): number => (lines > 2 ? 9.4 : 11.5);

/** `framed` is for a background with a border all round, which the words stay clear of. */
export default function StoryWords({ page, layout, look, wait, framed }: { page: StoryPage; layout: Layout; look: string | null; wait: number; framed: boolean }) {
  const { before, key, after } = page.words;
  // Each word knows its turn; the words before it are counted from the start of the sentence.
  const split = (text: string, from: number) =>
    text.split(/\s+/).filter(Boolean).flatMap((word, i) => {
      const k = from + i;
      return [i > 0 ? " " : "", <span key={k} className="word" style={{ "--k": k, "--r": k % 2 ? 1 : -1 } as CSSProperties}>{word}</span>];
    });
  const count = (text: string) => text.split(/\s+/).filter(Boolean).length;
  const lines = page.lines && page.lines.length > 1 ? page.lines : null;
  const afterFrom = count(before) + count(key);
  return (
    <div className={`absolute ${WHERE[layout]} ${framed && layout !== "side" ? "px-[7cqw]" : ""} ${look ?? ""}`} style={{ "--wait": `${wait}ms` } as CSSProperties}>
      <p className="text-balance font-serif text-[5.2cqw] leading-[1.35]">
        {before && <span className={`words-line block ${key ? "" : "text-[7.4cqw] leading-[1.25]"}`}>{split(before, 0)}</span>}
        {lines
          ? lines.map((line, i) => <Fitted key={i} size={lineSize(lines.length)} whole>{split(line, count(before) + count(lines.slice(0, i).join(" ")))}</Fitted>)
          : key && <Fitted size={keySize(key, layout)} whole={oneLine(key, layout)}>{split(key, count(before))}</Fitted>}
        {after && <span className="words-line block">{split(after, afterFrom)}</span>}
      </p>
      {page.small && <p className={`words-small mt-[2.4cqw] text-balance text-[3.9cqw] leading-[1.4] opacity-85 ${layout === "side" ? "" : "mx-auto max-w-[80cqw]"}`}>{page.small}</p>}
    </div>
  );
}
