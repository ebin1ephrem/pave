import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CookieNotice, SettingsPanel } from "./cookie-notice";

// With no stored choice (no browser storage here) the notice shows its first view.
const html = renderToStaticMarkup(<CookieNotice />);
const buttonsIn = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map((m) => ({ attrs: m[1]!, label: m[2]! }));
const buttons = buttonsIn(html);
const classOf = (attrs: string) => /class="([^"]*)"/.exec(attrs)?.[1] ?? "";

const panelProps = (over: Partial<Parameters<typeof SettingsPanel>[0]> = {}) => ({
  ids: "t",
  draftAnalytics: false,
  onToggle: vi.fn(),
  onDecide: vi.fn(),
  onCancel: vi.fn(),
  ...over,
});
const panelHtml = renderToStaticMarkup(<SettingsPanel {...panelProps()} />);
const panelButtons = buttonsIn(panelHtml).filter((b) => !/role="switch"/.test(b.attrs));

/** The panel's buttons as elements, so their click handlers can be called without a browser. */
function clickables(node: ReactNode, out = new Map<string, () => void>()): Map<string, () => void> {
  if (Array.isArray(node)) node.forEach((n) => clickables(n, out));
  else if (isValidElement<{ children?: ReactNode; onClick?: () => void }>(node)) {
    const { children, onClick } = node.props;
    if (typeof children === "string" && onClick) out.set(children, onClick);
    clickables(children, out);
  }
  return out;
}
const press = (props: ReturnType<typeof panelProps>, label: string) => {
  const click = clickables(SettingsPanel(props)).get(label);
  expect(click, label).toBeTypeOf("function");
  click!();
};

describe("cookie notice", () => {
  it("offers Accept, Reject and Settings", () => {
    expect(buttons.map((b) => b.label)).toEqual(["Accept", "Reject", "Settings"]);
  });

  it("gives the three choices equal weight: identical classes, none filled or highlighted", () => {
    const classes = buttons.map((b) => classOf(b.attrs));
    expect(new Set(classes).size).toBe(1);
    expect(classes[0]).not.toMatch(/\bbg-(ink|accent)\b/);
  });

  it("Settings panel: Accept, Reject, Save and Cancel all have the same look as the banner's choices", () => {
    expect(panelButtons.map((b) => b.label)).toEqual(["Accept", "Reject", "Save", "Cancel"]);
    const classes = new Set([...panelButtons, ...buttons].map((b) => classOf(b.attrs)));
    expect(classes.size).toBe(1);
    expect([...classes][0]).not.toMatch(/\bbg-(ink|accent)\b/);
  });

  it("Settings panel: Accept saves analytics on, whatever the switch shows", () => {
    for (const draftAnalytics of [false, true]) {
      const props = panelProps({ draftAnalytics });
      press(props, "Accept");
      expect(props.onDecide).toHaveBeenCalledExactlyOnceWith(true);
      expect(props.onCancel).not.toHaveBeenCalled();
    }
  });

  it("Settings panel: Reject saves analytics off, whatever the switch shows", () => {
    for (const draftAnalytics of [false, true]) {
      const props = panelProps({ draftAnalytics });
      press(props, "Reject");
      expect(props.onDecide).toHaveBeenCalledExactlyOnceWith(false);
      expect(props.onCancel).not.toHaveBeenCalled();
    }
  });

  it("Settings panel: Save stores the switch as shown, and Cancel saves nothing", () => {
    for (const draftAnalytics of [false, true]) {
      const props = panelProps({ draftAnalytics });
      press(props, "Save");
      expect(props.onDecide).toHaveBeenCalledExactlyOnceWith(draftAnalytics);
    }
    const props = panelProps();
    press(props, "Cancel");
    expect(props.onCancel).toHaveBeenCalledOnce();
    expect(props.onDecide).not.toHaveBeenCalled();
  });

  it("every choice in the panel goes through the same save-and-close as the banner", () => {
    const src = readFileSync(join(__dirname, "cookie-notice.tsx"), "utf8");
    expect(src).toContain("onDecide={decide}");
    // Saved, then announced so analytics can start or stop at once, then closed.
    expect(src).toMatch(/const decide = \(analytics: boolean\) => \{\s*saveConsent\(browserStorage\(\), analytics\);\s*window\.dispatchEvent\(new Event\(CONSENT_CHANGED_EVENT\)\);\s*dispatch\(\{ type: "decided" \}\);/);
  });

  it("names Google Analytics, says it sets cookies and that the data goes to Google, and that it waits for Accept", () => {
    expect(html).toContain("Google Analytics");
    expect(html).toContain("It sets cookies that last up to 2 years");
    expect(html).toContain("the data goes to Google in the United States");
    expect(html).toContain("Nothing runs unless you accept.");
    expect(html).not.toContain("We do not use analytics today.");
  });

  it("shows its final wording, with no pending marker", () => {
    expect(html).not.toContain("Cookie wording with legal");
    expect(html).not.toContain("data-pending");
  });

  it("closes Settings with Escape and moves focus into and out of the panel", () => {
    const src = readFileSync(join(__dirname, "cookie-notice.tsx"), "utf8");
    expect(src).toMatch(/e\.key === "Escape" && state\.view === "settings"/);
    expect(src).toContain("panelHeading.current?.focus()");
    expect(src).toContain("settingsButton.current?.focus()");
  });

  it("has a Cookie settings link in the site footer that reopens the panel", () => {
    const layout = readFileSync(join(__dirname, "site-layout.tsx"), "utf8");
    expect(layout).toMatch(/onClick=\{openCookieSettings\}[\s\S]{0,300}Cookie settings/);
  });
});

describe("the notice on a phone", () => {
  it("has 16px words and buttons of 14px or more at 1.5, in at most 35 percent of the screen; wider windows keep their sizes", () => {
    expect(html).toMatch(/<p class="text-\[13\.5px\] leading-relaxed text-ink max-sm:text-\[16px\] max-sm:leading-normal">/);
    expect(html).toContain("max-sm:max-h-[35svh] max-sm:overflow-y-auto");
    expect(buttons.length).toBeGreaterThan(1);
    for (const b of [...buttons, ...panelButtons]) expect(classOf(b.attrs), b.label).toMatch(/max-sm:text-\[14px\] max-sm:leading-normal/);
    // Only the phone's own variants were added to what a wider window reads.
    expect(panelHtml).toContain("text-[12.5px] leading-relaxed text-muted max-sm:text-[14px]");
  });
});
