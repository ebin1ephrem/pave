# Cutover from the legacy app

## Data
No data is migrated. Merstra decided to start PAVE fresh (see `docs/audit.md`, Decisions).
Tenants, programs, startups and assessments are created new in PAVE. Consequences:

- There is no `legacy_code` mapping or import script. Nothing in PAVE reads the old tables.
- Old assessment history is not shown in PAVE. If it is needed later, export it from the old
  database before that project is shut down; it cannot be rebuilt from the migrations
  (`docs/audit.md` explains why).
- Old user accounts do not carry over. People are invited again from PAVE.

## URLs
`public/.htaccess` sends legacy app and website paths to their PAVE equivalents with permanent
(301) redirects, before the single-page fallback. It is copied into `dist/` by the build.

| Old path | New path |
|---|---|
| old framework page, `/framework/*` | `/framework` |
| `/glossary` | `/faq` |
| `/product/*` | `/product` |
| `/solutions*`, `/customers`, `/emerging-markets` | `/who-its-for` |
| `/research*`, `/resources/*`, `/about/*` | `/about` |
| `/security` | `/privacy` |
| `/legal` | `/terms` |
| `/auth`, `/admin/login`, `/app`, `/reset-password`, `/settings` | `/sign-in` |
| `/admin/programs*`, `/admin/users*`, `/admin/customers*` | `/admin` |
| `/customer/onboarding`, `/customer/settings`, `/customer/programs*` | `/customer` |
| `/customer/startups`, `/customer/startups/bulk`, `/manager/startups/bulk` | `/manager/startups` |
| `/manager/programs`, `/manager/enrollments`, `/manager/{enrollment,review,benchmark,cohort}/*` | `/manager` |
| `/founder/assessments`, `/founder/enrollment/*` | `/founder/assessment` |
| `/founder/assessment/<id>/<checkpoint>` | `/founder/assessment/<checkpoint>` |
| `/founder/startup` | `/founder` |

Not redirected on purpose: `/admin/audit` and `/admin/framework` are PAVE routes (in the admin
navigation), so the old pages at those paths land on the new ones directly.

Redirects only work on Apache with `mod_rewrite` (Hostinger has it). On another host, port
these rules to that host's redirect config.

Deep links into old records (an enrollment or review id) go to the section home, not the
record: old ids mean nothing in PAVE.

## Vocabulary
`npm run check:banned` checks the source; `npm run check:bundle` checks the built files after
`npm run build`. Both must pass before an upload.
