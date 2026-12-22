import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Details } from "./profile";

const startup = (website: string | null) => ({ id: "s1", name: "Sample Venture", sector: null, website, founded_year: null, programIds: [] });
const render = (website: string | null) => renderToStaticMarkup(<Details startup={startup(website)} programName={null} />);

describe("the startup's website on the founder profile", () => {
  it("is a link for an https or http address", () => {
    expect(render("https://startup.io")).toContain('<a href="https://startup.io" target="_blank" rel="noreferrer"');
    expect(render("http://startup.io")).toContain('href="http://startup.io"');
  });

  it("is never a link for any other scheme: the stored text is shown as plain text", () => {
    for (const bad of ["javascript:alert(1)", "data:text/html,x", "startup.io"]) {
      const html = render(bad);
      expect(html, bad).not.toContain("<a ");
      expect(html, bad).not.toContain("href=");
    }
  });
});
