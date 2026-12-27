/**
 * Keeps the signed-in user in step with the auth client. Kept apart from the React provider so it
 * can be tested with a mocked client.
 *
 * The rule: only a real sign-out, or no session at all, clears the user. Every other auth event
 * (sign-in, the hourly token refresh, a user update) reloads roles and programs; if that reload
 * fails while a user is already loaded, the user is kept and the failure is only logged. Clearing
 * them would send someone to /sign-in in the middle of an assessment over one network blip.
 */

/** The two calls of the Supabase auth client this needs. */
export interface AuthClientLike {
  getSession(): Promise<{ data: { session: SessionLike | null } }>;
  onAuthStateChange(callback: (event: string, session: SessionLike | null) => void): {
    data: { subscription: { unsubscribe(): void } };
  };
}

export interface SessionLike {
  user: { id: string; email?: string };
}

/** Where the results go: setters shaped like React's, so the provider passes its own. */
export interface SessionSink<U> {
  setUser(update: (current: U | null) => U | null): void;
  /** Called with the freshly loaded user only. */
  loaded(user: U): void;
  setLoading(loading: boolean): void;
}

export function watchSession<U extends { preview?: boolean }>(
  client: AuthClientLike,
  loadUser: (userId: string, email: string) => Promise<U>,
  sink: SessionSink<U>,
  log: (message: string, error: unknown) => void = (m, e) => console.error(m, e),
): () => void {
  let cancelled = false;

  const apply = async (event: string, session: SessionLike | null) => {
    if (event === "SIGNED_OUT" || !session) {
      if (cancelled) return;
      // A development preview user has no session of its own, so it survives "no session".
      sink.setUser((u) => (u?.preview ? u : null));
      sink.setLoading(false);
      return;
    }
    try {
      const next = await loadUser(session.user.id, session.user.email ?? "");
      if (cancelled) return;
      sink.setUser(() => next);
      sink.loaded(next);
    } catch (e) {
      if (cancelled) return;
      // The user is left as it is. With nobody loaded yet (the very first load failed) there is
      // still nobody, and the guard sends them to /sign-in as before.
      log(`PAVE: reloading the session after ${event} failed; keeping the current user`, e);
    } finally {
      if (!cancelled) sink.setLoading(false);
    }
  };

  void client.getSession().then(({ data }) => apply("INITIAL_SESSION", data.session));
  // Defer the follow-up queries: calling the client inside this callback can deadlock it.
  const { data: sub } = client.onAuthStateChange((event, session) => {
    setTimeout(() => void apply(event, session), 0);
  });
  return () => {
    cancelled = true;
    sub.subscription.unsubscribe();
  };
}
