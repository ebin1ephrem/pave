# Keeping old results when the framework version changes: developer spec

For: the `launch` branch, before the move from framework version 1 to 1.1 goes live.

## The decision (Merstra, 14 December 2026)

When the framework version changes, old data is kept: every stored score, every manager override and every generated startup profile. A checkpoint that was submitted under one version keeps the result it got under that version unless a manager chooses to rescore it.

## What happens today

| Data | Kept? | Problem |
|---|---|---|
| Score rows (`scores`) | Yes. Signed-in users cannot update or delete them, and `record_scores` only adds rows. | Opening the results page rescores **every** submitted checkpoint under the current rules. A Benchmark submitted under version 1 gets a new version 1.1 row, and the app shows that one. The old row is still stored but no longer shown. |
| Overrides (`overrides`) | Yes. Users cannot update or delete them. | An override points at one score row. Once a newer row exists, the override shows "no longer applies". |
| Startup profiles (`reports` + PDF files) | Until someone deletes them. | Managers can delete profiles, and `launch` adds "delete earlier versions". The PDF and the `reports` row do not say which framework version a profile was made under. |

## 1. Scores: keep the version a checkpoint was submitted under

`checkpoints.framework_version` is set when the founder submits (`submit_checkpoint`).

1. In `src/manager/results.ts` / `computeEnrollment`: a submitted checkpoint whose `framework_version` is not the current `FRAMEWORK_VERSION` is **not recomputed**. Use its latest stored score row with that version: stage, confidence, rationale, evidence used and missing. Don't send a row for it to `record_scores`.
2. A checkpoint submitted under the current version is scored as today.
3. A later checkpoint under the new version uses the stored result of the earlier checkpoint as its anchor, as today.
4. A checkpoint that is reopened and submitted again takes the current version, and is scored under it.
5. Show the version on each checkpoint result, for example "Scored under VPAF 1".

## 2. Rescoring is a manager's choice

1. Add a "Rescore under VPAF 1.1" action for one startup, and "Rescore all" for a program. A confirm dialog says that stored results and profiles are kept and new rows are added.
2. Rescoring writes new score rows under the new version and updates `checkpoints.framework_version` for that checkpoint. Do this through a security definer function that checks `manages_enrollment`. Old rows stay.
3. Record each rescore in the audit log.
4. **Overrides on rescore:** if the new system stage for a dimension equals the old one, copy the override to the new row: same manager stage and justification, plus the note "Carried over from VPAF 1". If the stage changed, the old override stays stored and shows "no longer applies; system stage changed from X to Y on rescoring". Never delete an override.

## 3. Startup profiles: never lost

1. Add `framework_version text` to `reports` (migration). Fill it when a profile is generated. Existing rows: set it to `'1'`.
2. Print the version in the PDF footer: "VPAF 1.1". Also show it in the stored-profiles list.
3. Managers and customer admins can no longer delete profiles. Change `reports_delete` and the storage delete policy to Merstra admin only, and remove the delete buttons, including "delete earlier versions", for everyone else. Keep the grouping of earlier versions under the latest one.
4. Deleting a program or an enrollment cascades to `reports` rows but leaves the PDF files in storage. Block deleting a program or enrollment that has stored profiles. A Merstra admin must delete its profiles first, which removes the files too.

## 4. Benchmark to Endline across versions

If the Benchmark and the Endline were scored under different versions, the delta page and the PDF delta page show one line: "Benchmark scored under VPAF 1, Endline under VPAF 1.1. Part of the change may come from the rule change." Don't hide the delta.

## 5. Tests

1. Benchmark submitted under 1, current version 1.1: loading results adds no new score row for it, and shows the stored version 1 result.
2. Midline submitted under 1.1 anchors on the stored version 1 Benchmark.
3. Rescore: new rows under 1.1, old rows still present, checkpoint version updated, audit row written.
4. Rescore with an unchanged stage carries the override over; with a changed stage, the old override is kept and marked, and no new override is created.
5. A manager or customer admin cannot delete a profile (row or file). A Merstra admin can.
6. A generated profile stores its framework version and prints it in the footer.
7. Deleting a program with stored profiles is refused.
8. The cross-version delta note shows only when the two versions differ.

## Production today

Checked 14 December 2026: 18 sample scores (all version 1), 0 overrides, 1 sample tenant. Nothing real is at risk yet, but this has to be in place before real programs run.
