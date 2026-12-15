# Unproven lower stages: developer spec

## The decision

- **System score:** the stage is **not capped**. If proof passes Stage 5 but Stages 2 to 4 have no proof, the system score stays Stage 5. Confidence is **LOW**, and a plain note lists the unproven stages.
- **Manager:** the manager may lower the stage to the highest *unbroken* stage using the existing override tool. The system score is never changed, the manager's stage shows beside it, and a justification of at least 50 characters is required. **No new override code is needed.**

## Definitions

- **Proven stage:** a stage from 2 to 9 whose stage test is met by proof that is accepted, pending review or weak. Rejected proof doesn't count. Stage 1 needs no proof and is always proven.
  - **Stages 2 and 3 only:** a real written answer that meets the stage test also makes the stage proven. "Real" means the answer already counts under rules 5 and 6 (not blank, placeholder or template text, and not contradicted). From Stage 4 up, a written answer alone never makes a stage proven.
  - A chosen option with no typed text is not a written answer and does not cover a stage (rule 5). Decided 15 December 2026.
  - A stage that is proven only by a written answer does not raise confidence. Confidence still comes from the proof for the awarded stage, as today.
- **Unproven lower stages:** for awarded stage `S`, every stage from 2 to `S − 1` that is not proven.
- **Unbroken stage:** the highest stage `U` such that every stage from 2 to `U` is proven. If Stage 2 is unproven, `U` is 1.

> Decided by Merstra on 14 December 2026: a real written answer covers Stages 2 and 3. Reason: with proof-only, 24 of 39 rehearsal startups showed LOW because of unproven lower stages, mostly on Product and Team, which would make LOW too common to mean anything. Early Explore work rarely leaves attachable proof; from Stage 4 up it does, so proof stays required there.

## 1. Framework text (do this first)

The written rule currently says the opposite of the decision. In `framework/source-notes.md`, replace rule 9 with:

> 9. Proof at a stage is accepted even when lower stages lack their own proof. The gap sets confidence to LOW and the unproven stages are listed. A manager may lower the stage to the highest unbroken stage with a written justification. For Stages 2 and 3, a real written answer that meets the stage test counts as covering the stage; from Stage 4 up, only proof does.

In `docs/scoring.md`, update the row about "Stages cannot be skipped" in the open-choices table to describe the new behaviour. Bump the framework version in `framework/vpaf.v1.json` (minor version) so stored scores record which rule they were made under.

## 2. Scoring engine (`src/scoring/engine.ts`): tests first

Per `CLAUDE.md`, write the tests in section 6 before changing any code.

1. After the awarded stage is found (the loop at about line 240), check every stage from 2 to `computed − 1` with the existing `checkStage(...)` and the same evidence pool. Collect the stages whose test is not met into `unprovenBelow: number[]`. Compute `unbroken`.
2. Add both to `DimensionScore`:
   ```ts
   /** Stages below the awarded one with no proof of their own (empty when unbroken). */
   unprovenBelow: number[];
   /** Highest stage reached with no gap below it. */
   unbrokenStage: number;
   ```
3. **Critical: the gap must not trigger the checkpoint hold.** Today, `confidence === "LOW"` at Midline or Endline holds the dimension at the previous checkpoint's stage (`held = "low_confidence"`, about line 283). If the gap feeds into that check, a startup that really proved a higher stage gets frozen, which contradicts "not capped". Fix this with **two separate confidence values**. Don't rely on the order of the lines: a later edit that moves them would bring the freeze back without anyone noticing.

   Today one variable does both jobs:
   ```ts
   let confidence: Confidence =
     mode === "strong" ? "HIGH" : mode === "pending" || mode === "weak" ? "MEDIUM" : "LOW";
   if (contradictions.length > 0) confidence = "LOW";
   ...
   } else if (confidence === "LOW") {        // the hold rule reads it
     stage = anchor.stage;
     held = "low_confidence";
   ```

   Change it to:
   ```ts
   // Confidence in the proof behind the awarded stage. Only this drives the checkpoint hold.
   let proofConfidence: Confidence =
     mode === "strong" ? "HIGH" : mode === "pending" || mode === "weak" ? "MEDIUM" : "LOW";
   if (contradictions.length > 0) proofConfidence = "LOW";

   // ... anchor block unchanged, except it reads `proofConfidence === "LOW"` instead of `confidence === "LOW"` ...

   // Gaps below the awarded stage lower the confidence shown to people. They never hold or cap the stage.
   const confidence: Confidence =
     unprovenBelow.length > 0 && stage > unbrokenStage ? "LOW" : proofConfidence;
   ```
   - Return `confidence` in `DimensionScore` as today. Badges, the PDF and the gap list need no change.
   - The hold rule (`held = "low_confidence"`) may only ever read `proofConfidence`. Add a code comment saying so.
   - Don't lower the stage. The engine never caps.
4. Add the note to the end of the rationale, in plain words:
   - One stage: `Stage 3 has no proof of its own.`
   - Several: `Stages 2, 3 and 4 have no proof of their own. A manager may lower this to Stage 1.`
   - Use numbers only. Never name a stage and never use the word "level".
5. Weak-proof rule: if the awarded stage came from weak proof (scored one lower), check gaps against the scored stage, not the stage the proof passed.

