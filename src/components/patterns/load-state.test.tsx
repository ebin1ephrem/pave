import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LOAD_FAILED, LoadState } from "./notice";

const render = (props: { loading?: boolean; error?: string | null; onRetry?: () => void }) =>
  renderToStaticMarkup(
    <LoadState loading={props.loading ?? false} error={props.error ?? null} onRetry={props.onRetry}>
      <p>Rows</p>
    </LoadState>,
  );

describe("LoadState", () => {
  it("shows a plain sentence, never the raw database or network text", () => {
    const html = render({ error: 'new row violates row-level security policy for table "programs"' });
    expect(html).toContain(LOAD_FAILED);
    expect(html).toContain("Something went wrong loading this. Check your connection and try again.");
    expect(html).not.toContain("row-level security");
    expect(html).not.toContain("Rows");
  });
  it("offers Try again only when given onRetry", () => {
    expect(render({ error: "TypeError: Failed to fetch", onRetry: () => undefined })).toContain("Try again");
    expect(render({ error: "TypeError: Failed to fetch" })).not.toContain("Try again");
  });
  it("shows loading, then the content", () => {
    expect(render({ loading: true })).toContain("Loading…");
    expect(render({})).toContain("Rows");
  });
});
