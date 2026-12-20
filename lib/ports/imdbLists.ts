// lib/ports/imdbLists.ts
import type { Result } from "./result";

/** One page of an IMDb list: its name and the IMDb ids on it, in the list's order. */
export interface ImdbListPage {
  name: string | null;
  ids: string[];
}

export interface ImdbLists {
  page(listId: string, page: number): Promise<Result<ImdbListPage>>;
}
