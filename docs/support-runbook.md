# Cohort support runbook

For the Merstra person supporting founders and program managers during a cohort. Every fix below is something the app allows today. Where it does not, the step says so. Never change data by hand in the database; the SQL here only reads.

## Who can do what

| Role | Can |
|---|---|
| Founder | Ask for a sign-in link; fill in and submit an open checkpoint; upload evidence until they submit; add a co-founder (5 founders at most); turn reminder emails on or off (Profile, then Email settings). |
| Program manager | For their assigned programs only: add startups, invite or resend to founders, remove a founder (never the last one), set due dates, open and close checkpoints, choose the program's checkpoints (Checkpoints page: Benchmark, Midline and Endline; Benchmark and Endline; or Evaluation only), reopen a submitted checkpoint, override a score. |
| Customer admin | Everything a manager can, in every program of their organisation; invite managers and assign or remove them; delete a startup. |
| Merstra admin | Create organisations and programs; delete stored profiles (Profiles page); read the audit log. |
| Everyone signed in | On Privacy (`/account/privacy`): read the data notice and press "Download my data" for their own data. Founders, and anyone else who already has a consent record, also turn research and marketing consent on or off there. Nobody can change another person's choices. |

## 1. Lost sign-in link, or the invitation expired

- **Who asks:** a founder.
- **Check:** on Startups, the founder's line shows Sent, Queued, Held, Skipped or Failed (hover the badge for the reason).
- **Fix:** the founder can go to the sign-in page, enter their email and press "Send sign-in link". This only works for an address that was invited. Otherwise the manager presses Resend on the founder's line on Startups.
- **Tell them:** "Go to the PAVE sign-in page, enter the email you were invited with, and press Send sign-in link. Each link works once and expires quickly, so use the newest one."

## 2. Wrong email, or a founder left

- **Who asks:** a manager or a founder.
- **Check:** the founder list on the startup's card on Startups. A startup can have at most 5 founders, and the wrong address counts towards the 5.
- **Fix:** a program manager of the startup's program, or the customer admin, uses the startup's card on Startups.
  - **Removing a founder:** press Remove next to the founder and confirm. They lose access to that startup only. The answers, evidence and scores they added stay with the startup, their account stays, and any invitation to them for that startup that has not gone out yet is cancelled. The removal is recorded in the audit log. They can be invited again at any time.
  - **The last-founder rule:** a startup always keeps at least one founder. When only one is left, Remove is off ("The only founder cannot be removed. Invite another founder first."). Invite the new founder first, then remove the old one.
  - **Correcting a wrong address:** there is no edit option. Invite the right address with "Invite founder" (or the founder uses "Add a co-founder" on their Profile page), then remove the wrong one. If the startup already has 5 founders, remove the wrong address first to free a place; the line above the founder list shows how many places are free.
- **Tell them:** "We have invited the correct address and removed the old one; please sign in with the new address. Everything already entered for your startup is kept."

## 3. Emails are not arriving

- **Who asks:** a founder or a manager.
- **Check:** the badge on the founder's line on Startups. After every send, the app also shows a short result line.
  - **Sent:** the email provider accepted it. Ask the person to check spam.
  - **Skipped, "Reserved test address":** the address ends in example.org or similar, so it can never receive email. Invite the real address.
  - **Skipped, no email provider:** the email service is not set up on this project. Tell Ebin.
  - **Failed:** the reason is in the badge's tooltip. Tell Ebin.
  - **Queued:** waiting to be sent. Opening a checkpoint sends straight away. Reminders are queued every day at 09:00 IST (03:30 UTC), and the hourly job sends anything still queued, 50 at a time.
- **Reminder emails:** these have no screen. Last resort, read-only, by someone with database access:
  `select template, status, detail, created_at, sent_at from public.email_outbox where to_email = 'founder@example.org' order by created_at desc limit 20;`
- **Tell them:** "Please check your spam folder for an email from PAVE. If it is not there, we will send it again within the hour."

## 4. A startup was added by mistake

- **Who asks:** a manager.
- **Check:** whether the startup has stored profiles (Profiles page).
- **Fix:** only a customer admin sees Delete on the startup's card on Startups. They type the startup's name to confirm.
  - **What gets deleted:** every answer, evidence file, score and override, in every program the startup is in. It cannot be undone, so press "Export data" first.
  - **Stored profiles:** if there are any, the delete is refused until a Merstra admin deletes them on the Profiles page.
  - **Removing a startup from just one program:** No screen for this yet: ask Ebin.
