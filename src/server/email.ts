/**
 * Envoi d'e-mails par le site lui-même, via l'API de Resend (https://resend.com).
 *
 * Variables d'environnement (Netlify) :
 *   RESEND_API_KEY  clé API Resend (secrète, serveur seulement)
 *   EMAIL_FROM      expéditeur, sur un domaine vérifié dans Resend,
 *                   ex. « Monte & Souris <bonjour@monteetsouris.com> »
 *   EMAIL_REPLY_TO  facultatif : adresse de réponse (ex. contact@monteetsouris.com)
 *
 * Tant qu'elles ne sont pas renseignées, emailConfigured() est faux et les
 * invitations repartent par Supabase Auth (son propre modèle), comme avant.
 */

export function emailConfigured(): boolean {
  return !!process.env.RESEND_API_KEY?.trim() && !!process.env.EMAIL_FROM?.trim();
}

export interface OutgoingEmail { to: string; subject: string; html: string; text: string }

/** Envoie un e-mail ; renvoie false (et journalise) en cas d'échec, sans jamais lever. */
export async function sendEmail(mail: OutgoingEmail): Promise<boolean> {
  if (!emailConfigured()) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM!.trim(),
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        ...(process.env.EMAIL_REPLY_TO?.trim() ? { reply_to: process.env.EMAIL_REPLY_TO.trim() } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Le corps d'erreur de Resend ne contient pas la clé ; on ne journalise ni l'adresse ni le contenu.
      console.error("[email] envoi refusé :", res.status, (await res.text().catch(() => "")).slice(0, 300));
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] envoi impossible :", err instanceof Error ? err.message : err);
    return false;
  }
}

/** Au plus 100 e-mails par appel à l'API d'envoi groupé de Resend. */
const BATCH_SIZE = 100;

/**
 * Envoie plusieurs e-mails (un par destinataire) via l'envoi groupé de Resend.
 * Renvoie, pour chaque e-mail dans l'ordre, s'il a été accepté ; un lot refusé
 * compte comme échoué en entier. Ne lève jamais.
 */
export async function sendEmails(mails: OutgoingEmail[]): Promise<boolean[]> {
  if (!emailConfigured()) return mails.map(() => false);
  const from = process.env.EMAIL_FROM!.trim();
  const replyTo = process.env.EMAIL_REPLY_TO?.trim();
  const results: boolean[] = [];
  for (let i = 0; i < mails.length; i += BATCH_SIZE) {
    const chunk = mails.slice(i, i + BATCH_SIZE);
    let ok = false;
    try {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`, "Content-Type": "application/json" },
        body: JSON.stringify(chunk.map((m) => ({
          from, to: [m.to], subject: m.subject, html: m.html, text: m.text,
          ...(replyTo ? { reply_to: replyTo } : {}),
        }))),
        signal: AbortSignal.timeout(20_000),
      });
      ok = res.ok;
      if (!res.ok) console.error("[email] envoi groupé refusé :", res.status, (await res.text().catch(() => "")).slice(0, 300));
    } catch (err) {
      console.error("[email] envoi groupé impossible :", err instanceof Error ? err.message : err);
    }
    results.push(...chunk.map(() => ok));
  }
  return results;
}
