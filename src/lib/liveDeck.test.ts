import { describe, it, expect } from "vitest";
import { buildLessonDeck, lessonParts, type LettersBlock } from "@/lib/liveDeck";
import { stepsFor } from "@/lib/presentation";

/** Générateur déterministe pour des decks reproductibles. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const image = (n: number) => `https://media.example/${n}.jpg`;

function slideshow(urls: string[]) {
  return { id: "s", type: "slideshow", slides: urls.map((url, i) => ({ id: `m${i}`, imageDataUrl: url, text: `كَلِمَة${i}` })) };
}

const letters: LettersBlock = { id: "l", type: "letters", level: "beginner", letterIds: [2, 3, 4], reviewIds: [] };

describe("lessonParts", () => {
  it("suit l'ordre des blocs de la leçon", () => {
    const vocab = slideshow([image(1), image(2), image(3), image(4)]);
    expect(lessonParts("t", [letters, vocab], "#000").map((p) => p.kind)).toEqual(["letters", "vocab"]);
    expect(lessonParts("t", [vocab, letters], "#000").map((p) => p.kind)).toEqual(["vocab", "letters"]);
  });

  it("ignore un bloc « Lettres » incomplet et un vocabulaire trop court", () => {
    const incomplete = { ...letters, letterIds: [] };
    expect(lessonParts("t", [incomplete, slideshow([image(1), image(2)])], "#000")).toEqual([]);
  });

  it("garde les images dans l'ordre de la leçon", () => {
    const [part] = lessonParts("t", [slideshow([image(1), image(4), image(2), image(5), image(3)])], "#000");
    expect(part.kind === "vocab" && part.words.map((w) => w.imageUrl)).toEqual([image(1), image(4), image(2), image(5), image(3)]);
  });
});

describe("diaporama", () => {
  const blocks = [letters, slideshow([image(1), image(4), image(2), image(5), image(3)])];
  const parts = lessonParts("الْفَوَاكِه", blocks, "#8BA3B1");

  it("montre les mots dans l'ordre fixe de la leçon", () => {
    const deck = buildLessonDeck(parts, seeded());
    const cards = deck.flatMap((s) => (s.kind === "flashcard" ? [s.word.imageUrl] : []));
    expect(cards).toEqual([image(1), image(4), image(2), image(5), image(3)]);
  });

  it("les lettres passent avant le vocabulaire, et un seul écran final", () => {
    const deck = buildLessonDeck(parts, seeded());
    const firstLetter = deck.findIndex((s) => s.kind === "letter");
    const firstCard = deck.findIndex((s) => s.kind === "flashcard");
    expect(firstLetter).toBeLessThan(firstCard);
    expect(deck.filter((s) => s.kind === "bravo")).toHaveLength(1);
  });
});

describe("vidéos de la leçon", () => {
  const video = (url: string, title = "Faire connaissance") => ({ id: `v-${url}`, type: "video", url, title });
  const vocab = slideshow([image(1), image(2), image(3), image(4)]);

  it("chaque bloc « Vidéo » devient un écran, à sa place dans la leçon", () => {
    const parts = lessonParts("t", [video("https://media.example/salam.mp4"), letters, vocab], "#000");
    expect(parts.map((p) => p.kind)).toEqual(["video", "letters", "vocab"]);
    const deck = buildLessonDeck(parts, seeded());
    expect(deck[0]).toEqual({ kind: "lessonVideo", url: "https://media.example/salam.mp4", title: "Faire connaissance" });
    expect(deck.filter((s) => s.kind === "bravo")).toHaveLength(1);
  });

  it("accepte un lien YouTube", () => {
    const [part] = lessonParts("t", [video("https://youtu.be/dQw4w9WgXcQ")], "#000");
    expect(part).toEqual({ kind: "video", url: "https://youtu.be/dQw4w9WgXcQ", title: "Faire connaissance" });
  });

  it("ignore un lien vide, non sécurisé ou dangereux", () => {
    const blocks = [video(""), video("   "), video("http://media.example/a.mp4"), video("javascript:alert(1)"), video("data:video/mp4;base64,AAAA")];
    expect(lessonParts("t", blocks, "#000")).toEqual([]);
  });

  it("une leçon faite seulement d'une vidéo a un diaporama", () => {
    const deck = buildLessonDeck(lessonParts("t", [video("https://media.example/salam.mp4")], "#000"), seeded());
    expect(deck.map((s) => s.kind)).toEqual(["lessonVideo"]);
  });
});

describe("leçon illustrée courte", () => {
  const quiz = (n: number) => ({ id: `q${n}`, type: "exercise", exercise: { type: "quiz", options: [{ id: "a", text: "", imageDataUrl: image(100 + n) }, { id: "b", text: "", imageDataUrl: image(200 + n) }] } });

  it("ses images tiennent sur un seul écran, côte à côte, une étape par image", () => {
    const intro = { id: "s0", type: "slideshow", slides: [{ id: "intro", imageDataUrl: image(1), text: "" }] };
    const parts = lessonParts("t", [intro, slideshow([image(2), image(3), image(4)]), quiz(1)], "#000");
    const deck = buildLessonDeck(parts, seeded());
    const gallery = deck.find((s) => s.kind === "gallery");
    expect(gallery?.kind === "gallery" && gallery.words.map((w) => w.imageUrl)).toEqual([image(2), image(3), image(4)]);
    expect(gallery && stepsFor(gallery)).toBe(2);
    const shown = deck.flatMap((s) => (s.kind === "flashcard" ? [s.word.imageUrl] : s.kind === "gallery" ? s.words.map((w) => w.imageUrl) : []));
    expect(shown.slice(0, 4)).toEqual([image(1), image(2), image(3), image(4)]);
  });

  it("une image seule, ou plus de quatre, gardent chacune leur écran", () => {
    const deck = buildLessonDeck(lessonParts("t", [slideshow([image(1), image(4), image(2), image(5), image(3)])], "#000"), seeded());
    expect(deck.some((s) => s.kind === "gallery")).toBe(false);
  });
});
