import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { fakeDb, fakeSupabaseModule } from "@/test/fakeSupabase";
import { request, makeUser, profileRow, uuid, json } from "@/test/http";
import { DEFAULT_INVITATION_TEXTS as D } from "@/lib/invitationEmail";

vi.mock("@/server/supabase", () => fakeSupabaseModule());

/** Envoi d'e-mails simulé : configuré ou non, réussi ou non, et ce qui est parti. */
const mail = vi.hoisted(() => ({ configured: false, ok: true, sent: [] as { to: string; subject: string; html: string; text: string }[] }));
vi.mock("@/server/email", () => ({
  emailConfigured: () => mail.configured,
  sendEmail: async (m: { to: string; subject: string; html: string; text: string }) => { if (!mail.configured || !mail.ok) return false; mail.sent.push(m); return true; },
  sendEmails: async (ms: { to: string; subject: string; html: string; text: string }[]) => ms.map((m) => { if (!mail.configured || !mail.ok) return false; mail.sent.push(m); return true; }),
}));

import { GET, PUT, POST } from "@/app/api/admin/email-template/route";
import { GET as enrollmentsGet, POST as enrollmentsPost } from "@/app/api/admin/enrollments/route";
import { POST as messagesPost } from "@/app/api/admin/messages/route";

const db = fakeDb();
const A = makeUser(1, "student", false, "Amina");
const T = makeUser(10, "teacher", false, "M. Uzun");
const M = makeUser(20, "teacher", true, "Mme Tahar");
const NEW = uuid(300);
const CLS = uuid(400);
const BARE = uuid(401);

beforeEach(() => {
  db.reset();
  mail.configured = false; mail.ok = true; mail.sent = [];
  db.seed("users", [A, T, M].map((u) => profileRow(u)));
  db.seed("email_templates", []);
  db.seed("class_members", []);
  db.seed("welcome_emails", []);
  db.seed("classes", [{
    id: CLS, teacher_id: M.id, name: "Les débutants", schedule_day: 3, schedule_start: "14:00", schedule_minutes: 60, start_date: "2027-01-06",
    created_at: "2026-01-01T00:00:00Z",
  }, {
    id: BARE, teacher_id: M.id, name: "Sans horaire", schedule_day: null, schedule_start: null, schedule_minutes: null, start_date: null,
    created_at: "2026-01-01T00:00:00Z",
  }]);
  db.seed("enrollment_requests", [{
    id: NEW, parent_name: "Léa Martin", email: "lea@example.be", phone: "+32 470 12 34 56", child_name: "Adam", child_age: 7,
    status: "new", created_at: "2026-01-01T00:00:00Z", handled_at: null, handled_by: null, ended_at: null, student_id: null,
  }]);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const get = async (as?: typeof A) => GET(await request("GET", "/api/admin/email-template", { as }));
const put = async (body: unknown, as: typeof A = M) => PUT(await request("PUT", "/api/admin/email-template", { as, body }));
const trial = async (body: unknown, as: typeof A = M) => POST(await request("POST", "/api/admin/email-template", { as, body }));
const enroll = async () => enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: NEW, action: "enroll" } }));

