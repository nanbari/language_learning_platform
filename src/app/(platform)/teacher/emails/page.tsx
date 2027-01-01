"use client";
import { useEffect, useMemo, useState } from "react";
import TeacherShell from "@/components/teacher/TeacherShell";
import { useTeacherSession } from "@/components/teacher/useTeacherSession";
import { Button, InlineNotice, SkeletonRows } from "@/components/platform/ui";
import { FIELD_GROUPS, parseInvitationTexts, renderInvitationEmail, type FieldSpec, type InvitationTexts } from "@/lib/invitationEmail";
import { fetchInvitationTemplate, saveInvitationTemplate, sendInvitationTest, type InvitationTemplate } from "@/lib/api/emailTemplate";

const same = (a: InvitationTexts, b: InvitationTexts) => JSON.stringify(a) === JSON.stringify(b);

function Field({ spec, value, onChange }: { spec: FieldSpec; value: string; onChange: (v: string) => void }) {
  const id = `f-${spec.key}`;
  const over = value.length > spec.max;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {spec.label}{spec.required && <span className="font-normal text-ms-muted"> (obligatoire)</span>}
      </label>
      {spec.kind === "line" ? (
        <input id={id} className="ms-field" value={value} onChange={(e) => onChange(e.target.value)} required={spec.required} aria-invalid={over || undefined} />
      ) : (
        <textarea id={id} className="ms-field min-h-28 py-2" rows={spec.kind === "list" ? 4 : 3} value={value}
          onChange={(e) => onChange(e.target.value)} required={spec.required} aria-invalid={over || undefined} />
      )}
      {over && <p className="text-sm text-ms-danger">Trop long : {value.length} caractères sur {spec.max}.</p>}
    </div>
  );
}

/**
 * E-mail d'accueil (admins) : textes de l'e-mail envoyé à la famille quand
 * un admin clique « Inscrit », avec un aperçu fidèle. La mise en page est
 * fixe ; les droits sont vérifiés par l'API.
 */
