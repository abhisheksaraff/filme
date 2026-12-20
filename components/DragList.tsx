// components/DragList.tsx
// A list whose rows are moved by pressing the six dots on the right of a row and dragging it up or down, with a finger or a mouse.
// The other rows slide out of the way while it moves; letting go puts it there.
"use client";

import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import Icon from "@/components/Icon";

interface Drag {
  from: number;
  to: number;
  dy: number;
  startY: number;
  tops: number[];
  heights: number[];
  /** How far a row moves to make room: the dragged row's height plus the space between rows. */
  step: number;
}

interface Props<T> {
  items: readonly T[];
  keyOf: (item: T) => string;
  /** A row's contents; `handle` is the six dots, to be placed at its right. */
  render: (item: T, handle: ReactNode, index: number) => ReactNode;
  onReorder: (next: T[]) => void;
  disabled?: boolean;
  className?: string;
}

export default function DragList<T>({ items, keyOf, render, onReorder, disabled, className = "flex flex-col gap-2" }: Props<T>) {
  const rows = useRef<(HTMLLIElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);

  function start(index: number, e: PointerEvent<HTMLSpanElement>) {
    if (disabled || items.length < 2) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const tops = rows.current.slice(0, items.length).map((r) => r?.offsetTop ?? 0);
    const heights = rows.current.slice(0, items.length).map((r) => r?.offsetHeight ?? 0);
    const gap = items.length > 1 ? Math.max(0, tops[1] - tops[0] - heights[0]) : 0;
    setDrag({ from: index, to: index, dy: 0, startY: e.clientY, tops, heights, step: heights[index] + gap });
  }

  function move(e: PointerEvent<HTMLSpanElement>) {
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    const centre = drag.tops[drag.from] + drag.heights[drag.from] / 2 + dy;
    let to = 0;
    drag.tops.forEach((top, j) => {
      if (j !== drag.from && top + drag.heights[j] / 2 < centre) to++;
    });
    setDrag({ ...drag, dy, to });
  }

  function end() {
    if (!drag) return;
    const { from, to } = drag;
    setDrag(null);
    if (from === to) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  }

  function shift(j: number): number {
    if (!drag) return 0;
    if (j === drag.from) return drag.dy;
    if (drag.from < drag.to && j > drag.from && j <= drag.to) return -drag.step;
    if (drag.to < drag.from && j >= drag.to && j < drag.from) return drag.step;
    return 0;
  }

  return (
    <ul className={className}>
      {items.map((item, i) => {
        const handle = (
          <span
            role="button"
            aria-label="Drag to move"
            title="Drag to move"
            onPointerDown={(e) => start(i, e)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            style={{ touchAction: "none" }}
            className={`flex h-10 w-8 shrink-0 cursor-grab items-center justify-center text-neutral-400 active:cursor-grabbing ${disabled ? "opacity-40" : ""}`}
          >
            <Icon name="grip" size={20} />
          </span>
        );
        const lifted = drag?.from === i;
        return (
          <li
            key={keyOf(item)}
            ref={(el) => {
              rows.current[i] = el;
            }}
            style={{ transform: `translateY(${shift(i)}px)`, transition: lifted || !drag ? "none" : "transform 150ms ease" }}
            className={lifted ? "relative z-10 select-none" : drag ? "select-none" : ""}
          >
            {render(item, handle, i)}
          </li>
        );
      })}
    </ul>
  );
}
