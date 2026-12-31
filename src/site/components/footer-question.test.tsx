import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FooterQuestion } from "@/site/demo-request";
import { FOOTER_STEPS, firstErrorField, moveBack, moveForward, stepAnnouncement, stepErrors, stepOf, stepProgress } from "@/site/footer-steps";
import { FooterQuestionForm } from "./footer-question";

const ROOT = join(__dirname, "..", "..", "..");
const render = (open: boolean, step = 0) =>
  renderToStaticMarkup(<MemoryRouter><FooterQuestionForm defaultOpen={open} defaultStep={step} /></MemoryRouter>);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("footer question form", () => {
  it("on an ordinary page view shows only the button: no form, no Turnstile, nothing from Cloudflare", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
    const html = render(false);
    expect(html).toContain(">Ask a question</button>");
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("<form");
    expect(html).not.toContain("data-turnstile");
    expect(html).not.toContain("cloudflare");
  });

  it("Cloudflare's script can only load from the Turnstile widget, which mounts only inside the open form", () => {
    // turnstile.ts is the one module that names Cloudflare (see no-tracking.test.ts); its loader is
    // called only from TurnstileWidget's mount effect, and only the open panel renders the widget.
    const callers = sources(join(ROOT, "src"))
      .filter((p) => /\bloadTurnstile\(/.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p).replaceAll("\\", "/"));
    expect(callers.sort()).toEqual(["src/site/components/turnstile-widget.tsx", "src/site/turnstile.ts"]);
    const widget = readFileSync(join(__dirname, "turnstile-widget.tsx"), "utf8");
    expect(widget).toMatch(/useEffect\(\(\) => \{[\s\S]*?loadTurnstile\(\)/);
    const form = readFileSync(join(__dirname, "footer-question.tsx"), "utf8");
    expect(form).toContain("{open ? <QuestionPanel");
    expect(form.indexOf("<TurnstileWidget")).toBeGreaterThan(form.indexOf("function QuestionPanel"));
  });

  it("when open, has a label on every field across the steps, the honeypot, consent with a privacy link and the footer Turnstile check", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
    const steps = [0, 1, 2].map((n) => render(true, n));
    expect(steps[0]).toContain('aria-expanded="true"');
    for (const [step, id, label] of [[0, "footer-q-message", "Your question *"], [1, "footer-q-workEmail", "Email *"], [1, "footer-q-fullName", "Name (optional)"]] as const) {
      expect(steps[step]).toContain(`for="${id}"`);
      expect(steps[step]).toContain(`id="${id}"`);
      expect(steps[step]).toContain(label);
    }
    expect(steps[2]).toMatch(/<input id="footer-q-consent" type="checkbox"/);
    expect(steps[2]).toContain('href="/privacy"');
    expect(steps[2]).toContain('data-turnstile="footer"');
    expect(steps[0]).toMatch(/maxlength="2000"/i);
    for (const html of steps) {
      expect(html).toContain('name="website"');
      expect(html).toContain("Close the question form");
    }
  });

  it("without a site key the open form renders no widget (the server then refuses, as on the demo page)", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(render(true)).not.toContain("data-turnstile");
  });
});

const SOURCE = readFileSync(join(__dirname, "footer-question.tsx"), "utf8");
const CSS = readFileSync(join(ROOT, "src", "index.css"), "utf8");
const VALID: FooterQuestion = { fullName: "Ada", workEmail: "ada@example.org", message: "How long does it take?", consent: true };
const EMPTY_FORM: FooterQuestion = { fullName: "", workEmail: "", message: "", consent: false };

