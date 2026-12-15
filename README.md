# Lumora

Lumora brings students, companies, mentors, and administrators together in one
place to manage internships. Students can discover opportunities and track
their work; companies can manage applications and allocations; mentors can
guide students and review their progress.

The project is under active development. Some features depend on external
services, and it should not yet be treated as production-complete.

## What you can do

- **Students:** create a profile, upload a resume, apply for internships, submit
  tasks, record attendance, and view feedback and certificates.
- **Companies:** publish internships, review applications, manage allocations,
  and assign mentors. Publishing requires company verification.
- **Mentors:** guide assigned students, review submissions, and provide
  evaluations.
- **Administrators:** manage accounts, verify companies, and associate mentors
  with companies.

Lumora also includes role-based dashboards, notifications, chat, analytics,
CSV application reports, resume analysis, and internship recommendations.
New public accounts start with student access; company and mentor access must
be requested and approved. Administrator accounts cannot be created through
public registration.

## Project structure

| Directory | Purpose |
| --- | --- |
| `apps/web` | React and TypeScript frontend, built with Vite |
| `apps/api` | Express API, authentication, background jobs, and Socket.IO |
| `apps/ai-service` | FastAPI service for resume parsing, matching, and skill gaps |
| `packages/shared-types` | Shared TypeScript types |
| `packages/shared-validation` | Shared Zod validation schemas |
| `packages/ui` | Shared UI package |
| `infra` | Nginx configuration |

The frontend uses Redux Toolkit, React Query, React Router, Tailwind CSS,
Framer Motion, and Socket.IO Client. The API uses MongoDB through Mongoose,
Redis, BullMQ, and JWTs. API routes are mounted under `/api/v1`.

## Getting started

### Requirements

- Node.js 20 or later and Corepack (the repository uses pnpm 9)
- MongoDB and Redis
- Python 3.11 or later for the AI service
- Docker and Docker Compose, if you prefer the container setup

### 1. Configure the environment

Copy [`.env.example`](.env.example) to `.env` in the repository root:

```powershell
Copy-Item .env.example .env
```

Replace the example JWT access and refresh secrets with two different random
values of at least 32 characters. Set `LUMORA_AI_INTERNAL_API_KEY` to a
separate random value and use the same value in the API and AI service. For a
deployed environment, also set a separate `LUMORA_TOTP_ENCRYPTION_KEY` of at
least 32 characters.

Review the remaining settings in `.env.example` for your setup. Keep `.env`,
service-account files, passwords, and other secrets out of Git. Do not use the
example secret values in a deployment.

### 2. Start the services

**Option A: Docker Compose**

With Docker running and `.env` configured, run:

```powershell
docker compose up --build
```

Compose starts the web app, API, AI service, MongoDB, and Redis. Open
`http://localhost:5173` for the app. The API is available at
`http://localhost:5000`, with a health check at `/health`.

**Option B: Local development**

Start MongoDB and Redis, then install dependencies, build the shared packages,
and run the web app and API:

```powershell
corepack pnpm install
corepack pnpm build
corepack pnpm dev
```

In another PowerShell window, start the AI service from the repository root:

```powershell
Set-Location apps\ai-service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app.main:app --reload --port 8000 --env-file ..\..\.env
```

The environment file supplies the AI service with the same internal API key as
the API. Open the Vite URL printed in the terminal, normally
`http://localhost:5173`. AI-powered features require the AI service to be
reachable. If you change containerized source or configuration, rebuild the
affected images; an already running image does not update automatically.

### Optional service configuration

| Feature | Configuration |
| --- | --- |
| Google sign-in | Enable the Google provider in Firebase, authorize the web domain, and set the `VITE_FIREBASE_*` values and matching `FIREBASE_PROJECT_ID`. The API also needs a Firebase service account, preferably at `apps/api/secrets/firebase-service-account.json`. Keep it out of Git. |
| Private documents and resumes | Set `LUMORA_CLOUDINARY_URL` or the supported `CLOUDINARY_URL` value. Upload and download features require Cloudinary access. |
| Password recovery | Set `LUMORA_SMTP_HOST`, `LUMORA_SMTP_PORT`, `LUMORA_SMTP_USER`, `LUMORA_SMTP_PASSWORD`, `LUMORA_SMTP_FROM`, and `LUMORA_FRONTEND_URL`. |
| Local PDF OCR | Install Tesseract and set `TESSDATA_PREFIX` to its tessdata directory. The AI Docker image includes English Tesseract data. |

