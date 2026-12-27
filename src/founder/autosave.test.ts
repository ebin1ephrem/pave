import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOSED_MESSAGE,
  createAutosave,
  ERROR_MESSAGE,
  makeResponseSaver,
  prepareSubmit,
  SaveRefusedError,
  shouldWarnOnLeave,
  statusText,
  submitBlockReason,
} from "./autosave";

interface Row {
  id: string;
  v: string;
  entered_by_manager?: boolean;
}

/** A save whose calls each wait until the test resolves or rejects them. */
function controlledSave() {
  const calls: { row: Row; resolve: () => void; reject: (e: unknown) => void }[] = [];
  const save = vi.fn(
    (row: Row) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ row, resolve, reject });
      }),
  );
  return { save, calls };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const counts = { answered: 3, total: 50 };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("assessment autosave", () => {
  it("makes one save for a burst of typing, 700 ms after the last key", async () => {
    const save = vi.fn(async (_row: Row) => {});
    const q = createAutosave<Row>({ save });
    for (const v of ["a", "ab", "abc", "abcd"]) {
      q.change("q1", { id: "q1", v }, true);
      await vi.advanceTimersByTimeAsync(300);
    }
    expect(save).not.toHaveBeenCalled();
    expect(q.snapshot()).toMatchObject({ status: "saving", unsaved: true });
    await vi.advanceTimersByTimeAsync(700);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ id: "q1", v: "abcd" });
    expect(q.snapshot()).toEqual({ status: "saved", failed: 0, unsaved: false });
  });

  it("saves a choice at once", async () => {
    const save = vi.fn(async (_row: Row) => {});
    const q = createAutosave<Row>({ save });
    expect(q.snapshot().status).toBe("idle");
    q.change("q1", { id: "q1", v: "option-3" });
    expect(save).toHaveBeenCalledTimes(1);
    await settle();
    expect(q.snapshot().status).toBe("saved");
  });

  it("stays Not saved when one question failed, even after another saves", async () => {
    const { save, calls } = controlledSave();
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    q.change("q2", { id: "q2", v: "b" });
    calls[0]!.reject(new Error("Failed to fetch"));
    await settle();
    calls[1]!.resolve();
    await settle();
    expect(q.snapshot()).toEqual({ status: "error", failed: 1, unsaved: true });
    expect(statusText(q.snapshot(), counts)).toBe(ERROR_MESSAGE);
  });

  it("retries after about 2, 5 and 15 seconds, then waits for the button", async () => {
    const save = vi.fn(async (_row: Row) => {
      throw new Error("Failed to fetch");
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    await settle();
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(save).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(15000);
    expect(save).toHaveBeenCalledTimes(4);
    await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(4);
    expect(q.snapshot().status).toBe("error");
  });

  it("clears the error when Retry is pressed and the save works", async () => {
    let down = true;
    const save = vi.fn(async (_row: Row) => {
      if (down) throw new Error("Failed to fetch");
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    await settle();
    expect(q.snapshot().status).toBe("error");
    down = false;
    q.retry();
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save).toHaveBeenLastCalledWith({ id: "q1", v: "a" });
    expect(q.snapshot()).toEqual({ status: "saved", failed: 0, unsaved: false });
  });

  it("clears the error when the browser comes back online", async () => {
    let down = true;
    const save = vi.fn(async (_row: Row) => {
      if (down) throw new Error("Failed to fetch");
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    await settle();
    down = false;
    q.online();
    await settle();
    expect(q.snapshot().status).toBe("saved");
  });

  it("does not retry a refused save and shows the closed message", async () => {
    const save = vi.fn(async (_row: Row) => {
      throw new SaveRefusedError();
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    await settle();
    q.online();
    await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(q.snapshot()).toEqual({ status: "closed", failed: 1, unsaved: true });
    expect(statusText(q.snapshot(), counts)).toBe(CLOSED_MESSAGE);
    expect(statusText(q.snapshot(), counts)).not.toBe(ERROR_MESSAGE);
    // The Retry button still tries, in case the manager has reopened the checkpoint.
    q.retry();
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("keeps one save per question in flight and sends the latest value last", async () => {
    const { save, calls } = controlledSave();
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "first" });
    q.change("q1", { id: "q1", v: "second" });
    q.change("q1", { id: "q1", v: "third" });
    expect(save).toHaveBeenCalledTimes(1);
    calls[0]!.resolve();
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(calls[1]!.row.v).toBe("third");
    expect(q.snapshot().status).toBe("saving");
    calls[1]!.resolve();
    await settle();
    expect(save).toHaveBeenCalledTimes(2);
    expect(q.snapshot().status).toBe("saved");
  });

  it("sends the newer value when a save fails while the founder kept editing", async () => {
    const { save, calls } = controlledSave();
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "old" });
    q.change("q1", { id: "q1", v: "new" });
    calls[0]!.reject(new Error("Failed to fetch"));
    await settle();
    expect(calls[1]!.row.v).toBe("new");
    calls[1]!.resolve();
    await settle();
    expect(q.snapshot().status).toBe("saved");
  });

  it("flush sends waiting typing and waits for saves in flight", async () => {
    const { save, calls } = controlledSave();
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    q.change("q2", { id: "q2", v: "typing" }, true);
    let done = false;
    const flushed = q.flush().then(() => {
      done = true;
    });
    expect(save).toHaveBeenCalledTimes(2);
    calls[0]!.resolve();
    await settle();
    expect(done).toBe(false);
    calls[1]!.resolve();
    await flushed;
    expect(done).toBe(true);
    expect(q.snapshot().unsaved).toBe(false);
  });

  it("is unsaved while typing waits, while saving, and while failed", async () => {
    const { save, calls } = controlledSave();
    const q = createAutosave<Row>({ save });
    expect(q.snapshot().unsaved).toBe(false);
    q.change("q1", { id: "q1", v: "a" }, true);
    expect(q.snapshot().unsaved).toBe(true);
    await vi.advanceTimersByTimeAsync(700);
    expect(q.snapshot()).toMatchObject({ status: "saving", unsaved: true });
    calls[0]!.reject(new Error("Failed to fetch"));
    await settle();
    expect(q.snapshot()).toMatchObject({ status: "error", unsaved: true });
    expect(shouldWarnOnLeave(q.snapshot(), 0)).toBe(true);
  });

  it("saves waiting typing when the form closes, then stops retrying", async () => {
    const save = vi.fn(async (_row: Row) => {
      throw new Error("Failed to fetch");
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "typed" }, true);
    q.close();
    expect(save).toHaveBeenCalledWith({ id: "q1", v: "typed" });
    await vi.advanceTimersByTimeAsync(60000);
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe("submit and leaving the page", () => {
  it("refuses to submit while answers failed, with a reason", async () => {
    const save = vi.fn(async (row: Row) => {
      if (row.id !== "q3") throw new Error("Failed to fetch");
    });
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "a" });
    q.change("q2", { id: "q2", v: "b" }, true);
    q.change("q3", { id: "q3", v: "c" });
    expect(await prepareSubmit(q)).toBe("2 answers are not saved yet. Retry first.");
    expect(submitBlockReason({ status: "error", failed: 1, unsaved: true })).toBe("1 answer is not saved yet. Retry first.");
  });

  it("refuses to submit with the closed message after a refusal", async () => {
    const q = createAutosave<Row>({ save: async () => Promise.reject(new SaveRefusedError()) });
    q.change("q1", { id: "q1", v: "a" });
    expect(await prepareSubmit(q)).toBe(CLOSED_MESSAGE);
  });

  it("lets Submit go ahead once waiting typing is saved", async () => {
    const save = vi.fn(async (_row: Row) => {});
    const q = createAutosave<Row>({ save });
    q.change("q1", { id: "q1", v: "typing" }, true);
    expect(await prepareSubmit(q)).toBeNull();
    expect(save).toHaveBeenCalledWith({ id: "q1", v: "typing" });
  });

  it("warns on leaving only while something could be lost", () => {
    const clean = { status: "saved", failed: 0, unsaved: false } as const;
    expect(shouldWarnOnLeave(clean, 0)).toBe(false);
    expect(shouldWarnOnLeave({ ...clean, status: "saving", unsaved: true }, 0)).toBe(true);
    // An upload running, or a link typed but not added.
    expect(shouldWarnOnLeave(clean, 1)).toBe(true);
  });
});

describe("who entered the answer", () => {
  it("marks manager entry as entered by manager", async () => {
    const save = vi.fn(async (_c: string, _r: Row, _m: boolean) => {});
    const q = createAutosave<Row>({ save: makeResponseSaver("cp-1", true, save) });
    q.change("q1", { id: "q1", v: "a", entered_by_manager: false });
    await settle();
    expect(save).toHaveBeenCalledWith("cp-1", { id: "q1", v: "a", entered_by_manager: true }, true);
  });

  it("marks founder entry as not entered by manager", async () => {
    const save = vi.fn(async (_c: string, _r: Row, _m: boolean) => {});
    const q = createAutosave<Row>({ save: makeResponseSaver("cp-1", false, save) });
    q.change("q1", { id: "q1", v: "a" });
    await settle();
    expect(save).toHaveBeenCalledWith("cp-1", { id: "q1", v: "a", entered_by_manager: false }, false);
  });
});
