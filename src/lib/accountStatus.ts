/**
 * Où en est le compte d'un élève inscrit, d'après Supabase Auth — modèle
 * partagé client / serveur :
 *  - "waiting"  : pas encore de mot de passe (lien de l'e-mail d'accueil jamais ouvert) ;
 *  - "password" : mot de passe choisi, pas de connexion depuis ;
 *  - "active"   : s'est connecté avec son mot de passe (date de la dernière connexion).
 *
 * Sources : app_metadata.password_set_at, noté par le site quand la famille
 * choisit son mot de passe (route /api/auth/password) ; pour les comptes
 * activés avant ce suivi, la date de confirmation de l'adresse (ouverture du
 * lien). last_sign_in_at compte aussi l'ouverture du lien : une connexion
 * n'est retenue que si elle vient nettement après le choix du mot de passe.
 */

export type AccountStatus =
  | { state: "waiting" }
  | { state: "password"; since: string }
  | { state: "active"; lastLogin: string };

export interface AuthUserInfo {
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  app_metadata?: { password_set_at?: unknown } | null;
}

/** Écart minimal entre le choix du mot de passe et une connexion qui compte comme telle. */
const LOGIN_AFTER_MS = 2 * 60_000;

export function accountStatus(u: AuthUserInfo): AccountStatus {
  const setAt = typeof u.app_metadata?.password_set_at === "string" ? u.app_metadata.password_set_at : null;
  const since = setAt ?? u.email_confirmed_at ?? null;
  if (!since) return { state: "waiting" };
  const last = u.last_sign_in_at ? Date.parse(u.last_sign_in_at) : NaN;
  if (Number.isFinite(last) && last - Date.parse(since) > LOGIN_AFTER_MS) return { state: "active", lastLogin: u.last_sign_in_at! };
  return { state: "password", since };
}
