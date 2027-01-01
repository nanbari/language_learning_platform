/**
 * Mise en forme commune des e-mails aux familles (e-mail d'accueil, messages
 * à un groupe ou à un élève) : variables, texte saisi → HTML sûr, mise en
 * page (carte, logo, pied de page). Sans dépendance serveur : le même rendu
 * sert à l'aperçu dans le navigateur et à l'envoi.
 *
 * Variables utilisables dans les textes :
 *   {prénom}  prénom(s) de l'élève    {groupe}  nom du groupe    {email}  adresse de connexion
 * La date et l'heure des cours s'écrivent à la main dans le texte.
 * Mise en forme : **gras**, ligne vide = nouveau paragraphe ; adresses e-mail
 * et liens https://… cliquables.
 */
/** Le groupe de l'élève, tel que les e-mails le nomment. */
export interface EmailGroup {
  name: string;
}

export interface EmailVars {
  /** Prénom de l'élève (ou prénoms des frères et sœurs : « Adam et Sara »). */
  name: string;
  /** Adresse de connexion (et de réception). */
  email: string;
  /** Adresse publique du site, sans « / » final. */
  siteUrl: string;
  group?: EmailGroup | null;
}

/** « Adam », « Adam et Sara », « Adam, Sara et Yasmine ». */
export function joinNames(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} et ${names[names.length - 1]}`;
}

export const VARIABLES = [
  { key: "prénom", label: "prénom de l'élève" },
  { key: "groupe", label: "nom du groupe" },
  { key: "email", label: "adresse de connexion" },
] as const;

const PLACEHOLDER = /\{(prénom|prenom|email|groupe)\}/gi;

type Key = "prénom" | "email" | "groupe";
const norm = (k: string): Key => (k.toLowerCase() === "prenom" ? "prénom" : k.toLowerCase()) as Key;

function valueOf(key: Key, vars: EmailVars): string | null {
  switch (key) {
    case "prénom": return vars.name;
    case "email": return vars.email;
    case "groupe": return vars.group?.name ?? null;
  }
}

/** Variables employées dans ces textes dont la valeur est inconnue pour ce destinataire (« groupe » pour un élève sans groupe). */
export function missingVariables(texts: string[], vars: EmailVars): string[] {
  const missing = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(PLACEHOLDER)) if (valueOf(norm(m[1]), vars) === null) missing.add(norm(m[1]));
  return [...missing];
}

/** Retire les lignes qui emploient une variable inconnue (ex. « Groupe : {groupe} » pour un élève sans groupe). */
export function dropUnknownLines(s: string, vars: EmailVars): string {
  return s.split("\n").filter((l) => missingVariables([l], vars).length === 0).join("\n");
}

export const esc = (s: string) => s
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export const LINK_STYLE = "color:#46606E;";

function fill(s: string, vars: EmailVars, escape: boolean): string {
  return s.replace(PLACEHOLDER, (_m, k: string) => {
    const v = valueOf(norm(k), vars) ?? "";
    return escape ? esc(v) : v;
  });
}

/** Une ligne de texte saisi → HTML sûr : échappement, gras, liens, puis variables (jamais interprétées). */
export function inline(s: string, vars: EmailVars): string {
  let h = esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  h = h.replace(/\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)»]/g, (u) => `<a href="${u}" style="${LINK_STYLE}">${u}</a>`);
  h = h.replace(/(^|[\s(>;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (_m, pre: string, mail: string) => `${pre}<a href="mailto:${mail}" style="${LINK_STYLE}">${mail}</a>`);
  return fill(h, vars, true);
}

/** Texte saisi → texte brut (version sans HTML de l'e-mail, objet). */
export function plain(s: string, vars: EmailVars): string {
  return fill(s.replace(/\*\*(.+?)\*\*/g, "$1"), vars, false);
}

export const paragraphs = (s: string) => s.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
export const lines = (s: string) => s.split("\n").map((l) => l.trim()).filter(Boolean);

export function htmlParagraphs(s: string, vars: EmailVars, style = "margin:0 0 16px;"): string {
  return paragraphs(s).map((p) => `<p style="${style}">${p.split("\n").map((l) => inline(l, vars)).join("<br>")}</p>`).join("\n");
}

export function htmlList(tag: "ol" | "ul", s: string, vars: EmailVars): string {
  const items = lines(s);
  if (!items.length) return "";
  return `<${tag} style="margin:0 0 16px;padding-left:22px;">${items.map((l, i) => `<li style="${i < items.length - 1 ? "margin-bottom:6px;" : ""}">${inline(l, vars)}</li>`).join("")}</${tag}>`;
}

export const h2 = (s: string, vars: EmailVars) => (s ? `<h2 style="margin:28px 0 8px;font-size:18px;line-height:26px;">${inline(s, vars)}</h2>` : "");

/**
 * Logo de la signature : image du logo du site (police Fredoka, que Gmail et
 * Outlook n'affichent pas en texte), servie par le site (public/email/logo.png,
 * 3× pour les écrans nets). Images bloquées : le texte de remplacement s'affiche.
 */
export const EMAIL_LOGO_PATH = "/email/logo.png";
const signatureLogo = (site: string) =>
  `<img src="${site}${EMAIL_LOGO_PATH}" width="183" height="36" alt="ASBL Monte &amp; Souris" style="display:block;width:183px;height:36px;border:0;outline:none;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#2A2B27;">`;

export interface RenderedEmail { subject: string; html: string; text: string }

/** Page complète de l'e-mail : fond, carte, contenu, logo et pied de page. */
export function emailLayout(title: string, inner: string, siteUrl: string): string {
  const site = esc(siteUrl);
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;">
<div style="margin:0;padding:24px 12px;background:#F5EEE8;font-family:Arial,Helvetica,sans-serif;color:#2A2B27;font-size:16px;line-height:24px;">
<div style="max-width:560px;margin:0 auto;background:#FFFDF8;border:1px solid #DAD3C7;border-radius:16px;padding:28px 24px;">
<p style="margin:0 0 4px;font-size:13px;color:#65675E;">ASBL Monte &amp; Souris</p>
${inner}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-top:1px solid #DAD3C7;"><tr><td style="padding-top:18px;">
${signatureLogo(site)}
<p style="margin:12px 0 0;font-size:13px;line-height:20px;color:#65675E;"><a href="mailto:contact@monteetsouris.com" style="${LINK_STYLE}">contact@monteetsouris.com</a> &nbsp;·&nbsp; <a href="${site}" style="${LINK_STYLE}">${site}</a></p>
</td></tr></table>
<p style="margin:20px 0 0;font-size:12px;line-height:18px;color:#8A8B83;">Si vous n'attendiez pas ce message, vous pouvez l'ignorer.</p>
</div></div></body></html>`;
}

