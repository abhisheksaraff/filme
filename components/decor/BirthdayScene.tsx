// components/decor/BirthdayScene.tsx
// On a "born today" day, a few small drawings sit along the edges of Home and take turns to move: one at a time, slowly,
// then it rests and the next has its turn. They cannot be tapped, never cover the page, and stay away when the phone asks for less motion.
"use client";

import { useEffect, useState } from "react";
import { LOOKS, SceneArt, type Motion } from "./birthdays";
import { useDecor } from "./useDecor";

/** Pieces that cross the page or fall down it are not there between their turns. */
const GONE_WHEN_RESTING: ReadonlySet<Motion> = new Set(["cross", "drift", "fall"]);
/** How long each piece has before the next one starts, in seconds. */
const TURN = 12;

export default function BirthdayScene() {
  const { theme, animations } = useDecor();
  const look = theme?.person ? LOOKS[theme.slug] : undefined;
  const [turn, setTurn] = useState(0);
  const count = look?.scene.length ?? 0;

  useEffect(() => {
    if (!count || !animations) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") setTurn((now) => (now + 1) % count);
    }, TURN * 1000);
    return () => clearInterval(timer);
  }, [count, animations]);

  if (!look || !animations) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden motion-reduce:hidden">
      {look.scene.map((item, i) => {
        const active = turn % count === i;
        const crossing = item.motion === "cross" || item.motion === "drift";
        return (
          <div
            key={`${theme?.slug}-${i}`}
            className={`absolute will-change-transform ${active ? `bd-on bd-${item.motion}` : ""}`}
            style={{
              [crossing ? "left" : item.side]: crossing ? 0 : "1.5%",
              [item.edge]: item.offset,
              width: item.size,
              height: item.size,
              animationDuration: `${item.secs}s`,
              opacity: active ? 1 : GONE_WHEN_RESTING.has(item.motion) ? 0 : 0.5,
              transition: "opacity 1s",
            }}
          >
            <SceneArt name={item.art} size={item.size} className={item.inner ? `bd-${item.inner}` : undefined} />
          </div>
        );
      })}
    </div>
  );
}
