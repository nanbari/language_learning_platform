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
 * Mise en forme possible dans les textes :
 *   {prénom}   prénom de l'élève          {email}  adresse de connexion
 *   **texte**  en gras                   ligne vide = nouveau paragraphe
 * Les adresses e-mail et les liens https://… deviennent cliquables.
 */

export const INVITATION_TEMPLATE_KEY = "student_invitation";

export interface InvitationTexts {
  subject: string;
  heading: string;
  intro: string;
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

export interface InvitationVars {
  /** Prénom de l'élève. */
  name: string;
  /** Adresse de connexion. */
  email: string;
  /** Lien personnel pour choisir le mot de passe. */
  link: string;
  /** Adresse publique du site, sans « / » final. */
  siteUrl: string;
}

const esc = (s: string) => s
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const PLACEHOLDER = /\{(prénom|prenom|email)\}/gi;
const LINK = "color:#46606E;";

function fill(s: string, vars: InvitationVars, escape: boolean): string {
  return s.replace(PLACEHOLDER, (_m, k: string) => {
    const v = k.toLowerCase() === "email" ? vars.email : vars.name;
    return escape ? esc(v) : v;
  });
}

/** Une ligne de texte saisi → HTML sûr : échappement, gras, liens, puis variables (jamais interprétées). */
function inline(s: string, vars: InvitationVars): string {
  let h = esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  h = h.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)»]/g, (u) => `<a href="${u}" style="${LINK}">${u}</a>`);
  h = h.replace(/(^|[\s(>;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (_m, pre: string, mail: string) => `${pre}<a href="mailto:${mail}" style="${LINK}">${mail}</a>`);
  return fill(h, vars, true);
}

const paragraphs = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

function htmlParagraphs(s: string, vars: InvitationVars, style = "margin:0 0 16px;"): string {
  return paragraphs(s).map((p) => `<p style="${style}">${p.split("\n").map((l) => inline(l, vars)).join("<br>")}</p>`).join("\n");
}

function htmlList(tag: "ol" | "ul", s: string, vars: InvitationVars): string {
  const items = lines(s);
  if (!items.length) return "";
  return `<${tag} style="margin:0 0 16px;padding-left:22px;">${items.map((l, i) => `<li style="${i < items.length - 1 ? "margin-bottom:6px;" : ""}">${inline(l, vars)}</li>`).join("")}</${tag}>`;
}

const h2 = (s: string, vars: InvitationVars) => (s ? `<h2 style="margin:28px 0 8px;font-size:18px;line-height:26px;">${inline(s, vars)}</h2>` : "");

/** Logo de la signature en HTML (tableaux et bordures) : visible même quand les images sont bloquées. */
const SIGNATURE_LOGO = `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom" style="padding-right:14px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom" style="padding-right:3px;"><div style="font-size:11px;line-height:12px;color:#999B84;padding-bottom:9px;">&#9733;</div><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="8" height="8" style="width:8px;height:8px;border:3px solid #BB908E;border-radius:3px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
<td valign="bottom" style="padding-right:3px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="9" height="18" style="width:9px;height:18px;border:3px solid #8BA3B1;border-radius:3px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
<td valign="bottom"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="8" height="30" style="width:8px;height:30px;border:3px solid #999B84;border-radius:3px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
</tr></table></td>
<td valign="bottom"><div style="font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:12px;line-height:14px;color:#8A8B83;">ASBL</div><div style="font-family:'Trebuchet MS',Arial,Helvetica,sans-serif;font-weight:bold;font-size:22px;line-height:24px;color:#2D2D2D;">Monte <span style="color:#8BA3B1;">&amp;</span> So<span style="color:#BB908E;">u</span>ri<span style="color:#999B84;">s</span></div></td>
</tr></table>`;

export interface RenderedEmail { subject: string; html: string; text: string }

/** Construit l'e-mail complet (objet, HTML, version texte) à partir des textes et des données de la famille. */
export function renderInvitationEmail(t: InvitationTexts, vars: InvitationVars): RenderedEmail {
  const site = esc(vars.siteUrl);
  const loginUrl = `${site}/login`;
  const link = esc(vars.link);

  const familyBlock = [h2(t.familyTitle, vars), htmlParagraphs(t.familyText, vars, "margin:0 0 8px;"), htmlList("ul", t.familySteps, vars), htmlParagraphs(t.familyOutro, vars)].join("\n");

  const html = `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(fill(t.subject, vars, false))}</title></head>
<body style="margin:0;padding:0;">
<div style="margin:0;padding:24px 12px;background:#F5EEE8;font-family:Arial,Helvetica,sans-serif;color:#2A2B27;font-size:16px;line-height:24px;">
<div style="max-width:560px;margin:0 auto;background:#FFFDF8;border:1px solid #DAD3C7;border-radius:16px;padding:28px 24px;">
<p style="margin:0 0 4px;font-size:13px;color:#65675E;">ASBL Monte &amp; Souris</p>
<h1 style="margin:0 0 16px;font-size:22px;line-height:30px;">${inline(t.heading, vars)}</h1>
${htmlParagraphs(t.intro, vars)}
<p style="margin:24px 0;"><a href="${link}" style="display:inline-block;background:#46606E;color:#FFFFFF;text-decoration:none;font-weight:bold;padding:14px 22px;border-radius:12px;">${inline(t.buttonLabel, vars)}</a></p>
${htmlParagraphs(t.linkNote, vars, "margin:0 0 16px;font-size:14px;line-height:21px;color:#65675E;")}
${h2(t.loginTitle, vars)}
${htmlParagraphs(t.loginText, vars, "margin:0 0 8px;")}
<p style="margin:0 0 16px;"><a href="${loginUrl}" style="${LINK}">${loginUrl}</a></p>
${h2(t.liveTitle, vars)}
${htmlList("ol", t.liveSteps, vars)}
${familyBlock}
${htmlParagraphs(t.closing, vars, "margin:16px 0 0;")}
${t.signoff ? htmlParagraphs(t.signoff, vars, "margin:28px 0 16px;") : ""}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid #DAD3C7;"><tr><td style="padding-top:18px;">
${SIGNATURE_LOGO}
<p style="margin:12px 0 0;font-size:13px;line-height:20px;color:#65675E;"><a href="mailto:contact@monteetsouris.com" style="${LINK}">contact@monteetsouris.com</a> &nbsp;·&nbsp; <a href="${site}" style="${LINK}">${site}</a></p>
</td></tr></table>
<p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#8A8B83;">Si vous n'attendiez pas ce message, vous pouvez l'ignorer.</p>
</div></div></body></html>`;

  const plain = (s: string) => fill(s.replace(/\*\*(.+?)\*\*/g, "$1"), vars, false);
  const section = (title: string, body: string) => [title && plain(title).toUpperCase(), body].filter(Boolean).join("\n");
  const text = [
    plain(t.heading),
    plain(t.intro),
    `${plain(t.buttonLabel)} : ${vars.link}`,
    plain(t.linkNote),
    section(t.loginTitle, [plain(t.loginText), `${vars.siteUrl}/login`].filter(Boolean).join("\n")),
    section(t.liveTitle, lines(t.liveSteps).map((l, i) => `${i + 1}. ${plain(l)}`).join("\n")),
    section(t.familyTitle, [plain(t.familyText), lines(t.familySteps).map((l) => `- ${plain(l)}`).join("\n"), plain(t.familyOutro)].filter(Boolean).join("\n")),
    plain(t.closing),
    plain(t.signoff),
    `contact@monteetsouris.com · ${vars.siteUrl}`,
    "Si vous n'attendiez pas ce message, vous pouvez l'ignorer.",
  ].filter((s) => s.trim()).join("\n\n");

  return { subject: plain(t.subject).replace(/\s+/g, " ").trim(), html, text };
}
