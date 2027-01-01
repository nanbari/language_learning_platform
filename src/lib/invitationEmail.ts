/**
 * E-mail d'accueil envoyé à la famille quand un admin clique « Inscrit »
 * (compte élève créé, lien pour choisir le mot de passe).
 *
 * Les TEXTES sont modifiables par les admins (page /teacher/emails, table
 * email_templates) ; la MISE EN PAGE (couleurs, bouton, logo, pied de page)
 * est fixe, ici : un texte mal saisi ne peut ni casser l'e-mail ni faire
 * disparaître le lien du mot de passe. Fichier sans dépendance serveur : le
 * même rendu sert à l'aperçu dans le navigateur et à l'envoi.
 *
 * Mise en forme possible dans les textes : voir lib/emailFormat ({prénom},
 * {groupe}, {email}, **gras**, paragraphes).
 */

import {
  dropUnknownLines, emailLayout, esc, h2, htmlList, htmlParagraphs, inline, lines, LINK_STYLE, plain, textFooter,
  type EmailVars, type RenderedEmail,
} from "@/lib/emailFormat";

export { EMAIL_LOGO_PATH } from "@/lib/emailFormat";

export const INVITATION_TEMPLATE_KEY = "student_invitation";

export interface InvitationTexts {
  subject: string;
  heading: string;
  intro: string;
  /** Paragraphe sur le groupe, quand l'élève est dans un groupe. */
  groupText: string;
  buttonLabel: string;
  linkNote: string;
  loginTitle: string;
  loginText: string;
  liveTitle: string;
  /** Une étape par ligne. */
  liveSteps: string;
  familyTitle: string;
  familyText: string;
  /** Un point par ligne. */
  familySteps: string;
  familyOutro: string;
  closing: string;
  signoff: string;
}

export type InvitationField = keyof InvitationTexts;

export interface FieldSpec {
  key: InvitationField;
  label: string;
  /** "line" : une ligne ; "text" : paragraphes ; "list" : un élément par ligne. */
  kind: "line" | "text" | "list";
  required?: boolean;
  max: number;
  hint?: string;
}

/** Ordre d'affichage dans le formulaire et dans l'e-mail, regroupé par partie. */
export const FIELD_GROUPS: { title: string; hint?: string; fields: FieldSpec[] }[] = [
  {
    title: "En-tête",
    fields: [
      { key: "subject", label: "Objet de l'e-mail", kind: "line", required: true, max: 150 },
      { key: "heading", label: "Titre", kind: "line", required: true, max: 120 },
      { key: "intro", label: "Message d'accueil", kind: "text", required: true, max: 2000 },
    ],
  },
  {
    title: "Groupe de l'élève",
    hint: "Affiché seulement si l'élève est dans un groupe ({groupe} = son nom). Vous pouvez y écrire la date et l'heure du premier cours.",
    fields: [
      { key: "groupText", label: "Texte", kind: "text", max: 1000 },
    ],
  },
  {
    title: "Bouton du mot de passe",
    hint: "Le bouton mène toujours au lien personnel de la famille : seul son texte se modifie.",
    fields: [
      { key: "buttonLabel", label: "Texte du bouton", kind: "line", required: true, max: 60 },
      { key: "linkNote", label: "Note sous le bouton", kind: "text", max: 1000 },
    ],
  },
  {
    title: "Se connecter",
    hint: "Le lien vers la page de connexion est ajouté automatiquement sous ce texte.",
    fields: [
      { key: "loginTitle", label: "Titre", kind: "line", max: 120 },
      { key: "loginText", label: "Texte", kind: "text", max: 1000 },
    ],
  },
  {
    title: "Cours en direct",
    fields: [
      { key: "liveTitle", label: "Titre", kind: "line", max: 120 },
      { key: "liveSteps", label: "Étapes (une par ligne)", kind: "list", max: 2000 },
    ],
  },
  {
    title: "Plusieurs élèves dans la famille",
    fields: [
      { key: "familyTitle", label: "Titre", kind: "line", max: 120 },
      { key: "familyText", label: "Texte", kind: "text", max: 1000 },
      { key: "familySteps", label: "Points (un par ligne)", kind: "list", max: 1500 },
      { key: "familyOutro", label: "Phrase de fin", kind: "text", max: 500 },
    ],
  },
  {
    title: "Fin du message",
    hint: "Le logo, l'adresse de contact, le lien du site et la mention « Si vous n'attendiez pas ce message… » sont ajoutés automatiquement.",
    fields: [
      { key: "closing", label: "Contact", kind: "text", max: 500 },
      { key: "signoff", label: "Formule de fin et signature", kind: "text", max: 300 },
    ],
  },
];

