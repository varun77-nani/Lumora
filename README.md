# Lumora

Lumora is a role-based internship management platform for students, companies,
mentors, and administrators. This repository is an active implementation of the
project blueprint; the documented platform scope is not yet fully complete.

## Architecture

- `apps/web`: React 18, Vite, TypeScript, Redux Toolkit, React Query, React
  Router, Tailwind CSS, Framer Motion, and Socket.IO Client.
- `apps/api`: TypeScript Express API, MongoDB/Mongoose, JWT authentication,
  Socket.IO, Redis, and BullMQ.
- `apps/ai-service`: Python FastAPI service for resume parsing, matching, and
  skill-gap analysis.
- `packages/shared-types`: shared TypeScript contracts.
- `packages/shared-validation`: Zod schemas shared by the API and web app.
- `packages/ui`: shared UI package.
- `infra`: Docker Compose and Nginx configuration.

The API keeps routes, controllers/services, models, validation, and middleware
separate by module. API routes are mounted under `/api/v1`.

## Local development

Requirements: Node.js 20+, Corepack/pnpm 9, Python 3.11+, MongoDB, and Redis.

1. Copy `.env.example` to `.env` and replace both JWT secret placeholders with
   independent random values of at least 32 characters. Set the AI internal key
   to the same value in the API and AI service. Never use the example values in
   a deployed environment. Set `LUMORA_TOTP_ENCRYPTION_KEY` to a separate
   random value of at least 32 characters in deployed environments.
2. Install JavaScript dependencies: `corepack pnpm install`.
3. Build the shared workspace packages once: `corepack pnpm build`.
4. Start MongoDB and Redis locally, then run `corepack pnpm dev` for the web app
   and API.
5. In a separate PowerShell window, start the AI service:

   ```powershell
   Set-Location apps\ai-service
   py -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   uvicorn app.main:app --reload --port 8000
   ```

Alternatively, after configuring `.env`, use `docker compose up --build` to
start the services defined in Compose. The API depends on MongoDB and Redis;
AI-powered API requests also require a reachable AI service and its shared key.

### Creating the first administrator

Public registration does not allow the `admin` role. New public accounts and
admin accounts created with this script require passwords of at least six
characters (up to 128). The script loads the MongoDB URI from the repository-root `.env`,
so it uses the same database as the API. With MongoDB available, provide
`LUMORA_ADMIN_NAME`, `LUMORA_ADMIN_EMAIL`, and a unique
`LUMORA_ADMIN_PASSWORD` in the process environment, then run:

```powershell
corepack pnpm --filter @lumora/api admin:create
```

The command hashes the password and creates one active, verified administrator.
It refuses to overwrite an existing account. Use a long mixed-character
passphrase, especially in shared or deployed environments.

## Implemented workflows

- Verified Firebase Google sign-in, which creates first-time users as students.
  Native email/password authentication remains available through the API.
  Optional Google Authenticator TOTP enrollment from account security settings,
  six-digit verification on sign-ins only when enabled, Lumora JWT access
  tokens, rotating refresh-token cookies, role authorization, rate limits, and
  SMTP password recovery.
- Student and company profiles; internship draft creation, company verification
  and publishing, public search, application submission, and company review.
- Allocation of selected applicants, company assignment of mentors to
  allocations, administrator assignment of mentors to companies, task creation
  and submission,
  mentor submission reviews and feedback, attendance, and mentor/student
  evaluations. Task submissions can include one private PDF/DOCX up to 10 MB;
  only the submitting student and the task's assigned mentor can request its
  10-minute download link. Storage requires Cloudinary configuration; the
  signed link remains usable by anyone holding it until it expires. File checks
  validate type and signatures, not malware.
- Notifications through REST and a BullMQ worker; role-authenticated Socket.IO
  chat and notification events. Start a one-to-one chat or select up to nine
  contacts for a group; every pair of participants must have an eligible
  relationship. Existing conversations with the same participants are reused.
  Conversation participants can share private
  PDF/DOCX attachments up to 10 MB with expiring, participant-authorized
  download links; Cloudinary credentials are required for chat file storage.
- Role analytics and CSV application reports.
- Private PDF/DOCX resume upload with owner and company-application access
  checks, asynchronous resume analysis, and expiring download links. Cloudinary
  credentials are required to enable document storage.
- Completion of internship allocations plus a mentor's final evaluation
  automatically queues a private PDF certificate for student download and
  public hash-based verification. Company/admin users can retry failed
  generation.
