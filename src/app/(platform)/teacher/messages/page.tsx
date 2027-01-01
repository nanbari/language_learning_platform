"use client";
import { useEffect, useMemo, useState } from "react";
import { Send } from "lucide-react";
import TeacherShell from "@/components/teacher/TeacherShell";
import { useTeacherSession } from "@/components/teacher/useTeacherSession";
import { Button, ICON_STROKE, InlineNotice, SkeletonRows } from "@/components/platform/ui";
import { fetchTeacherClasses } from "@/lib/api/classes";
import { previewMessage, sendMessage, type MessagePreview, type MessageTarget } from "@/lib/api/messages";
import { formatSchedule, type TeacherClasses } from "@/lib/classes";
import {
  DEFAULT_MESSAGE, MESSAGE_LIMITS, VARIABLES, joinNames, missingVariables, parseMessageTexts, renderMessageEmail, type MessageTexts,
} from "@/lib/emailFormat";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

/**
 * Envoyer un e-mail (admins) : un message écrit librement, envoyé à toutes
 * les familles d'un groupe ou à un seul élève, personnalisé pour chacun
 * ({prénom}, {groupe}). Droits vérifiés par l'API.
 */
export default function MessagesPage() {
  const { user, isAdmin, handleLogout } = useTeacherSession();
  const [data, setData] = useState<TeacherClasses | null | "error">(null);
  const [kind, setKind] = useState<"class" | "student">("class");
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [texts, setTexts] = useState<MessageTexts>(DEFAULT_MESSAGE);
  const [preview, setPreview] = useState<MessagePreview | null | "error">(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    fetchTeacherClasses().then(setData).catch(() => setData("error"));
  }, [isAdmin]);

  const target: MessageTarget | null = kind === "class" ? (classId ? { kind, id: classId } : null) : (studentId ? { kind, id: studentId } : null);
  const targetKey = target ? `${target.kind}:${target.id}` : "";

  // Destinataires et groupe du choix courant (aucun envoi).
  useEffect(() => {
    if (!target) return;
    let cancelled = false;
    previewMessage(target, DEFAULT_MESSAGE)
      .then((p) => { if (!cancelled) setPreview(p); })
      .catch(() => { if (!cancelled) setPreview("error"); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la cible suffit : le texte est vérifié ici, côté navigateur.
  }, [targetKey]);

  const loaded = preview && preview !== "error" ? preview : null;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const check = parseMessageTexts(texts);
  const missing = loaded ? missingVariables([texts.subject, texts.body], { name: "x", email: "x", siteUrl: origin, group: loaded.group }) : [];
  const first = loaded?.recipients[0];
  const rendered = useMemo(() => (loaded
    ? renderMessageEmail(texts, { name: first ? joinNames(first.names) : "Adam", email: first?.email ?? "parent@exemple.be", siteUrl: origin, group: loaded.group })
    : null), [loaded, texts, first, origin]);

  const count = loaded?.recipients.length ?? 0;
  const canSend = !!target && !!loaded && loaded.sending && check.ok && missing.length === 0 && count > 0 && !busy;

  const choose = (next: () => void) => { next(); setPreview(null); setConfirming(false); setMessage(null); };

  const send = async () => {
    if (!target) return;
    setBusy(true); setMessage(null);
    try {
      const r = await sendMessage(target, texts);
      const parts = [`E-mail envoyé à ${plural(r.sent, "famille")}.`];
      if (r.failed.length) parts.push(`Échec pour : ${r.failed.join(", ")}.`);
      if (r.skipped.length) parts.push(`Sans adresse e-mail : ${r.skipped.join(", ")}.`);
      setMessage({ tone: r.failed.length ? "error" : "info", text: parts.join(" ") });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Erreur inattendue" });
    } finally {
      setBusy(false); setConfirming(false);
    }
  };

  const classes = data && data !== "error" ? data.classes : [];
  const students = data && data !== "error" ? data.students : [];

  return (
    <TeacherShell name={user?.name || "Enseignant"} isAdmin={isAdmin} onLogout={handleLogout}>
      <div className="space-y-6">
        <header>
          <h1 className="text-[1.75rem] leading-9 lg:text-[2rem] lg:leading-10 font-semibold tracking-[-0.02em]">Envoyer un e-mail</h1>
          <p className="mt-1 text-ms-muted max-w-[65ch]">
            Écrivez aux familles d&apos;un groupe (rentrée, premier cours, changement d&apos;horaire…) ou à un seul élève.
            Chaque famille reçoit un e-mail à son nom. Écrivez la date et l&apos;heure directement dans le texte.
          </p>
        </header>

        {user && !isAdmin ? (
          <InlineNotice>Cette page est réservée aux enseignants admin.</InlineNotice>
        ) : data === null ? (
          <div className="ms-panel"><SkeletonRows rows={4} label="Chargement des groupes" /></div>
        ) : data === "error" ? (
          <InlineNotice tone="error">Les groupes n&apos;ont pas pu être chargés. Rechargez la page.</InlineNotice>
        ) : (
          <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
            <form className="ms-panel flex flex-col gap-6 p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); if (canSend) setConfirming(true); }}>
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-1 text-lg font-semibold">Destinataires</legend>
                <div className="flex flex-wrap gap-4">
                  {([["class", "Tout un groupe"], ["student", "Un seul élève"]] as const).map(([k, label]) => (
                    <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2">
                      <input type="radio" name="kind" checked={kind === k} onChange={() => choose(() => setKind(k))} className="h-5 w-5 accent-[var(--ms-primary)]" />
                      {label}
                    </label>
                  ))}
                </div>
                {kind === "class" ? (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="m-class" className="text-sm font-semibold">Groupe</label>
                    <select id="m-class" className="ms-field" value={classId} onChange={(e) => choose(() => setClassId(e.target.value))}>
                      <option value="">Choisir un groupe…</option>
                      {classes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}{c.schedule ? ` — ${formatSchedule(c.schedule)}` : ""} ({plural(c.studentIds.length, "élève")})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="m-student" className="text-sm font-semibold">Élève</label>
                    <select id="m-student" className="ms-field" value={studentId} onChange={(e) => choose(() => setStudentId(e.target.value))}>
                      <option value="">Choisir un élève…</option>
                      {students.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                )}
                {target && preview === null && <p className="text-sm text-ms-muted">Recherche des adresses…</p>}
                {preview === "error" && <InlineNotice tone="error">Les destinataires n&apos;ont pas pu être chargés.</InlineNotice>}
                {loaded && (
                  <div className="text-sm text-ms-muted">
                    {count === 0 ? <p>Aucune adresse où écrire pour ce choix.</p> : (
                      <p>
                        {plural(count, "e-mail")} :{" "}
                        {loaded.recipients.map((r) => `${joinNames(r.names)} (${r.email})`).join(" · ")}
                      </p>
                    )}
                    {loaded.skipped.length > 0 && <p className="mt-1">Sans adresse e-mail : {loaded.skipped.join(", ")}.</p>}
                    {kind === "student" && (loaded.group
                      ? <p className="mt-1">Groupe : {loaded.group.name}</p>
                      : <p className="mt-1">Cet élève n&apos;est dans aucun groupe.</p>)}
                  </div>
                )}
              </fieldset>

              <fieldset className="flex flex-col gap-4">
                <legend className="mb-1 text-lg font-semibold">Message</legend>
                <InlineNotice>
                  Variables remplies pour chaque famille :{" "}
                  {VARIABLES.map((v, i) => <span key={v.key}>{i > 0 && ", "}<strong>{`{${v.key}}`}</strong> ({v.label})</span>)}.
                  Entourez un mot de <strong>**deux étoiles**</strong> pour le mettre en gras ; une ligne vide commence un nouveau paragraphe.
                </InlineNotice>
                <div className="flex flex-col gap-2">
                  <label htmlFor="m-subject" className="text-sm font-semibold">Objet</label>
                  <input id="m-subject" className="ms-field" value={texts.subject} maxLength={MESSAGE_LIMITS.subject}
                    onChange={(e) => { setTexts({ ...texts, subject: e.target.value }); setConfirming(false); setMessage(null); }} />
                </div>
                <div className="flex flex-col gap-2">
                  <label htmlFor="m-body" className="text-sm font-semibold">Texte</label>
                  <textarea id="m-body" className="ms-field min-h-64 py-2" rows={12} value={texts.body} maxLength={MESSAGE_LIMITS.body}
                    onChange={(e) => { setTexts({ ...texts, body: e.target.value }); setConfirming(false); setMessage(null); }} />
                </div>
                {missing.length > 0 && (
                  <InlineNotice tone="error">
                    Le message emploie {missing.map((m) => `{${m}}`).join(", ")}, inconnu pour cet élève (il n&apos;est dans aucun groupe) :
                    retirez {missing.length > 1 ? "ces variables" : "cette variable"} ou ajoutez l&apos;élève à un groupe dans « Mes classes ».
                  </InlineNotice>
                )}
                {!check.ok && target && <p className="text-sm text-ms-danger">{check.error}</p>}
              </fieldset>

              {loaded && !loaded.sending && (
                <InlineNotice>L&apos;envoi d&apos;e-mails par le site n&apos;est pas encore configuré (Resend) : vous pouvez préparer le message, pas l&apos;envoyer.</InlineNotice>
              )}
              {message && <InlineNotice tone={message.tone}>{message.text}</InlineNotice>}

              {confirming ? (
                <div role="group" aria-label="Confirmer l'envoi" className="flex flex-wrap items-center gap-2 rounded-xl bg-ms-surface-muted p-3">
                  <p className="min-w-0 flex-[1_1_16rem] text-sm font-semibold">Envoyer cet e-mail à {plural(count, "famille")} ?</p>
                  <Button variant="primary" onClick={send} disabled={busy}>{busy ? "Envoi…" : "Oui, envoyer"}</Button>
                  <Button variant="secondary" onClick={() => setConfirming(false)} disabled={busy}>Annuler</Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="primary" disabled={!canSend}>
                    <Send size={18} strokeWidth={ICON_STROKE} aria-hidden="true" /> Envoyer{count > 0 ? ` (${plural(count, "e-mail")})` : ""}
                  </Button>
                  <Button variant="quiet" onClick={() => { setTexts(DEFAULT_MESSAGE); setMessage(null); }}>Revenir au modèle</Button>
                </div>
              )}
            </form>

            <section aria-labelledby="m-apercu" className="ms-panel flex flex-col overflow-hidden xl:sticky xl:top-6">
              <div className="border-b border-ms-line px-4 py-3 sm:px-5">
                <h2 id="m-apercu" className="font-semibold">Aperçu</h2>
                {rendered ? (
                  <p className="text-sm text-ms-muted">
                    Tel que le recevra {first ? `la famille de ${joinNames(first.names)}` : "une famille"}. Objet : <span className="text-ms-ink">{rendered.subject}</span>
                  </p>
                ) : <p className="text-sm text-ms-muted">Choisissez un groupe ou un élève pour voir l&apos;e-mail.</p>}
              </div>
              {/* sandbox sans droit : l'aperçu ne peut ni exécuter de script ni ouvrir de lien. */}
              {rendered && <iframe title="Aperçu de l'e-mail" srcDoc={rendered.html} sandbox="" className="h-[70vh] w-full bg-white" />}
            </section>
          </div>
        )}
      </div>
    </TeacherShell>
  );
}
