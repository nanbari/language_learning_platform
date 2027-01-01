import { supabaseAdmin } from "@/server/supabase";
import type { EmailGroup } from "@/lib/emailFormat";
import { isFamilyAlias } from "@/lib/family";

/**
 * Données des e-mails aux familles : le groupe d'un élève et l'adresse où
 * lui écrire. Lecture seule, client service-role.
 */

export interface ClassForEmail {
  id: string;
  name: string;
  memberCount: number;
  group: EmailGroup;
}

/** Une classe telle que les e-mails la nomment ; null si elle n'existe pas. `error` : lecture impossible. */
export async function loadClassForEmail(classId: string): Promise<{ cls: ClassForEmail | null; error?: unknown }> {
  const { data, error } = await supabaseAdmin().from("classes").select("id, name, class_members(student_id)").eq("id", classId).maybeSingle();
  if (error) return { cls: null, error };
  if (!data) return { cls: null };
  const c = data as unknown as { id: string; name: string; class_members?: { student_id: string }[] };
  return { cls: { id: c.id, name: c.name, memberCount: c.class_members?.length ?? 0, group: { name: c.name } } };
}

/** Groupe de l'élève pour les e-mails : sa première classe (par date d'entrée) ; null s'il n'en a pas. */
export async function studentGroup(studentId: string): Promise<{ group: EmailGroup | null; error?: unknown }> {
  const { data, error } = await supabaseAdmin().from("class_members")
    .select("class_id, created_at").eq("student_id", studentId).order("created_at", { ascending: true }).limit(1);
  if (error) return { group: null, error };
  const first = (data ?? [])[0] as { class_id: string } | undefined;
  if (!first) return { group: null };
  const { cls, error: clsError } = await loadClassForEmail(first.class_id);
  return { group: cls?.group ?? null, error: clsError };
}

export interface StudentAddress {
  id: string;
  name: string;
  /** Adresse où écrire : celle du compte, ou celle du compte famille pour un profil rattaché ; null s'il n'y en a aucune. */
  email: string | null;
}

/** Adresses des élèves demandés (ordre conservé, élèves inconnus ou non élèves ignorés). */
export async function studentAddresses(ids: string[]): Promise<{ students: StudentAddress[]; error?: unknown }> {
  if (!ids.length) return { students: [] };
  const db = supabaseAdmin();
  const { data, error } = await db.from("users").select("id, name, email, role, family_account_id").in("id", ids);
  if (error) return { students: [], error };
  const rows = (data ?? []) as { id: string; name: string; email: string; role: string; family_account_id?: string | null }[];
  const holderIds = [...new Set(rows.map((r) => r.family_account_id).filter((v): v is string => !!v))];
  const holders = new Map<string, string>();
  if (holderIds.length) {
    const { data: h, error: hError } = await db.from("users").select("id, email").in("id", holderIds);
    if (hError) return { students: [], error: hError };
    for (const r of (h ?? []) as { id: string; email: string }[]) holders.set(r.id, r.email);
  }
  const byId = new Map(rows.filter((r) => r.role === "student").map((r) => [r.id, r]));
  return {
    students: ids.flatMap((id) => {
      const r = byId.get(id);
      if (!r) return [];
      const email = r.family_account_id ? holders.get(r.family_account_id) ?? null : r.email;
      return [{ id: r.id, name: r.name, email: email && !isFamilyAlias(email) ? email : null }];
    }),
  };
}