export default function EmailsPage() {
  const { user, isAdmin, handleLogout } = useTeacherSession();
  const [data, setData] = useState<InvitationTemplate | null | { error: string }>(null);
  const [draft, setDraft] = useState<InvitationTexts | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [message, setMessage] = useState<{ tone: "info" | "error"; text: string } | null>(null);
  // L'aperçu n'est rendu qu'après le chargement côté navigateur : window existe alors.
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  /** Aperçu avec un groupe d'exemple (paragraphe « Groupe de l'élève » visible). */
  const [withGroup, setWithGroup] = useState(true);
  useEffect(() => {
    if (!isAdmin) return;
    fetchInvitationTemplate()
      .then((d) => { setData(d); setDraft(d.texts); })
      .catch((err) => setData({ error: err instanceof Error ? err.message : "Erreur inattendue" }));
  }, [isAdmin]);

  const loaded = data && "texts" in data ? data : null;
  const check = useMemo(() => (draft ? parseInvitationTexts(draft) : null), [draft]);
  const preview = useMemo(() => (draft
    ? renderInvitationEmail(check?.ok ? check.value : draft, {
      name: "Adam", email: "parent@exemple.be", link: "#", siteUrl: origin,
      group: withGroup ? { name: "Les débutants" } : null,
    })
    : null), [draft, check, origin, withGroup]);
  const dirty = !!(loaded && draft && !same(loaded.texts, draft));

  const set = (key: keyof InvitationTexts, v: string) => { setDraft((d) => (d ? { ...d, [key]: v } : d)); setMessage(null); };

  const save = async () => {
    if (!check?.ok) { setMessage({ tone: "error", text: check?.ok === false ? check.error : "Textes incomplets" }); return; }
    setBusy("save"); setMessage(null);
    try {
      const r = await saveInvitationTemplate(check.value);
      setData((d) => (d && "texts" in d ? { ...d, texts: r.texts, isDefault: false, updatedAt: r.updatedAt } : d));
      setDraft(r.texts);
      setMessage({ tone: "info", text: "Textes enregistrés. Ils serviront pour les prochaines inscriptions." });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Erreur inattendue" });
    } finally { setBusy(null); }
  };

  const test = async () => {
    if (!check?.ok) { setMessage({ tone: "error", text: check?.ok === false ? check.error : "Textes incomplets" }); return; }
    setBusy("test"); setMessage(null);
    try {
      const r = await sendInvitationTest(check.value);
      setMessage({ tone: "info", text: `E-mail d'essai envoyé à ${r.sentTo}.` });
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof Error ? err.message : "Erreur inattendue" });
    } finally { setBusy(null); }
  };

  return (
    <TeacherShell name={user?.name || "Enseignant"} isAdmin={isAdmin} onLogout={handleLogout}>
      <div className="space-y-6">
        <header>
          <h1 className="text-[1.75rem] leading-9 lg:text-[2rem] lg:leading-10 font-semibold tracking-[-0.02em]">E-mail d&apos;accueil</h1>
          <p className="mt-1 text-ms-muted max-w-[65ch]">
            Le message envoyé à la famille quand vous cliquez « Inscrit ». Il contient le lien personnel pour choisir le mot de passe.
          </p>
        </header>

        {user && !isAdmin ? (
          <InlineNotice>Cette page est réservée aux enseignants admin.</InlineNotice>
        ) : data === null ? (
          <div className="ms-panel"><SkeletonRows rows={4} label="Chargement de l'e-mail" /></div>
        ) : "error" in data ? (
          <InlineNotice tone="error">{data.error}</InlineNotice>
        ) : draft && preview && (
          <>
            {!data.sending && (
              <InlineNotice>
                L&apos;envoi par le site n&apos;est pas encore activé : pour l&apos;instant, c&apos;est l&apos;ancien modèle de Supabase qui part,
                pas ces textes. Vous pouvez déjà les préparer et les enregistrer.
              </InlineNotice>
            )}
            <div className="grid gap-6 xl:grid-cols-2 xl:items-start">
              <form className="ms-panel flex flex-col gap-6 p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
                <InlineNotice>
                  Variables : <strong>{"{prénom}"}</strong> (prénom de l&apos;élève), <strong>{"{email}"}</strong> (adresse de connexion),
                  et <strong>{"{groupe}"}</strong> (nom du groupe de l&apos;élève, s&apos;il en a un).
                  Entourez un mot de <strong>**deux étoiles**</strong> pour le mettre en gras. Une ligne vide commence un nouveau paragraphe.
                </InlineNotice>
                {FIELD_GROUPS.map((g) => (
                  <fieldset key={g.title} className="flex flex-col gap-4">
                    <legend className="mb-1 text-lg font-semibold">{g.title}</legend>
                    {g.hint && <p className="-mt-2 text-sm text-ms-muted">{g.hint}</p>}
                    {g.fields.map((f) => <Field key={f.key} spec={f} value={draft[f.key]} onChange={(v) => set(f.key, v)} />)}
                  </fieldset>
                ))}
                {message && <InlineNotice tone={message.tone}>{message.text}</InlineNotice>}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" variant="primary" disabled={busy !== null || !dirty}>{busy === "save" ? "Enregistrement…" : "Enregistrer"}</Button>
                  {data.sending && <Button onClick={test} disabled={busy !== null}>{busy === "test" ? "Envoi…" : "M'envoyer un essai"}</Button>}
                  {dirty && <Button variant="quiet" onClick={() => { setDraft(data.texts); setMessage(null); }} disabled={busy !== null}>Annuler les modifications</Button>}
                  {!same(draft, data.defaults) && (
                    <Button variant="quiet" onClick={() => { setDraft(data.defaults); setMessage({ tone: "info", text: "Textes d'origine remis dans le formulaire : cliquez « Enregistrer » pour les garder." }); }} disabled={busy !== null}>
                      Revenir aux textes d&apos;origine
                    </Button>
                  )}
                </div>
                <p className="text-sm text-ms-muted">
                  {data.isDefault ? "Textes d'origine (jamais modifiés)." : data.updatedAt ? `Dernière modification : ${new Date(data.updatedAt).toLocaleString("fr-BE", { dateStyle: "long", timeStyle: "short" })}.` : null}
                </p>
              </form>

              <section aria-labelledby="apercu" className="ms-panel flex flex-col overflow-hidden xl:sticky xl:top-6">
                <div className="border-b border-ms-line px-4 py-3 sm:px-5">
                  <h2 id="apercu" className="font-semibold">Aperçu</h2>
                  <p className="text-sm text-ms-muted">Exemple pour l&apos;élève « Adam ». Objet : <span className="text-ms-ink">{preview.subject}</span></p>
                  <label className="mt-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" checked={withGroup} onChange={(e) => setWithGroup(e.target.checked)} className="h-5 w-5 accent-[var(--ms-primary)]" />
                    Élève dans un groupe (exemple : « Les débutants »)
                  </label>
                </div>
                {/* sandbox sans droit : l'aperçu ne peut ni exécuter de script ni ouvrir de lien. */}
                <iframe title="Aperçu de l'e-mail d'accueil" srcDoc={preview.html} sandbox="" className="h-[70vh] w-full bg-white" />
              </section>
            </div>
          </>
        )}
      </div>
    </TeacherShell>
  );
}
