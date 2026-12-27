import { beforeEach, describe, expect, it } from "vitest";
import { loadTurnstile, resetTurnstileLoader, TURNSTILE_SCRIPT_ID, TURNSTILE_SCRIPT_URL, turnstileSiteKey, type TurnstileApi } from "./turnstile";

/** Just enough of window and document to watch a script tag being added and loaded. */
function fakeWindow() {
  type Listener = () => void;
  const scripts: Record<string, unknown>[] = [];
  const makeScript = () => {
    const listeners: Record<string, Listener[]> = {};
    const el: Record<string, unknown> = {
      id: "",
      addEventListener: (type: string, fn: Listener) => (listeners[type] ??= []).push(fn),
      remove: () => scripts.splice(scripts.indexOf(el), 1),
      fire: (type: string) => (listeners[type] ?? []).forEach((fn) => fn()),
    };
    return el;
  };
  const win = {
    turnstile: undefined as TurnstileApi | undefined,
    document: {
      createElement: () => makeScript(),
      getElementById: (id: string) => scripts.find((s) => s.id === id) ?? null,
      head: { appendChild: (el: Record<string, unknown>) => scripts.push(el) },
    },
  };
  const api: TurnstileApi = { render: () => "w1", reset: () => {}, remove: () => {} };
  const fire = (type: "load" | "error") => {
    if (type === "load") win.turnstile = api;
    (scripts[0]!.fire as (t: string) => void)(type);
  };
  return { win: win as unknown as Window, scripts, api, fire };
}

beforeEach(() => resetTurnstileLoader());

describe("turnstileSiteKey", () => {
  it("is the trimmed VITE_TURNSTILE_SITE_KEY, or null when it is not set", () => {
    expect(turnstileSiteKey({ VITE_TURNSTILE_SITE_KEY: " 0x-public-site-key " })).toBe("0x-public-site-key");
    expect(turnstileSiteKey({})).toBeNull();
    expect(turnstileSiteKey({ VITE_TURNSTILE_SITE_KEY: "  " })).toBeNull();
  });
});

describe("loadTurnstile", () => {
  it("adds one async script tag from Cloudflare with explicit rendering, and shares the load", async () => {
    const f = fakeWindow();
    const a = loadTurnstile(f.win);
    const b = loadTurnstile(f.win);
    expect(f.scripts).toHaveLength(1);
    expect(f.scripts[0]).toMatchObject({ id: TURNSTILE_SCRIPT_ID, src: TURNSTILE_SCRIPT_URL, async: true });
    expect(TURNSTILE_SCRIPT_URL).toMatch(/^https:\/\/challenges\.cloudflare\.com\/turnstile\/v0\/api\.js\?render=explicit$/);
    f.fire("load");
    expect(await a).toBe(f.api);
    expect(await b).toBe(f.api);
  });

  it("uses the API at once when the script is already there", async () => {
    const f = fakeWindow();
    (f.win as unknown as { turnstile: TurnstileApi }).turnstile = f.api;
    expect(await loadTurnstile(f.win)).toBe(f.api);
    expect(f.scripts).toHaveLength(0);
  });

  it("rejects when the script cannot load, removes the tag and lets the next render try again", async () => {
    const f = fakeWindow();
    const first = loadTurnstile(f.win);
    f.fire("error");
    await expect(first).rejects.toThrow(/did not load/);
    expect(f.scripts).toHaveLength(0);
    const second = loadTurnstile(f.win);
    expect(f.scripts).toHaveLength(1);
    f.fire("load");
    expect(await second).toBe(f.api);
  });
});
