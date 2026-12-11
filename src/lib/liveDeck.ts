/**
 * D'une leçon d'enseignant à son diaporama de cours en direct : chaque bloc
 * de la leçon, à sa place et une seule fois — les lettres du bloc « Lettres »,
 * les images de chaque leçon illustrée, chaque QCM tel que l'enseignant l'a
 * écrit, chaque vidéo. Rien n'est ajouté ni répété.
 *
 * Module pur (ni React ni accès réseau) : il sert au serveur et aux tests.
 */
import { imageWord } from "@/data/imageWords";
import { getYoutubeEmbedUrl, isSafeVideoUrl } from "@/lib/videoUrl";
import {
  arabicTitle, buildLetterDeck, lessonQcms, lessonVocabWords, hasLessonLetters, presentWords,
  type LetterLevel, type Qcm, type Rng, type Slide, type VocabWord,
} from "@/lib/presentation";

/** Bloc « Lettres » d'une leçon : ce que l'enseignant choisissait jusqu'ici au lancement du cours. */
export interface LettersBlock {
  id: string;
  type: "letters";
  level: LetterLevel;
  letterIds: number[];
  reviewIds: number[];
}

/** Le diaporama enregistré avec la leçon (colonne `exercises.live`). */
export interface SavedDeck {
  /** Empreinte du contenu dont il est tiré (voir lib/lessonDeck). */
  key: string;
  slides: Slide[];
  createdAt: string;
}

export type LessonPart =
  | { kind: "letters"; level: LetterLevel; letterIds: number[]; reviewIds: number[] }
  /** Les images d'une leçon illustrée (bloc « diaporama »). */
  | { kind: "images"; title: string; color: string; words: VocabWord[] }
  /** Un « quiz à choix multiple » de la leçon. */
  | { kind: "qcm"; title: string; color: string; qcm: Qcm }
  | { kind: "video"; url: string; title: string };

function isLettersBlock(block: unknown): block is LettersBlock {
  return (block as { type?: string })?.type === "letters";
}

/**
 * Les parties d'une leçon, dans l'ordre de ses blocs. Un bloc incomplet (lettres
 * non choisies, quiz sans bonne réponse, lien de vidéo vide ou non sûr) est
 * laissé de côté.
 */
export function lessonParts(title: string, blocks: readonly unknown[], color: string): LessonPart[] {
  const parts: LessonPart[] = [];
  let lettersSeen = false;
  blocks.forEach((b) => {
    const type = (b as { type?: string })?.type;
    if (isLettersBlock(b)) {
      // Un seul bloc « Lettres » compte, le premier.
      if (lettersSeen) return;
      lettersSeen = true;
      if (hasLessonLetters(b.level, b.letterIds.length)) {
        parts.push({ kind: "letters", level: b.level, letterIds: b.letterIds, reviewIds: b.reviewIds ?? [] });
      }
    } else if (type === "slideshow") {
      const words = lessonVocabWords([b]);
      if (words.length > 0) parts.push({ kind: "images", title, color, words });
    } else if (type === "exercise") {
      const [qcm] = lessonQcms([b], imageWord);
      if (qcm) parts.push({ kind: "qcm", title, color, qcm });
    } else if (type === "video") {
      const block = b as { url?: unknown; title?: unknown };
      if (typeof block.url !== "string") return;
      const url = block.url.trim();
      if (!url.startsWith("https://") || !(getYoutubeEmbedUrl(url) || isSafeVideoUrl(url))) return;
      parts.push({ kind: "video", url, title: typeof block.title === "string" ? block.title.trim() : "" });
    }
  });
  return parts;
}

/**
 * Le diaporama du cours en direct, tiré des parties de la leçon : un écran de
 * titre si la leçon a des images ou des QCM, chaque partie à sa place, puis un
 * seul écran final.
 */
export function buildLessonDeck(parts: readonly LessonPart[], rng: Rng = Math.random): Slide[] {
  const deck: Slide[] = [];
  const first = parts.find((p) => p.kind === "images" || p.kind === "qcm");
  if (first) {
    deck.push({ kind: "title", title: first.title, arabic: arabicTitle(first.title), color: first.color });
  }
  for (const part of parts) {
    if (part.kind === "letters") {
      deck.push(...buildLetterDeck(part.letterIds, part.level, part.reviewIds, rng).filter((s) => s.kind !== "bravo"));
    } else if (part.kind === "images") {
      deck.push(...presentWords(part.words, part.color));
    } else if (part.kind === "qcm") {
      deck.push({ kind: "qcm", qcm: part.qcm, color: part.color });
    } else {
      deck.push({ kind: "lessonVideo", url: part.url, title: part.title });
    }
  }
  if (deck.length > 0) deck.push({ kind: "bravo" });
  return deck;
}