## 3. Evidence gaps page

Managers must be able to find these cases without opening every startup.

- `src/manager/compute.ts`: add a gap issue type `"unproven_below"` to `GapIssue`. In `computeEnrollment` (or a helper next to `findGaps`), add one gap per dimension where `unprovenBelow` is not empty. `claimedStage` is the awarded stage, and the gap should list the missing stages and the proof types they need, taken from `VPAF` stage `evidence_groups`.
- `src/manager/shared.tsx`: `ISSUE_LABEL.unproven_below = "Unproven lower stages"`.
- `src/pages/manager/gaps.tsx`: add it to the `ISSUES` filter chips and to the CSV export.
- `src/pages/manager/startup-detail.tsx`: in each dimension block, show the note and the "unbroken stage" next to the system score. Put a hint by the override form: "To lower this to the unbroken stage, choose Stage `U`."

## 4. Wording that must change

LOW used to mean only "the stage rests on a written answer". It now also means "proven stage, gaps below". Update every explanation:

| Where | Change |
|---|---|
| `src/reports/pdf.ts`, profile page paragraph about confidence (about line 287) | "…low when the stage rests on a written answer alone, or when stages below it have no proof of their own." |
| `src/reports/content.ts`, `dimensionSection` | Put the unproven-stages note in the "Why this stage" bullets, and list the missing lower-stage proof under "Evidence missing" |
| Founder overview (`src/pages/founder/overview.tsx`) | Under the dimension card, "To strengthen Stage `S`, attach proof for Stages …" |
| `docs/scoring.md` | The confidence rule and the new rule |

## 5. Things that must not change

- The override tool: keep the 50-character minimum, never alter the system score, and continue showing the manager's stage beside it.
- Benchmark to Endline change still uses final stages (with overrides applied).
- The anchor, ratchet and decline rules keep working exactly as now.
- Founders can't override.

## 6. Tests (`src/scoring/engine.test.ts`)

1. Proof passes Stage 5 and Stages 2 to 4 have none: the stage is 5, confidence LOW, `unprovenBelow = [2, 3, 4]`, `unbrokenStage = 1`, and the rationale lists Stages 2, 3 and 4.
2. Proof for every stage from 2 to 5: the stage is 5, confidence unchanged (HIGH if all accepted), `unprovenBelow = []`, `unbrokenStage = 5`.
3. Only Stage 3 is missing: `unprovenBelow = [3]`, `unbrokenStage = 2`.
4. Rejected proof at Stage 4 counts as unproven. Weak or pending proof counts as proven.
5. **Hold regression:** Benchmark is at Stage 3 with no gaps. Midline has accepted proof passing Stage 5 and no proof for Stage 4. The result must be Stage 5 (not held at 3), confidence LOW, `held` null, and the note saying Stage 4 has no proof of its own.
5b. **The hold still works:** Benchmark is at Stage 3. At Midline, Stage 4 rests on a written answer only, so the proof confidence is LOW. The result must be held at Stage 3 with `held = "low_confidence"`, exactly as today. This shows the fix didn't switch the hold off.
3b. **Written answers cover Stages 2 and 3:** proof passes Stage 5; Stages 2 and 3 have real written answers only; Stage 4 has nothing. `unprovenBelow = [4]`, `unbrokenStage = 3`, confidence LOW, and the note names Stage 4 only.
3c. **Not from Stage 4 up:** proof passes Stage 5; Stages 2 and 3 have real written answers; Stage 4 has a written answer only. `unprovenBelow = [4]`, `unbrokenStage = 3`.
3d. **Placeholder text doesn't cover:** proof passes Stage 5; Stage 2 has placeholder text only; Stages 3 and 4 have proof. `unprovenBelow = [2]`, `unbrokenStage = 1`.
3e. **No confidence gain:** proof passes Stage 5 and is weak; Stages 2 and 3 have written answers, Stage 4 has proof. Confidence is MEDIUM (from the weak proof), not raised, and `unprovenBelow = []`.
6. A narrative-only Stage 3 (no proof anywhere) behaves as it does today: Stage 3, LOW, held logic unchanged, and no gap note duplicating the "written answer only" text.
7. An override to `unbrokenStage` with a 50-character justification applies, and the system score row is unchanged.
8. `findGaps` / `computeEnrollment` returns one `unproven_below` gap for the dimension in test 1.

## 7. Data and rollout

- New score rows will be written for dimensions whose confidence changes, because `record_scores` saves a row whenever the result differs. **An override that pointed at the old score row will then show as outdated and stop applying.** Checked on production on 14 December 2026: 1 sample tenant, 18 scores (all framework version 1, sample data) and 0 overrides, so this costs nothing now. After launch, any rule change like this needs a note to managers.
- No database migration is needed. The new fields live in the computed result and the rationale text.

## 8. Acceptance checks

- `npm run typecheck`, `npm test` (all old tests plus the new ones), `npm run check:banned`, `npm run build` and `npm run check:bundle` all pass.
- In the browser, a startup with a gap:
  - shows Stage `S` with a red LOW dot and the note;
  - appears on Evidence gaps under "Unproven lower stages";
  - can be lowered with an override to the unbroken stage;
  - shows both stages in the profile PDF.
- A Midline that proves a higher stage with a gap below is **not** held at the Benchmark stage.
