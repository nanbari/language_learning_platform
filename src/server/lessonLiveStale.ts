import { deckNeedsRefresh, isDeckStale, refreshLessonDeck } from "@/server/lessonDeck";
import type { SavedDeck } from "@/lib/liveDeck";
import { supabaseAdmin } from "@/server/supabase";

interface LessonRowLike {
  id: string;
  title: string;
  exercises: unknown;
}

/**
 * Ajoute `live_stale` à des lignes de leçons : le diaporama du cours en
 * direct est-il à refaire ? Calculé ici, avec la même empreinte que
 * lib/lessonDeck (la couleur dépend du rang de la leçon dans la liste
 * complète, d'où la lecture des ids). `null` sans diaporama ou en cas de
 * doute : jamais une erreur pour l'appelant. Avec `refresh` (équipe
 * seulement), les diaporamas en retard sont d'abord refaits.
 */
export async function withLiveStale<T extends LessonRowLike>(rows: T[], { refresh = false }: { refresh?: boolean } = {}): Promise<(T & { live_stale: boolean | null })[]> {
  const { data: ids } = await supabaseAdmin().from("lessons").select("id").order("created_at", { ascending: false });
  const rankOf = new Map((ids ?? []).map((l: { id: string }, i: number) => [l.id, i]));
  // Pour l'équipe : un diaporama en retard (leçon pas réenregistrée depuis un
  // changement de construction, ou d'avant la mise à jour automatique) est refait ici.
  if (refresh) rows = await Promise.all(rows.map(async (row) => {
    const exercises = (row.exercises ?? {}) as { blocks?: { id?: string; type?: string; recap?: boolean }[]; live?: SavedDeck };
    let stale = false;
    try { stale = deckNeedsRefresh(row.title, exercises.blocks ?? [], rankOf.get(row.id) ?? 0, exercises.live); } catch { stale = false; }
    if (!stale) return row;
    const live = await refreshLessonDeck(row.id);
    const { live: _old, ...rest } = exercises;
    void _old;
    return { ...row, exercises: live ? { ...rest, live } : rest };
  }));
  return rows.map((row) => {
    const exercises = (row.exercises ?? {}) as { blocks?: { id?: string; type?: string; recap?: boolean }[]; live?: SavedDeck };
    let live_stale: boolean | null = null;
    try { live_stale = isDeckStale(row.title, exercises.blocks ?? [], rankOf.get(row.id) ?? 0, exercises.live); } catch { live_stale = null; }
    return { ...row, live_stale };
  });
}
