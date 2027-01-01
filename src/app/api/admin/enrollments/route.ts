import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/server/supabase";
import { parseEnrollmentAction, type EnrollmentAccount, type EnrollmentRow } from "@/lib/enrollment";
import { RESET_PAGE_PATH } from "@/lib/passwordReset";
import { familyAliasEmail, isFamilyAlias } from "@/lib/family";
import { requireAdmin } from "@/server/session";
import { serverError, warnOnce } from "@/server/errors";
import { emailConfigured, sendEmail } from "@/server/email";
import { loadInvitationTexts } from "@/server/emailTemplates";
import { renderInvitationEmail } from "@/lib/invitationEmail";
import { loadClassForEmail, type ClassForEmail } from "@/server/emailRecipients";
import { loadAccountStatuses } from "@/server/accountStatus";
import { MAX_MEMBERS } from "@/lib/classes";

const COLUMNS = "id, parent_name, email, phone, child_name, child_age, level, letters, known_letters, letter_forms, known_letter_forms, vocabulary, vocabulary_domains, vocabulary_other, status, created_at, handled_at, ended_at, student_id";

/** Demandes inscrites / sans suite renvoyées (les plus récentes) : l'historique reste consultable sans alourdir la page. */
const HISTORY_LIMIT = 300;

const EXISTS_RE = /already been registered|already exists|already registered/i;
const NOT_PENDING = "Demande introuvable ou déjà traitée";

/**
 * GET /api/admin/enrollments
 * Demandes d'inscription à traiter (les plus anciennes d'abord), enfants
 * inscrits et demandes classées sans suite (les plus récentes d'abord,
 * HISTORY_LIMIT au plus chacune). Réservé aux administrateurs.
 * Réponse : { pending: EnrollmentRow[], enrolled: EnrollmentRow[], closed: EnrollmentRow[] }
 */
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const db = supabaseAdmin();
  const [pending, enrolled, closed] = await Promise.all([
    db.from("enrollment_requests").select(COLUMNS).eq("status", "new").order("created_at", { ascending: true }),
    db.from("enrollment_requests").select(COLUMNS).eq("status", "enrolled").order("handled_at", { ascending: false }).limit(HISTORY_LIMIT),
    db.from("enrollment_requests").select(COLUMNS).eq("status", "closed").order("handled_at", { ascending: false }).limit(HISTORY_LIMIT),
  ]);
  for (const r of [pending, enrolled, closed]) {
    if (r.error) return serverError("/api/admin/enrollments error", r.error);
  }

  return NextResponse.json({
    pending: (pending.data ?? []) as EnrollmentRow[],
    enrolled: await withAccounts(await withWelcome((enrolled.data ?? []) as EnrollmentRow[])),
    closed: (closed.data ?? []) as EnrollmentRow[],
  });
}

/**
 * Ajoute aux inscrits l'état de leur compte (mot de passe choisi, dernière
 * connexion), lu dans Supabase Auth. Frère ou sœur rattaché : état du compte
 * famille, dont il partage l'adresse et le mot de passe.
 */
async function withAccounts(rows: EnrollmentRow[]): Promise<EnrollmentRow[]> {
  const studentIds = rows.map((r) => r.student_id).filter((id): id is string => !!id);
  if (!studentIds.length) return rows;
  const { data, error } = await supabaseAdmin().from("users").select("id, family_account_id").in("id", studentIds);
  if (error) { console.error("[enrollments] comptes élèves illisibles :", error.message); return rows; }
  const holderOf = new Map(((data ?? []) as { id: string; family_account_id?: string | null }[]).map((u) => [u.id, u.family_account_id ?? u.id]));
  const statuses = await loadAccountStatuses([...new Set(holderOf.values())]);
  return rows.map((r) => {
    const status = r.student_id ? statuses.get(holderOf.get(r.student_id) ?? "") : undefined;
    return status ? { ...r, account: status } : r;
  });
}