export const textFooter = (siteUrl: string) => [`contact@monteetsouris.com · ${siteUrl}`, "Si vous n'attendiez pas ce message, vous pouvez l'ignorer."];

/* ───────────── Message libre (à un groupe ou à un élève) ───────────── */

export const MESSAGE_LIMITS = { subject: 150, body: 10000 } as const;

export interface MessageTexts { subject: string; body: string }

export const DEFAULT_MESSAGE: MessageTexts = {
  subject: "Groupe {groupe} : premier cours",
  body: "Bonjour,\n\nLe premier cours de **{prénom}** dans le groupe **{groupe}** aura lieu le **…** à **…**, en visio.\n\nQuelques minutes avant, connectez-vous au compte élève : la page d'accueil affichera « Le cours a commencé » et le bouton « Rejoindre le cours ».\n\nÀ bientôt,\n**L'équipe Monte & Souris**",
};

export function parseMessageTexts(input: unknown): { ok: true; value: MessageTexts } | { ok: false; error: string } {
  if (!input || typeof input !== "object") return { ok: false, error: "Message manquant" };
  const b = input as Record<string, unknown>;
  if ((b.subject !== undefined && typeof b.subject !== "string") || (b.body !== undefined && typeof b.body !== "string")) return { ok: false, error: "Message invalide" };
  const subject = ((b.subject as string | undefined) ?? "").replace(/\s+/g, " ").trim();
  const body = ((b.body as string | undefined) ?? "").replace(/\r\n?/g, "\n").trim();
  if (!subject) return { ok: false, error: "L'objet ne peut pas être vide" };
  if (subject.length > MESSAGE_LIMITS.subject) return { ok: false, error: `Objet trop long (${MESSAGE_LIMITS.subject} caractères au plus)` };
  if (!body) return { ok: false, error: "Le message ne peut pas être vide" };
  if (body.length > MESSAGE_LIMITS.body) return { ok: false, error: `Message trop long (${MESSAGE_LIMITS.body} caractères au plus)` };
  return { ok: true, value: { subject, body } };
}

/** E-mail d'un message libre, personnalisé pour un destinataire. */
export function renderMessageEmail(m: MessageTexts, vars: EmailVars): RenderedEmail {
  const subject = plain(m.subject, vars).replace(/\s+/g, " ").trim();
  const html = emailLayout(subject, `<div style="margin:12px 0 24px;">\n${htmlParagraphs(m.body, vars)}\n</div>`, vars.siteUrl);
  const text = [plain(m.body, vars), ...textFooter(vars.siteUrl)].join("\n\n");
  return { subject, html, text };
}
