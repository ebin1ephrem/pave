import { afterEach, describe, expect, it, vi } from "vitest";
import { watchSession, type AuthClientLike, type SessionLike } from "./watch-session";

type User = { name: string; preview?: boolean };

const SESSION: SessionLike = { user: { id: "user-1", email: "someone@example.org" } };

/** A mocked auth client: getSession answers with `initial`; `fire` plays an auth event. */
function mockClient(initial: SessionLike | null) {
  let listener: ((event: string, session: SessionLike | null) => void) | null = null;
  const unsubscribe = vi.fn();
  const client: AuthClientLike = {
    getSession: async () => ({ data: { session: initial } }),
    onAuthStateChange: (callback) => {
      listener = callback;
      return { data: { subscription: { unsubscribe } } };
    },
  };
  return { client, unsubscribe, fire: (event: string, session: SessionLike | null) => listener!(event, session) };
}

/** Holds what the provider would hold, using the same updater-style setters. */
function sink() {
  const state = { user: null as User | null, loading: true, loaded: [] as User[] };
  return {
    state,
    sink: {
      setUser: (update: (u: User | null) => User | null) => {
        state.user = update(state.user);
      },
      loaded: (u: User) => state.loaded.push(u),
      setLoading: (v: boolean) => {
        state.loading = v;
      },
    },
  };
}

/** Lets the deferred event handler (setTimeout 0) and the load promise run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

afterEach(() => vi.restoreAllMocks());

describe("watchSession", () => {
  it("keeps the loaded user when the reload after a token refresh fails", async () => {
    const { client, fire } = mockClient(SESSION);
    const { state, sink: s } = sink();
    const load = vi.fn<(id: string, email: string) => Promise<User>>().mockResolvedValueOnce({ name: "Ada" }).mockRejectedValueOnce(new Error("Failed to fetch"));
    const log = vi.fn();
    watchSession<User>(client, load, s, log);
    await settle();
    expect(state.user).toEqual({ name: "Ada" });
    expect(state.loading).toBe(false);

    fire("TOKEN_REFRESHED", SESSION);
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(state.user).toEqual({ name: "Ada" });
    expect(state.loading).toBe(false);
    // The failure is logged, not shown and not acted on.
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain("TOKEN_REFRESHED");
  });

  it("also keeps the user when a repeated SIGNED_IN reload fails", async () => {
    const { client, fire } = mockClient(SESSION);
    const { state, sink: s } = sink();
    const load = vi.fn<(id: string, email: string) => Promise<User>>().mockResolvedValueOnce({ name: "Ada" }).mockRejectedValueOnce(new Error("timeout"));
    watchSession<User>(client, load, s, () => undefined);
    await settle();
    fire("SIGNED_IN", SESSION);
    await settle();
    expect(state.user).toEqual({ name: "Ada" });
  });

  it("replaces the user when a reload succeeds", async () => {
    const { client, fire } = mockClient(SESSION);
    const { state, sink: s } = sink();
    const load = vi.fn<(id: string, email: string) => Promise<User>>().mockResolvedValueOnce({ name: "Ada" }).mockResolvedValueOnce({ name: "Ada Lovelace" });
    watchSession<User>(client, load, s, () => undefined);
    await settle();
    fire("TOKEN_REFRESHED", SESSION);
    await settle();
    expect(state.user).toEqual({ name: "Ada Lovelace" });
    expect(state.loaded).toHaveLength(2);
  });

  it("clears the user on SIGNED_OUT", async () => {
    const { client, fire } = mockClient(SESSION);
    const { state, sink: s } = sink();
    watchSession<User>(client, async () => ({ name: "Ada" }), s, () => undefined);
    await settle();
    expect(state.user).toEqual({ name: "Ada" });
    fire("SIGNED_OUT", null);
    await settle();
    expect(state.user).toBeNull();
    expect(state.loading).toBe(false);
  });

  it("clears the user when there is no session", async () => {
    const { client } = mockClient(null);
    const { state, sink: s } = sink();
    state.user = { name: "Stale" };
    const load = vi.fn(async () => ({ name: "Ada" }));
    watchSession<User>(client, load, s, () => undefined);
    await settle();
    expect(state.user).toBeNull();
    expect(state.loading).toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it("leaves nobody signed in when the very first load fails", async () => {
    const { client } = mockClient(SESSION);
    const { state, sink: s } = sink();
    watchSession<User>(client, async () => Promise.reject(new Error("down")), s, () => undefined);
    await settle();
    expect(state.user).toBeNull();
    expect(state.loading).toBe(false);
  });

  it("stops listening when unsubscribed", async () => {
    const { client, unsubscribe, fire } = mockClient(SESSION);
    const { state, sink: s } = sink();
    const stop = watchSession<User>(client, async () => ({ name: "Ada" }), s, () => undefined);
    await settle();
    stop();
    expect(unsubscribe).toHaveBeenCalled();
    fire("SIGNED_OUT", null);
    await settle();
    expect(state.user).toEqual({ name: "Ada" });
  });
});
