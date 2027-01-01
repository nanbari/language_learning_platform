import { supabaseAdmin } from "@/server/supabase";
import { accountStatus, type AccountStatus, type AuthUserInfo } from "@/lib/accountStatus";

/** Pages de la liste des comptes Supabase Auth (l'association en compte quelques centaines au plus). */
const PER_PAGE = 1000;
const MAX_PAGES = 20;

/**
 * État des comptes (voir lib/accountStatus) pour ces identifiants Supabase
 * Auth. Lit la liste des comptes (API admin) ; en cas d'échec, carte vide :
 * l'état n'est simplement pas affiché.
 */
export async function loadAccountStatuses(ids: string[]): Promise<Map<string, AccountStatus>> {
  const wanted = new Set(ids);
  const out = new Map<string, AccountStatus>();
  if (!wanted.size) return out;
  try {
    const admin = supabaseAdmin().auth.admin;
    for (let page = 1; page <= MAX_PAGES && out.size < wanted.size; page++) {
      const { data, error } = await admin.listUsers({ page, perPage: PER_PAGE });
      if (error) { console.error("[accounts] liste des comptes illisible :", error.message); break; }
      const users = (data?.users ?? []) as (AuthUserInfo & { id: string })[];
      for (const u of users) if (wanted.has(u.id)) out.set(u.id, accountStatus(u));
      if (users.length < PER_PAGE) break;
    }
  } catch (e) {
    console.error("[accounts] liste des comptes indisponible :", e instanceof Error ? e.message : e);
  }
  return out;
}
