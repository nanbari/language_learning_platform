# Monte & Souris

**A language-learning platform for children aged 4 to 10**, where teachers build their own interactive lessons and pupils learn through games, exercises, targeted revision and live online classes.

🌐 Live site: [monteetsouris.com](https://monteetsouris.com) · 🇫🇷 [Version française](README.fr.md)

![Teacher dashboard: live sessions, pending requests and pupil progress](docs/screenshot-dashboard.png)
*Teacher dashboard: live sessions, family sign-ups and pupil progress (pupil names blurred)*

![Per-exercise pupil tracking: status, errors and chosen answers](docs/screenshot-pupil-tracking.png)
*Pupil tracking: status, errors and chosen answers for each exercise (pupil name blurred)*

| Preparing a live class | Live class in progress |
|---|---|
| ![Choosing the lesson slideshow and the class](docs/screenshot-live-class.png) | ![Live class: shared slideshow, teacher controls and participants](docs/screenshot-live-class-session.png) |
| The teacher picks a lesson slideshow and a class; pupils join from their own space | The lesson slideshow shared live, with microphone and camera controls, muting of pupils' microphones and a participant panel |

## Features

**For teachers**
- **Lesson builder** with interactive blocks: quizzes, matching, word order, drag and drop, puzzles, letter tracing with animated strokes, slideshows, video and audio
- **Audio library** with in-browser recording and transcoding
- **Live online classes**: video call, shared slide deck and real-time games
- **Class management and insights**: pupil progress, results per exercise, weak spots
- Content is created and published **without any code change**

| Lesson builder: adding an activity | Editing an illustrated lesson |
|---|---|
| ![Choosing an activity: letters, illustrated lesson, video, multiple-choice quiz, matching, drag and drop, word order](docs/screenshot-lesson-builder.png) | ![Illustrated lesson editor: images, caption and recorded voice, activities reordered by drag and drop](docs/screenshot-lesson-editor.png) |
| Letters, illustrated lessons, videos and four exercise types | Images, captions and the teacher's recorded voice; activities reordered by drag and drop or keyboard |

**For pupils**
- Personal dashboard with progress tracking
- **Targeted revision** of missed exercises (with optional generated variants)
- Responsive, accessible interface (colour-contrast checks), bilingual content with right-to-left support

## Tech stack

| Layer | Technologies |
|---|---|
| Front end | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Radix UI, Framer Motion, Zustand |
| Back end | Next.js API routes, Zod validation, signed-cookie sessions, role-based access control (pupils, teachers, admin) |
| Data | PostgreSQL (Supabase: database, auth, Realtime) |
| Media | Cloudflare R2 object storage |
| Quality | Vitest + Testing Library (unit and API route tests), ESLint, TypeScript strict mode |
| CI/CD | GitHub Actions (lint, type check, tests), automatic deployment on Netlify |

## Architecture

```
src/
  app/         pages (App Router) and /api routes: thin handlers, session -> permissions -> validation -> data
  components/  UI (auth, pupil, teacher, lesson, presentation)
  hooks/       React hooks (exercise tracking, live classes, video)
  lib/         shared client/server model: validation, teaching rules, types; lib/api/ = calls to /api
  server/      server-only code: session, database access, class and live-class access, R2, Realtime tokens
  data/        alphabet, vocabulary, letter-tracing paths
  store/       client state
  test/        in-memory database and helpers for route tests
public/        vocabulary pictures (Creative Commons, see vocab/credits.json), sounds, videos
supabase/      schema.sql + dated migrations
scripts/       tooling: HTTP access matrix, Realtime checks, audio migration, tracing generation
docs/          architecture, security audit and remediation, design guidelines
```

**Security in two lines:** identity comes from a signed cookie, while authority (role, admin rights, disabled account) is re-read from the database on every protected request. The `/api` routes make every decision; pages never contain private data. See `docs/audit/` and `docs/architecture/`.

## Getting started

```bash
npm ci
cp .env.example .env.local   # then fill in the values
npm run dev                  # http://localhost:3000
```

| Command | Purpose |
|---|---|
| `npm run dev` | development server |
| `npm run build` / `npm start` | production build and server |
| `npm run lint` · `npm run typecheck` · `npm test` | ESLint · TypeScript · Vitest |
| `node scripts/access-matrix.mjs http://localhost:3001` | HTTP access matrix against a running `next start` |

## Deployment

Netlify builds `npm run build` on every push to `main` (`netlify.toml`). Before a deployment that touches the database, run the migrations in `supabase/migrations/` and set the environment variables listed in `.env.example`.

---

Designed and developed by **Nabila Anbari** · [LinkedIn](https://www.linkedin.com/in/nabila-anbari-dev) · [GitHub](https://github.com/nanbari)
