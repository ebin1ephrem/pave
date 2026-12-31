import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { confirmKeyAction, SubmitConfirm } from "@/founder/submit-confirm";

const noop = () => undefined;

describe("submit confirmation", () => {
  const html = renderToStaticMarkup(<SubmitConfirm onCancel={noop} onConfirm={noop} />);

  it("is an alert dialog named by its question, so the question is read out", () => {
    const id = /role="alertdialog" aria-labelledby="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`id="${id}"`);
    expect(html).toMatch(new RegExp(`id="${id}"[^>]*>Submit and lock\\?<`));
  });

  it('offers "Not yet" before "Yes, submit"', () => {
    expect(html.indexOf("Not yet")).toBeGreaterThan(-1);
    expect(html.indexOf("Not yet")).toBeLessThan(html.indexOf("Yes, submit"));
  });

  it("Escape acts as Not yet; other keys do nothing", () => {
    expect(confirmKeyAction("Escape")).toBe("cancel");
    expect(confirmKeyAction("Enter")).toBeNull();
    expect(confirmKeyAction("Tab")).toBeNull();
  });

  it("the form uses it and returns focus to Submit on cancel", () => {
    const form = readFileSync("src/pages/founder/form.tsx", "utf8");
    expect(form).toContain("<SubmitConfirm");
    expect(form).toMatch(/<Button\s+ref=\{submitButton\}/);
    expect(form).toMatch(/focusSubmit\.current = true;\s*setConfirming\(false\);/);
    expect(form).toMatch(/if \(!confirming && focusSubmit\.current\) \{\s*focusSubmit\.current = false;\s*submitButton\.current\?\.focus\(\);/);
  });
});
