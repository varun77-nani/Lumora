# Multi-role authentication

## Role model and approval

Each account keeps one email/password and an approved `roles` array. The active
role is scoped to the access and refresh tokens for the current session.
Registration grants Student access only. Selecting Mentor or Company at
registration creates a pending request; it does not grant dashboard or API
access. Administrators can review requests, revoke public roles, and inspect
the role assignment audit history.

## Legacy data migration

Back up the database and verify the target `LUMORA_MONGO_URI` before running:

```powershell
corepack pnpm --filter @lumora/api users:migrate-roles
```

The migration only sets `roles` from an existing valid `role` when `roles` is
missing, `null`, or empty. It does not alter IDs, credentials, the existing
`role`, profiles, or application data. It is safe to rerun. The script does not
run automatically during startup and has not been run against the production
database.

## API endpoints

- `POST /api/v1/auth/switch-role` — switch to an already-approved role; returns
  the session's active role and a replacement access/refresh token pair.
- `GET /api/v1/auth/role-requests` and `POST /api/v1/auth/role-requests` —
  inspect or request another public role.
- `GET /api/v1/admin/role-requests` and
  `PATCH /api/v1/admin/role-requests/:id/review` — administer role requests.
- `DELETE /api/v1/admin/users/:id/roles/:role` — revoke a public role.
- `GET /api/v1/admin/users/:id/role-audit` — inspect role grants and revocations.

Role switches and refreshes validate the role against the account's currently
approved roles. Admin review and revocation also update the refresh-token
version so existing refresh tokens cannot restore removed privileges.