describe("footer question form: three steps", () => {
  it("has the question, then who you are, then consent and send", () => {
    expect(FOOTER_STEPS.map((s) => s.title)).toEqual(["Your question", "Who you are", "Consent and send"]);
    expect(FOOTER_STEPS.map((s) => s.fields)).toEqual([["message"], ["workEmail", "fullName"], ["consent"]]);
    // Every field of the form is on exactly one step.
    expect(FOOTER_STEPS.flatMap((s) => s.fields).sort()).toEqual(Object.keys(EMPTY_FORM).sort());
  });

  it("shows only the current step's fields, so Tab never reaches a hidden one", () => {
    const [one, two, three] = [0, 1, 2].map((n) => render(true, n));
    expect(one).toContain('id="footer-q-message"');
    expect(one).not.toMatch(/id="footer-q-(workEmail|fullName|consent)"/);
    expect(two).toMatch(/id="footer-q-workEmail"[\s\S]*id="footer-q-fullName"/);
    expect(two).not.toMatch(/id="footer-q-(message|consent)"/);
    expect(three).toContain('id="footer-q-consent"');
    expect(three).not.toMatch(/id="footer-q-(message|workEmail|fullName)"/);
    for (const html of [one, two, three]) expect(html).not.toMatch(/hidden=""|display:\s*none|tabindex="-1"[^>]*id="footer-q-(message|workEmail|fullName|consent)"/);
  });

  it("shows Step n of 3, announced politely with the step's name, and a thin accent progress bar", () => {
    for (const n of [0, 1, 2]) {
      const html = render(true, n);
      expect(html).toMatch(new RegExp(`<p aria-live="polite" aria-atomic="true"[^>]*>Step ${n + 1} of 3<span class="sr-only">: ${FOOTER_STEPS[n]!.title}</span></p>`));
      expect(html).toContain(`class="footer-progress-fill h-full rounded-full bg-accent ring-1 ring-ink ring-inset" style="width:${stepProgress(n)}%"`);
      expect(html).toMatch(/<div aria-hidden="true" class="mt-2 h-1\.5 [^"]*bg-line"/);
    }
    expect([0, 1, 2].map(stepProgress)).toEqual([33, 67, 100]);
    expect(stepAnnouncement(1)).toBe("Step 2 of 3: Who you are");
  });

  it("has Next on the first two steps, Back from the second, and Send question only on the last", () => {
    const [one, two, three] = [0, 1, 2].map((n) => render(true, n));
    expect(one).toMatch(/<button[^>]*type="submit"[^>]*>Next<\/button>/);
    expect(one).not.toContain(">Back</button>");
    expect(one).not.toContain("Send question");
    expect(two).toMatch(/<button[^>]*type="button"[^>]*>Back<\/button>/);
    expect(two).toMatch(/<button[^>]*type="submit"[^>]*>Next<\/button>/);
    expect(three).toMatch(/<button[^>]*type="button"[^>]*>Back<\/button>/);
    expect(three).toMatch(/<button[^>]*type="submit"[^>]*>Send question<\/button>/);
    expect(three).not.toContain(">Next</button>");
  });

  it("shows the Turnstile check only on the last step", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
    expect(render(true, 0)).not.toContain("data-turnstile");
    expect(render(true, 1)).not.toContain("data-turnstile");
    expect(render(true, 2)).toContain('data-turnstile="footer"');
  });
});

describe("footer question form: checking each step", () => {
  it("Next checks only the current step's fields, with the same messages as before", () => {
    expect(stepErrors(EMPTY_FORM, 0)).toEqual({ message: "This field is required." });
    expect(stepErrors(EMPTY_FORM, 1)).toEqual({ workEmail: "Please enter your email." });
    expect(stepErrors(EMPTY_FORM, 2)).toEqual({ consent: "This field is required." });
    expect(stepErrors({ ...EMPTY_FORM, fullName: "x".repeat(201) }, 1)).toEqual({ workEmail: "Please enter your email.", fullName: "Please shorten this." });
    expect(stepErrors({ ...EMPTY_FORM, message: "x".repeat(2001) }, 0)).toEqual({ message: "Please shorten this." });
  });

  it("stays on a step with an error and points at its first field; moves on when the step is filled in", () => {
    expect(moveForward(EMPTY_FORM, 0)).toEqual({ type: "stay", focus: "message" });
    // An empty email on step 2 does not stop step 1.
    expect(moveForward({ ...EMPTY_FORM, message: "Hi" }, 0)).toEqual({ type: "advance", step: 1 });
    expect(moveForward({ ...EMPTY_FORM, message: "Hi" }, 1)).toEqual({ type: "stay", focus: "workEmail" });
    expect(moveForward({ ...VALID, consent: false }, 1)).toEqual({ type: "advance", step: 2 });
    expect(moveForward({ ...VALID, consent: false }, 2)).toEqual({ type: "stay", focus: "consent" });
  });

  it("sends only from the last step, and only when every field is valid", () => {
    expect(moveForward(VALID, 0)).toEqual({ type: "advance", step: 1 });
    expect(moveForward(VALID, 1)).toEqual({ type: "advance", step: 2 });
    expect(moveForward(VALID, 2)).toEqual({ type: "submit" });
    // An earlier field emptied after Back is caught on the last step and taken back to.
    expect(moveForward({ ...VALID, message: " " }, 2)).toEqual({ type: "stay", focus: "message" });
    expect(stepOf("message")).toBe(0);
    expect(stepOf("workEmail")).toBe(1);
    expect(stepOf("consent")).toBe(2);
  });

  it("finds the first error in form order, so a server error goes to its step", () => {
    expect(firstErrorField({ consent: "x", workEmail: "y" })).toBe("workEmail");
    expect(firstErrorField({ consent: "x", message: "y" })).toBe("message");
    expect(firstErrorField({})).toBeNull();
    expect(SOURCE).toContain("showErrors(result.errors as FooterQuestionErrors);");
  });

  it("goes back one step at a time and never skips a step", () => {
    expect(moveBack(2)).toBe(1);
    expect(moveBack(1)).toBe(0);
    expect(moveBack(0)).toBe(0);
    for (const step of [0, 1]) {
      const move = moveForward(VALID, step);
      expect(move).toEqual({ type: "advance", step: step + 1 });
    }
  });
});

