import { describe, expect, it } from "vitest";
import { nameAttributes, upsertContact } from "./crm";

function fakeFetch(...responses: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return responses.shift() ?? new Response("", { status: 500 });
  };
  return Object.assign(fn, { calls });
}

describe("nameAttributes", () => {
  it("splits a full name into Brevo's standard attributes", () => {
    expect(nameAttributes("Asha Rao Menon")).toEqual({ FIRSTNAME: "Asha", LASTNAME: "Rao Menon" });
    expect(nameAttributes("Asha")).toEqual({ FIRSTNAME: "Asha" });
    expect(nameAttributes(null)).toEqual({});
  });
});

describe("upsertContact", () => {
  it("returns the id of a new contact", async () => {
    const f = fakeFetch(new Response('{"id":42}', { status: 201 }));
    expect(await upsertContact("a@example.org", "Asha Rao", "test-key", f)).toEqual({ id: "42", detail: "Contact created" });
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({
      email: "a@example.org",
      updateEnabled: true,
      attributes: { FIRSTNAME: "Asha", LASTNAME: "Rao" },
    });
  });
  it("looks up the id after updating an existing contact", async () => {
    const f = fakeFetch(new Response(null, { status: 204 }), new Response('{"id":7}', { status: 200 }));
    expect(await upsertContact("a+b@example.org", null, "test-key", f)).toEqual({ id: "7", detail: "Contact updated" });
    expect(f.calls[1]!.url).toBe("https://api.brevo.com/v3/contacts/a%2Bb%40example.org?identifierType=email_id");
  });
  it("reports errors without the full address and never throws", async () => {
    const f = fakeFetch(new Response('{"message":"a@example.org invalid"}', { status: 400 }));
    const r = await upsertContact("a@example.org", null, "test-key", f);
    expect(r.id).toBeNull();
    expect(r.detail).not.toContain("a@example.org");
    const down = await upsertContact("a@example.org", null, "test-key", async () => {
      throw new Error("offline");
    });
    expect(down.id).toBeNull();
  });
});