Google sign-in requires a verified Google email. Existing Lumora accounts are
matched by that email and retain their roles and account status. Google
Authenticator is optional; when enabled for an account, its code is required
at sign-in.

Compose passes only the API environment variables listed in
`docker-compose.yml`. In particular, SMTP, frontend URL, and the separate TOTP
encryption key must be passed to the API service explicitly if needed. For
containerized Google sign-in, provide `FIREBASE_SERVICE_ACCOUNT_JSON` securely
or mount the service-account file; do not bake credentials into an image.

### Create the first administrator

Set `LUMORA_ADMIN_NAME`, `LUMORA_ADMIN_EMAIL`, and `LUMORA_ADMIN_PASSWORD` in
your shell environment, then run:

```powershell
corepack pnpm --filter @lumora/api admin:create
```

The script hashes the password and creates an active, verified administrator.
It refuses to overwrite an existing account. Passwords must be 6–128 characters;
use a long, unique passphrase.

The script reads `LUMORA_MONGO_URI` from the process environment or the root
`.env`. Make sure it points to the same database as the API. In particular,
the default Compose API uses the `lumora_db` database, while the example local
URI uses `lumora`.

## Testing and checks

```powershell
corepack pnpm typecheck
corepack pnpm build
corepack pnpm test
```

Automated coverage includes shared Zod validation and focused API workflow
tests; most API workflows still need database-backed integration coverage.

The workspace test command builds the JavaScript packages before running their
tests. It does not run the Python tests. To run those with the AI service
environment activated:

```powershell
Set-Location apps\ai-service
python -m unittest discover -s tests
```

Some API integration tests need MongoDB and are skipped when their
required URI is not set. For the internship search tests, for example:

```powershell
corepack pnpm --filter @lumora/api exec tsx --test test/internship-search.test.ts
```

Set `LUMORA_TEST_MONGO_URI` to run the optional MongoDB-backed pagination test.
It creates and removes a uniquely named test database. Test coverage does not
yet replace end-to-end testing.

To run the authentication HTTP test on its own:

```powershell
corepack pnpm --filter @lumora/api exec tsx --test test/auth-http.test.ts
```

It starts a temporary local HTTP server and checks that auth responses are not
cached, including when a request supplies `If-None-Match`, and that an invalid
Bearer token receives a `401` response. This test does not connect to MongoDB
or Redis.

## How the main features work

### Accounts and sessions

Users can sign in with email and password or Google. New accounts must accept
the current Terms and Conditions; the account records the accepted version and
time. Existing accounts can sign in without a new acceptance. Reacceptance after
future terms changes is not currently enforced. When changing the terms, update
`CURRENT_TERMS_VERSION` in `packages/shared-types/src/index.ts` and retain
previous versions as needed.

Lumora keeps its access token in browser memory and removes the old `lumora_at`
local-storage entry at startup. Access tokens last 15 minutes; the HttpOnly
refresh cookie lasts seven days and is renewed on refresh. There is no separate
inactivity timeout or individual-device session management. Refreshes are
serialized across tabs when the Web Locks API is available; browsers without
it can encounter concurrent refresh races.

Password recovery is available through the recovery route and requires the
SMTP settings above. Port 465 uses implicit TLS; other ports require STARTTLS.
Set `LUMORA_FRONTEND_URL` to the trusted web origin; production requires HTTPS.
The login page does not currently link to recovery.

Eligible active password accounts can request a one-use link valid for
30 minutes. Only its token hash is stored, and a new request invalidates the
previous link. Password reset invalidates refresh sessions and does not change
the account's authenticator settings. Previously issued access tokens can remain
usable until they expire. Delivery is asynchronous and not queued; check server
logs and SMTP delivery if a message does not arrive. Rate limits and immediate
socket disconnects are process-local, so multi-instance deployments need shared
rate-limit storage and a Socket.IO adapter.

### Profiles, resumes, and recommendations

Students can edit their profile details, education, skills, interests,
experience, and certifications. Resume uploads and extracted information remain
separate from manually entered profile data. Students can exclude incorrect
extracted skills from matching; uploading a new resume clears the previous
extraction and exclusions.

