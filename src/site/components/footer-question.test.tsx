import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FooterQuestionForm } from "./footer-question";

const ROOT = join(__dirname, "..", "..", "..");
const render = (open: boolean) => renderToStaticMarkup(<MemoryRouter><FooterQuestionForm defaultOpen={open} /></MemoryRouter>);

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

  it("when open, has a label on every field, the honeypot, consent with a privacy link and the footer Turnstile check", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
    const html = render(true);
    expect(html).toContain('aria-expanded="true"');
    for (const [id, label] of [["footer-q-workEmail", "Email *"], ["footer-q-fullName", "Name (optional)"], ["footer-q-message", "Your question *"]]) {
      expect(html).toContain(`for="${id}"`);
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain(label);
    }
    expect(html).toMatch(/<input id="footer-q-consent" type="checkbox"/);
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('name="website"');
    expect(html).toContain('data-turnstile="footer"');
    expect(html).toMatch(/maxlength="2000"/i);
    expect(html).toContain("Close the question form");
  });

  it("without a site key the open form renders no widget (the server then refuses, as on the demo page)", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    expect(render(true)).not.toContain("data-turnstile");
  });
});