describe("/api/admin/email-template — administrateurs seulement", () => {
  it("anonyme 401, élève et enseignant non admin 403 ; rien n'est enregistré ni envoyé", async () => {
    mail.configured = true;
    expect((await get()).status).toBe(401);
    for (const who of [A, T]) {
      expect((await get(who)).status).toBe(403);
      expect((await put({ texts: { ...D, heading: "Piraté" } }, who)).status).toBe(403);
      expect((await trial({ texts: D }, who)).status).toBe(403);
    }
    expect(db.rows("email_templates")).toHaveLength(0);
    expect(mail.sent).toHaveLength(0);
  });

  it("admin : textes d'origine, puis enregistrement signé, relu ensuite", async () => {
    let body = await json(await get(M)) as unknown as { texts: typeof D; isDefault: boolean; sending: boolean };
    expect(body).toMatchObject({ texts: D, isDefault: true, sending: false });

    const res = await put({ texts: { ...D, heading: "Bienvenue {prénom} !" } });
    expect(res.status).toBe(200);
    expect(db.rows("email_templates")).toHaveLength(1);
    expect(db.rows("email_templates")[0]).toMatchObject({ key: "student_invitation", updated_by: M.id });

    body = await json(await get(M)) as unknown as typeof body;
    expect(body.texts.heading).toBe("Bienvenue {prénom} !");
    expect(body.isDefault).toBe(false);

    // Une seconde modification remplace la première.
    expect((await put({ texts: { ...D, heading: "Encore" } })).status).toBe(200);
    expect(db.rows("email_templates")).toHaveLength(1);
  });

  it("textes invalides : 400 et rien n'est enregistré", async () => {
    for (const texts of [undefined, { ...D, subject: "" }, { ...D, intro: "x".repeat(5000) }]) {
      expect((await put({ texts })).status).toBe(400);
    }
    expect(db.rows("email_templates")).toHaveLength(0);
  });

  it("essai : seulement si l'envoi est configuré, et toujours à l'adresse de l'admin lui-même", async () => {
    expect((await trial({ texts: D })).status).toBe(409);
    mail.configured = true;
    const res = await trial({ texts: D, to: "victime@example.be" });
    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe(M.email);
    expect(mail.sent[0].subject).toMatch(/^\[Essai\]/);
    mail.ok = false;
    expect((await trial({ texts: D })).status).toBe(502);
  });
});

describe("« Inscrit » n'envoie aucun e-mail", () => {
  it("même quand l'envoi par le site est configuré : compte créé, rien n'est envoyé", async () => {
    mail.configured = true;
    const res = await enroll();
    expect(res.status).toBe(200);
    expect((await json(res)).account).toEqual({ kind: "created", email: "lea@example.be" });
    expect(mail.sent).toHaveLength(0);
    expect(db.invitations).toHaveLength(0);
  });
});

