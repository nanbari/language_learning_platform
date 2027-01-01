/**
 * Accès client aux messages des admins (/api/admin/messages) : e-mail à un groupe ou à un élève.
 */
import type { EmailGroup, MessageTexts } from "@/lib/emailFormat";
import { apiFetch } from "@/lib/api/client";

export type MessageTarget = { kind: "class" | "student"; id: string };

export interface MessagePreview {
  recipients: { email: string; names: string[] }[];
  /** Élèves sans adresse où écrire. */
  skipped: string[];
  group: EmailGroup | null;
  missing: string[];
  /** Le site envoie lui-même les e-mails. */
  sending: boolean;
}

const post = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const previewMessage = (target: MessageTarget, texts: MessageTexts) =>
  apiFetch<MessagePreview>("/api/admin/messages", post({ target, ...texts, preview: true }));

export const sendMessage = (target: MessageTarget, texts: MessageTexts) =>
  apiFetch<{ sent: number; failed: string[]; skipped: string[] }>("/api/admin/messages", post({ target, ...texts }));
