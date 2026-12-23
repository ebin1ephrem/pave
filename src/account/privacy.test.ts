import { describe, expect, it, vi } from "vitest";
import { MARKETING_VERSION, RESEARCH_VERSION } from "@/content/consent";
import { isRoleAddress, privacyContact, SITE } from "@/site/config";
import {
  choiceMeta,
  downloadMyData,
  EXPORT_ERROR,
  exportFileName,
  fetchMyData,
  choiceReducer,
  loadPrivacy,
  LOAD_ERROR,
  noticeMeta,
  PRIVACY_ROLES,
  saveChoice,
  SAVE_ERROR,
  showsChoices,
  shownValue,
  type ChoiceState,
} from "./privacy";

const ok = (data: unknown) => vi.fn(async () => ({ data, error: null }));
const failing = () => vi.fn(async () => ({ data: null, error: { message: "permission denied" } }));

const ROW = {
  notice_version: "2026-12",
  accepted_at: "2026-12-01T10:00:00Z",
  research: true,
  research_version: "2026-11",
  research_decided_at: "2026-11-20T10:00:00Z",
  marketing: false,
  marketing_version: null,
  marketing_decided_at: null,
};

describe("loading the privacy record", () => {
  it("reads the caller's own row from my_consent", async () => {
    const call = ok([ROW]);
    const r = await loadPrivacy(call);
    expect(call).toHaveBeenCalledWith("my_consent");
    expect(r.hasRecord).toBe(true);
    expect(r.notice).toEqual({ version: "2026-12", acceptedAt: "2026-12-01T10:00:00Z" });
    expect(r.research).toEqual({ granted: true, version: "2026-11", decidedAt: "2026-11-20T10:00:00Z" });
    // A backfilled founder: marketing never chosen.
    expect(r.marketing).toEqual({ granted: false, version: null, decidedAt: null });
  });

  it("reads a person with no rows at all (a manager or admin) as nothing on record and both choices off", async () => {
    const r = await loadPrivacy(ok([]));
    expect(r.hasRecord).toBe(false);
    expect(showsChoices("manager", r)).toBe(false);
    expect(showsChoices("merstra_admin", r)).toBe(false);
    expect(showsChoices("founder", r)).toBe(true);
    expect(r.notice.version).toBeNull();
    expect(r.research).toEqual({ granted: false, version: null, decidedAt: null });
    expect(r.marketing).toEqual({ granted: false, version: null, decidedAt: null });
    expect(noticeMeta(r.notice)).toBe("No acceptance on record");
    expect(choiceMeta(r.research)).toBe("Not chosen yet");
  });

  it("reports a failed load in plain words", async () => {
    await expect(loadPrivacy(failing())).rejects.toThrow(LOAD_ERROR);
  });
});

describe("saving a choice", () => {
  const at = () => new Date("2026-12-20T09:00:00Z");

  it("turns research on and off through set_consent_choice, with the version shown on the page", async () => {
    const call = ok(null);
    expect(await saveChoice("research", true, call, at)).toEqual({ granted: true, version: RESEARCH_VERSION, decidedAt: "2026-12-20T09:00:00.000Z" });
    expect(call).toHaveBeenLastCalledWith("set_consent_choice", { _purpose: "research", _granted: true, _text_version: RESEARCH_VERSION });
    expect((await saveChoice("research", false, call, at)).granted).toBe(false);
    expect(call).toHaveBeenLastCalledWith("set_consent_choice", { _purpose: "research", _granted: false, _text_version: RESEARCH_VERSION });
  });

  it("saves marketing against its own version", async () => {
    const call = ok(null);
    await saveChoice("marketing", true, call, at);
    expect(call).toHaveBeenCalledWith("set_consent_choice", { _purpose: "marketing", _granted: true, _text_version: MARKETING_VERSION });
  });

  it("throws the plain save error when the database refuses", async () => {
    await expect(saveChoice("marketing", true, failing())).rejects.toThrow(SAVE_ERROR);
  });
});

