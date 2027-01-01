-- Schema Monte & Souris — à exécuter dans l'éditeur SQL Supabase

-- Table utilisateurs (complète le auth.users de Supabase)
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null check (role in ('teacher', 'student', 'admin')),
  -- Droits d'administration, cumulables avec le rôle (un enseignant peut être
  -- admin). L'ancienne valeur role = 'admin' reste acceptée et vaut
  -- enseignant + admin (voir src/app/api/auth/route.ts).
  is_admin boolean not null default false,
  -- Compte famille (src/lib/family.ts) : profil d'un frère ou d'une sœur,
  -- ouvert avec l'adresse et le mot de passe de ce compte ; null sinon.
  family_account_id uuid references public.users(id) on delete set null,
  points integer default 0,
  created_at timestamptz default now()
);

-- Table leçons
create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  subject text not null,
  age_group text not null,
  author_id uuid references public.users(id) on delete cascade,
  exercises jsonb not null default '[]',
  published_at timestamptz,
  created_at timestamptz default now()
);

-- Table progression élèves
create table public.progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  lesson_id uuid references public.lessons(id) on delete cascade,
  score integer not null check (score >= 0 and score <= 100),
  completed_at timestamptz default now(),
  unique(user_id, lesson_id)
);

-- Fonction pour incrémenter les points
create or replace function increment_points(user_id_param uuid, pts integer)
returns void as $$
  update public.users set points = points + pts where id = user_id_param;
$$ language sql;

-- RLS Policies
alter table public.users enable row level security;
alter table public.lessons enable row level security;
alter table public.progress enable row level security;

-- Users: chacun peut lire son profil
create policy "Users can read own profile" on public.users
  for select using (auth.uid() = id);

-- Lessons: tous les authentifiés peuvent lire
create policy "Authenticated can read lessons" on public.lessons
  for select using (auth.role() = 'authenticated');

-- Lessons: seuls les enseignants peuvent créer/modifier
create policy "Teachers can create lessons" on public.lessons
  for insert with check (
    exists (select 1 from public.users where id = auth.uid() and (role = 'teacher' or is_admin))
  );

-- Progress: chacun peut lire/écrire sa propre progression
create policy "Users can manage own progress" on public.progress
  for all using (auth.uid() = user_id);

-- ─────────────────────────────────────────────────────────────
-- Événements d'exercice (journal fin, base des agents adaptatifs)
-- Une ligne par interaction : essai, réussite, indice, simple affichage.
-- block_id = id du bloc dans lessons.exercises->'blocks' (pas de FK possible
-- sur du jsonb). Voir src/lib/exerciseEvents.ts pour la sémantique.
-- ─────────────────────────────────────────────────────────────
create table public.exercise_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  block_id text not null,
  exercise_type text not null check (exercise_type in ('quiz', 'matching', 'dragdrop', 'wordorder', 'image-quiz')),
  event_type text not null check (event_type in ('attempt', 'complete', 'hint', 'view')),
  correct boolean,
  answer jsonb,
  attempt_number integer check (attempt_number is null or attempt_number >= 1),
  hint_count integer not null default 0 check (hint_count >= 0),
  time_ms integer check (time_ms is null or time_ms >= 0),
  created_at timestamptz not null default now()
);

-- Parcours d'un élève dans une leçon (recommandation, répétition espacée)
create index exercise_events_user_lesson_idx on public.exercise_events (user_id, lesson_id, created_at desc);
-- Statistiques par exercice (exercice trop dur, mal rédigé…)
create index exercise_events_lesson_block_idx on public.exercise_events (lesson_id, block_id);

alter table public.exercise_events enable row level security;

-- Élèves : lecture et insertion de leurs propres événements uniquement
create policy "Students manage own events" on public.exercise_events
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Enseignants et admins : lecture de tous les événements
create policy "Teachers can read events" on public.exercise_events
  for select using (
    exists (select 1 from public.users where id = auth.uid() and (role = 'teacher' or is_admin))
  );

-- ─────────────────────────────────────────────────────────────
-- Séries de révision générées par l’agent (voir src/lib/practiceGenerator.ts)
-- blocks  = blocs d’exercices au format des leçons, id préfixé "gen-" ;
--           leurs événements vont dans exercise_events avec lesson_id =
--           leçon d’origine.
-- sources = points faibles à l’origine de la série (block_id, réponses fausses).
-- ─────────────────────────────────────────────────────────────
create table public.practice_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  blocks jsonb not null,
  sources jsonb not null default '[]'::jsonb,
  model text,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);

-- Dernière série d’un élève pour une leçon
create index practice_sets_user_lesson_idx on public.practice_sets (user_id, lesson_id, created_at desc);

alter table public.practice_sets enable row level security;

-- Élèves : lecture de leurs propres séries (l’écriture passe par le serveur)
create policy "Students read own practice sets" on public.practice_sets
  for select using (auth.uid() = user_id);

-- Enseignants et admins : lecture de toutes les séries
create policy "Teachers can read practice sets" on public.practice_sets
  for select using (
    exists (select 1 from public.users where id = auth.uid() and (role = 'teacher' or is_admin))
  );