- AI service endpoints for resume parsing, internship matching, and skill-gap
  analysis. Resume fetches are restricted to configured HTTPS hosts.
- Role-aware web routes and initial student, company, mentor, and administrator
  pages.
- Administrator workflows for account suspension/reactivation, company
  verification, and associating mentors with companies.

Run `corepack pnpm build`, `corepack pnpm typecheck`, and `corepack pnpm test`.
Automated coverage currently includes shared Zod validation; most API workflows
still need database-backed integration coverage.

## Current gaps

This is not a production-complete platform. In particular:

- AI matching is a transparent baseline, not the full embedding-based
  recommendation pipeline described in the blueprint.
- Richer recommendation screens and broader company/admin
  reporting still need implementation.
- Email verification, production observability, and
  end-to-end testing are not yet implemented.

Do not treat a feature as complete solely because it appears in the blueprint;
verify its implementation and tests before relying on it.

### Public pages and policies

The public website is available at `/`, with Google sign-in at `/login` and
`/signup`. The terms are at `/terms`; draft policies are available at `/privacy` and
`/cookies`. The existing `/cookie-preferences` route remains available directly.
The banner records an essential-only preference in browser storage. No optional
analytics or marketing trackers are configured by the current web application.

New email/password and Google accounts require acceptance of the current terms.
The account stores the accepted version and timestamp. Existing accounts can
still sign in without a new acceptance; this does not enforce reacceptance after
future terms changes. When updating the terms, update `CURRENT_TERMS_VERSION`
in `packages/shared-types/src/index.ts` and retain prior versions as needed.
The privacy and cookie policies remain drafts; confirm their content and obtain
appropriate legal review before publication.
The web app keeps its Lumora access token in memory and removes the old
`lumora_at` local-storage entry on startup. It restores sessions through the
HttpOnly refresh cookie. Individual-device session management has not been
implemented. Refreshes are serialized across tabs when the Web Locks API is
available; browsers without Web Locks can encounter concurrent refresh races.

### Student profile

Students can edit their phone, location, bio, education, skills, interests,
experience, and certifications on the profile page. Name and email remain
account-managed. Resume upload and analysis remain separate from profile edits.
Older profiles and string-based skill updates remain supported.

Resume analysis uses private Cloudinary downloads and a BullMQ worker. The
profile shows pending, processing, completed, or failed status, and failed
analyses can be retried. Extracted data is separate from manually entered data;
students can exclude incorrect extracted skills from matching. Uploading a new
resume clears the previous extraction and exclusions. Text-based PDFs use
PyMuPDF; image-only PDF pages use its Tesseract OCR support when available.
The AI-service Docker image includes English Tesseract data. For local OCR,
install Tesseract and set `TESSDATA_PREFIX` to its tessdata directory.
The profile download passes through an authorized API endpoint, verifies the PDF
signature and serves it using the saved filename. Cloudinary URLs remain signed
and short-lived. Rebuild and restart the API, web and AI images after updating;
an older running image does not acquire OCR or spaCy just because source changed.
The profile shows safe failure reasons where available. For storage failures,
check Cloudinary configuration and access to the stored authenticated raw asset;
older assets retain their original Cloudinary public IDs.

By default, extraction combines rules with the locally installed spaCy English
NER model (`LUMORA_NLP_PROVIDER=spacy`, `LUMORA_NLP_MODEL=en_core_web_sm`).
The pinned model is installed from its official release by `pip install -r
requirements.txt`; Compose passes these settings to the AI service. Set the
provider to `rules` to use only the rule-based parser. No external AI API or
paid AI service is used. If spaCy or the configured model cannot load, analysis
falls back to rules and displays a warning. A general-purpose NER model is not a
resume-specialized model: it only supplements entity fields, and the limited
skill vocabulary and section rules can miss or misclassify information.
Students should review all results. The existing confidence value reflects rule
skill coverage, not model confidence. Unreadable PDFs fail rather than producing
an empty successful analysis. PDFs are limited to 10 MB and 20 pages.

Recommendations use current published, unexpired, unapplied listings and the
student's completed resume analysis plus their profile. Excluded resume skills
and common aliases are removed, while manually entered skills remain included.
Listings are sent to the existing matching service in batches of 100; matches
are not persisted and Refresh recomputes them independently of search filters.
An invalid or inconsistent service response is reported as an error.

