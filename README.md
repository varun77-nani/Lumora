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

- Registration for public roles and native email/password sign-in with
  optional Firebase Google sign-in for existing accounts with verified email,
  optional Google Authenticator TOTP enrollment from account security settings,
  six-digit verification on sign-ins only when enabled, Lumora JWT access
  tokens, rotating refresh-token cookies, role authorization, and rate limits.
- Student and company profiles; internship draft creation, company verification
  and publishing, public search, application submission, and company review.
- Allocation of selected applicants, mentor assignment by an administrator,
  company-side intern/mentor management, task creation and submission,
  mentor submission reviews and feedback, attendance, and mentor/student
  evaluations.
- Notifications through REST and a BullMQ worker; role-authenticated Socket.IO
  chat and notification events. Conversation participants can share private
  PDF/DOCX attachments up to 10 MB with expiring, participant-authorized
  download links; Cloudinary credentials are required for chat file storage.
- Role analytics and CSV application reports.
- Private PDF/DOCX resume upload with owner and company-application access
  checks, asynchronous resume analysis, and expiring download links. Cloudinary
  credentials are required to enable document storage.
- Company/admin completion of internship allocations, queued PDF certificate
  generation, student downloads, and public hash-based verification.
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
- Richer student profile and recommendation screens, and broader company/admin
  reporting still need implementation.
- Email verification, password recovery, production observability, and
  end-to-end testing are not yet implemented.

Do not treat a feature as complete solely because it appears in the blueprint;
verify its implementation and tests before relying on it.

### Firebase Google sign-in

Enable the Google provider in Firebase Authentication and add `localhost` to
the Firebase authorized domains. Set the `VITE_FIREBASE_*` web-app values and
matching `FIREBASE_PROJECT_ID` in the root `.env`. The API also needs a Firebase
service account, preferably at
`apps/api/secrets/firebase-service-account.json` (keep this file out of Git).
Google sign-in matches an existing Lumora account by its verified email; new
users must register first. The Google flow still requires Google Authenticator
enrollment or verification.
