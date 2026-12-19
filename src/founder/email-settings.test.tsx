import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EmailSettings } from "@/pages/founder/email-settings";
import { loadReminderPreference, REMINDERS_HINT, saveReminderPreference, savedText } from "./email-settings";

const ok = (data: unknown) => vi.fn(async () => ({ data, error: null }));
const failing = () => vi.fn(async () => ({ data: null, error: { message: "permission denied" } }));

describe("email settings", () => {
  it("reads the caller's own reminder setting; on unless they turned it off", async () => {
    const call = ok([{ reminders: false }]);
    expect(await loadReminderPreference(call)).toBe(false);
    expect(call).toHaveBeenCalledWith("get_email_preferences");
    expect(await loadReminderPreference(ok([{ reminders: true }]))).toBe(true);
    expect(await loadReminderPreference(ok([]))).toBe(true);
  });

  it("saves through set_reminder_preference and reports a plain error", async () => {
    const call = ok(false);
    expect(await saveReminderPreference(false, call)).toBe(false);
    expect(call).toHaveBeenCalledWith("set_reminder_preference", { _on: false });
    await expect(saveReminderPreference(true, failing())).rejects.toThrow("That change was not saved. Try again.");
    await expect(loadReminderPreference(failing())).rejects.toThrow(/could not be loaded/);
    expect(savedText(false)).toContain("Invitations and other messages still arrive.");
  });

  it("is one labelled switch that says whether it is on, with the explanation linked", () => {
    for (const on of [true, false]) {
      const html = renderToStaticMarkup(<EmailSettings initial={on} />);
      expect(html.match(/role="switch"/g)).toHaveLength(1);
      expect(html).toContain(`aria-checked="${on}"`);
      const label = /aria-labelledby="([^"]+)"/.exec(html)![1]!;
      const hint = /aria-describedby="([^"]+)"/.exec(html)![1]!;
      expect(html).toContain(`id="${label}"`);
      expect(html).toContain(">Reminder emails<");
      expect(html).toContain(`id="${hint}"`);
      expect(html).toContain(REMINDERS_HINT);
      expect(html).toContain(on ? ">On<" : ">Off<");
      expect(html).toContain("min-h-11 min-w-11");
      expect(html).not.toMatch(/transition|animate-/);
    }
  });
});
