// components/ScopeSearchButton.tsx
// A grey round search button that opens Search, started over, limited to one list: what you have watched, your Watchlist,
// or the collections you made.
"use client";

import { useRouter } from "next/navigation";
import RoundButton from "@/components/RoundButton";
import { searchFocus } from "@/lib/searchFocus";
import { searchMemory } from "@/lib/searchMemory";

const LABEL = { watched: "Search what you have watched", watchlist: "Search your Watchlist", collections: "Search your collections" } as const;

export default function ScopeSearchButton({ scope }: { scope: keyof typeof LABEL }) {
  const router = useRouter();
  // `at` makes each tap count once, so coming back to Search with Back keeps the filters set since.
  return <RoundButton icon="search" label={LABEL[scope]} onClick={() => {
    searchMemory.fresh();
    // Raises the keyboard during the tap itself, as Home's search pill does, so Search opens ready to type.
    searchFocus.prime();
    router.push(`/search/?in=${scope}&at=${Date.now()}`);
  }} />;
}
