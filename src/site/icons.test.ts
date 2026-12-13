import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("site icons", () => {
  const html = read("index.html");

  it("links the svg, 32px png and apple-touch icons and the manifest", () => {
    expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
    expect(html).toContain('<link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/apple-touch-icon.png" sizes="180x180" />');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });

  it("lists the svg after the png so browsers that read svg prefer it", () => {
    expect(html.indexOf("/favicon.svg")).toBeGreaterThan(html.indexOf("/favicon-32.png"));
  });

  it("has a manifest with 192px and 512px icons", () => {
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as { icons: { src: string; sizes: string }[] };
    expect(manifest.icons.map((i) => [i.src, i.sizes])).toEqual([
      ["/icon-192.png", "192x192"],
      ["/icon-512.png", "512x512"],
    ]);
  });

  it("draws the favicon in the brand ink and accent", () => {
    const svg = read("public/favicon.svg");
    expect(svg).toContain('fill="#151515"');
    expect(svg).toContain('fill="#b9ff5a"');
    expect(svg).toMatch(/<rect[^>]*rx="\d+"/);
  });
});