export const FIELDS: FieldSpec[] = FIELD_GROUPS.flatMap((g) => g.fields);

/** Textes d'origine (repris du modèle docs/ops/email-invitation.html). */
export const DEFAULT_INVITATION_TEXTS: InvitationTexts = {
  subject: "Bienvenue chez Monte & Souris",
  heading: "Bienvenue chez Monte & Souris",
  intro: "Bonjour,\n\nNous avons le plaisir d'accueillir **{prénom}** pour un cours d'essai. Son accès à la plateforme est ouvert : il ne reste qu'à choisir un mot de passe.",
  groupText: "**{prénom}** fait partie du groupe **{groupe}**.",
  buttonLabel: "Choisir mon mot de passe",
  linkNote: "Ce lien ne sert qu'une fois et expire. S'il ne fonctionne plus, ouvrez la page de connexion et cliquez « Mot de passe oublié ? ».",
  loginTitle: "Se connecter ensuite",
  loginText: "Rendez-vous sur la page de connexion, avec l'adresse **{email}** et le mot de passe que vous aurez choisi.",
  liveTitle: "Rejoindre le cours en direct",
  liveSteps: [
    "Quelques minutes avant l'heure du cours, connectez-vous au compte élève (ou connectez-y votre enfant).",
    "Dès que l'enseignant·e ouvre le cours, la page d'accueil affiche **« Le cours a commencé »** : cliquez **« Rejoindre le cours »**.",
    "Si le cours n'a pas encore commencé, cliquez **« Salle du cours en direct »** et patientez : la page se met à jour toute seule.",
    "Si le navigateur demande l'accès au micro et à la caméra, acceptez.",
  ].join("\n"),
  familyTitle: "Plusieurs élèves dans la famille ?",
  familyText: "Les élèves accueillis avec la même adresse e-mail (frères et sœurs, parent et enfant…) partagent un seul compte : la même adresse et le même mot de passe. Vous ne recevez qu'un seul e-mail comme celui-ci.",
  familySteps: [
    "**À la connexion**, la page « Qui est là ? » s'affiche : choisissez le prénom de l'élève.",
    "**Pour passer d'un élève à l'autre** sans se déconnecter, cliquez le bouton **« Changer »** (deux petits personnages, en haut à droite), puis choisissez l'autre prénom.",
  ].join("\n"),
  familyOutro: "Chaque élève garde ses propres leçons et sa propre progression.",
  closing: "Une question ? Écrivez-nous à contact@monteetsouris.com.",
  signoff: "À bientôt,\n**L'équipe Monte & Souris**",
};

export type ParseResult = { ok: true; value: InvitationTexts } | { ok: false; error: string };

/**
 * Vérifie des textes envoyés par un admin. Champs inconnus ignorés, champs
 * facultatifs absents = vides. `fallback` : textes stockés plus anciens, à
 * qui il manque un champ ajouté depuis (on prend alors le texte d'origine).
 */
