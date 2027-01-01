import { describe, it, expect } from "vitest";
import { dropUnknownLines, joinNames, missingVariables, parseMessageTexts, renderMessageEmail } from "@/lib/emailFormat";

const base = { name: "Adam", email: "lea@example.be", siteUrl: "https://monteetsouris.com" };
const group = { name: "Les débutants" };

describe("variables des e-mails", () => {
  it("prénoms d'une fratrie", () => {
    expect(joinNames(["Adam"])).toBe("Adam");
    expect(joinNames(["Adam", "Sara"])).toBe("Adam et Sara");
    expect(joinNames(["Adam", "Sara", "Yasmine"])).toBe("Adam, Sara et Yasmine");
  });

  it("{groupe} inconnu pour un élève sans groupe : repéré, et la ligne qui l'emploie retirée", () => {
    expect(missingVariables(["{prénom} du groupe {groupe}"], base)).toEqual(["groupe"]);
    expect(missingVariables(["{prénom} du groupe {groupe}"], { ...base, group })).toEqual([]);
    expect(dropUnknownLines("Bonjour {prénom}\nGroupe : {groupe}", base)).toBe("Bonjour {prénom}");
  });

  it("{jour}, {heure}, {date} ne sont plus des variables : le texte reste tel quel", () => {
    expect(missingVariables(["le {date} à {heure}"], base)).toEqual([]);
  });
});

describe("message libre", () => {
  it("refuse un objet ou un texte vide", () => {
    expect(parseMessageTexts({ subject: " ", body: "x" }).ok).toBe(false);
    expect(parseMessageTexts({ subject: "x", body: "" }).ok).toBe(false);
    expect(parseMessageTexts({ subject: "a\nb", body: "c" })).toEqual({ ok: true, value: { subject: "a b", body: "c" } });
  });

  it("personnalisé, et jamais de HTML injecté par le texte ou le prénom", () => {
    const m = renderMessageEmail({ subject: "Groupe {groupe}", body: "Bonjour {prénom} <script>x</script>, le **samedi 9 janvier**." }, { ...base, name: "<b>A</b>", group });
    expect(m.subject).toBe("Groupe Les débutants");
    expect(m.html).toContain("<strong>samedi 9 janvier</strong>");
    expect(m.html).not.toContain("<script>");
    expect(m.html).not.toContain("<b>A</b>");
    expect(m.html).toContain("/email/logo.png");
    expect(m.text).toContain("Bonjour <b>A</b>");
  });
});
