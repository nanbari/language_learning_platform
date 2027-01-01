-- Suivi de l'e-mail d'accueil : « Inscrit » crée le compte élève sans rien
-- envoyer ; l'admin envoie l'e-mail d'accueil quand il le décide (À traiter →
-- Élèves inscrits → « Envoyer l'e-mail d'accueil »). Cette table garde la date
-- du dernier envoi, affichée dans la liste. Supprimée avec la demande.
-- À exécuter une seule fois dans l'éditeur SQL Supabase. Sans elle, l'envoi
-- marche, mais la liste n'indique pas qui l'a déjà reçu.
--
-- Rollback : drop table public.welcome_emails;

create table public.welcome_emails (
  request_id uuid primary key references public.enrollment_requests(id) on delete cascade,
  sent_at timestamptz not null default now()
);

-- Lue et écrite uniquement par les routes serveur (client service-role).
alter table public.welcome_emails enable row level security;