export function parseInvitationTexts(input: unknown, fallback?: InvitationTexts): ParseResult {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Textes manquants" };
  const src = input as Record<string, unknown>;
  const out = {} as InvitationTexts;
  for (const f of FIELDS) {
    const raw = src[f.key];
    if (raw === undefined && fallback) { out[f.key] = fallback[f.key]; continue; }
    if (raw !== undefined && raw !== null && typeof raw !== "string") return { ok: false, error: `« ${f.label} » doit être un texte` };
    let v = (raw ?? "").replace(/\r\n?/g, "\n").trim();
    if (f.kind === "line") v = v.replace(/\s*\n\s*/g, " ");
    if (f.required && !v) return { ok: false, error: `« ${f.label} » ne peut pas être vide` };
    if (v.length > f.max) return { ok: false, error: `« ${f.label} » est trop long (${f.max} caractères au plus)` };
    out[f.key] = v;
  }
  return { ok: true, value: out };
}

export interface InvitationVars extends EmailVars {
  /** Lien personnel pour choisir le mot de passe. */
  link: string;
}

export type { RenderedEmail };

/**
 * Construit l'e-mail complet (objet, HTML, version texte) à partir des textes
 * et des données de la famille. Une ligne qui emploie une information
 * inconnue ({groupe} pour un élève sans groupe) est retirée.
 */
export function renderInvitationEmail(texts: InvitationTexts, vars: InvitationVars): RenderedEmail {
  const t = Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, dropUnknownLines(v, vars)])) as unknown as InvitationTexts;
  const site = esc(vars.siteUrl);
  const loginUrl = `${site}/login`;
  const link = esc(vars.link);

  const familyBlock = [h2(t.familyTitle, vars), htmlParagraphs(t.familyText, vars, "margin:0 0 8px;"), htmlList("ul", t.familySteps, vars), htmlParagraphs(t.familyOutro, vars)].join("\n");
  const subject = plain(t.subject || texts.subject, vars).replace(/\s+/g, " ").trim();

  const inner = `<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;">${inline(t.heading, vars)}</h1>
${htmlParagraphs(t.intro, vars)}
${htmlParagraphs(t.groupText, vars)}
<p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#46606E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:12px;">${inline(t.buttonLabel, vars)}</a></p>
${htmlParagraphs(t.linkNote, vars, "margin:0 0 16px;font-size:14px;line-height:21px;color:#65675E;")}
${h2(t.loginTitle, vars)}
${htmlParagraphs(t.loginText, vars, "margin:0 0 8px;")}
<p style="margin:0 0 16px;"><a href="${loginUrl}" style="${LINK_STYLE}">${loginUrl}</a></p>
${h2(t.liveTitle, vars)}
${htmlList("ol", t.liveSteps, vars)}
${familyBlock}
${htmlParagraphs(t.closing, vars, "margin:16px 0 0;")}
${t.signoff ? htmlParagraphs(t.signoff, vars, "margin:28px 0 16px;") : ""}`;

  const p = (s: string) => plain(s, vars);
  const section = (title: string, body: string) => [title && p(title).toUpperCase(), body].filter(Boolean).join("\n");
  const text = [
    p(t.heading),
    p(t.intro),
    p(t.groupText),
    `${p(t.buttonLabel)} : ${vars.link}`,
    p(t.linkNote),
    section(t.loginTitle, [p(t.loginText), `${vars.siteUrl}/login`].filter(Boolean).join("\n")),
    section(t.liveTitle, lines(t.liveSteps).map((l, i) => `${i + 1}. ${p(l)}`).join("\n")),
    section(t.familyTitle, [p(t.familyText), lines(t.familySteps).map((l) => `- ${p(l)}`).join("\n"), p(t.familyOutro)].filter(Boolean).join("\n")),
    p(t.closing),
    p(t.signoff),
    ...textFooter(vars.siteUrl),
  ].filter((s) => s.trim()).join("\n\n");

  return { subject, html: emailLayout(subject, inner, vars.siteUrl), text };
}
