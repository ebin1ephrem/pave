import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProfileChart } from "./visuals";

// Rough width of a label line: 0.62em per character is on the wide side for the site font.
const FONT_SIZE = 11;
const lineWidth = (text: string) => text.length * 0.62 * FONT_SIZE;

describe("the sample profile chart", () => {
  it("keeps every dimension label inside the chart, with Business Model on two lines", () => {
    const size = 300;
    const html = renderToStaticMarkup(<ProfileChart benchmark={[2, 3, 2, 1, 2, 2]} endline={[4, 4, 3, 2, 3, 3]} size={size} />);
    const labels = [...html.matchAll(/<text[^>]* x="([\d.]+)"[^>]*>(.*?)<\/text>/g)];
    expect(labels).toHaveLength(6);
    const lines: string[] = [];
    for (const [, x = "", inner = ""] of labels) {
      const parts = inner.includes("<tspan") ? [...inner.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map((m) => m[1] ?? "") : [inner];
      for (const text of parts) {
        lines.push(text);
        const half = lineWidth(text) / 2;
        expect(Number(x) - half, text).toBeGreaterThan(0);
        expect(Number(x) + half, text).toBeLessThan(size);
      }
    }
    expect(lines).toContain("Business");
    expect(lines).toContain("Model");
  });
});