Resume analysis uses private Cloudinary downloads and a BullMQ worker. The
profile shows pending, processing, completed, or failed status, and failed
analyses can be retried. Downloads go through an authorized API endpoint and
use short-lived signed Cloudinary links. A signed link can be used by anyone
who has it until it expires. File checks validate type and signatures, not
malware. For storage failures, check Cloudinary configuration and access to the
authenticated raw asset; older uploads keep their original public IDs.

Text-based PDFs use PyMuPDF, while image-only pages use Tesseract when available.
PDFs are limited to 10 MB and 20 pages; unreadable PDFs fail instead of returning
an empty analysis.

Extraction combines rules with a local spaCy English NER model by default
(`LUMORA_NLP_PROVIDER=spacy`, `LUMORA_NLP_MODEL=en_core_web_sm`). Set the
provider to `rules` for rule-only extraction. If spaCy or its model cannot
load, analysis falls back to rules and displays a warning. The general-purpose
model and limited skill vocabulary can miss or misclassify information, so
students should review the results. The displayed confidence reflects rule
skill coverage, not model confidence. No external paid AI service is required.

Recommendations use published, unexpired internships the student has not
applied to, together with the student's profile and completed resume analysis.
They are computed through the AI service in batches of 100 and are not saved;
refreshing recomputes them. Scores are heuristic, not hiring decisions. The
matcher considers skills, education, experience, interests, certifications,
and location or work arrangement when comparable data is available. Duration
and stipend preferences are not part of matching.

Companies can specify degree, branch, minimum CGPA, and graduation-year
requirements. Recognized mismatches in manually entered education can exclude
an opportunity. Resume-derived education is unverified: mismatches or ambiguous
grades need review and do not by themselves exclude a role. When extracted and
manual education conflict, extracted values are used for that comparison
without changing the profile. Re-upload older resumes to use newly supported
achievement extraction.

### Internships, tasks, and documents

Companies can edit their listings and delete listings that have no
applications. Duration and stipend are optional. The public search endpoint
filters published, unexpired internships before pagination and supports domain,
location, skill, duration, minimum stipend, mode, text search, and sorting.
The student interface exposes these filters.

Students can attach one private PDF or DOCX up to 10 MB to a task submission.
Only the submitting student and assigned mentor can request its ten-minute
download link. Chat participants can also share private PDF/DOCX attachments
up to 10 MB. Cloudinary is required for these document features.

Once an allocation is completed and a mentor's final evaluation exists, Lumora
queues a PDF certificate for student download and public hash-based
verification. Company and administrator users can retry failed generation.

### Notifications and chat

The API scans for reminders at startup and roughly every minute. Active
students with active allocations can receive task reminders within 24 hours of
a deadline, as well as weekday attendance reminders beginning at 09:00
Asia/Kolkata. A check-in on the current **UTC attendance date** suppresses that
day's attendance reminder.

A MongoDB unique index prevents duplicate stored reminders across workers and
retries; the API needs permission to create it at startup. Reminder delivery is
not exact-time: an outage can miss a window, and concurrent eligibility changes
can race with insertion. Socket delivery is best-effort, while saved
notifications remain available in the app.

Chat supports one-to-one conversations and groups of up to ten participants.
Participants must have eligible relationships with each other, and an existing
conversation with the same participants is reused.

### Public pages and policies

The public site is available at `/`, with sign-in at `/login` and registration
at `/signup`. The terms are at `/terms`; the privacy and cookie policies at
`/privacy` and `/cookies` remain drafts and need review before publication.
The existing `/cookie-preferences` route is also available directly.

The cookie banner records an essential-only preference. No optional analytics
or marketing trackers are configured in the current web application. Verify
the services and storage practices used by your deployment before publishing
the policies.

## Current limitations

- Matching is a rule-based baseline, not an embedding-based recommendation
  system. Review results before relying on them.
- Some recommendation screens and company/admin reporting need further work.
- Email verification, production observability, and end-to-end testing are not
  yet implemented.
- Multi-instance deployments need additional shared infrastructure for
  rate-limit state and cross-instance socket disconnects.

See [MULTI_ROLE_AUTH.md](MULTI_ROLE_AUTH.md) for more about role access.