describe("« Envoyer l'e-mail d'accueil » à un enfant inscrit", () => {
  const SIB = uuid(310);
  const resendReq = async (id: string, as: typeof A = M) => enrollmentsPost(await request("POST", "/api/admin/enrollments", { as, body: { id, action: "resend" } }));

  it("non admin : 403, aucun e-mail", async () => {
    mail.configured = true;
    await enroll();
    mail.sent = [];
    for (const who of [A, T]) expect((await resendReq(NEW, who)).status).toBe(403);
    expect(mail.sent).toHaveLength(0);
  });

  it("l'e-mail d'accueil part à l'adresse du compte, avec le lien ; seule la date d'envoi est notée", async () => {
    mail.configured = true;
    await enroll();
    const before = db.rows("users").length;
    const res = await resendReq(NEW);
    expect(res.status).toBe(200);
    const body = await json(res) as unknown as { account: unknown; request: { welcome_sent_at: string } };
    expect(body.account).toEqual({ kind: "invited", email: "lea@example.be" });
    expect(body.request.welcome_sent_at).toBeTruthy();
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("lea@example.be");
    expect(mail.sent[0].html).toContain("type=recovery");
    expect(mail.sent[0].html).toContain("Adam");
    expect(db.rows("users")).toHaveLength(before);
    expect(db.rows("welcome_emails")).toEqual([expect.objectContaining({ request_id: NEW })]);

    // La liste des inscrits l'indique.
    const list = await json(await enrollmentsGet(await request("GET", "/api/admin/enrollments", { as: M }))) as unknown as { enrolled: { id: string; welcome_sent_at: string | null }[] };
    expect(list.enrolled.find((r) => r.id === NEW)!.welcome_sent_at).toBeTruthy();
  });

  it("la liste des inscrits dit si le mot de passe est choisi et quand l'élève s'est connecté", async () => {
    await enroll();
    type List = { enrolled: { id: string; account?: { state: string; lastLogin?: string } }[] };
    const list = async () => (await json(await enrollmentsGet(await request("GET", "/api/admin/enrollments", { as: M }))) as unknown as List).enrolled.find((r) => r.id === NEW)!;
    expect((await list()).account).toEqual({ state: "waiting" });

    const id = db.authUsers.get("lea@example.be")!;
    db.invited.delete("lea@example.be");
    db.authInfo.set(id, { app_metadata: { password_set_at: "2027-01-02T10:00:00Z" }, last_sign_in_at: "2027-01-04T18:00:00Z" });
    expect((await list()).account).toEqual({ state: "active", lastLogin: "2027-01-04T18:00:00Z" });
  });

  it("jamais envoyé : la liste des inscrits le dit", async () => {
    await enroll();
    const list = await json(await enrollmentsGet(await request("GET", "/api/admin/enrollments", { as: M }))) as unknown as { enrolled: { id: string; welcome_sent_at: string | null }[] };
    expect(list.enrolled.find((r) => r.id === NEW)!.welcome_sent_at).toBeNull();
  });

  it("frère ou sœur rattaché : l'e-mail part à l'adresse du compte famille, au prénom de l'enfant", async () => {
    mail.configured = true;
    await enroll();
    db.seed("enrollment_requests", [{
      id: SIB, parent_name: "Léa Martin", email: "lea@example.be", phone: "+32 470 12 34 56", child_name: "Sara", child_age: 9,
      status: "new", created_at: "2026-01-02T00:00:00Z", handled_at: null, handled_by: null, ended_at: null, student_id: null,
    }]);
    expect((await enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: SIB, action: "enroll" } }))).status).toBe(200);
    mail.sent = [];
    const res = await resendReq(SIB);
    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("lea@example.be");
    expect(mail.sent[0].html).toContain("Sara");
  });

  it("envoi non configuré ou échoué : le lien revient à l'admin", async () => {
    await enroll();
    let account = (await json(await resendReq(NEW))).account as { kind: string; inviteLink: string };
    expect(account.kind).toBe("link");
    expect(account.inviteLink).toContain("type=recovery");
    mail.configured = true; mail.ok = false;
    account = (await json(await resendReq(NEW))).account as typeof account;
    expect(account.kind).toBe("link");
  });

  it("demande pas encore inscrite, inscription terminée ou inconnue : 404, aucun e-mail", async () => {
    mail.configured = true;
    expect((await resendReq(NEW)).status).toBe(404);
    await enroll();
    db.tables.set("enrollment_requests", db.rows("enrollment_requests").map((r) => ({ ...r, ended_at: "2026-06-01T00:00:00Z" })));
    mail.sent = [];
    expect((await resendReq(NEW)).status).toBe(404);
    expect((await resendReq(uuid(999))).status).toBe(404);
    expect(mail.sent).toHaveLength(0);
  });
});

describe("« Inscrit » avec un groupe", () => {
  const enrollIn = async (classId: string) => enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: NEW, action: "enroll", classId } }));
  const welcome = async () => enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: NEW, action: "resend" } }));

  it("l'élève est ajouté au groupe, sans e-mail ; l'e-mail d'accueil ne parle pas du groupe", async () => {
    mail.configured = true;
    expect((await enrollIn(CLS)).status).toBe(200);
    const student = db.rows("enrollment_requests")[0].student_id;
    expect(db.rows("class_members")).toEqual([expect.objectContaining({ class_id: CLS, student_id: student })]);
    expect(mail.sent).toHaveLength(0);
    expect((await welcome()).status).toBe(200);
    expect(mail.sent[0].html).not.toContain("Les débutants");
  });

  it("sans groupe : l'e-mail d'accueil n'a pas de paragraphe sur le groupe", async () => {
    mail.configured = true;
    await enroll();
    await welcome();
    expect(mail.sent[0].html).not.toContain("fait partie du groupe");
    expect(mail.sent[0].html).not.toContain("{groupe}");
  });

  it("groupe inconnu : 404 et rien n'est créé", async () => {
    const before = db.snapshot();
    expect((await enrollIn(uuid(499))).status).toBe(404);
    expect(db.snapshot()).toBe(before);
  });
});