/** Ajoute aux inscrits la date du dernier e-mail d'accueil (table welcome_emails) ; sans la table, rien n'est ajouté. */
async function withWelcome(rows: EnrollmentRow[]): Promise<EnrollmentRow[]> {
  if (!rows.length) return rows;
  const { data, error } = await supabaseAdmin().from("welcome_emails").select("request_id, sent_at").in("request_id", rows.map((r) => r.id));
  if (error) {
    warnOnce(`[enrollments] suivi de l'e-mail d'accueil indisponible (migration 2027-01-01_welcome_emails ?) : ${error.message ?? error}`);
    return rows;
  }
  const sent = new Map(((data ?? []) as { request_id: string; sent_at: string }[]).map((w) => [w.request_id, w.sent_at]));
  return rows.map((r) => ({ ...r, welcome_sent_at: sent.get(r.id) ?? null }));
}

/**
 * POST /api/admin/enrollments  { id, action, accountEmail? }
 * Décision de l'admin sur une demande (voir EnrollmentAction) :
 *  - "enroll" : l'enfant est inscrit, la demande (coordonnées du parent) est conservée,
 *               et son compte élève est créé (voir enroll ci-dessous) ;
 *  - "close"  : famille recontactée, pas d'inscription ; effacée 6 mois plus tard ;
 *  - "end"    : l'enfant inscrit arrête les cours ; effacée un an plus tard.
 *  - "resend" : renvoie l'e-mail d'accueil d'un enfant inscrit (voir resend ci-dessous).
 * Les effacements sont faits par la tâche planifiée de la base
 * (migration 2026-11-07_enrollment_requests_retention). Réservé aux administrateurs.
 *
 * Réponses :
 *  200 { request }            demande mise à jour ("close", "end")
 *  200 { request, account }   "enroll" : compte élève créé (voir EnrollmentAccount)
 *  400                        corps invalide
 *  404                        demande introuvable, ou pas dans l'état attendu par l'action
 *  409                        "enroll" : un compte existe déjà avec cette adresse ; rien n'est changé
 */
export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => null);
  const parsed = parseEnrollmentAction(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const now = new Date().toISOString();

  if (parsed.action === "enroll") return enroll(req, parsed.id, parsed.accountEmail, parsed.classId, auth.user.id, now);
  if (parsed.action === "resend") return resend(req, parsed.id);

  let query = supabaseAdmin().from("enrollment_requests")
    .update(parsed.action === "end"
      ? { ended_at: now }
      : { status: "closed", handled_at: now, handled_by: auth.user.id })
    .eq("id", parsed.id);
  query = parsed.action === "end" ? query.eq("status", "enrolled").is("ended_at", null) : query.eq("status", "new");

  const { data, error } = await query.select(COLUMNS).maybeSingle();
  if (error) return serverError("/api/admin/enrollments error", error);
  if (!data) {
    return NextResponse.json({
      error: parsed.action === "end" ? "Inscription introuvable ou déjà terminée" : "Demande introuvable ou déjà traitée",
    }, { status: 404 });
  }

  return NextResponse.json({ request: data as EnrollmentRow });
}

/**
 * « Inscrit » : crée le compte élève de l'enfant, puis marque la demande.
 *
 * Le compte (Supabase Auth + profil `users`, rôle élève fixé ici, jamais lu
 * dans la requête) est créé sans mot de passe, au prénom de l'enfant et à
 * l'adresse de la demande — ou à `accountEmail` si l'admin en indique une
 * autre. AUCUN e-mail ne part ici : l'admin envoie l'e-mail d'accueil quand
 * il le décide, depuis « Élèves inscrits » (action "resend" ci-dessous).
 *
 * Fratrie : si l'adresse de la demande porte déjà le compte élève d'un frère
 * ou d'une sœur, l'enfant est rattaché à ce compte famille (enrollInFamily).
 *
 * Groupe (`classId`, facultatif) : l'élève y est ajouté avec son compte.
 *
 * Une demande n'est « inscrite » que si le compte existe : adresse prise par
 * un autre compte (enseignant, adresse saisie déjà utilisée) → 409 et rien ne
 * change ; échec en cours de route → le compte créé à l'instant est défait et
 * la demande reste à traiter.
 */
