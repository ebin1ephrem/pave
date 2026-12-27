# Signed-in dead-end audit, 21 Dec 2026

Branch `launch`, from the code only: no app was run. Every route in `src/App.tsx` was walked for founder, program manager, customer admin and Merstra admin, including the consent screen, `/account/privacy`, `/privacy-request`, `/unsubscribe`, remove founder, checkpoint setup, email preferences, reminders, evidence request and reopen. Each finding below was checked against the file and line given. "Needs a browser check" marks findings that depend on data or runtime state the code alone cannot settle.

Severity: **blocker** = the person cannot do what the screen or email tells them to; **annoying** = they can get there, but only by guessing, reloading or asking someone; **minor** = wrong or missing wording, or a small extra step.

## Findings

| # | Role | Screen | What a person does | What they expect | What happens | Severity | File and line |
|---|---|---|---|---|---|---|---|
| 1 | Founder | Assessment list and checkpoint form, from the "reopened" or "evidence requested" email | Opens the checkpoint after a manager reopened it, or asked for evidence with "Reopen" ticked, while that checkpoint's window is closed | To change answers, add evidence and submit again | Reopening only sets the status back to in progress; it never opens the window. Founders can write only while the window is open, so the list says "Closed by your manager" and the form is read-only. There is no way to act on the email. | blocker | `supabase/migrations/20261116120000_baseline.sql:525-527`; `supabase/migrations/20261116150000_onboarding_and_checkpoint_operations.sql:63-67`; `src/pages/founder/form.tsx:74-75`; `src/pages/founder/assessment.tsx:89` |
| 2 | Founder | Submitted checkpoint form, from an "evidence requested" email sent without reopening | Looks for a way to add the evidence asked for | An add-evidence button on the question | "Add replacement evidence" appears only where the question already has weak or rejected proof. Missing or unreviewed proof cannot be added, and the manager's note is only in the email, not in the app. | annoying | `src/pages/founder/form.tsx:487`, `src/pages/founder/form.tsx:608` |
| 3 | Founder | Submitted checkpoint with weak or rejected proof | Reads the page header | Header and page to agree | The header says "submitted and is locked. Only your program manager can reopen it." while "Add replacement evidence" buttons are on the page. | minor | `src/pages/founder/form.tsx:262` |
| 4 | Founder | Sidebar "Evidence" (`/founder/evidence`) | Opens it after attaching files | Their files and the manager's review of each | A permanent placeholder: "No evidence uploaded", even when files are attached. No real page exists for this route. | annoying | `src/components/shell/nav.ts:65-71`; `src/pages/section.tsx:53` |
| 5 | Founder | Startup page, founders list, Assessment list, Overview, checkpoint form, Email settings, 90-day plan | Hits a load error | A Try again button | Text only ("Check your connection and reload the page." or similar), with no button. On the plan, `onRetry` is removed exactly when the enrollment load fails. | annoying | `src/pages/founder/profile.tsx:305`, `:245`; `src/pages/founder/assessment.tsx:59`; `src/pages/founder/overview.tsx:117`; `src/pages/founder/form.tsx:195`; `src/pages/founder/email-settings.tsx:44`; `src/pages/founder/plan.tsx:39` |
| 6 | Founder (removed from their only startup) | "You no longer have access to a startup" | Wants to download their data or send a privacy request | A way to `/account/privacy` or the privacy request form | With no role, the guard shows this screen for every app route, including `/account/privacy`. Its only button is Sign out; no link to the privacy request form or the Privacy Policy. | annoying | `src/pages/guard.tsx:20`; `src/pages/section.tsx:26-39` |
| 7 | Founder who also holds a manager or customer admin role | Any `/founder/*` link, including email links | Opens their founder area | Their startup | The session keeps only the widest role, so every founder route redirects to the manager or customer home, and the founder consent screen is never shown. Needs a browser check (depends on real role data). | annoying | `src/auth/session.tsx:25`, `:103`; `src/pages/guard.tsx:21` |
| 8 | Founder (Evaluation-only program, or after the Endline) | Overview and 90-day plan | Follows "Update your answers at the next checkpoint" | A next checkpoint | There is none. The overview line shows for every scored dimension; the plan header always says "counts as evidence at your next checkpoint". | minor | `src/pages/founder/overview.tsx:195`; `src/pages/founder/plan.tsx:36` |
| 9 | Founder with no program | Checkpoint form from an old email link | Opens `/founder/assessment/<type>` | A message saying why there is nothing to fill in | The load returns early without changing state, so the page stays on "Loading your assessment…". Needs a browser check (depends on how `programId` is set with no enrollment). | minor | `src/pages/founder/form.tsx:51`, `:81`, `:193` |
| 10 | Founder | Checkpoint form for a switched-off checkpoint | Reads "Go back to your overview to see what is open." | A Back button | No button (the "blocked" state just below has one). The sidebar still works. | minor | `src/pages/founder/form.tsx:197-203` |
| 11 | Founder | `/unsubscribe`, then the app | Looks for "Email settings" | A menu item of that name | No such menu item; it is a section at the bottom of the Startup page. "See all your email settings" overstates a single switch. | minor | `src/site/pages/unsubscribe.tsx:57`, `:72`; `src/pages/founder/profile.tsx:337-341` |
| 12 | Manager, customer admin | Startups card "Reopen"; startup page and Evidence gaps "Request evidence" with "Reopen" | Reopens a submitted checkpoint whose window is closed | Founders can now change it, as the checkbox says: "Reopen the checkpoint so they can add it." | Only the status changes; the window stays closed, so founders cannot act (row 1). No screen checks the window or warns. | blocker | `src/ops/api.ts:319-324`; `src/pages/manager/startups.tsx:686-702`; `src/pages/manager/startup-detail.tsx:514`; `src/pages/manager/gaps.tsx:215` |
| 13 | Manager, customer admin | Assessment form on a founder's behalf (`/manager/startups/:id/assessment/:type`) | Hits a load error, a switched-off checkpoint or a startup not in their programs | Try again, or a link to fix it | Empty states with no button: "We could not load your assessment … reload the page"; "It is switched off on the Checkpoints page" with no link to Checkpoints; "This startup is not in a program you manage." The sidebar still works. | annoying | `src/pages/founder/form.tsx:194-206` |
| 14 | Manager, customer admin | Assessment form on a founder's behalf | Reads the page | Wording for the person filling in | Founder wording: "Loading your assessment…", "Submitting locks this checkpoint; only your program manager can reopen it." (they are that person), "Your … answer". | minor | `src/pages/founder/form.tsx:193`, `:408-409`, `:517`, `:545` |
| 15 | Manager, customer admin | Assessment form, Submit | Submits on a founder's behalf | A confirmation | Navigates to Startups with `state.submitted`, but Startups never reads it, so nothing confirms the submission. | minor | `src/pages/founder/form.tsx:246`; `src/pages/manager/startups.tsx` (no `useLocation`) |
| 16 | Manager, customer admin | Startup page, override form | Opens the override and types a justification | Save override to be enabled | The stage picker starts at the current stage, and Save stays disabled until a different stage is picked; nothing says so (only the length counter is explained). | minor | `src/pages/manager/startup-detail.tsx:406`, `:464` |
| 17 | Manager, customer admin | Evidence preview, review controls | Marks proof Weak or Rejected and presses Save review | It saves | Disabled until the note has 5 characters; nothing on screen says a note is required. | minor | `src/components/collab/review-controls.tsx:70` |
| 18 | Manager with no assigned program | Cohort, Evidence gaps, Startups, Checkpoints, Profiles | Reads "Ask your organisation's PAVE administrator to assign you." | Who that is, or how to reach them | No contact line or button for managers (customer admins get one). | annoying | `src/components/patterns/no-program.tsx:12`, `:24-30` |
| 19 | Manager, customer admin | Profiles | Opens it for a program with no startups; or presses Cohort summary | A next step; or the summary | Empty state has no "Add startups" link (Cohort has one). "Cohort summary" is disabled with no reason when no startup is ready. | minor | `src/pages/manager/profiles.tsx:151`, `:137` |
| 20 | Manager, customer admin | Evidence gaps | Opens it for a program with no startups | A next step | "Every claim above Stage 1 has proof attached, or nothing has been answered yet." with no action. | minor | `src/pages/manager/gaps.tsx:115` |
| 21 | Manager, customer admin | Checkpoints, closed window | Changes the due date | Save date | The date field is editable, but a closed window offers only "Open and email founders", which also emails everyone. | minor | `src/pages/manager/checkpoints.tsx:149`, `:158-160` |
| 22 | Manager, customer admin | Result line after open, resend or invite with no email provider | Reads "They can sign in at /sign-in with this address." | A link or full address | A bare path in plain text. | minor | `src/ops/api.ts:85` |
| 23 | Manager, customer admin | Startups card, Reopen | Reopens a second time | An empty note | The earlier note is still in the box; it is never cleared after a successful reopen. | minor | `src/pages/manager/startups.tsx:577`, `:689` |
| 24 | Manager, customer admin, Merstra admin | Startup page, form, comments | Opens a startup whose program is not the one selected in the top bar | Checkpoint names of that startup's program | Names ("Evaluation" or "Benchmark") come from the selected program's setup. Needs a browser check. | minor | `src/lib/checkpoints.ts:6-8`; `src/pages/founder/form.tsx:40`; `src/pages/manager/startup-detail.tsx:247` |
| 25 | Every role | Any app page after the first session load fails | Opens the app | An error with retry | The failure is only logged; the guard sends them to the normal sign-in form with no message. Needs a browser check. | minor | `src/auth/watch-session.ts:52-57`; `src/pages/guard.tsx:18` |
| 26 | Manager, customer admin, Merstra admin | `/account/privacy` | Reads the page | Wording for their role | "Required · Data notice" shows "No acceptance on record" with no way to accept; the header says "choices … that you can change" when they have none; the line instead of the switches says "If you want to see or remove your data, email … or use the privacy request form" right above a working Download my data button. | minor | `src/pages/account/privacy.tsx:50`, `:78-88`, `:99-101`; `src/account/privacy.ts:63`, `:117` |
| 27 | Manager, customer admin, Merstra admin (lost their role) | "You no longer have access to a startup" | Reads what to do | Wording for their role | "…no longer linked to a startup or a program. Ask your program manager to add you again." is founder wording. Sign out works. | minor | `src/founder/profile.ts:114-118`; `src/pages/section.tsx:34` |
| 28 | Customer admin | Sidebar | Looks for Cohort, Evidence gaps or Profiles | Menu items | None: the customer admin nav has Programs, Managers, Startups and Checkpoints only, though the routes allow the role. Bulk profiles and the cohort summary are reachable only by typing `/manager/profiles`. | annoying | `src/components/shell/nav.ts:142-183`; `src/App.tsx:86-91` |
| 29 | Customer admin | `/customer` program card | Reads "Someone missing? Invite them on the Managers page first." | A link | Plain text, not a link. | minor | `src/pages/customer/programs.tsx:95` |
| 30 | Customer admin | `/customer` program card | Opens the manager picker when the organisation has no members to assign | An accurate placeholder | "Everyone is already assigned", also when nobody exists. Needs a browser check (the admin may be listed). | minor | `src/pages/customer/programs.tsx:90` |
| 31 | Customer admin | Startups, Delete startup | Confirms the delete | A "Deleted." confirmation | The notice sits inside the card that is removed on reload, so it may never be seen. Needs a browser check. | minor | `src/pages/manager/startups.tsx:709`, `:720` |
| 32 | Merstra admin | Startup page, "View answers" on a checkpoint not yet submitted | Opens the answers | A read-only view | The form is fully editable (autosave, upload, comment, Submit), but the database refuses every Merstra admin write: saves fail with a Retry that can never succeed, and Submit fails. The app itself says Merstra admins only read. | annoying | `src/pages/founder/form.tsx:74-77`; `src/pages/manager/startup-detail.tsx:90`; `src/manager/shared.tsx:8-11`; `supabase/migrations/20261217120000_checkpoint_setup.sql:41-45` |
| 33 | Merstra admin | Assessment form, submitted or switched-off checkpoint | Reads "Reopen it from the Startups page to change it." or "It is switched off on the Checkpoints page." | To be able to go there | The Merstra admin cannot open Startups or Checkpoints (route excludes the role) and has no reopen action. | annoying | `src/pages/founder/form.tsx:261`, `:201`; `src/App.tsx:93-96` |
| 34 | Merstra admin | `/admin/audit` | Load fails; presses Apply or Clear to retry | It loads again | Nothing reloads: Apply sets the same filter object, so the effect keyed on `[tab, applied, page]` does not run. The error notice has no Try again and shows the raw error text. | annoying | `src/pages/admin/audit.tsx:37-62`, `:65-72`, `:161-162` |
| 35 | Merstra admin | Access gate on a startup page | Load fails | Try again | "The startup could not be loaded. Reload the page." with only "Back to cohort". | minor | `src/components/admin/access-gate.tsx:76-79` |
| 36 | Merstra admin | `/admin/programs`, create program | Reads "Reload the page to see it in the program bar." | The new program to be selectable | It is not in the bar until a full reload, and then the bar selects the first program, not the new one. | minor | `src/pages/admin/programs.tsx:191`; `src/auth/session.tsx:133` |
| 37 | Merstra admin | `/admin/programs`, Add manager | Sends invitations that all fail | The typed addresses kept | The box is cleared either way; the failed addresses are listed below, so they can be retyped. | minor | `src/pages/admin/programs.tsx:93` |

