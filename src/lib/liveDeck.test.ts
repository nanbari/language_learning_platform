import { describe, it, expect } from "vitest";
import { buildLessonDeck, lessonParts, type LettersBlock } from "@/lib/liveDeck";
import { stepsFor, type Slide } from "@/lib/presentation";

/** Générateur déterministe pour des decks reproductibles. */
function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const image = (n: number) => `https://media.example/${n}.jpg`;

let next = 0;
function slideshow(urls: string[]) {
  const id = `s${next++}`;
  return { id, type: "slideshow", slides: urls.map((url, i) => ({ id: `${id}-m${i}`, imageDataUrl: url, text: "" })) };
}

/** Quiz en images de l'enseignant : la première réponse est la bonne. */
function quiz(id: string, urls: string[]) {
  return { id, type: "exercise", exercise: { type: "quiz", correctId: "r0", options: urls.map((url, i) => ({ id: `r${i}`, text: "", imageDataUrl: url })) } };
}

const video = (url: string, title = "Faire connaissance") => ({ id: `v-${url}`, type: "video", url, title });
const letters: LettersBlock = { id: "l", type: "letters", level: "beginner", letterIds: [2, 3, 4], reviewIds: [] };

/** Toutes les images montrées par le diaporama, écran par écran (QCM compris). */
function imagesShown(deck: Slide[]) {
  return deck.flatMap((s) =>
    s.kind === "flashcard" ? [s.word.imageUrl]
    : s.kind === "gallery" ? s.words.map((w) => w.imageUrl)
    : s.kind === "qcm" ? s.qcm.options.map((o) => o.imageUrl)
    : []);
}

describe("lessonParts", () => {
  it("suit l'ordre des blocs de la leçon, un bloc après l'autre", () => {
    const blocks = [slideshow([image(1)]), video("https://media.example/v.mp4"), slideshow([image(2), image(3)]), quiz("q", [image(4), image(5)]), letters];
    expect(lessonParts("t", blocks, "#000").map((p) => p.kind)).toEqual(["images", "video", "images", "qcm", "letters"]);
  });

  it("ignore un bloc « Lettres » incomplet, un quiz sans bonne réponse et une leçon illustrée sans image", () => {
    const broken = { ...quiz("q", [image(1), image(2)]), exercise: { ...quiz("q", [image(1), image(2)]).exercise, correctId: "absent" } };
    expect(lessonParts("t", [{ ...letters, letterIds: [] }, broken, slideshow([])], "#000")).toEqual([]);
  });
});

describe("diaporama", () => {
  it("chaque image n'apparaît qu'une fois et la vidéo garde sa place", () => {
    const blocks = [
      slideshow([image(1)]), video("https://media.example/v.mp4"), slideshow([image(2), image(3), image(4)]),
      quiz("q1", [image(5), image(6), image(7)]), quiz("q2", [image(8), image(9), image(10)]), letters,
    ];
    const deck = buildLessonDeck(lessonParts("Introduction", blocks, "#000"), seeded());
    const shown = imagesShown(deck);
    expect(shown).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(image));
    expect(deck.map((s) => s.kind).slice(0, 6)).toEqual(["title", "flashcard", "lessonVideo", "gallery", "qcm", "qcm"]);
    // Les QCM sont ceux de l'enseignant, tels quels : aucun n'est ajouté.
    expect(deck.filter((s) => s.kind === "qcm").map((s) => s.kind === "qcm" && s.qcm.id)).toEqual(["q1", "q2"]);
    expect(deck.filter((s) => s.kind === "bravo")).toHaveLength(1);
    expect(deck.at(-1)?.kind).toBe("bravo");
  });

  it("une leçon illustrée de 2 à 4 images tient sur un écran, une étape par image ; au-delà, un écran par image", () => {
    const short = buildLessonDeck(lessonParts("t", [slideshow([image(1), image(2), image(3)])], "#000"), seeded());
    const gallery = short.find((s) => s.kind === "gallery");
    expect(gallery && stepsFor(gallery)).toBe(2);
    const long = buildLessonDeck(lessonParts("t", [slideshow([1, 2, 3, 4, 5].map(image))], "#000"), seeded());
    expect(long.filter((s) => s.kind === "flashcard")).toHaveLength(5);
  });

  it("une leçon faite seulement d'une vidéo, ou seulement de lettres, n'a pas d'écran de titre", () => {
    expect(buildLessonDeck(lessonParts("t", [video("https://youtu.be/dQw4w9WgXcQ")], "#000"), seeded()).map((s) => s.kind)).toEqual(["lessonVideo", "bravo"]);
    expect(buildLessonDeck(lessonParts("t", [letters], "#000"), seeded())[0]?.kind).toBe("lettersTitle");
  });

  it("ignore un lien de vidéo vide, non sécurisé ou dangereux", () => {
    const blocks = [video(""), video("http://media.example/a.mp4"), video("javascript:alert(1)"), video("data:video/mp4;base64,AAAA")];
    expect(lessonParts("t", blocks, "#000")).toEqual([]);
  });
});