async function enroll(req: NextRequest, id: string, accountEmail: string | undefined, classId: string | undefined, adminId: string, now: string) {
  const db = supabaseAdmin();

  // Groupe choisi : vérifié avant de créer quoi que ce soit.
  let cls: ClassForEmail | null = null;
  if (classId) {
    const loaded = await loadClassForEmail(classId);
    if (loaded.error) return serverError("/api/admin/enrollments classError", loaded.error);
    if (!loaded.cls) return NextResponse.json({ error: "Groupe introuvable" }, { status: 404 });
    if (loaded.cls.memberCount >= MAX_MEMBERS) return NextResponse.json({ error: `Le groupe « ${loaded.cls.name} » est complet (${MAX_MEMBERS} élèves).` }, { status: 400 });
    cls = loaded.cls;
  }

  const { data: pending, error: loadError } = await db.from("enrollment_requests")
    .select("id, email, child_name, status").eq("id", id).maybeSingle();
  if (loadError) return serverError("/api/admin/enrollments loadError", loadError);
  if (!pending || pending.status !== "new") return NextResponse.json({ error: NOT_PENDING }, { status: 404 });

  const email: string = accountEmail ?? pending.email;
  const name: string = pending.child_name;
  const taken = () => NextResponse.json({
    error: `Un compte existe déjà avec l'adresse ${email}. Indiquez une autre adresse e-mail pour le compte de ${name}.`,
    code: "email_taken",
  }, { status: 409 });

  const { data: existing, error: lookupError } = await db.from("users").select("id, role, is_admin").eq("email", email).maybeSingle();
  if (lookupError) return serverError("/api/admin/enrollments lookupError", lookupError);
  if (existing) {
    // L'adresse du parent porte déjà le compte élève d'un frère ou d'une sœur :
    // l'enfant rejoint ce compte famille. Seulement pour l'adresse de la demande
    // elle-même (pas une adresse saisie par l'admin), et jamais sur le compte
    // d'un enseignant ou d'un admin : là, il faut une autre adresse.
    if (!accountEmail && existing.role === "student" && existing.is_admin !== true) {
      return enrollInFamily(id, name, email, existing.id, cls, adminId, now);
    }
    return taken();
  }

  // Adresse publique du site si configurée (derrière un proxy, l'origine de
  // la requête peut être interne), sinon celle de la requête.
  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || req.nextUrl.origin;
  const redirectTo = `${origin}${RESET_PAGE_PATH}`;
  const data = { name, role: "student" };

  // Compte Auth créé sans e-mail (le lien produit ici n'est pas envoyé ; l'e-mail
  // d'accueil en créera un nouveau quand l'admin l'enverra).
  let createdHere = true;
  let link = await db.auth.admin.generateLink({ type: "invite", email, options: { data, redirectTo } });
  if (link.error && EXISTS_RE.test(link.error.message)) {
    // Compte Auth déjà là sans profil (invitation interrompue, frère ou sœur inscrit au même instant).
    createdHere = false;
    link = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo } });
  }
  if (link.error || !link.data.user) return serverError("/api/admin/enrollments linkError", link.error ?? "compte non créé");
  // Compte déjà activé par quelqu'un (mot de passe choisi) : l'adresse est prise,
  // on ne s'en empare pas. Seul un compte jamais activé (invitation en attente) est repris.
  if (!createdHere && (link.data.user as { email_confirmed_at?: string | null }).email_confirmed_at) return taken();
  const userId = link.data.user.id;

  // Défait ce qui vient d'être créé, pour que l'admin puisse réessayer.
  const undo = async (profile: boolean) => {
    if (profile) await db.from("users").delete().eq("id", userId);
    if (createdHere) await db.auth.admin.deleteUser(userId).catch(() => {});
  };

  const { error: profileError } = await db.from("users").insert({ id: userId, email, name, role: "student" });
  if (profileError) {
    // Le profil de ce compte existe déjà : Supabase a renvoyé l'invitation d'un
    // compte pas encore activé au lieu d'en créer un — celui d'un frère ou d'une
    // sœur inscrit au même instant (deux clics rapprochés). Ce compte n'est pas
    // le nôtre : surtout ne pas le défaire ; l'enfant le rejoint comme compte famille.
    if (profileError.code === "23505") {
      const { data: owner, error: ownerError } = await db.from("users").select("id, role, is_admin").eq("id", userId).maybeSingle();
      if (ownerError) return serverError("/api/admin/enrollments ownerError", ownerError);
      if (owner && !accountEmail && owner.role === "student" && owner.is_admin !== true) {
        return enrollInFamily(id, name, email, owner.id, cls, adminId, now);
      }
      return taken();
    }
    await undo(false);
    return serverError("/api/admin/enrollments profileError", profileError);
  }

  if (cls) {
    const { error: memberError } = await db.from("class_members").insert({ class_id: cls.id, student_id: userId });
    if (memberError) {
      await undo(true);
      return serverError("/api/admin/enrollments memberError", memberError);
    }
  }

  // La demande n'est marquée que si elle est toujours à traiter (décision concurrente d'un autre admin).
  const { data: updated, error: updateError } = await db.from("enrollment_requests")
    .update({ status: "enrolled", handled_at: now, handled_by: adminId, student_id: userId })
    .eq("id", id).eq("status", "new")
    .select(COLUMNS).maybeSingle();
  if (updateError || !updated) {
    await undo(true);
    if (updateError) return serverError("/api/admin/enrollments updateError", updateError);
    return NextResponse.json({ error: NOT_PENDING }, { status: 404 });
  }

  const account: EnrollmentAccount = { kind: "created", email };
  return NextResponse.json({ request: updated as EnrollmentRow, account });
}