describe("footer question form: keyboard and focus", () => {
  it("moves on with Enter: Next is the form's submit button, so Enter in a field goes forward", () => {
    expect(SOURCE).toMatch(/<form onSubmit=\{onSubmit\}/);
    expect(SOURCE).toContain('<Button type="submit">Next</Button>');
    // The question is a text box: Enter makes a new line there, and Ctrl+Enter or Cmd+Enter moves on.
    expect(SOURCE).toMatch(/e\.key === "Enter" && \(e\.ctrlKey \|\| e\.metaKey\)[\s\S]*?requestSubmit\(\)/);
  });

  it("still closes with Escape, from any step", () => {
    expect(SOURCE).toContain('if (e.key === "Escape") onClose();');
    expect(SOURCE).toMatch(/<div\s+id=\{id\}\s+onKeyDown=\{onKeyDown\}/);
  });

  it("focuses the first field on open, the new step's heading on each move, and the first error when a step fails", () => {
    expect(SOURCE).toMatch(/const first = FOOTER_STEPS\[defaultStep\]!\.fields\[0\]!;\s*document\.getElementById\(fieldId\(first\)\)\?\.focus\(\);/);
    expect(SOURCE).toContain('goTo(move.step, "heading");');
    expect(SOURCE).toContain('goTo(moveBack(step), "heading")');
    expect(SOURCE).toContain("if (first) goTo(stepOf(first), first);");
    expect(SOURCE).toMatch(/if \(focusTarget\.to === "heading"\) headingRef\.current\?\.focus\(\);\s*else document\.getElementById\(fieldId\(focusTarget\.to\)\)\?\.focus\(\);/);
    // The heading can take focus from script but is not a Tab stop of its own.
    expect(render(true, 1)).toMatch(/<h2 id="[^"]+-step-heading" tabindex="-1"[^>]*>Who you are<\/h2>/);
  });
});

describe("footer question form: motion", () => {
  const block = CSS.slice(CSS.indexOf("Footer question steps"), CSS.indexOf("@keyframes footer-step-in"));
  const keyframes = CSS.slice(CSS.indexOf("@keyframes footer-step-in"), CSS.indexOf("}", CSS.indexOf("}", CSS.indexOf("@keyframes footer-step-in")) + 1) + 1);

  it("fades and slides each new step in once, within 200ms, and grows the bar within 200ms", () => {
    expect(block).toMatch(/\.footer-step \{\s*animation: footer-step-in 160ms var\(--ease-out\) both;/);
    expect(block).toMatch(/\.footer-progress-fill \{\s*transition: width 200ms var\(--ease-out\);/);
    for (const ms of block.match(/(\d+)ms/g) ?? []) expect(Number.parseInt(ms, 10)).toBeLessThanOrEqual(200);
    expect(block).not.toMatch(/infinite|alternate|iteration-count/);
    expect(keyframes).toMatch(/opacity: 0;\s*transform: translateX\(var\(--footer-step-from, 8px\)\);/);
    // Remounting on each step plays it once: the step container is keyed by the step.
    expect(SOURCE).toContain('<div key={step} data-direction={direction} className="footer-step grid gap-4">');
  });

  it("has no motion with reduced motion: both rules sit inside the no-preference query", () => {
    expect(block).toMatch(/@media screen and \(prefers-reduced-motion: no-preference\) \{[\s\S]*\.footer-step \{[\s\S]*\.footer-progress-fill \{/);
    const outside = CSS.replace(block, "");
    expect(outside).not.toMatch(/\.footer-step|\.footer-progress-fill/);
  });

  it("adds no new colour, gradient or glow", () => {
    expect(block + keyframes).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|gradient|box-shadow|filter|glow/i);
  });
});

describe("footer question form: what is sent", () => {
  it("still sends the same four fields through submitFooterQuestion, with the same extras", () => {
    expect(SOURCE).toMatch(/submitFooterQuestion\(form, \{\s*honeypot,\s*language: navigator\.language \|\| null,\s*utm: utmFrom\(window\.location\.search\),\s*turnstileToken: token \?\? "",\s*\}\)/);
    expect(SOURCE.match(/submitFooterQuestion\(/g)).toHaveLength(1);
  });

  it("checks every field once more and waits for the spam check before sending", () => {
    expect(SOURCE).toMatch(/if \(showErrors\(validateFooterQuestion\(form\)\)\) return;\s*if \(siteKey && !token\) return setCheckPending\(true\);/);
  });
});
