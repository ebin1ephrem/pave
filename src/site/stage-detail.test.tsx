import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PROOF_ONLY_LINE, SHOW_STAGE_DETAIL } from "./config";
import * as detail from "./stage-detail-content";

const HELD_BACK_FRAMEWORK = "Early stages are answered in writing. Later stages need attached proof that a program manager can open. The full scoring rules will be published after independent review.";
const HELD_BACK_DIMENSIONS = "Full stage detail published after independent review.";

/** Every sentence in the held-back module. */
const heldBackText: string[] = [
  ...Object.values(detail.STAGE_EXAMPLES).flatMap((list) => list.map((e) => e.text)),
  ...Object.values(detail.TYPICAL_EVIDENCE),
  ...detail.SCORING_RULES,
  ...detail.CHECKPOINT_RULES.map((r) => r.text),
  detail.HOME_SCORING_LINE,
  ...detail.PRODUCT_SCORING_RULES,
];

/** The three pages, rendered with SHOW_STAGE_DETAIL set to `show`. */
async function render(show: boolean): Promise<Record<"framework" | "home" | "product", string>> {
  vi.resetModules();
  vi.doMock("./config", async (orig) => ({ ...(await orig<object>()), SHOW_STAGE_DETAIL: show }));
  const pages: Record<string, ComponentType> = {
    framework: (await import("./pages/framework")).default,
    home: (await import("./pages/home")).default,
    product: (await import("./pages/product")).default,
  };
  const html = (C: ComponentType) => renderToStaticMarkup(<MemoryRouter><C /></MemoryRouter>).replaceAll("&#x27;", "'");
  return { framework: html(pages.framework!), home: html(pages.home!), product: html(pages.product!) };
}

afterEach(() => {
  vi.doUnmock("./config");
});

describe("SHOW_STAGE_DETAIL", () => {
  it("is off until the independent review, as a plain constant the bundler can fold", () => {
    expect(SHOW_STAGE_DETAIL).toBe(false);
    expect(readFileSync(join(__dirname, "config.ts"), "utf8")).toMatch(/^export const SHOW_STAGE_DETAIL = (false|true);$/m);
  });

  it("only the three pages import the held-back module", () => {
    const users = ["pages/framework.tsx", "pages/home.tsx", "pages/product.tsx", "content.ts", "components/visuals.tsx", "pages/faq.tsx"]
      .filter((f) => readFileSync(join(__dirname, f), "utf8").includes('from "@/site/stage-detail-content"'));
    expect(users).toEqual(["pages/framework.tsx", "pages/home.tsx", "pages/product.tsx"]);
  });
});

describe("with stage detail off (now)", () => {
  it("shows none of the held-back text on framework, home or product", async () => {
    const pages = await render(false);
    for (const [page, html] of Object.entries(pages)) {
      for (const text of heldBackText) expect(html.includes(text), `${page}: "${text}"`).toBe(false);
    }
  });

  it("framework page: names and summaries stay, the review notes replace the detail, Reported change stays", async () => {
    const { framework } = await render(false);
    expect(framework).toContain(HELD_BACK_DIMENSIONS);
    expect(framework).toContain(HELD_BACK_FRAMEWORK);
    expect(framework).not.toContain("Stage 1, Stage 5 and Stage 9 are shown as examples");
    expect(framework).not.toContain("Typical evidence");
    expect(framework).not.toContain("Measuring change fairly.");
    expect(framework).toContain("Reported change");
    expect(framework).toContain("Always Benchmark to Endline.");
    for (const name of ["Customer", "Product", "Business Model", "Moat", "Team", "Capital"]) expect(framework).toContain(`>${name}</h3>`);
    expect(framework).toContain("From an idea to something that runs reliably at commercial volume.");
    expect(framework).toContain("Six dimensions, nine stages, three bands.");
  });

  it("home: the three-rule block is gone and the scoring line is softened", async () => {
    const { home } = await render(false);
    expect(home).not.toContain("A founder who says less has not gone backwards.");
    expect(home).toContain(PROOF_ONLY_LINE);
  });

  it("product: the scoring rules become the one sentence, the other points stay", async () => {
    const { product } = await render(false);
    expect(product).toContain(PROOF_ONLY_LINE);
    expect(product).toContain("Managers can override any score with a written justification.");
  });
});

describe("with stage detail on (after the review)", () => {
  it("shows every held-back sentence again and none of the review notes", async () => {
    const pages = await render(true);
    const all = Object.values(pages).join("\n");
    for (const text of heldBackText) expect(all.includes(text), text).toBe(true);
    expect(all).not.toContain(HELD_BACK_DIMENSIONS);
    expect(all).not.toContain(HELD_BACK_FRAMEWORK);
    expect(pages.framework).toContain("Stage 1, Stage 5 and Stage 9 are shown as examples. The full stage tests appear in the product.");
    expect(pages.home).toContain("A founder who says less has not gone backwards.");
  });
});
