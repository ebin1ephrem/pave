/**
 * The assessment's save queue. Plain TypeScript: no React and no browser APIs, so it can be tested
 * with fake timers. The form feeds it every change; it decides when to save, keeps one save per
 * question in flight, always sends the latest local value, retries failures and reports one status.
 */

/** Thrown by a save the database refused (the checkpoint was closed or submitted). Never retried on its own. */
export class SaveRefusedError extends Error {
  constructor(message = "The database refused this change.") {
    super(message);
    this.name = "SaveRefusedError";
  }
}

export type AutosaveStatus = "idle" | "saving" | "saved" | "error" | "closed";

export interface AutosaveSnapshot {
  status: AutosaveStatus;
  /** Questions whose latest value failed to save. */
  failed: number;
  /** True while anything is waiting, saving or failed: leaving now could lose work. */
  unsaved: boolean;
}

export const TEXT_DELAY_MS = 700;
export const RETRY_DELAYS_MS = [2000, 5000, 15000];

export const CLOSED_MESSAGE = "This checkpoint has been closed or submitted. Your last change was not saved.";
export const ERROR_MESSAGE = "Not saved. Check your connection.";

interface Timers {
  set: (fn: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
}

export interface AutosaveOptions<Row> {
  save: (row: Row) => Promise<void>;
  debounceMs?: number;
  retryDelaysMs?: number[];
  timers?: Timers;
}

interface Entry<Row> {
  latest: Row;
  version: number;
  savedVersion: number;
  debounce: unknown;
  retry: unknown;
  inFlight: Promise<void> | null;
  failed: "network" | "refused" | null;
  attempts: number;
}

export interface Autosave<Row> {
  /** Records a change. Text waits for a pause in typing; anything else saves at once. */
  change(key: string, row: Row, debounce?: boolean): void;
  /** Saves every failed question again now and restarts the automatic retries. For the Retry button. */
  retry(): void;
  /** The browser is back online: try failed saves again, except ones the database refused. */
  online(): void;
  /** Sends anything still waiting and resolves once nothing is in flight. Failed saves stay failed. */
  flush(): Promise<void>;
  /** The form is closing: send what is waiting, try failed saves once more, then stop retrying. */
  close(): void;
  /** Undoes close(), for a form that mounts again (React's strict mode does this in development). */
  open(): void;
  snapshot(): AutosaveSnapshot;
  subscribe(listener: () => void): () => void;
}

const defaultTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export function createAutosave<Row>(options: AutosaveOptions<Row>): Autosave<Row> {
  const debounceMs = options.debounceMs ?? TEXT_DELAY_MS;
  const delays = options.retryDelaysMs ?? RETRY_DELAYS_MS;
  const timers = options.timers ?? defaultTimers;
  const entries = new Map<string, Entry<Row>>();
  const listeners = new Set<() => void>();
  let closed = false;
  let everSaved = false;
  let current: AutosaveSnapshot = { status: "idle", failed: 0, unsaved: false };

  const compute = (): AutosaveSnapshot => {
    let failed = 0;
    let refused = false;
    let busy = false;
    for (const e of entries.values()) {
      if (e.failed) failed += 1;
      if (e.failed === "refused") refused = true;
      if (e.inFlight || e.debounce !== null || e.version !== e.savedVersion) busy = true;
    }
    const status: AutosaveStatus = refused ? "closed" : failed ? "error" : busy ? "saving" : everSaved ? "saved" : "idle";
    return { status, failed, unsaved: failed > 0 || busy };
  };

  const notify = () => {
    const next = compute();
    if (next.status === current.status && next.failed === current.failed && next.unsaved === current.unsaved) return;
    current = next;
    for (const l of listeners) l();
  };

  const clearRetry = (e: Entry<Row>) => {
    if (e.retry !== null) timers.clear(e.retry);
    e.retry = null;
  };

  const scheduleRetry = (key: string, e: Entry<Row>) => {
    clearRetry(e);
    if (closed || e.attempts >= delays.length) return;
    const ms = delays[e.attempts]!;
    e.attempts += 1;
    e.retry = timers.set(() => {
      e.retry = null;
      run(key);
    }, ms);
  };

  const run = (key: string) => {
    const e = entries.get(key);
    if (!e) return;
    if (e.debounce !== null) timers.clear(e.debounce);
    e.debounce = null;
    // One save per question at a time. When it ends, it sends again if a newer value arrived meanwhile.
    if (e.inFlight) return;
    if (e.version === e.savedVersion && !e.failed) return;
    const version = e.version;
    const row = e.latest;
    e.inFlight = options.save(row).then(
      () => {
        e.inFlight = null;
        e.savedVersion = version;
        e.failed = null;
        e.attempts = 0;
        clearRetry(e);
        everSaved = true;
        if (e.version !== version && e.debounce === null) run(key);
        notify();
      },
      (err: unknown) => {
        e.inFlight = null;
        e.failed = err instanceof SaveRefusedError ? "refused" : "network";
        if (e.version !== version && e.debounce === null) run(key);
        else if (e.failed === "network") scheduleRetry(key, e);
        else clearRetry(e);
        notify();
      },
    );
    notify();
  };

  const retryFailed = (includeRefused: boolean) => {
    for (const [key, e] of entries) {
      if (!e.failed || (e.failed === "refused" && !includeRefused)) continue;
      clearRetry(e);
      e.attempts = 0;
      run(key);
    }
  };

  return {
    change(key, row, debounce = false) {
      let e = entries.get(key);
      if (!e) {
        e = { latest: row, version: 0, savedVersion: 0, debounce: null, retry: null, inFlight: null, failed: null, attempts: 0 };
        entries.set(key, e);
      }
      e.latest = row;
      e.version += 1;
      clearRetry(e);
      if (e.debounce !== null) timers.clear(e.debounce);
      e.debounce = null;
      if (!debounce) {
        run(key);
      } else {
        const entry = e;
        entry.debounce = timers.set(() => {
          entry.debounce = null;
          run(key);
        }, debounceMs);
      }
      notify();
    },
    retry() {
      retryFailed(true);
      notify();
    },
    online() {
      retryFailed(false);
      notify();
    },
    async flush() {
      for (const [key, e] of entries) if (e.debounce !== null) run(key);
      // A save that ends can start the next one for the same question, so keep waiting until all are done.
      for (;;) {
        const flying = [...entries.values()].map((e) => e.inFlight).filter((p): p is Promise<void> => p !== null);
        if (flying.length === 0) break;
        await Promise.all(flying);
      }
      notify();
    },
    close() {
      for (const [key, e] of entries) if (e.debounce !== null) run(key);
      retryFailed(false);
      closed = true;
      for (const e of entries.values()) clearRetry(e);
      notify();
    },
    open() {
      closed = false;
    },
    snapshot: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The words shown next to the save status. `idle` shows the answered count instead. */
export function statusText(s: AutosaveSnapshot, answered: { answered: number; total: number }): string {
  switch (s.status) {
    case "saving":
      return "Saving…";
    case "saved":
      return "All changes saved";
    case "error":
      return ERROR_MESSAGE;
    case "closed":
      return CLOSED_MESSAGE;
    default:
      return `${answered.answered} of ${answered.total} answered`;
  }
}

/** Why Submit cannot go ahead, or null when it can. */
export function submitBlockReason(s: AutosaveSnapshot): string | null {
  if (s.status === "closed") return CLOSED_MESSAGE;
  if (s.failed > 0) return `${s.failed} ${s.failed === 1 ? "answer is" : "answers are"} not saved yet. Retry first.`;
  return null;
}

/** Saves everything still waiting, then says whether Submit may go ahead (null) or why not. */
export async function prepareSubmit<Row>(queue: Autosave<Row>): Promise<string | null> {
  await queue.flush();
  return submitBlockReason(queue.snapshot());
}

/** Whether leaving the page now could lose work: unsaved answers, or evidence being uploaded or typed in. */
export function shouldWarnOnLeave(s: AutosaveSnapshot, evidenceActive: number): boolean {
  return s.unsaved || evidenceActive > 0;
}

/**
 * The save function for one checkpoint. Every row is marked with who entered it, so a manager
 * filling in on a founder's behalf always writes entered_by_manager = true, and a founder false.
 */
export function makeResponseSaver<Row extends { entered_by_manager?: boolean }>(
  checkpointId: string,
  asManager: boolean,
  save: (checkpointId: string, row: Row, asManager: boolean) => Promise<void>,
): (row: Row) => Promise<void> {
  return (row) => save(checkpointId, { ...row, entered_by_manager: asManager }, asManager);
}
