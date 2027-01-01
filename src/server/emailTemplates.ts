import { supabaseAdmin } from "@/server/supabase";
import { DEFAULT_INVITATION_TEXTS, INVITATION_TEMPLATE_KEY, parseInvitationTexts, type InvitationTexts } from "@/lib/invitationEmail";

/**
 * Textes de l'e-mail d'accueil enregistrés par les admins (table
 * email_templates, migration 2026-12-31). Absents → textes d'origine.
 */

export interface StoredInvitation {
  texts: InvitationTexts;
  /** Textes d'origine : aucun texte enregistré. */
  isDefault: boolean;
  updatedAt: string | null;
}

/** Lit les textes enregistrés. `error` : la lecture a échoué (table absente, base injoignable). */
export async function loadInvitationTexts(): Promise<StoredInvitation & { error?: unknown }> {
  const { data, error } = await supabaseAdmin().from("email_templates")
    .select("content, updated_at").eq("key", INVITATION_TEMPLATE_KEY).maybeSingle();
  if (error) return { texts: DEFAULT_INVITATION_TEXTS, isDefault: true, updatedAt: null, error };
  if (!data) return { texts: DEFAULT_INVITATION_TEXTS, isDefault: true, updatedAt: null };
  // Contenu enregistré invalide (modifié à la main en base) : textes d'origine plutôt qu'un e-mail cassé.
  const parsed = parseInvitationTexts(data.content, DEFAULT_INVITATION_TEXTS);
  if (!parsed.ok) return { texts: DEFAULT_INVITATION_TEXTS, isDefault: true, updatedAt: null, error: parsed.error };
  return { texts: parsed.value, isDefault: false, updatedAt: (data.updated_at as string | null) ?? null };
}