The heuristic allocates up to 40 weight to required/preferred skills, 20 to
education, 15 to projects/experience/achievements, 10 to interests, 5 to
certifications and 10 to location/work-arrangement preferences. Missing
dimensions are omitted and remaining weights normalized; no comparable data
produces a zero score. Scores are not hiring decisions. Companies can specify
degrees, branches, minimum CGPA (10-point scale), and graduation years.
Recognized manual degree mismatches, branch mismatches, low CGPA and graduation
years outside the specified list exclude a role. Resume-derived education is
unverified: a match can contribute to scoring, but a mismatch or ambiguous
grade scale requires review and does not by itself exclude a role. When extracted
and manual education conflict, the extracted value is used for this comparison
without changing the profile; verify the details before applying.
Duration and stipend preferences are not represented in matching. Existing
resumes must be uploaded again before newly supported achievement
extraction is available. The AI service itself runs the rule-based matcher;
there is no separate API-side matching fallback if that service is unavailable.

### Password recovery

Set `LUMORA_SMTP_HOST`, `LUMORA_SMTP_PORT`, `LUMORA_SMTP_USER`,
`LUMORA_SMTP_PASSWORD`, and `LUMORA_SMTP_FROM` to your SMTP provider's
authenticated sender settings. Port 465 uses implicit TLS; other ports
require STARTTLS. Set `LUMORA_FRONTEND_URL` to the trusted public web origin
(HTTPS is required in production). Do not commit credentials. Requests fail
explicitly when settings are missing; delivery failures are logged without
recipient or token details and do not reveal whether an account exists.

Existing active native accounts can request a 30-minute, one-use link.
Only a token hash is stored; requesting another link invalidates the previous
one. Resetting the password revokes access and refresh sessions, but never
changes the authenticator: sign-in still requires Google Authenticator. If the
authenticator is lost, contact an administrator. The rate limits and immediate
socket disconnects are process-local; multi-instance deployments need shared
rate-limit storage and a Socket.IO adapter for cross-instance disconnects.
Email delivery is asynchronous and not queued; monitor server logs and SMTP
delivery, and request a new link if necessary.

### Firebase Google sign-in

Enable the Google provider in Firebase Authentication and add `localhost` to
the Firebase authorized domains. Set the `VITE_FIREBASE_*` web-app values and
matching `FIREBASE_PROJECT_ID` in the root `.env`. The API also needs a Firebase
service account, preferably at
`apps/api/secrets/firebase-service-account.json` (keep this file out of Git).
Google sign-in creates a student account for a first-time user with a verified
email. Existing accounts are matched by verified email, and their roles and
account status are preserved. The Google flow still requires Google
Authenticator enrollment or verification.

### In-app reminders

The API scans for reminders at startup and approximately every minute through
the Redis worker queue. Active students with active allocations receive a task
reminder within 24 hours of its deadline, including promptly after a late
assignment or deadline change, but never intentionally after the deadline.
Submitted or reviewed tasks are excluded. A changed deadline has its own
reminder key. Weekday attendance reminders begin at 09:00 Asia/Kolkata; a
check-in on the current **UTC attendance date** suppresses the reminder.
Students with multiple allocations receive at most one attendance reminder per
UTC date. Scans recover missed reminders only while still relevant.

MongoDB's unique reminder-key index prevents duplicate stored reminders across
workers, retries and Redis restarts. The API creates this index at startup and
requires permission to do so. Existing notifications are unaffected. Monitor
API logs for scan, queue and worker failures. A prolonged outage can miss the
deadline or attendance window entirely; scans are not exact-time delivery.
Eligibility checks and notification insertion are not transactional, so a
concurrent submission, check-in or status change can race with a reminder.
Socket delivery is best-effort; saved notifications remain available in-app.

### Internship management and search

Companies can edit their own listings and delete listings without applications.
Deletion is rejected when applications exist; publishing still requires company
verification. Duration (1–36 months) and monthly stipend are optional and can
be cleared when editing.

The public internship endpoint filters published, unexpired listings before
pagination. It accepts `domain` (exact and case-sensitive), `location` and
`skill` (case-insensitive literal substrings), `durationMonths` (exact),
`minimumStipend` (inclusive), `mode`, and `sort` (`latest` or `stipend`).
Listings without a stipend do not match a minimum stipend filter. `search`
matches literal substrings across title, domain, description and required skills;
the existing `q` MongoDB text-search parameter remains supported. `page` and
`limit` control pagination. The student page exposes these filters and pages
through the server results.

Run the focused API tests with
`pnpm --filter @lumora/api exec tsx --test test/internship-search.test.ts`.
Set `LUMORA_TEST_MONGO_URI` to run the optional MongoDB-backed pagination test;
it creates and removes a uniquely named test database.
