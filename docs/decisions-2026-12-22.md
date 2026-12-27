# PAVE: Ebin's decisions, 22 Dec 2026

Answers to the open questions in "PAVE: questions for Ebin and Mittu" (20–21 Dec). Read together with Mittu's answers of 21 Dec. Where the two differ, this file is newer.

## Launch day (22–23 Dec)

1. **Legal text: no lawyer for launch.** Merstra writes its own Privacy Policy, Terms and consent wording. It must describe exactly what the app does. A lawyer review follows in January. The demo, sample and contact forms go live with it.
2. **Company named in the Privacy Policy and Terms:** Merstra Consulting Pvt. Ltd. The framework stays © Merstra Foundation. Consulting's registered address is still to come from Mittu.
3. **Repository:** Ebin makes it private today. Straight after, Gangotri redeploys to prove Hostinger's Git deploy still works. A private repository needs the GitHub connection re-authorised in Hostinger, or a deploy key.
4. **Hostinger:** deploys automatically from `main`. Merging the launch pull request puts the site live. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and the Turnstile site key in Hostinger.
5. **Supabase Pro:** approved. Ebin pays by card before the migrations run. Invoice details for Merstra Consulting are added later.
6. **Database password:** Ebin resets it today, before the Pro upgrade.
7. **Resend:** Ebin gives Gangotri access to the getpave.si DNS settings today. The fallback to the Brevo webhook at noon on 22 Dec still stands.
8. **hello@getpave.si from 24 Dec to 1 Jan:** Ebin answers it.
9. **Launch pull request:** Gangotri opens it today. Ebin reviews it on the morning of 23 Dec. Merge only after the migrations and server functions are on production.
10. **Sample data on production:** delete the sample organisation, its program, startups, scores, test accounts and files on 23 Dec, after the backup.
11. **Secrets in the repository:** a scan of every branch and its full history found no secret keys, only the publishable key, which is meant to be public. Rotating keys is still good practice after the repository goes private.

## Product and content

12. **Proof rule:** keep it. A typed answer covers Stages 2–3; attached proof is required from Stage 4. Reword the site and PDF: no "every stage is backed by proof".
13. **Stat strip:** "200 startups assessed · 7 programs · 4 incubators" stays. Ebin confirms all were assessed with VPAF. Keep the list behind each figure.
14. **"In practice" figures:** scored with VPAF. Publish with the approved source line.
15. **Google Analytics 4: live on 23 Dec.** Public site only, never in the app. It loads only after Accept on the cookie banner; nothing loads after Reject. The privacy text and cookie notice name Google Analytics, its cookies, how long they last and the transfer to Google in the US. Update the build check that currently fails on analytics code so that it allows only this.
16. **Research use: the program decides, from launch.**
    - Founders no longer opt in or out. The consent screen becomes a notice: "Your program has agreed that anonymised results are used for Merstra's research."
    - The pricing page wording ("programs contribute anonymised data") stays.
    - Every program agreement, iHub's included, must contain the research clause.
    - The per-founder and per-startup research choices are removed.
17. **Pricing page:** hide "free for eligible programs in emerging markets" and "our team can conduct Benchmark, Midline and Endline assessments".
18. **Marketing choice:** not shown until a newsletter exists.
19. **Public pages** may say "six dimensions and nine stages" and show sample stage chips. Stage wording, tests and proof lists stay private.
20. **Data rights at launch:** "Download my data" as a file. Deletion goes through the privacy request form, handled by Merstra. Self-service delete comes in January.
21. **Founder's data download:** leave out manager review notes and overrides.
22. **Privacy request reply time:** within 14 days.
23. **Contact form:** keep the optional phone or WhatsApp field. The privacy text says why it is collected and that it is kept 12 months.

## Retention (write into the privacy text; the automatic deletion job can come in January)

| Data | Kept |
|---|---|
| Demo, sample, footer and contact leads | 12 months after the request |
| Privacy requests | 24 months after handling |
| Consent history | While the account exists, then 3 years |
| Audit log and admin access log | Not deleted automatically |
| Unaccepted founder invitations | Expire after 30 days, deleted after 90 |
| Assessment data and evidence | Until deletion is requested |
| Unused accounts | No automatic removal |
| Email preferences and unsubscribe records | Kept after account deletion |

## Screens and timing

24. **Missing admin screens: before 23 Dec.** Merstra admin: change a program's status and organisation, and delete it. Customer admin: edit a program's name, dates and sector tags. If time runs out, these slip first; the database function covers them meanwhile.
25. **"Ask a question" step window:** in the UI release (24–26 Dec), with the proposed wording.
26. **Reopening a checkpoint with a closed window:** blocked at launch. From January, reopening opens the window automatically.
27. **Trademark check on PAVE, VPAF and "Venture Progression Assessment":** skipped for now.

## Still open

- Merstra Consulting Pvt. Ltd.: CIN, registered address, GST number (Mittu).
- Final logo (launch with the text wordmark).
- "The climb" home page story (Mittu to see a mock first).
- Visual style: clean versus soft raised cards (mock both; ship clean if undecided).
