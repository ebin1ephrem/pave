# PAVE — project memory

## Product
- PAVE is the Venture Progression Assessment tool. It runs on Merstra's Venture Progression Assessment Framework (VPAF). The output report is the Venture Progression Profile (VPP).
- Banned vocabulary: the legacy product name, its dimension codes, and every third-party framework name are listed in `/framework/banned-terms.txt`. None of them may appear anywhere in code, UI copy, seed data, comments or docs. That file is the single place the terms are listed. Only it, `/docs/audit.md` (which quotes the legacy code) and `/public/.htaccess` (which must name legacy URLs to redirect them) are excluded from the banned-term grep (`npm run check:banned`). After a build, `npm run check:bundle` checks the shipped JS/CSS/HTML too.
- Framework shape: 6 dimensions x 9 stages.
  - Dimensions: Customer (CUS), Product (PRD), Business Model (BIZ), Moat (MOT), Team (TEA), Capital (CAP).
  - Stages are numbers only, shown as "Stage 1" to "Stage 9". Never give stages names and never call them "levels".
  - Bands: Explore (1-3), Validate (4-6), Scale (7-9).
- All framework wording must be written fresh from the behavioural criteria in `/framework/source-notes.md`. Do not reproduce or paraphrase descriptor text from any published framework.

## Users
- Merstra admin (platform owner), Customer (tenant: incubator / accelerator / university / government), Program manager, Founder.
- A startup can be enrolled in several programs; each enrollment has its own independent assessments.
- Only the Merstra admin creates or deletes programs, and only the Merstra admin changes a program's status or tenant (`admin_update_program`). Customer admins and the program's managers may change only its name, dates and sector tags, and its checkpoint setup through `set_checkpoint_setup`.
- A framework version change never deletes or replaces old results. Stored scores, overrides and startup profiles are kept; a submitted checkpoint keeps the version it was scored under until a manager rescores it. Only the Merstra admin can delete a profile. See `docs/version-retention-spec.md`.

## Checkpoints
- Benchmark, Midline, Endline. Reported delta is always Benchmark -> Endline.
- Each program chooses its checkpoints (`programs.checkpoint_setup`): all three (default), Benchmark + Endline, or Evaluation only. Benchmark is always on. In an Evaluation-only program the Benchmark is shown as "Evaluation" and becomes "Benchmark" again when Midline or Endline is switched on. Switched-off checkpoints keep their data but are hidden; change the setup only through `set_checkpoint_setup`.

## Stack
- React + TypeScript + Vite, Tailwind, shadcn/ui, Supabase (Postgres, Auth, Storage, RLS). PDF generation in the browser (jsPDF, lazy-loaded).

## Working rules
- Small commits, one feature per prompt. Write tests for the scoring engine before UI.
- Ask before adding any dependency not listed above.