-- ─────────────────────────────────────────────────────────────
-- Demandes d'inscription des familles (formulaire public
-- /demande-inscription) : traitées à la main par un admin, qui crée le
-- compte élève en marquant la demande « inscrit ». L'ancienne table
-- signup_requests (demandes de compte) a été supprimée le 13 novembre 2026.
-- ─────────────────────────────────────────────────────────────
create table public.enrollment_requests (
  id uuid primary key default gen_random_uuid(),
  parent_name text not null,
  email text not null,
  phone text not null,
  child_name text not null,
  -- 4 à 17 ans ; 18 = adulte (« 18 ans ou plus », l'âge exact n'est pas demandé).
  child_age smallint not null check (child_age between 4 and 18),
  level text not null check (level in ('beginner', 'reader')),
  -- Précisions sur le niveau (novembre 2026) ; null pour les demandes antérieures.
  letters text check (letters in ('none', 'some', 'all')),
  known_letters smallint[],
  -- Formes attachées (début, milieu, fin), demandées au débutant qui connaît toutes les lettres isolées.
  letter_forms text check (letter_forms in ('none', 'some', 'all')),
  known_letter_forms smallint[],
  vocabulary text check (vocabulary in ('none', 'some', 'lots')),
  vocabulary_domains text[],
  vocabulary_other text check (char_length(vocabulary_other) <= 200),
  consent_at timestamptz not null,
  -- new : à traiter ; enrolled : enfant inscrit (coordonnées conservées) ;
  -- closed : recontactée sans inscription. (« handled » d'avant novembre 2026 → enrolled.)
  status text not null default 'new' check (status in ('new', 'enrolled', 'closed')),
  created_at timestamptz not null default now(),
  -- Date de la décision (inscrit ou sans suite) et admin qui l'a prise.
  handled_at timestamptz,
  handled_by uuid references public.users(id) on delete set null,
  -- Fin de l'inscription d'un enfant inscrit ; null tant qu'il suit les cours.
  ended_at timestamptz,
  -- Compte élève créé à « inscrit » (invitation par e-mail) ; null avant.
  student_id uuid references public.users(id) on delete set null
);

create index enrollment_requests_status_idx on public.enrollment_requests (status, created_at);

-- Conservation (RGPD, mention affichée sur le formulaire) : une demande sans
-- suite est effacée 6 mois après son classement, une inscription terminée un
-- an après sa fin (ended_at). Tâche pg_cron quotidienne, voir la migration
-- 2026-11-07_enrollment_requests_retention.sql. Une inscription en cours
-- (ended_at null) n'est jamais effacée.

-- Aucune policy : la table n’est accessible que par le serveur (service role)
alter table public.enrollment_requests enable row level security;

-- ─────────────────────────────────────────────────────────────
-- Classes : élèves regroupés par enseignant ; le cours en direct se lance
-- pour une classe (live_room = salon de la séance en cours, sinon null).
-- ─────────────────────────────────────────────────────────────
create table public.classes (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  live_room text,
  live_started_at timestamptz,
  -- Horaire hebdomadaire (calendrier de « Mes classes ») : 1 = lundi … 7 = dimanche,
  -- heure de début "HH:MM", durée en minutes. Vides ensemble ou remplis ensemble.
  schedule_day smallint check (schedule_day between 1 and 7),
  schedule_start text check (schedule_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  schedule_minutes smallint check (schedule_minutes between 15 and 480),
  created_at timestamptz not null default now(),
  constraint classes_schedule_complete check (
    (schedule_day is null and schedule_start is null and schedule_minutes is null)
    or (schedule_day is not null and schedule_start is not null and schedule_minutes is not null)
  )
);

create index classes_teacher_idx on public.classes (teacher_id);

create table public.class_members (
  class_id uuid not null references public.classes(id) on delete cascade,
  student_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (class_id, student_id)
);

create index class_members_student_idx on public.class_members (student_id);

-- Lues et écrites uniquement par les routes serveur (client service-role).
alter table public.classes enable row level security;
alter table public.class_members enable row level security;

-- Leçons par classe : une leçon n'est visible que des élèves de sa classe
-- (null = visible d'aucun élève).
alter table public.lessons
  add column class_id uuid references public.classes(id) on delete set null;

create index lessons_class_idx on public.lessons (class_id);

-- ─────────────────────────────────────────────────────────────
-- Textes des e-mails modifiables par les admins (/teacher/emails) :
-- 'student_invitation' = e-mail d'accueil envoyé à « Inscrit ».
-- Mise en page : src/lib/invitationEmail.ts. Migration 2026-12-31.
-- ─────────────────────────────────────────────────────────────
create table public.email_templates (
  key text primary key,
  content jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users(id) on delete set null
);

-- Lue et écrite uniquement par les routes serveur (client service-role).
alter table public.email_templates enable row level security;

-- ─────────────────────────────────────────────────────────────
-- Suivi de l'e-mail d'accueil (envoyé par l'admin depuis « Élèves inscrits ») :
-- date du dernier envoi par demande. Migration 2027-01-01.
-- ─────────────────────────────────────────────────────────────
create table public.welcome_emails (
  request_id uuid primary key references public.enrollment_requests(id) on delete cascade,
  sent_at timestamptz not null default now()
);

alter table public.welcome_emails enable row level security;
