import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("site icons", () => {
  const html = read("index.html");

  it("links the svg icon and the manifest", () => {
    expect(html).toContain('<link rel="icon" href="/favicon.svg" type="image/svg+xml" />');
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
  });

  // The PNG icons (32px, apple-touch, 192px, 512px) do not exist yet. Add their links back only
  // together with the files.
  it("references only icon files that exist in public/, from index.html and the manifest", () => {
    const fromHtml = [...html.matchAll(/<link[^>]*rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g)].map((m) => m[1] ?? "");
    const manifest = JSON.parse(read("public/manifest.webmanifest")) as { icons: { src: string }[] };
    const all = [...fromHtml, ...manifest.icons.map((i) => i.src)];
    expect(all.length).toBeGreaterThan(0);
    for (const href of all) expect(existsSync(join(ROOT, "public", href)), href).toBe(true);
  });

  it("draws the favicon in the brand ink and accent", () => {
    const svg = read("public/favicon.svg");
    expect(svg).toContain('fill="#151515"');
    expect(svg).toContain('fill="#b9ff5a"');
    expect(svg).toMatch(/<rect[^>]*rx="\d+"/);
  });
});
