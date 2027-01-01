/**
 * Accès client aux textes de l'e-mail d'accueil (/api/admin/email-template, admins).
 */
import type { InvitationTexts } from "@/lib/invitationEmail";
import { apiFetch } from "@/lib/api/client";

export interface InvitationTemplate {
  texts: InvitationTexts;
  defaults: InvitationTexts;
  isDefault: boolean;
  updatedAt: string | null;
  /** Le site envoie lui-même l'e-mail (sinon Supabase, avec son propre modèle). */
  sending: boolean;
}

export const fetchInvitationTemplate = () => apiFetch<InvitationTemplate>("/api/admin/email-template");

const send = (method: "PUT" | "POST", texts: InvitationTexts) => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ texts }),
});

export const saveInvitationTemplate = (texts: InvitationTexts) =>
  apiFetch<{ texts: InvitationTexts; isDefault: false; updatedAt: string }>("/api/admin/email-template", send("PUT", texts));

/** Envoie un essai à l'adresse de l'admin connecté. */
export const sendInvitationTest = (texts: InvitationTexts) =>
  apiFetch<{ sentTo: string }>("/api/admin/email-template", send("POST", texts));
