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
}));

import { GET, PUT, POST } from "@/app/api/admin/email-template/route";
import { POST as enrollmentsPost } from "@/app/api/admin/enrollments/route";

const db = fakeDb();
const A = makeUser(1, "student", false, "Amina");
const T = makeUser(10, "teacher", false, "M. Uzun");
const M = makeUser(20, "teacher", true, "Mme Tahar");
const NEW = uuid(300);

beforeEach(() => {
  db.reset();
  mail.configured = false; mail.ok = true; mail.sent = [];
  db.seed("users", [A, T, M].map((u) => profileRow(u)));
  db.seed("email_templates", []);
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

describe("« Inscrit » avec l'envoi par le site", () => {
  it("l'e-mail part par le site avec les textes enregistrés et le lien personnel ; Supabase n'envoie rien", async () => {
    mail.configured = true;
    await put({ texts: { ...D, subject: "Coucou {prénom}" } });
    const res = await enroll();
    expect(res.status).toBe(200);
    expect((await json(res)).account).toEqual({ kind: "invited", email: "lea@example.be" });
    expect(db.invitations).toHaveLength(0);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: "lea@example.be", subject: "Coucou Adam" });
    expect(mail.sent[0].html).toContain("type=invite");
  });

  it("e-mail non parti : inscription faite quand même, le lien revient à l'admin", async () => {
    mail.configured = true; mail.ok = false;
    const res = await enroll();
    expect(res.status).toBe(200);
    const account = (await json(res)).account as { kind: string; inviteLink: string };
    expect(account.kind).toBe("link");
    expect(account.inviteLink).toContain("type=invite");
    expect(db.rows("enrollment_requests")[0].status).toBe("enrolled");
  });

  it("échec en cours de route : aucun e-mail n'est parti vers un compte défait", async () => {
    mail.configured = true;
    db.failNext("enrollment_requests", "update");
    expect((await enroll()).status).toBe(500);
    expect(mail.sent).toHaveLength(0);
    expect(db.authUsers.size).toBe(0);
  });

  it("envoi non configuré : Supabase envoie son modèle, comme avant", async () => {
    const res = await enroll();
    expect(res.status).toBe(200);
    expect(db.invitations).toHaveLength(1);
    expect(mail.sent).toHaveLength(0);
  });
});

describe("« Renvoyer l'e-mail » d'un enfant inscrit", () => {
  const SIB = uuid(310);
  const resendReq = async (id: string, as: typeof A = M) => enrollmentsPost(await request("POST", "/api/admin/enrollments", { as, body: { id, action: "resend" } }));

  it("non admin : 403, aucun e-mail", async () => {
    mail.configured = true;
    await enroll();
    mail.sent = [];
    for (const who of [A, T]) expect((await resendReq(NEW, who)).status).toBe(403);
    expect(mail.sent).toHaveLength(0);
  });

  it("l'e-mail d'accueil repart à l'adresse du compte, avec un nouveau lien ; rien ne change en base", async () => {
    mail.configured = true;
    await enroll();
    mail.sent = [];
    const before = db.snapshot();
    const res = await resendReq(NEW);
    expect(res.status).toBe(200);
    expect((await json(res)).account).toEqual({ kind: "invited", email: "lea@example.be" });
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe("lea@example.be");
    expect(mail.sent[0].html).toContain("type=recovery");
    expect(mail.sent[0].html).toContain("Adam");
    expect(db.snapshot()).toBe(before);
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
