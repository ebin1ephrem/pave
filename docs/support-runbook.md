# Cohort support runbook

For the Merstra person supporting founders and program managers during a cohort. Every fix below is something the app allows today. Where it does not, the step says so. Never change data by hand in the database; the SQL here only reads.

## Who can do what

| Role | Can |
|---|---|
| Founder | Ask for a sign-in link; fill in and submit an open checkpoint; upload evidence until they submit; add a co-founder (5 founders at most). |
| Program manager | For their assigned programs only: add startups, invite or resend to founders, set due dates, open and close checkpoints, reopen a submitted checkpoint, override a score. |
| Customer admin | Everything a manager can, in every program of their organisation; invite managers and assign or remove them; delete a startup. |
| Merstra admin | Create organisations and programs; delete stored profiles (Profiles page); read the audit log. |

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

## 9. Privacy requests (access, correction, deletion)

- **Fix:** do not handle these in the app. Forward the request to hello@merstra.com. Requests are not self-service yet; this is expected to change on 21 Dec.
- **Tell them:** "Thank you, we have passed your request to our privacy contact at Merstra. They will reply to you directly."

## 10. A founder disputes a score

- **Check:** on the startup's page, each stage shows its rationale and evidence.
- **How overrides work:** a manager can override a stage with a written justification of at least 50 characters. The system score is kept alongside the override, not replaced, and the change is recorded in the audit log.
- **Fix:** the manager reviews the evidence and either overrides with a justification, or asks the founder for more evidence (reopen if needed, case 5).
- **Tell them:** "Your program manager will review the evidence behind that stage. If it changes, the original score and the reason for the change are both kept on record."

## 11. A founder says they stopped getting reminders

- **Who asks:** a founder or a manager.
- **Check:** the founder signs in and opens Profile, then Email settings. "Reminder emails" shows On or Off. It is Off if they turned it off there, pressed "Stop reminder emails" after the "Stop these reminders" link in a reminder, or pressed their mail app's "Unsubscribe" button on a reminder.
- **Fix:** the founder turns "Reminder emails" back on. Reminders start again from the next daily run (09:00 IST), for any checkpoint still due. Support cannot change this setting for them.
- **Only reminders can be turned off.** Invitations, evidence requests and "checkpoint opened" emails always go out. If one of those is missing, follow case 3.
- **If the setting is On and reminders still do not arrive:** follow case 3. Reminders go only for an open checkpoint with a due date that the startup has not submitted, 7 days before, 3 days before and once when overdue.
- **Tell them:** "Reminder emails can be turned off under Email settings on your Profile page. Turn them back on there and you will get them again from tomorrow. Invitations and other messages about your assessment always arrive."

## 12. A founder stopped getting ALL our emails

- **Who asks:** a founder or a manager. Invitations, sign-in links and reminders all stop arriving, though the badge on Startups may still say Sent.
- **Why it happens:** the address is on Brevo's block list. Before our own Unsubscribe header was added, one press of Gmail's "Unsubscribe" button on any PAVE email put the address there, and Brevo then blocks every later email to it. Since then, the button on a reminder turns off reminders only, and on any other email it sends a message to hello@merstra.com, so new blocks should not happen. A bounce or a spam complaint can still block an address.
- **Check:** in Brevo, open the transactional email log and search for the founder's address. Look for "Unsubscribed" or "Blocked" against the latest emails.
- **Fix:**
  1. Remove the address from Brevo's blocked contacts: Settings, then Transactional, then Emails blocked or unsubscribed contacts, delete the address.
     This applies only while service emails go through Brevo; if Resend is in use, check the Resend dashboard for suppressed addresses instead.
  2. Resend: the manager presses Resend on the founder's line on Startups. For a sign-in link, the founder can also press "Send sign-in link" on the sign-in page.
  3. If they only wanted fewer reminders, point them to case 11 so they can turn reminders off without blocking anything.
- **Tell them:** "Your address was blocked by our email service after an Unsubscribe click. We have removed the block and sent your email again. To stop only reminder emails, use Email settings on your Profile page."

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

## Gaps found

- Correcting a misspelled founder email in place. Today it means inviting the right address and removing the wrong one (case 2).
- Removing a startup from one program only (delete removes it from all).
- Seeing reminder and checkpoint email status on a screen. Only invitation status shows.
- Changing a person's role.
- A Merstra admin deleting a startup from a screen. Only customer admins see Delete.
- Help with an evidence upload that fails for no visible reason.
- Self-service privacy requests.

## Ask Ebin

1. How do we remove a wrong or departed founder, given the 5-founder cap?
2. Who corrects a founder's email address, and how?
3. How is a startup taken out of one program without deleting it everywhere?
4. Should support have a screen for reminder email status, instead of database reads?
5. Do founders see manager overrides and their justification?
6. How long does a sign-in link stay valid on production?
