# Hexagon chart: developer spec

Add a hexagon (radar) chart of the six dimension stages to the Venture Progression Profile.
It sits **next to** the existing bar chart. It does not replace it.

Reference image: `docs/hexagon-chart-example.png` (Sample venture 2, Benchmark, sample data).

## 1. Where it goes

| Place | File | Required |
|---|---|---|
| Profile PDF, page 2 ("Where the venture stands"), below the bars | `src/reports/pdf.ts`, `renderStartupProfile` | Yes |
| Founder overview, above the six dimension cards | `src/pages/founder/overview.tsx` | Optional, phase 2 |
| Manager startup page, header area | `src/pages/manager/startup-detail.tsx` | Optional, phase 2 |

Do not add it to the cohort summary. Many overlaid shapes are unreadable.

## 2. Data

- Use the **final stage** of each dimension: the system stage, or the manager's override where one exists.
  - In the PDF: `StartupProfile.dimensions[i].stage` (built in `src/reports/content.ts`).
  - In the app: `DimensionResult.finalStage` (from `src/manager/compute.ts`).
- Stages are whole numbers from 1 to 9. Never interpolate or average them on the chart.
- Draw only for a **submitted** checkpoint. If a checkpoint is not submitted, don't draw the chart.

## 3. Geometry

Put this in a new pure module, `src/reports/hexagon.ts`, so it can be unit tested without drawing.

- A regular hexagon, centre `(cx, cy)`, outer radius = 9 units. One unit = one stage.
- Six spokes from the centre to the corners, one per dimension, in this fixed order starting at the top and going clockwise:
  1. Customer (CUS)
  2. Product (PRD)
  3. Business Model (BIZ)
  4. Moat (MOT)
  5. Team (TEA)
  6. Capital (CAP)

  Use the order of `DIMENSIONS` in `framework/schema.ts`. Never reorder by score.
- Spoke `i` (0 to 5) is at angle `θi = 90° − 60° × i`.
- The point for stage `s` on spoke `i`, in screen coordinates (y grows downward):
  ```
  x = cx + s × unit × cos(θi)
  y = cy − s × unit × sin(θi)
  ```
- The result shape is the polygon through the six points, in spoke order, closed.
- Gridlines are hexagons at radius 1 to 9, drawn with the same formula and `s` = 1 to 9. Use hexagons, not circles.

Suggested exports:
```ts
export function spokeAngle(i: number): number;                  // radians
export function point(i: number, stage: number, cx: number, cy: number, unit: number): [number, number];
export function polygon(stages: number[], cx: number, cy: number, unit: number): [number, number][];
```

## 4. Look (PAVE tokens, `design/tokens.md`)

| Element | Style |
|---|---|
| Band fills | Explore (radius 0 to 3) `#ececec`; Validate (3 to 6) `#f6f7f4`; Scale (6 to 9) `#f4fbe8` |
| Gridlines 1, 2, 4, 5, 7, 8 | `#dedede`, 0.8px (0.2 mm in the PDF) |
| Gridlines 3, 6, 9 (band edges) | `#9a9a9a`, 1.4px (0.35 mm) |
| Spokes | `#cfcfcf`, 1px |
| Result shape | Fill accent `#b9ff5a` at 55% opacity; outline ink `#151515`, 2px (0.5 mm), round joins |
| Points | Ink `#151515` dots, radius 5px (1.2 mm), 2px white ring |
| Stage numbers 1 to 9 | Not drawn. They crowded the centre of the chart and collided with the points; the label at each corner already carries the stage ("Stage n"). |
| Dimension labels | Just outside each corner: the name in Inter SemiBold, with "Stage n" below it in muted grey |
| Legend | Explore · Stages 1–3, Validate · Stages 4–6, Scale · Stages 7–9 |
| Footnote | "Shape shows balance; area is not a score." |

In jsPDF: draw polygons with `doc.lines(...)` and `closed = true`. Set the fill opacity with `doc.setGState(new doc.GState({ opacity: 0.55 }))`, then reset it to 1. Use the Inter fonts already registered in `newDoc()`.

In the app: plain inline SVG in a React component. No new chart library. Per `CLAUDE.md`, ask before adding any dependency.

## 5. Rules that must hold

- Stages are shown as "Stage 1" to "Stage 9". Never name a stage and never use the word "level" anywhere: code, labels or comments. `npm run check:banned` must pass.
- **Do not show or compute the area of the shape as a score.** Area depends on adjacent pairs of stages and on spoke order, so it misrepresents progress. The headline numbers stay the **average stage** and the **bottleneck**, as now.
- Keep the spoke order identical on every chart so charts can be compared.
- When a manager override changed a stage, plot the overridden stage. The bar chart already marks it as "adjusted". There's no extra marking on the hexagon.
- Text uses the text colours (ink and muted). Never colour text with the accent.
- Midline and Endline comparisons: phase 2 only. If added, draw Benchmark as a dashed outline with no fill and Endline as the filled shape. The reported change is always Benchmark to Endline; never compare with Midline.

## 6. Tests

Add `src/reports/hexagon.test.ts` (vitest):

1. Customer at stage 9 sits straight above the centre: `point(0, 9, 0, 0, 1)` returns `[0, -9]`.
2. Moat at stage 9 sits straight below: `point(3, 9, 0, 0, 1)` returns `[0, 9]`, within floating-point tolerance.
3. Every stage on every spoke is exactly `stage × unit` from the centre.
4. All six stages equal 9 give the outer hexagon, with a side length of 9 units.
5. `polygon` returns 6 points, in `DIMENSIONS` order.
6. Out-of-range input (0, 10 or a non-integer) throws an error. Callers must pass final stages from 1 to 9.

## 7. Acceptance checks

- `npm run typecheck`, `npm test`, `npm run check:banned`, `npm run build` and `npm run check:bundle` all pass.
- A generated profile PDF shows the hexagon on page 2 without pushing the bar chart off the page. If space runs out, give the hexagon its own page straight after the bars.
- Check visually with three startups: all stages low (1 to 2), mixed (for example 1, 4, 3, 2, 1, 2), and all high (7 to 9). Labels and stage numbers must not overlap points or each other.
- Check the PDF on screen and printed in black and white. The shape must still be readable from the outline and dots alone.
