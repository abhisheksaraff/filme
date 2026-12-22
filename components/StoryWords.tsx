// components/StoryWords.tsx
// The words of a story screen: one sentence with its key part large, and at most one small sentence under it. They come in word by
// word just after the pictures, each look in its own small way (the words-… classes in globals.css).
import type { CSSProperties } from "react";
import type { Layout } from "@/lib/story/layout";
import type { StoryPage } from "@/lib/story/pages";

/** The size of the key part in hundredths of the phone's width: huge when short, stepping down so a long title still fits. */
export function keySize(key: string, layout: Layout): number {
  const size = key.length > 50 ? 6.2 : key.length > 26 ? 7.6 : key.length > 12 ? 9.6 : key.length > 10 ? 12.6 : 15;
  return layout === "side" ? Math.min(size * 0.86, 11.5) : size;
}

const WHERE: Record<Layout, string> = {
  low: "inset-x-[7cqw] top-[60%] text-center",
  high: "inset-x-[7cqw] top-[18%] text-center",
  wall: "inset-x-[7cqw] top-1/2 -translate-y-1/2 text-center",
  around: "inset-x-[7cqw] top-1/2 -translate-y-1/2 text-center",
  side: "left-[7cqw] right-[41cqw] top-1/2 -translate-y-1/2 text-left",
};

export default function StoryWords({ page, layout, look, wait }: { page: StoryPage; layout: Layout; look: string | null; wait: number }) {
  const { before, key, after } = page.words;
  let turn = 0;
  const split = (text: string) =>
    text.split(/\s+/).filter(Boolean).flatMap((word, i) => {
      const k = turn++;
      return [i > 0 ? " " : "", <span key={k} className="word" style={{ "--k": k, "--r": k % 2 ? 1 : -1 } as CSSProperties}>{word}</span>];
    });
  return (
    <div className={`absolute ${WHERE[layout]} ${look ?? ""}`} style={{ "--wait": `${wait}ms` } as CSSProperties}>
      <p className="text-balance font-serif text-[5.2cqw] leading-[1.35]">
        {before && <span className={`words-line block ${key ? "" : "text-[7.4cqw] leading-[1.25]"}`}>{split(before)}</span>}
        {key && <span className="words-line block pb-[0.16em] leading-[1.1]" style={{ fontSize: `${keySize(key, layout)}cqw` }}>{split(key)}</span>}
        {after && <span className="words-line block">{split(after)}</span>}
      </p>
      {page.small && <p className={`words-small mt-[2.4cqw] text-balance text-[3.9cqw] leading-[1.4] opacity-85 ${layout === "side" ? "" : "mx-auto max-w-[80cqw]"}`}>{page.small}</p>}
    </div>
  );
}