- **Tell them:** "Your organisation's administrator can delete the startup from the Startups page; it removes all its data in every program. If it has stored profiles, Merstra deletes those first."

## 5. A founder submitted too early

- **Who asks:** a founder or a manager.
- **Fix:** the manager presses Reopen on the startup's card on Startups, picks the checkpoint, adds an optional note, and presses "Reopen and email founders". The checkpoint goes back to In progress. The founder can edit and submit again while that checkpoint's window is open.
- **Scores:** earlier scores stay stored. After the new submission the checkpoint is scored again under the current framework version. A manager override made on the old score is then shown as no longer applying.
- **Tell them:** "We have reopened your checkpoint; you can change your answers and submit again before the due date. Your earlier results are kept on record."

## 6. Evidence upload fails

- **Check:**
  - Files must be 10 MB or less, and PDF, an image, Word, Excel, PowerPoint, CSV or plain text.
  - Founders can upload only while the checkpoint is not yet submitted. After that, only a manager can add evidence, from "View" or "Fill in" on the card.
  - Where a file is stored is set by the app; nobody types it.
- **Ask the founder:** the file type and size, the exact message on screen, and whether they have already submitted.
- **Fix:** compress the file, save it as PDF, or paste a link instead. If it still fails: No screen for this yet: ask Ebin.
- **Tell them:** "Please upload a PDF or image under 10 MB, or paste a link to the file instead. If you have already submitted, send it to your program manager, who can attach it."

## 7. Change a due date, close or reopen a checkpoint

- **Fix (manager, Checkpoints page):**
  - **New date:** change the date and press "Save date".
  - **Close:** press Close. Founders can no longer submit, and their answers are kept.
  - **Open again:** press "Open and email founders". This emails every founder in the program.
- **Reminders:** sent at 09:00 IST to founders who have not submitted, 7 days and 3 days before the due date, then when overdue, while the checkpoint is open. A new due date gets its own reminders.
- **Tell them:** "The new due date is saved and founders will get reminders before it. Founders who already submitted will not be emailed."

## 8. A manager or customer admin cannot see a startup or program

- **Check:**
  - A manager sees only programs they are assigned to, in their own organisation.
  - A customer admin sees every program in their organisation.
  - A startup appears only in the programs it is enrolled in.
- **Fix:** the customer admin assigns the manager on Programs (Assign; Remove to undo), or invites them on Managers. A program in the wrong organisation is moved by a Merstra admin.
  - **Changing someone's role:** No screen for this yet: ask Ebin.
- **Tell them:** "Your administrator needs to assign you to the program on the Programs page; once done, sign out and in again. If you still cannot see it, reply and we will check your organisation."

## 9. Someone asks to delete or download their data

- **Who asks:** anyone: a founder, a manager, or someone who is not signed in.
- **Download, when they can sign in:** they can do it themselves. Privacy (`/account/privacy`), then "Download my data" (case 16). Point them there first.
- **Where requests come in:** the privacy request form at `/privacy-request`. It is linked from the Privacy page, the Privacy Policy and the site footer.
  - The person picks one of: "See the data you hold about me", "Correct my data", "Download a copy of my data", "Delete my data" or "Withdraw my consent". They also give their email, and optionally their name and details.
  - The page then says "Thank you. We have your request and will reply by email." The requester is not sent any email.
- **How Merstra staff see it:** an email to the privacy inbox (`PRIVACY_NOTIFY_TO`, or `NOTIFY_TO` when that is not set).
  - Subject: "Privacy request (delete): <name, or email when no name was given>". The word in brackets is access, correct, download, delete or withdraw consent.
  - Body: Request, Name, Email, Language, Details, and "Notice shown: <version> on <date>".
  - Reply-to is the requester's address.
- **No admin screen yet.** Requests are stored with the website's other form submissions, but no page shows them.
  - If an expected email did not arrive, check by database read only (someone with database access):
    `select created_at, request_type, work_email, handled_at from public.leads where kind = 'privacy_request' order by created_at desc limit 20;`
  - A second request of the same type from the same email within 24 hours is dropped. The form also takes at most 3 requests a day per email and 5 an hour per IP address.
  - If the function logs say "configuration error: neither PRIVACY_NOTIFY_TO nor NOTIFY_TO is set", the request was stored but nobody was told. Tell Ebin.
- **How to reply:** press Reply on the notification email; it goes to the requester.
  - **Download:** if they have an account, tell them to use "Download my data" (case 16). Otherwise: No screen for this yet: ask Ebin.
  - **Delete:** no screen deletes a person's account or profile. What exists today: removing a founder from a startup (case 2), and deleting a whole startup with all its data (case 4; stored profiles are deleted first by a Merstra admin). For anything else: No screen for this yet: ask Ebin.
