-- Textes des e-mails modifiables par les admins (page /teacher/emails).
-- Pour l'instant une seule ligne : 'student_invitation', l'e-mail d'accueil
-- envoyé à la famille quand un admin clique « Inscrit ». Seuls les TEXTES
-- sont enregistrés ici ; la mise en page est dans src/lib/invitationEmail.ts.
-- Sans ligne, ce sont les textes d'origine qui partent.
-- À exécuter une seule fois dans l'éditeur SQL Supabase.
--
-- Rollback : drop table public.email_templates;

create table public.email_templates (
  key text primary key,
  -- { subject, heading, intro, … } : voir InvitationTexts (src/lib/invitationEmail.ts).
  content jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

-- Lue et écrite uniquement par les routes serveur (client service-role).
alter table public.email_templates enable row level security;
