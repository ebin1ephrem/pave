import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressMeter } from "./progress-meter";

describe("ProgressMeter", () => {
  it("is a named progressbar with its values, and writes the count out", () => {
    const html = renderToStaticMarkup(<ProgressMeter value={23} max={50} label="Questions answered" text="23 of 50 answered" />);
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Questions answered"');
    expect(html).toContain('aria-valuemin="0"');
    expect(html).toContain('aria-valuemax="50"');
    expect(html).toContain('aria-valuenow="23"');
    expect(html).toContain('aria-valuetext="23 of 50 answered"');
    expect(html).toContain(">23 of 50 answered</span>"); // visible, not colour alone
    expect(html).toContain("width:46%");
  });

  it("does not animate the fill for people who ask for reduced motion", () => {
    const html = renderToStaticMarkup(<ProgressMeter value={1} max={2} label="x" />);
    expect(html).toContain("motion-reduce:transition-none");
  });

  it("keeps values in range, and an empty bank shows an empty bar", () => {
    const over = renderToStaticMarkup(<ProgressMeter value={60} max={50} label="x" />);
    expect(over).toContain('aria-valuenow="50"');
    expect(over).toContain("width:100%");
    expect(renderToStaticMarkup(<ProgressMeter value={0} max={0} label="x" />)).toContain("width:0%");
  });

  it("as decoration (inside a step tab) has no role and is hidden from assistive technology", () => {
    const html = renderToStaticMarkup(<ProgressMeter decorative slim value={3} max={8} label="Customer answered" />);
    expect(html).not.toContain("progressbar");
    expect(html).toContain('aria-hidden="true"');
  });
});