describe("/api/admin/messages — e-mail à un groupe ou à un élève", () => {
  const SIB = uuid(310);
  const send = async (body: unknown, as: typeof A = M) => messagesPost(await request("POST", "/api/admin/messages", { as, body }));
  const msg = { subject: "Groupe {groupe}", body: "Bonjour,\n\n{prénom} commence le samedi 9 janvier à 10 h." };

  /** Inscrit Adam (et Sara, même adresse) dans le groupe CLS. */
  const enrollSiblings = async () => {
    await enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: NEW, action: "enroll", classId: CLS } }));
    db.seed("enrollment_requests", [{
      id: SIB, parent_name: "Léa Martin", email: "lea@example.be", phone: "+32 470 12 34 56", child_name: "Sara", child_age: 9,
      status: "new", created_at: "2026-01-02T00:00:00Z", handled_at: null, handled_by: null, ended_at: null, student_id: null,
    }]);
    await enrollmentsPost(await request("POST", "/api/admin/enrollments", { as: M, body: { id: SIB, action: "enroll", classId: CLS } }));
    mail.sent = [];
  };

  it("non admin : 403, aucun e-mail", async () => {
    mail.configured = true;
    await enrollSiblings();
    for (const who of [A, T]) expect((await send({ target: { kind: "class", id: CLS }, ...msg }, who)).status).toBe(403);
    expect(mail.sent).toHaveLength(0);
  });

  it("groupe : frères et sœurs à la même adresse reçoivent un seul e-mail, à leurs deux prénoms", async () => {
    mail.configured = true;
    await enrollSiblings();
    const res = await send({ target: { kind: "class", id: CLS }, ...msg });
    expect(res.status).toBe(200);
    expect(await json(res)).toMatchObject({ sent: 1, failed: [], skipped: [] });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: "lea@example.be", subject: "Groupe Les débutants" });
    expect(mail.sent[0].text).toContain("Adam et Sara commence le samedi 9 janvier à 10 h.");
  });

  it("aperçu : destinataires et groupe, sans rien envoyer", async () => {
    mail.configured = true;
    await enrollSiblings();
    const body = await json(await send({ target: { kind: "class", id: CLS }, ...msg, preview: true }));
    expect(body).toMatchObject({ recipients: [{ email: "lea@example.be", names: ["Adam", "Sara"] }], missing: [], sending: true });
    expect(mail.sent).toHaveLength(0);
  });

  it("un seul élève : son groupe est repris", async () => {
    mail.configured = true;
    await enrollSiblings();
    const sara = db.rows("users").find((u) => u.name === "Sara")!.id as string;
    const res = await send({ target: { kind: "student", id: sara }, ...msg });
    expect(res.status).toBe(200);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("lea@example.be");
    expect(mail.sent[0].text).toContain("Sara commence le samedi 9 janvier");
    expect(mail.sent[0].subject).toBe("Groupe Les débutants");
  });

  it("élève sans groupe et message avec {groupe} : 400, aucun e-mail", async () => {
    mail.configured = true;
    await enroll();
    const adam = db.rows("enrollment_requests")[0].student_id as string;
    const res = await send({ target: { kind: "student", id: adam }, ...msg });
    expect(res.status).toBe(400);
    expect((await json(res)).missing).toEqual(["groupe"]);
    expect(mail.sent).toHaveLength(0);
    // Sans {groupe}, le même message part.
    expect((await send({ target: { kind: "student", id: adam }, subject: "Bonjour", body: "Bonjour {prénom}" })).status).toBe(200);
  });

  it("envoi non configuré : 409 ; groupe inconnu : 404", async () => {
    expect((await send({ target: { kind: "class", id: CLS }, ...msg })).status).toBe(409);
    mail.configured = true;
    expect((await send({ target: { kind: "class", id: uuid(499) }, ...msg })).status).toBe(404);
    expect((await send({ target: { kind: "nope", id: CLS }, ...msg })).status).toBe(400);
  });
});
