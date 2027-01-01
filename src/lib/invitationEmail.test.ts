import { describe, it, expect } from "vitest";
import { DEFAULT_INVITATION_TEXTS as D, FIELDS, parseInvitationTexts, renderInvitationEmail } from "@/lib/invitationEmail";

const vars = { name: "Adam", email: "lea@example.be", link: "https://auth.test.invalid/verify?type=invite&t=1", siteUrl: "https://monteetsouris.com" };

describe("parseInvitationTexts", () => {
  it("accepte les textes d'origine tels quels", () => {
    expect(parseInvitationTexts(D)).toEqual({ ok: true, value: D });
  });

  it("refuse un champ obligatoire vide, un texte trop long, un type invalide", () => {
    expect(parseInvitationTexts({ ...D, subject: "   " }).ok).toBe(false);
    expect(parseInvitationTexts({ ...D, buttonLabel: "" }).ok).toBe(false);
    expect(parseInvitationTexts({ ...D, intro: "x".repeat(2001) }).ok).toBe(false);
    expect(parseInvitationTexts({ ...D, heading: 42 }).ok).toBe(false);
    expect(parseInvitationTexts(null).ok).toBe(false);
    expect(parseInvitationTexts([]).ok).toBe(false);
  });

  it("champs facultatifs absents = vides ; une ligne d'objet ne garde aucun retour à la ligne ; champs inconnus ignorés", () => {
    const r = parseInvitationTexts({ subject: "A\r\nB", heading: "T", intro: "I", buttonLabel: "Go", hack: "<script>" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.subject).toBe("A B");
    expect(r.value.liveSteps).toBe("");
    expect(Object.keys(r.value).sort()).toEqual(FIELDS.map((f) => f.key).sort());
  });

  it("avec fallback : un champ absent des textes enregistrés reprend le texte d'origine", () => {
    const rest: Partial<typeof D> = { ...D };
    delete rest.liveTitle;
    const r = parseInvitationTexts({ ...rest, heading: "Nouveau" }, D);
    expect(r.ok && r.value.liveTitle).toBe(D.liveTitle);
    expect(r.ok && r.value.heading).toBe("Nouveau");
  });
});

describe("renderInvitationEmail", () => {
  it("contient le lien personnel, le prénom, l'adresse, la page de connexion", () => {
    const m = renderInvitationEmail(D, vars);
    expect(m.subject).toBe("Bienvenue chez Monte & Souris");
    expect(m.html).toContain(`href="https://auth.test.invalid/verify?type=invite&amp;t=1"`);
    expect(m.html).toContain("<strong>Adam</strong>");
    expect(m.html).toContain("<strong>lea@example.be</strong>");
    expect(m.html).toContain("https://monteetsouris.com/login");
    expect(m.html).toContain(`href="mailto:contact@monteetsouris.com"`);
    expect(m.text).toContain(vars.link);
    expect(m.text).toContain("Adam");
    expect(m.text).not.toContain("**");
  });

  it("le texte saisi n'injecte jamais de HTML, ni les variables (prénom saisi par la famille)", () => {
    const m = renderInvitationEmail(
      { ...D, heading: `<img src=x onerror=alert(1)>`, intro: `Bonjour {prénom} <a href="https://evil.test">ici</a>` },
      { ...vars, name: `<b>**Adam**</b>` },
    );
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(m.html).not.toContain(`<a href="https://evil.test">`);
    expect(m.html).not.toContain("<b>");
    expect(m.html).toContain("&lt;b&gt;**Adam**&lt;/b&gt;");
  });

  it("le bouton mène toujours au lien, même si les textes facultatifs sont vides", () => {
    const empty = Object.fromEntries(FIELDS.map((f) => [f.key, ""])) as unknown as typeof D;
    const m = renderInvitationEmail({ ...empty, subject: "S", heading: "H", intro: "I", buttonLabel: "B" }, vars);
    expect(m.html).toContain("verify?type=invite");
    expect(m.html).not.toContain("<h2");
    expect(m.html).not.toContain("<ol");
  });
});
