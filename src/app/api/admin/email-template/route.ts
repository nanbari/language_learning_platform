import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/server/supabase";
import { requireAdmin } from "@/server/session";
import { serverError } from "@/server/errors";
import { emailConfigured, sendEmail } from "@/server/email";
import { loadInvitationTexts } from "@/server/emailTemplates";
import { DEFAULT_INVITATION_TEXTS, INVITATION_TEMPLATE_KEY, parseInvitationTexts, renderInvitationEmail } from "@/lib/invitationEmail";
import { RESET_PAGE_PATH } from "@/lib/passwordReset";

const siteUrl = (req: NextRequest) => process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || req.nextUrl.origin;

/**
 * GET /api/admin/email-template
 * Textes de l'e-mail d'accueil (envoyé à la famille quand un admin clique
 * « Inscrit »). Réservé aux administrateurs.
 * Réponse : { texts, defaults, isDefault, updatedAt, sending }
 *   sending : true si le site envoie lui-même les e-mails (sinon Supabase,
 *   avec son propre modèle, et les textes ci-dessus ne sont pas utilisés).
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const stored = await loadInvitationTexts();
  if (stored.error) {
    if ((stored.error as { code?: string }).code === "42P01") {
      return NextResponse.json({ error: "La table des e-mails n'existe pas encore : exécutez la migration 2026-12-31_email_templates.sql dans Supabase." }, { status: 503 });
    }
    return serverError("/api/admin/email-template load", stored.error);
  }
  return NextResponse.json({
    texts: stored.texts,
    defaults: DEFAULT_INVITATION_TEXTS,
    isDefault: stored.isDefault,
    updatedAt: stored.updatedAt,
    sending: emailConfigured(),
  });
}

/**
 * PUT /api/admin/email-template  { texts }
 * Enregistre les textes. Réservé aux administrateurs.
 *  200 { texts, isDefault: false, updatedAt }
 *  400 texte manquant, trop long ou invalide
 */
export async function PUT(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null) as { texts?: unknown } | null;
  const parsed = parseInvitationTexts(body?.texts);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const updatedAt = new Date().toISOString();
  const { error } = await supabaseAdmin().from("email_templates").upsert(
    { key: INVITATION_TEMPLATE_KEY, content: parsed.value, updated_at: updatedAt, updated_by: auth.user.id },
    { onConflict: "key" },
  );
  if (error) return serverError("/api/admin/email-template save", error);
  return NextResponse.json({ texts: parsed.value, isDefault: false, updatedAt });
}

/**
 * POST /api/admin/email-template  { texts }
 * Envoie un essai des textes (enregistrés ou non) à l'adresse de l'admin
 * lui-même, jamais à une autre adresse. Le bouton mène à la page du mot de
 * passe, sans lien valable. Réservé aux administrateurs.
 *  200 { sentTo }
 *  400 textes invalides   409 envoi par le site non configuré   502 envoi échoué
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;
  if (!emailConfigured()) return NextResponse.json({ error: "L'envoi d'e-mails par le site n'est pas encore configuré." }, { status: 409 });

  const body = await req.json().catch(() => null) as { texts?: unknown } | null;
  const parsed = parseInvitationTexts(body?.texts);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const site = siteUrl(req);
  const mail = renderInvitationEmail(parsed.value, { name: "Adam", email: auth.user.email, link: `${site}${RESET_PAGE_PATH}`, siteUrl: site });
  const ok = await sendEmail({ to: auth.user.email, ...mail, subject: `[Essai] ${mail.subject}` });
  if (!ok) return NextResponse.json({ error: "L'e-mail d'essai n'a pas pu être envoyé. Réessayez plus tard." }, { status: 502 });
  return NextResponse.json({ sentTo: auth.user.email });
}