/**
 * « Envoyer l'e-mail d'accueil » : pour un enfant inscrit (inscription en cours), un
 * nouveau lien pour choisir le mot de passe, envoyé à l'adresse du compte —
 * celle du compte famille pour un frère ou une sœur rattaché. Lien de
 * récupération : il sert aussi bien à une famille qui n'a jamais ouvert le
 * premier e-mail qu'à une famille qui a oublié son mot de passe. Seule la date
 * d'envoi est notée (welcome_emails). Sans envoi par le site (ou s'il échoue),
 * le lien est rendu à l'admin.
 *  200 { request, account }   account.kind : "invited" (e-mail parti) ou "link"
 *  404 inscription introuvable, terminée, ou compte élève absent
 *  409 profil sans adresse où écrire
 */
async function resend(req: NextRequest, id: string) {
  const db = supabaseAdmin();
  const NOT_ENROLLED = "Inscription introuvable ou terminée";

  const { data: request, error: loadError } = await db.from("enrollment_requests")
    .select(COLUMNS).eq("id", id).maybeSingle();
  if (loadError) return serverError("/api/admin/enrollments resend load", loadError);
  const r = request as EnrollmentRow | null;
  if (!r || r.status !== "enrolled" || r.ended_at || !r.student_id) return NextResponse.json({ error: NOT_ENROLLED }, { status: 404 });

  const { data: student, error: studentError } = await db.from("users")
    .select("id, email, family_account_id").eq("id", r.student_id).maybeSingle();
  if (studentError) return serverError("/api/admin/enrollments resend student", studentError);
  if (!student) return NextResponse.json({ error: "Le compte élève de cette inscription n'existe plus." }, { status: 404 });

  // Frère ou sœur rattaché : on écrit au compte famille, qui porte l'adresse et le mot de passe.
  let email: string = student.email;
  if (student.family_account_id) {
    const { data: holder, error: holderError } = await db.from("users")
      .select("email").eq("id", student.family_account_id).maybeSingle();
    if (holderError) return serverError("/api/admin/enrollments resend holder", holderError);
    if (!holder) return NextResponse.json({ error: "Le compte famille de cet élève n'existe plus." }, { status: 404 });
    email = holder.email;
  }
  if (isFamilyAlias(email)) {
    return NextResponse.json({ error: "Ce profil n'est rattaché à aucune adresse e-mail : rattachez-le d'abord au compte de sa famille." }, { status: 409 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || req.nextUrl.origin;
  const link = await db.auth.admin.generateLink({ type: "recovery", email, options: { redirectTo: `${origin}${RESET_PAGE_PATH}` } });
  const inviteLink = link.data?.properties?.action_link;
  if (link.error || !inviteLink) return serverError("/api/admin/enrollments resend link", link.error ?? "lien absent");

  if (emailConfigured()) {
    const { texts, error: textsError } = await loadInvitationTexts();
    if (textsError) console.error("[enrollments] textes de l'e-mail illisibles, textes d'origine utilisés :", textsError);
    const mail = renderInvitationEmail(texts, { name: r.child_name, email, link: inviteLink, siteUrl: origin });
    if (await sendEmail({ to: email, ...mail })) {
      const sentAt = new Date().toISOString();
      const { error: trackError } = await db.from("welcome_emails").upsert({ request_id: r.id, sent_at: sentAt }, { onConflict: "request_id" });
      if (trackError) warnOnce(`[enrollments] envoi de l'e-mail d'accueil non noté : ${trackError.message ?? trackError}`);
      return NextResponse.json({ request: { ...r, welcome_sent_at: trackError ? r.welcome_sent_at : sentAt }, account: { kind: "invited", email } satisfies EnrollmentAccount });
    }
  }
  return NextResponse.json({ request: r, account: { kind: "link", email, inviteLink } satisfies EnrollmentAccount });
}

/**
 * « Inscrit » pour un frère ou une sœur : profil élève rattaché au compte
 * famille `familyAccountId` (voir lib/family). Le profil a son propre compte
 * Auth, sans mot de passe et à une adresse technique : on y entre avec
 * l'adresse et le mot de passe du parent, en choisissant le prénom. Aucun
 * e-mail n'est envoyé (la famille a déjà reçu celui du premier enfant).
 */
async function enrollInFamily(id: string, name: string, familyEmail: string, familyAccountId: string, cls: ClassForEmail | null, adminId: string, now: string) {
  const db = supabaseAdmin();
  const email = familyAliasEmail(crypto.randomUUID());

  const { data: created, error: createError } = await db.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { name, role: "student" },
  });
  if (createError || !created.user) return serverError("/api/admin/enrollments createError", createError ?? "compte non créé");
  const userId = created.user.id;

  const undo = async (profile: boolean) => {
    if (profile) await db.from("users").delete().eq("id", userId);
    await db.auth.admin.deleteUser(userId).catch(() => {});
  };

  const { error: profileError } = await db.from("users")
    .insert({ id: userId, email, name, role: "student", family_account_id: familyAccountId });
  if (profileError) {
    await undo(false);
    return serverError("/api/admin/enrollments profileError", profileError);
  }

  if (cls) {
    const { error: memberError } = await db.from("class_members").insert({ class_id: cls.id, student_id: userId });
    if (memberError) {
      await undo(true);
      return serverError("/api/admin/enrollments memberError", memberError);
    }
  }

  const { data: updated, error: updateError } = await db.from("enrollment_requests")
    .update({ status: "enrolled", handled_at: now, handled_by: adminId, student_id: userId })
    .eq("id", id).eq("status", "new")
    .select(COLUMNS).maybeSingle();
  if (updateError || !updated) {
    await undo(true);
    if (updateError) return serverError("/api/admin/enrollments updateError", updateError);
    return NextResponse.json({ error: NOT_PENDING }, { status: 404 });
  }

  const account: EnrollmentAccount = { kind: "family", email: familyEmail };
  return NextResponse.json({ request: updated as EnrollmentRow, account });
}
