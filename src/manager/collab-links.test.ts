import { describe, expect, it } from "vitest";
import { actionProofHref, completeAction, type PlanAction } from "./collab";

const action = (proof_url: string | null) => ({ id: "a1", proof_url, proof_storage_path: null }) as unknown as PlanAction;
const enrollment = { id: "e1", tenant_id: "t1", checkpoints: [] };

describe("plan proof links", () => {
  it("opens only http and https proof links", async () => {
    expect(await actionProofHref(action("https://example.org/proof"))).toBe("https://example.org/proof");
    expect(await actionProofHref(action("javascript:alert(1)"))).toBeNull();
    expect(await actionProofHref(action("data:text/html,x"))).toBeNull();
  });

  it("refuses a proof link that is not http or https before saving anything", async () => {
    for (const bad of ["javascript:alert(1)", "ftp://example.org/x", "example.org"]) {
      await expect(completeAction(action(null), enrollment, "benchmark", { url: bad }), bad).rejects.toThrow(
        "The link must start with http:// or https://.",
      );
    }
  });
});