## Checked and clean

- **Sign-in:** keeps the typed email on error, handles expired links, and has "Use a different email".
- **Consent screen:** errors shown, and Continue can be pressed again; "Not now, sign out" works.
- **`/account/privacy`:**
  - load failure has Try again;
  - each switch shows Saving and Saved, and on failure shows "Not saved. Your earlier choice is kept." with Retry;
  - Download my data has Try again;
  - the privacy request form and Privacy Policy links go to real routes.
- **`/privacy-request`:** typed text is kept on field and server errors; failure shows the contact line.
- **`/unsubscribe`:** has a missing-token message, can be tried again after a failure, and links to sign-in.
- **Email settings switch:** a failed save shows a message and keeps the value.
- **Remove founder:** the only founder cannot be removed, and the reason is shown.
- **Invite and add startup:** keep typed text on failure.
- **CSV import:** held invites can be retried.
- **Checkpoint setup:** asks before switching a checkpoint off; shows saved and error notices; has retry on load error.
- **Open and close checkpoints:** a partial email failure is reported.
- **Cohort:** has retry, "Add startups" and clear filters.
- **Profiles:** single and bulk generate can be retried.
- **Delete stored profile:** shown to the Merstra admin only, with a confirm step.
- **Delete startup with stored profiles:** explains that a Merstra admin must delete those first.
- **Links per role:** no link to `/manager/startups` or `/manager/checkpoints` is shown to a Merstra admin, and no `/admin/*` link to a customer admin.
- **Unknown paths:** unknown `/founder/*`, `/manager/*`, `/customer/*` and `/admin/*` addresses go to the role's home; the not-found page links to the role's home.

