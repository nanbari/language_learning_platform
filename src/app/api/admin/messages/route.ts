import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/server/supabase";
import { requireAdmin } from "@/server/session";
import { serverError } from "@/server/errors";
import { emailConfigured, sendEmails } from "@/server/email";
import { loadClassForEmail, studentAddresses, studentGroup } from "@/server/emailRecipients";
import { joinNames, missingVariables, parseMessageTexts, renderMessageEmail, type EmailGroup } from "@/lib/emailFormat";
import { isUuid } from "@/lib/uuid";

/** Une adresse, et les élèves de la famille concernés par le message (frères et sœurs d'un même groupe : un seul e-mail). */
export interface MessageRecipient { email: string; names: string[] }

type Target = { kind: "class" | "student"; id: string };

function parseTarget(input: unknown): Target | null {
  const t = input as { kind?: unknown; id?: unknown } | null;
  if (!t || (t.kind !== "class" && t.kind !== "student") || typeof t.id !== "string" || !isUuid(t.id)) return null;
  return { kind: t.kind, id: t.id };
}

/**
 * POST /api/admin/messages  { target: { kind: "class" | "student", id }, subject, body, preview? }
 * E-mail écrit par un admin, envoyé à toutes les familles d'un groupe ou à un
 * seul élève. Chaque e-mail est personnalisé : {prénom}, {groupe}, {email}
 * (voir lib/emailFormat) ; la date et l'heure s'écrivent dans le texte. Frères et sœurs du même groupe à la
 * même adresse : un seul e-mail, {prénom} = « Adam et Sara ». Réservé aux admins.
 *
 * preview: true → rien n'est envoyé :
 *   200 { recipients, skipped, group, missing, sending }
 * Envoi :
 *   200 { sent, failed, skipped }   failed : adresses dont l'envoi a échoué
 *   400 message invalide, ou variable inconnue pour ce groupe / cet élève (missing)
 *   404 groupe ou élève introuvable     409 envoi par le site non configuré
 * skipped : élèves sans adresse où écrire.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const target = parseTarget(body?.target);
  if (!target) return NextResponse.json({ error: "Choisissez un groupe ou un élève" }, { status: 400 });
  const preview = body?.preview === true;
  const texts = parseMessageTexts(body);
  if (!preview && !texts.ok) return NextResponse.json({ error: texts.error }, { status: 400 });
  if (!preview && !emailConfigured()) return NextResponse.json({ error: "L'envoi d'e-mails par le site n'est pas encore configuré." }, { status: 409 });

  // Destinataires et groupe.
  let ids: string[];
  let group: EmailGroup | null;
  if (target.kind === "class") {
    const { cls, error } = await loadClassForEmail(target.id);
    if (error) return serverError("/api/admin/messages class", error);
    if (!cls) return NextResponse.json({ error: "Groupe introuvable" }, { status: 404 });
    const { data, error: membersError } = await supabaseAdmin().from("class_members").select("student_id").eq("class_id", cls.id);
    if (membersError) return serverError("/api/admin/messages members", membersError);
    ids = ((data ?? []) as { student_id: string }[]).map((m) => m.student_id);
    group = cls.group;
  } else {
    ids = [target.id];
    const g = await studentGroup(target.id);
    if (g.error) return serverError("/api/admin/messages group", g.error);
    group = g.group;
  }

  const { students, error: addrError } = await studentAddresses(ids);
  if (addrError) return serverError("/api/admin/messages addresses", addrError);
  if (target.kind === "student" && students.length === 0) return NextResponse.json({ error: "Élève introuvable" }, { status: 404 });

  const byEmail = new Map<string, string[]>();
  const skipped: string[] = [];
  for (const s of students) {
    if (!s.email) { skipped.push(s.name); continue; }
    byEmail.set(s.email, [...(byEmail.get(s.email) ?? []), s.name]);
  }
  const recipients: MessageRecipient[] = [...byEmail].map(([email, names]) => ({ email, names }));
  const site = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || req.nextUrl.origin;
  const missing = texts.ok ? missingVariables([texts.value.subject, texts.value.body], { name: "x", email: "x", siteUrl: site, group }) : [];

  if (preview) return NextResponse.json({ recipients, skipped, group, missing, sending: emailConfigured() });

  if (missing.length) {
    const what = target.kind === "class" ? "ce groupe" : "cet élève";
    return NextResponse.json({
      error: `Le message emploie ${missing.map((m) => `{${m}}`).join(", ")}, inconnu pour ${what} (aucun groupe). Retirez ${missing.length > 1 ? "ces variables" : "cette variable"} ou ajoutez l'élève à un groupe dans « Mes classes ».`,
      missing,
    }, { status: 400 });
  }
  if (!recipients.length) return NextResponse.json({ error: "Aucune adresse où écrire pour ce choix." }, { status: 400 });

  const m = texts.ok ? texts.value : null;
  const results = await sendEmails(recipients.map((r) => ({
    to: r.email,
    ...renderMessageEmail(m!, { name: joinNames(r.names), email: r.email, siteUrl: site, group }),
  })));
  const failed = recipients.filter((_, i) => !results[i]).map((r) => r.email);
  return NextResponse.json({ sent: recipients.length - failed.length, failed, skipped });
}