describe("one switch", () => {
  const off: ChoiceState = { stored: { granted: false, version: null, decidedAt: null }, save: { status: "idle" } };
  const savedOn = { granted: true, version: "v", decidedAt: "2026-12-20T09:00:00Z" };

  it("turns on: shows the new value while saving, then keeps it once saved", () => {
    const saving = choiceReducer(off, { type: "start", want: true });
    expect(shownValue(saving)).toBe(true);
    expect(saving.save.status).toBe("saving");
    const done = choiceReducer(saving, { type: "saved", choice: savedOn });
    expect(shownValue(done)).toBe(true);
    expect(done.stored).toEqual(savedOn);
    expect(done.save.status).toBe("saved");
  });

  it("turns off again the same way", () => {
    const on: ChoiceState = { stored: savedOn, save: { status: "saved" } };
    const saving = choiceReducer(on, { type: "start", want: false });
    expect(shownValue(saving)).toBe(false);
    const done = choiceReducer(saving, { type: "saved", choice: { ...savedOn, granted: false } });
    expect(shownValue(done)).toBe(false);
  });

  it("goes back to the stored value when a save fails, and remembers what to retry", () => {
    const failed = choiceReducer(choiceReducer(off, { type: "start", want: true }), { type: "failed" });
    expect(shownValue(failed)).toBe(false);
    expect(failed.stored).toEqual(off.stored);
    expect(failed.save).toEqual({ status: "failed", want: true });
    // Retry starts the same change again.
    expect(shownValue(choiceReducer(failed, { type: "start", want: true }))).toBe(true);
  });

  it("ignores a second click while a save is running", () => {
    const saving = choiceReducer(off, { type: "start", want: true });
    expect(choiceReducer(saving, { type: "start", want: false })).toBe(saving);
  });
});

describe("who can open the page and whom to write to", () => {
  it("is open to every role, managers and Merstra admins included", () => {
    expect(PRIVACY_ROLES).toEqual(expect.arrayContaining(["founder", "manager", "customer_admin", "merstra_admin"]));
  });

  it("uses the privacy contact, else a role mailbox, never a person's own address", () => {
    expect(privacyContact("privacy@example.org", "asha.rao@example.org")).toBe("privacy@example.org");
    expect(privacyContact(null, "hello@example.org")).toBe("hello@example.org");
    expect(privacyContact(null, "asha.rao@example.org")).toBeNull();
    expect(privacyContact(null, null)).toBeNull();
    expect(isRoleAddress("asha@example.org")).toBe(false);
    // Whatever the site is configured with today, the page never shows a personal address.
    const now = privacyContact();
    expect(now === null || now === SITE.privacyEmail || isRoleAddress(now)).toBe(true);
  });

  it("formats the version and date lines", () => {
    expect(choiceMeta({ granted: true, version: "2026-11", decidedAt: "2026-11-20T10:00:00Z" }, "en-GB")).toBe("Version 2026-11 · Chosen 20 Nov 2026");
    expect(noticeMeta({ version: "2026-12", acceptedAt: "2026-12-01T10:00:00Z" }, "en-GB")).toBe("Version 2026-12 · Accepted 1 Dec 2026");
  });
});

describe("download my data", () => {
  it("names the file pave-my-data-YYYY-MM-DD.json on the person's own day", () => {
    expect(exportFileName(new Date(2026, 11, 21, 23, 59))).toBe("pave-my-data-2026-12-21.json");
    expect(exportFileName(new Date(2027, 0, 5, 0, 1))).toBe("pave-my-data-2027-01-05.json");
  });

  it("asks my_data_export for the caller's own data, passing nothing that could name someone else", async () => {
    const call = ok({ format: "pave-my-data-1" });
    expect(await fetchMyData(call)).toEqual({ format: "pave-my-data-1" });
    expect(call).toHaveBeenCalledWith("my_data_export");
    expect((call.mock.calls[0] as unknown[]).length).toBe(1);
  });

  it("reports a refused or empty answer in plain words", async () => {
    await expect(fetchMyData(failing())).rejects.toThrow(EXPORT_ERROR);
    await expect(fetchMyData(ok(null))).rejects.toThrow(EXPORT_ERROR);
  });

  it("saves the document as readable JSON under the dated file name", async () => {
    const save = vi.fn();
    const name = await downloadMyData(ok({ profile: { id: "u1" } }), () => new Date(2026, 11, 21), save);
    expect(name).toBe("pave-my-data-2026-12-21.json");
    expect(save).toHaveBeenCalledWith(JSON.stringify({ profile: { id: "u1" } }, null, 2), "pave-my-data-2026-12-21.json");
  });

  it("saves nothing when the download fails, and fails plainly when the browser cannot save", async () => {
    const save = vi.fn();
    await expect(downloadMyData(failing(), () => new Date(), save)).rejects.toThrow(EXPORT_ERROR);
    expect(save).not.toHaveBeenCalled();
    const blocked = vi.fn(() => {
      throw new Error("blocked");
    });
    await expect(downloadMyData(ok({}), () => new Date(), blocked)).rejects.toThrow(EXPORT_ERROR);
  });
});