## Missing actions (not dead ends, noted for completeness)

No screen offers these, but no text on screen promises them either:
- **Merstra admin:** changing a program's status or organisation, and deleting a program. `admin_update_program` exists in the database but nothing in `src` calls it. New programs are always created as active (`src/ops/api.ts:192`).
- **Customer admins and the program's managers:** changing a program's name, dates or sector tags. `/customer` is read-only apart from assigning managers.

## The five most important fixes

1. **Reopen and evidence requests while the window is closed** (rows 1, 12). Founders get an email asking them to act and cannot. Either have the reopen and request flows check the window and offer to open it (or say it is closed), or let a reopened checkpoint be edited while closed. This needs a product decision because it touches `founder_can_edit`.
2. **Merstra admin answers view** (rows 32, 33). Make the form read-only for the Merstra admin (`adminView` in `src/pages/founder/form.tsx:77` should lock it). Replace the "Reopen it from the Startups page" and "Checkpoints page" text for that role.
3. **Try again on every load error** (rows 5, 13, 34, 35). Use the existing `LoadState` / `onRetry` pattern on the founder screens, the manager form, the audit page and the access gate. Fix the audit page so Apply always reloads.
4. **The founder "Evidence" menu item** (row 4). It is a permanent placeholder that says "No evidence uploaded" even after uploads. Remove it until there is a page, or build the list.
5. **Customer admin navigation** (row 28). Add Cohort, Evidence gaps and Profiles to the customer admin menu, since the routes already allow the role. Without them, bulk profiles and the cohort summary are hidden.

## Counts

| Severity | Count | Of which "needs a browser check" |
|---|---|---|
| Blocker | 2 (one cause, seen from the founder and manager sides) | 0 |
| Annoying | 11 | 1 |
| Minor | 24 | 5 |
| **Total** | **37** | **6** |