- **Marking it handled:** there is no screen or function for this. The request's `handled_at` field exists but stays empty, and this runbook never changes data by hand. Keep a note in the shared log instead: the date received, request type, email, what was done and the date you replied.
- **Tell them:** "Thank you, we have your request. We will reply to this address once it is done, and ask here if we need anything more from you."

## 10. A founder disputes a score

- **Check:** on the startup's page, each stage shows its rationale and any attached proof (Stages 2 and 3 are answered in writing; from Stage 4 an attached proof is required).
- **How overrides work:** a manager can override a stage with a written justification of at least 50 characters. The system score is kept alongside the override, not replaced, and the change is recorded in the audit log.
- **Fix:** the manager reviews the evidence and either overrides with a justification, or asks the founder for more evidence (reopen if needed, case 5).
- **Tell them:** "Your program manager will review what supports that stage. If it changes, the original score and the reason for the change are both kept on record."

## 11. A founder says they stopped getting reminders

- **Who asks:** a founder or a manager.
- **Check:** the founder signs in and opens Profile, then Email settings. "Reminder emails" shows On or Off. It is Off if they turned it off there, pressed "Stop reminder emails" after the "Stop these reminders" link in a reminder, or pressed their mail app's "Unsubscribe" button on a reminder.
- **Fix:** the founder turns "Reminder emails" back on. Reminders start again from the next daily run (09:00 IST), for any checkpoint still due. Support cannot change this setting for them.
- **Only reminders can be turned off.** Invitations, evidence requests and "checkpoint opened" emails always go out. If one of those is missing, follow case 3.
- **If the setting is On and reminders still do not arrive:** follow case 3. Reminders go only for an open checkpoint with a due date that the startup has not submitted, 7 days before, 3 days before and once when overdue.
- **Tell them:** "Reminder emails can be turned off under Email settings on your Profile page. Turn them back on there and you will get them again from tomorrow. Invitations and other messages about your assessment always arrive."

## 12. A founder stopped getting ALL our emails

- **Who asks:** a founder or a manager. Invitations, sign-in links and reminders all stop arriving, though the badge on Startups may still say Sent.
- **Why it happens:** the address is on the email service's block or suppression list. Service emails go through Resend, which adds no Unsubscribe header of its own: the button on a reminder turns off reminders only, and other service emails have no Unsubscribe button. A bounce or a spam complaint can still put an address on Resend's suppression list. Older blocks may still sit in Brevo, from before service email moved off Brevo, and matter again only if `EMAIL_PROVIDER` is switched to `brevo`.
- **Check:**
  1. In the Resend dashboard, open Emails and search for the founder's address. Look for "Bounced", "Complained" or "Suppressed" against the latest emails.
  2. If nothing was sent at all today, look in the Edge Function logs for `daily_quota_exceeded`: Resend's daily limit was reached, and those emails show as failed. Failed emails are not sent again on their own: the next day, the manager presses Resend on Startups for an invitation, and a founder who needs a sign-in link asks for a new one.
  3. Sign-in links go through Supabase Auth's SMTP setting, which also uses Resend, so the same search covers them.
- **Fix:**
  1. Remove the address from Resend's suppression list (in the Resend dashboard, on the email or under Suppressions).
     Only while `EMAIL_PROVIDER` is `brevo`: also remove it from Brevo's blocked contacts (Settings, then Transactional, then Emails blocked or unsubscribed contacts).
  2. Resend: the manager presses Resend on the founder's line on Startups. For a sign-in link, the founder can also press "Send sign-in link" on the sign-in page.
  3. If they only wanted fewer reminders, point them to case 11 so they can turn reminders off without blocking anything.
- **Tell them:** "Our email service had stopped sending to your address. We have removed the block and sent your email again. To stop only reminder emails, use Email settings on your Profile page."

## 13. The page says the link expired or was already used

- **Who asks:** a founder or a manager, after pressing a sign-in or invitation link.
- **What they see:** the sign-in page with "That link has expired or was already used. Enter your email for a new one."
- **Why it happens:** each link works once and expires after 1 hour. A link that was already opened, including by an email scanner, cannot be used again.
- **Fix:** the person enters their email on that same page and presses "Send sign-in link", then uses the newest email. This works only for an address that was invited; otherwise follow case 1.
- **Tell them:** "Each link works once. Enter your email on the sign-in page to get a new one, and use the newest email we send."

## 14. "Not saved" or Retry on the assessment

