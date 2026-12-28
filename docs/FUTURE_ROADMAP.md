# Future Roadmap

What is left after the audit of 2026-12-26. Current status: [INTERNSHIP_PROGRESS.md](INTERNSHIP_PROGRESS.md).

## Week 3: RBAC, basics only

The permissions engine, route guards, custom roles and Role Management UI already work. Do not rebuild them.

| Order | Task | Done when |
|---|---|---|
| 1 | Built-in **Manager** and **Viewer** roles | Both can be assigned in every tenant, their permissions are enforced, and their names are reserved |
| 2 | **Invite users**: the API is done; sending the email and the acceptance page are left | An admin invites an email address with a role, and the person sets their own password through a link that expires and works once |
| 3 | **Feature flags** per tenant | An admin can switch a feature on or off, and the backend enforces it |

Decide first:

- **What Manager may do.** Suggested: read, create and update users. Suggested for Viewer: read users.
- **What happens to `member`.** Existing users have this role. Keeping it next to Viewer avoids a data migration.
- **Existing tenants** keep their roles in the database. A custom role already named `manager` or `viewer` would clash with a
  new built-in one, so check for it. Any change to stored data needs separate approval.
- **How invitations are sent.** No email service is configured. A link the admin copies is enough for a first version.

Not planned for Week 3: role hierarchies, permissions per record, temporary roles, or role templates.

## Week 4: metered billing and refinement

| Order | Task | Depends on |
|---|---|---|
| 1 | Count API usage per tenant, stored in the database | |
| 2 | Stripe customer and subscription per tenant, in test mode | Stripe test account and a new dependency |
| 3 | Cron job that sends usage to Stripe and never counts it twice | 1 and 2 |
| 4 | Verified Stripe webhooks that update the subscription | 2 |
| 5 | Replace the sample dashboard figures with real usage, or remove them | 1 |
| 6 | Navigation permissions for Projects, Analytics and billing, before those pages are shown | Week 3 |

Hiding Users and Roles in the navigation is already done. Stripe keys belong only in `.env`, never in the repository.

## Deferred screens

No feature has been deleted. These parts have only sample data, because their backend does not exist yet:

| Part | Status | Code | Becomes real with |
|---|---|---|---|
| Projects page and "Top Projects" card | **Hidden** | `frontend/src/pages/Projects.jsx`, `Dashboard.jsx` | A Projects backend (not scheduled) |
| Analytics page | **Hidden** | `frontend/src/pages/Analytics.jsx` | Week 4 usage tracking |
| Revenue and activity on the dashboard | Visible, marked **DEMO DATA** | `frontend/src/pages/Dashboard.jsx` | Week 4 billing and usage tracking |
| Notification and two-factor settings | Visible, marked **DEMO DATA**, disabled | `frontend/src/pages/Settings.jsx` | Not scheduled |

Hidden means not in the menu or on the dashboard. The routes `/projects` and `/analytics` still work for a signed-in user who
types the address. To show the pages again, set `SHOW_SAMPLE_PAGES` to `true` in `frontend/src/config/upcoming.js`.

## Final Review

**The Final Review requirements were not included in the material for this audit, so none are listed here.** Add them when the
official text is available. It is sensible to have these ready in any case:

- The Mid-Project security and theme checks, repeated on the final code.
- The full backend suite passing in CI.
- Documentation that matches the code.

## Later, not now

Useful, but not required by any week. Do not extend these before the required work is finished.

- User search across all pages (`GET /api/users` has only `limit` and `skip`).
- Backends for Projects and Analytics.
- Password reset by email, two-factor login and refresh tokens.
- Audit log of administrative actions.
- Shared rate-limit store for several servers.
- A separate database cluster per tenant.
- Automated frontend tests, starting with login, theme and navigation.
- A complete dark theme.
