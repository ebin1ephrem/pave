import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_FILE_NAME } from "@/reports/sample-profile";
import { SHOW_SAMPLE_PROFILE } from "@/site/config";
import { SAMPLE_PROFILE_HREF, SAMPLE_PROFILE_LINK, SAMPLE_PROFILE_LINK_LABEL } from "@/site/data/sample-profile-copy";

const ROOT = join(__dirname, "..", "..", "..");

async function link(on: boolean) {
  vi.resetModules();
  vi.doMock("@/site/config", async (orig) => ({ ...(await orig<object>()), SHOW_SAMPLE_PROFILE: on }));
  const { SampleProfileLink } = await import("./sample-profile-link");
  return renderToStaticMarkup(<SampleProfileLink />);
}
afterEach(() => {
  vi.doUnmock("@/site/config");
  vi.resetModules();
});

const sources = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });

describe("the link to the sample profile", () => {
  it("is off, and draws nothing while it is", async () => {
    expect(SHOW_SAMPLE_PROFILE).toBe(false);
    expect(await link(false)).toBe("");
  });

  it("when on, links to the static file, with a name that starts with its visible words", async () => {
    expect(await link(true)).toBe(`<a href="${SAMPLE_PROFILE_HREF}" type="application/pdf" aria-label="${SAMPLE_PROFILE_LINK_LABEL}">${SAMPLE_PROFILE_LINK}</a>`);
    expect(SAMPLE_PROFILE_LINK_LABEL.startsWith(SAMPLE_PROFILE_LINK)).toBe(true);
    expect(SAMPLE_PROFILE_HREF).toBe(`/${SAMPLE_FILE_NAME}`);
  });

  it("has its PDF in public/ only while it is on; until then the PDF waits in docs/samples/", () => {
    expect(existsSync(join(ROOT, "docs", "samples", SAMPLE_FILE_NAME))).toBe(true);
    expect(readdirSync(join(ROOT, "public")).filter((f) => /sample-profile.*\.pdf$/i.test(f))).toEqual(SHOW_SAMPLE_PROFILE ? [SAMPLE_FILE_NAME] : []);
  });

  it("puts the PDF in public/ only through publish:sample-profile, which no other script runs", () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    expect(scripts["publish:sample-profile"]).toBe("node scripts/publish-sample-profile.mjs");
    expect(Object.keys(scripts).filter((k) => scripts[k]!.includes("publish"))).toEqual(["publish:sample-profile"]);
    expect(readFileSync(join(ROOT, "scripts", "publish-sample-profile.mjs"), "utf8")).toContain(`"${SAMPLE_FILE_NAME}"`);
    expect(readFileSync(join(ROOT, "scripts", "build-sample-profile.mjs"), "utf8")).not.toContain('"public"');
  });

  it("is used by no page yet, and its words are marked pending", () => {
    const users = sources(join(ROOT, "src")).filter((f) => /from "[^"]*sample-profile-link"/.test(readFileSync(f, "utf8")));
    expect(users).toEqual([]);
    const copy = readFileSync(join(ROOT, "src", "site", "data", "sample-profile-copy.ts"), "utf8");
    expect(copy.match(/^export const SAMPLE_PROFILE_LINK\w* = .*\/\/ pending Ebin$/gm)).toHaveLength(2);
  });

  it("has its words and address checked for in the built files while it is off", () => {
    const check = readFileSync(join(ROOT, "scripts", "check-bundle.sh"), "utf8");
    expect(check).toContain(`"${SAMPLE_PROFILE_LINK}"`);
    expect(check).toContain(`"${SAMPLE_FILE_NAME}"`);
  });
});