- **Who asks:** a founder, or a manager filling in on their behalf.
- **What the status next to the questions means:**
  - **Saving…** then **All changes saved:** normal; every answer is stored.
  - **Not saved. Check your connection.** with a **Retry** button: the last answers did not reach the database, usually because the connection dropped. The app tries again on its own after a few seconds and again when the connection comes back. Retry tries at once.
  - **This checkpoint has been closed or submitted. Your last change was not saved.:** the checkpoint was closed, or already submitted (perhaps by a co-founder). Retrying will not help.
- **Fix:**
  - For "Not saved": keep the page open, check the connection and press Retry until it shows "All changes saved". Unsaved answers live only in that open page, so closing or reloading it loses them; the browser warns before leaving. Submit is held back ("… not saved yet. Retry first.") until everything is saved.
  - For "closed or submitted": the manager opens the checkpoint again (case 7) or reopens the submission (case 5), then the founder enters the last change again.
- **Tell them:** "Keep the page open and press Retry once your connection is back; wait for 'All changes saved' before you leave or submit. If it says the checkpoint was closed or submitted, your program manager can reopen it."

## 15. Someone wants to withdraw research or marketing consent

- **Who asks:** usually a founder.
- **Fix:** the person does it themselves. They sign in, open Privacy (in the app's menu, or `/account/privacy`) and turn off "Allow anonymised research use" or "Send me news about PAVE and Merstra" (marketing).
  - "Saved." confirms it. "Not saved. Your earlier choice is kept." with Retry means it did not save; press Retry.
  - Each change is kept in their consent history with its date and wording version.
- **Managers and admins have no switches for other people.** Support, managers, customer admins and Merstra admins cannot change someone's choice for them.
- **Managers and admins themselves:** if they have no consent record, the page shows no switches, only "Your data notice, research and marketing choices apply to founders…" with the privacy contact.
- **The data notice has no switch.** If they want to withdraw more than research or marketing, or cannot sign in (case 1 or 13), they use the privacy request form with "Withdraw my consent". Then follow case 9.
- **Reminder emails are a separate setting** (case 11).
- **Tell them:** "Sign in to PAVE, open Privacy, and turn off the research or news switch. It takes effect as soon as it shows Saved."

## 16. What the "Download my data" file contains

- **Where:** Privacy (`/account/privacy`), then "Download my data". Every signed-in person has it, whatever their role.
  - It saves `pave-my-data-YYYY-MM-DD.json` (the date on their own device) and shows "Saved as …".
  - On failure it shows "Your data could not be downloaded." with Try again.
  - Each download is recorded in the audit log (`my_data_export`, with no values).
- **What it contains:** only the signed-in person's own data.
  - **Profile:** name, email, role names, and when the account was created.
  - **Startups:** each startup they are a founder of, with the date they joined.
  - **Consent:** their current choices and the full history of changes.
  - **Email preferences:** reminders on or off, or empty if they never changed it.
  - **For founders:** for each startup and program, each checkpoint with:
    - its type, status, framework version and submission date;
    - their answers;
    - evidence as file names and links only;
    - scores (stage, confidence, rationale, framework version), but only once the checkpoint is submitted.
  - For a manager or admin who is not a founder, the founder part is empty.
- **What it leaves out:**
  - the evidence files themselves and where they are stored;
  - who else entered, uploaded or reviewed anything;
  - managers' review notes and score overrides;
  - co-founders' details;
  - the audit log;
  - rate-limit and hashed IP data;
  - website form submissions, including privacy requests.
- **If they want something it leaves out:** they send a privacy request ("See the data you hold about me"); follow case 9.
- **Tell them:** "The file holds your profile, your consent choices and, for founders, your answers, evidence links and submitted scores. It does not include files you uploaded or notes written by your program manager. If you need more, send a privacy request."

## Gaps found

- Correcting a misspelled founder email in place. Today it means inviting the right address and removing the wrong one (case 2).
- Removing a startup from one program only (delete removes it from all).
- Seeing reminder and checkpoint email status on a screen. Only invitation status shows.
- Changing a person's role.
- A Merstra admin deleting a startup from a screen. Only customer admins see Delete.
- Help with an evidence upload that fails for no visible reason.
- A screen for privacy requests: reading them and marking them handled. Today they arrive only by email and are tracked in the shared log (case 9).
- Deleting a person's account or profile on request.

## Ask Ebin

1. How is a startup taken out of one program without deleting it everywhere?
2. Should support have a screen for reminder email status, instead of database reads?
3. Do founders see manager overrides and their justification?
4. How long does a sign-in link stay valid on production?
