// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fakeNotesDb, makeNote, renderHook } from "../test/hooks";
import type { Note } from "./db";
import { useDraft } from "./useDraft";

function mount(note: Note = makeNote()) {
  const db = fakeNotesDb(note);
  const hook = renderHook((current: Note) => useDraft(current, db.save), note);
  return {
    ...db,
    hook,
    saved: () => db.rows.get(note.id),
    edit: (change: { title?: string; content?: string }) =>
      act(() => {
        if (change.title !== undefined) hook.current.setTitle(change.title);
        if (change.content !== undefined) hook.current.setContent(change.content);
      }),
    flush: () => act(() => hook.current.flush()),
  };
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const settle = () => act(() => vi.runAllTimersAsync());

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("useDraft", () => {
  it("saves title and content together once typing pauses", async () => {
    const { hook, stats, saved, edit } = mount();
    edit({ title: "Updated Title", content: "Updated Body" });
    expect(hook.current.status).toBe("saving");
    expect(hook.current.title).toBe("Updated Title");
    expect(hook.current.getContent()).toBe("Updated Body");
    expect(stats.transactions).toBe(0);

    await settle();
    expect(stats.transactions).toBe(1);
    expect(saved()).toMatchObject({ title: "Updated Title", content: "Updated Body", revision: 1 });
    expect(hook.current.status).toBe("saved");
  });

  it("combines a burst of edits into one write", async () => {
    const { stats, saved, edit } = mount();
    for (const content of ["H", "He", "Hey"]) {
      edit({ content });
      await wait(50);
    }
    expect(stats.transactions).toBe(0);
    await settle();
    expect(stats.transactions).toBe(1);
    expect(saved()?.content).toBe("Hey");
  });

  it("saves now and then during continuous typing instead of waiting for a pause", async () => {
    const { stats, saved, edit } = mount();
    for (let i = 1; i <= 25; i++) {
      edit({ content: `step-${i}` });
      await wait(200);
    }
    expect(saved()?.content).toMatch(/^step-/);
    expect(stats.transactions).toBeLessThan(6);
  });

  it("serializes writes and saves edits made while a write is in flight", async () => {
    const { hook, stats, saved, edit, holdNext } = mount();
    const first = holdNext();
    edit({ title: "One" });
    const flushes: Array<Promise<boolean>> = [];
    act(() => void flushes.push(hook.current.flush()));
    await first.entered;
    edit({ content: "Two" });
    act(() => void flushes.push(hook.current.flush()));
    first.release();

    expect(await act(() => Promise.all(flushes))).toEqual([true, true]);
    expect(stats.maxConcurrent).toBe(1);
    expect(stats.transactions).toBe(2);
    expect(saved()).toMatchObject({ title: "One", content: "Two", revision: 2 });
    expect(hook.current.status).toBe("saved");
  });

  it("keeps both versions when another tab saved first", async () => {
    const { hook, rows, stats, saved, edit, flush } = mount();
    const theirs = makeNote({ title: "Other Tab", content: "Theirs", revision: 1 });
    rows.set(theirs.id, theirs);

    edit({ title: "My Draft", content: "Mine" });
    expect(await flush()).toBe(false);
    expect(hook.current.status).toBe("conflict");
    expect(hook.current.title).toBe("My Draft");
    expect(hook.current.getContent()).toBe("Mine");

    edit({ content: "Mine 2" });
    expect(await flush()).toBe(false);
    expect(saved()).toEqual(theirs);
    expect(stats.updates).toBe(0);
  });

  it("treats a deleted note as a conflict", async () => {
    const { hook, rows, edit, flush } = mount();
    rows.clear();
    edit({ content: "Orphan edit" });
    expect(await flush()).toBe(false);
    expect(hook.current.status).toBe("conflict");
    expect(hook.current.getContent()).toBe("Orphan edit");
  });

  it("keeps the draft when a write fails and saves it on retry", async () => {
    const { hook, saved, edit, flush, failNext } = mount();
    failNext(new Error("QuotaExceededError"));
    edit({ title: "Keep me", content: "Draft body" });
    expect(await flush()).toBe(false);
    expect(hook.current.status).toBe("error");
    expect(hook.current.title).toBe("Keep me");
    expect(hook.current.getContent()).toBe("Draft body");
    expect(saved()?.title).toBe("Initial");

    expect(await flush()).toBe(true);
    expect(hook.current.status).toBe("saved");
    expect(saved()).toMatchObject({ title: "Keep me", content: "Draft body", revision: 1 });
  });

  it("recovers when the store throws before returning a promise", async () => {
    const note = makeNote();
    const save = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("Boom");
      })
      .mockResolvedValue(1);
    const hook = renderHook((current: Note) => useDraft(current, save), note);
    act(() => hook.current.setTitle("Retry Me"));
    expect(await act(() => hook.current.flush())).toBe(false);
    expect(hook.current.status).toBe("error");
    expect(await act(() => hook.current.flush())).toBe(true);
    expect(save).toHaveBeenLastCalledWith(note.id, 0, "Retry Me", note.content);
    expect(hook.current.status).toBe("saved");
  });

  it("does not write an edit that was undone, and still saves the next one", async () => {
    const { hook, stats, saved, edit, flush } = mount();
    edit({ title: "Temp" });
    edit({ title: "Initial" });
    expect(await flush()).toBe(true);
    expect(stats.transactions).toBe(0);
    expect(hook.current.status).toBe("saved");

    edit({ title: "Next" });
    expect(await flush()).toBe(true);
    expect(saved()?.title).toBe("Next");
  });

  it("saves at once when the page is hidden", async () => {
    const { saved, edit } = mount();
    edit({ content: "Hidden flush" });
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await wait(0);
    expect(saved()?.content).toBe("Hidden flush");
  });

  it.each([
    ["saves at once on Ctrl+S", { ctrlKey: true }, true],
    ["ignores Ctrl+Alt+S", { ctrlKey: true, altKey: true }, false],
  ])("%s", async (_name, modifiers, saves) => {
    const { saved, edit } = mount();
    edit({ content: "Shortcut save" });
    const event = new KeyboardEvent("keydown", {
      key: "s",
      code: "KeyS",
      bubbles: true,
      cancelable: true,
      ...modifiers,
    });
    window.dispatchEvent(event);
    await wait(0);
    expect(event.defaultPrevented).toBe(saves);
    expect(saved()?.content).toBe(saves ? "Shortcut save" : "Hello");
  });

  it("keeps the local draft when the stored note changes under it", async () => {
    const { hook, rows, edit, flush } = mount();
    edit({ title: "Local", content: "Local Body" });
    const external = makeNote({ title: "Remote", content: "Remote Body", revision: 5 });
    rows.set(external.id, external);
    hook.rerender(external);
    expect(hook.current.title).toBe("Local");
    expect(hook.current.getContent()).toBe("Local Body");
    expect(await flush()).toBe(false);
    expect(hook.current.status).toBe("conflict");
  });

  it("reloads a clean draft only for a newer revision or a deleted note", async () => {
    const { hook, saved, edit, flush } = mount();
    edit({ content: "Saved here" });
    await flush();
    const { revision } = saved()!;
    expect(hook.current.shouldReload(revision - 1)).toBe(false);
    expect(hook.current.shouldReload(revision)).toBe(false);
    expect(hook.current.shouldReload(revision + 1)).toBe(true);
    expect(hook.current.shouldReload(undefined)).toBe(true);
  });

  it("stops autosave and keeps a dirty draft after an external update", async () => {
    const { hook, stats, edit, flush } = mount();
    edit({ content: "Unsaved local text" });
    let reload = true;
    act(() => {
      reload = hook.current.shouldReload(1);
    });
    expect(reload).toBe(false);
    await settle();
    expect(stats.transactions).toBe(0);
    expect(hook.current.status).toBe("conflict");
    expect(hook.current.getContent()).toBe("Unsaved local text");
    expect(await flush()).toBe(false);
  });

  it("saves pending edits on unmount", async () => {
    const { hook, saved, edit } = mount();
    edit({ content: "Saved on unmount" });
    hook.unmount();
    // Not `settle`, which would also run a forgotten autosave timer.
    await wait(0);
    expect(saved()?.content).toBe("Saved on unmount");
  });

  it("writes nothing when closed without a change", async () => {
    const { hook, stats, edit } = mount();
    edit({ title: "Initial", content: "Hello" });
    expect(hook.current.status).toBe("saved");
    hook.unmount();
    await settle();
    expect(stats.transactions).toBe(0);
  });
});
