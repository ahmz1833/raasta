// @vitest-environment jsdom
import { act, createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, deferred, fakeNotesDb, makeNote, mountElement } from "../test/hooks";
import { useDraft } from "./useDraft";
import { useTitleRename, type TitleRenameFn, type UseTitleRenameOptions } from "./useTitleRename";

function TitleInput(options: UseTitleRenameOptions) {
  return createElement("input", useTitleRename(options));
}

function controls(container: HTMLElement) {
  const input = container.querySelector("input")!;
  // React ignores a value set through its own instance property.
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  return {
    input,
    focus: () => act(() => input.focus()),
    blur: () => act(() => input.blur()),
    type: (text: string) =>
      act(() => {
        setValue.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }),
    press: (key: string, isComposing = false) => {
      const event = new KeyboardEvent("keydown", { key, isComposing, bubbles: true, cancelable: true });
      const onPage = vi.fn();
      document.addEventListener("keydown", onPage);
      act(() => void input.dispatchEvent(event));
      document.removeEventListener("keydown", onPage);
      return { prevented: event.defaultPrevented, reachedPage: onPage.mock.calls.length > 0 };
    },
  };
}

afterEach(cleanup);

describe("renaming a file", () => {
  function mountRename(rename: TitleRenameFn) {
    const { container, unmount } = mountElement(
      createElement(TitleInput, { title: "Original", rename, onDraftChange: () => {} }),
    );
    const title = controls(container);
    title.focus();
    return { ...title, unmount };
  }

  it("keeps the new name visible and ignores input while the rename is saving", async () => {
    const saving = deferred<boolean>();
    const rename = vi.fn(() => saving.promise);
    const { input, type, press, focus, blur } = mountRename(rename);
    type("Renamed");
    expect(press("Enter").prevented).toBe(true);
    expect(rename.mock.calls).toEqual([["Renamed"]]);
    expect(input.value).toBe("Renamed");

    focus();
    type("Ignored");
    expect(input.value).toBe("Renamed");
    expect(press("Escape").prevented).toBe(false);
    blur();
    expect(rename).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("Renamed");

    await act(async () => saving.resolve(true));
    expect(input.value).toBe("Original");
  });

  it.each([
    ["returns false", (saving: ReturnType<typeof deferred<boolean>>) => saving.resolve(false)],
    ["rejects", (saving: ReturnType<typeof deferred<boolean>>) => saving.reject(new Error("Disk error"))],
  ])("shows the old name when the rename %s, and allows a retry", async (_name, fail) => {
    const saving = deferred<boolean>();
    const rename = vi.fn<TitleRenameFn>().mockReturnValueOnce(saving.promise);
    const { input, type, focus, blur } = mountRename(rename);
    type("Other");
    blur();
    expect(input.value).toBe("Other");
    await act(async () => fail(saving));
    expect(input.value).toBe("Original");

    focus();
    type("Retry");
    blur();
    expect(rename).toHaveBeenLastCalledWith("Retry");
  });

  it("can close while a rename is saving", async () => {
    const errors = vi.spyOn(console, "error");
    const saving = deferred<boolean>();
    const { type, blur, unmount } = mountRename(() => saving.promise);
    type("NewName");
    blur();
    unmount();
    await act(async () => saving.resolve(true));
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
  });

  it("cancels on Escape, and a later rename still works", () => {
    const rename = vi.fn();
    const { input, type, press, focus, blur } = mountRename(rename);
    type("Cancelled");
    expect(press("Escape")).toEqual({ prevented: true, reachedPage: false });
    expect(document.activeElement).not.toBe(input);
    expect(input.value).toBe("Original");
    expect(rename).not.toHaveBeenCalled();

    focus();
    type("Committed");
    blur();
    expect(rename.mock.calls).toEqual([["Committed"]]);
  });

  it.each([
    ["does not rename when the blur comes later than Escape", undefined, []],
    ["renames after an Escape that did not blur", "Committed", [["Committed"]]],
  ])("%s", (_name, next, renames) => {
    const rename = vi.fn();
    const { input, type, press, blur } = mountRename(rename);
    const noBlur = vi.spyOn(input, "blur").mockImplementation(() => {});
    type("Cancelled");
    press("Escape");
    expect(input.value).toBe("Original");
    noBlur.mockRestore();
    if (next) type(next);
    blur();
    expect(rename.mock.calls).toEqual(renames);
  });

  it("leaves Enter and Escape to the IME while composing", () => {
    const rename = vi.fn();
    const { input, type, press } = mountRename(rename);
    type("Draft");
    for (const key of ["Escape", "Enter"]) expect(press(key, true).prevented).toBe(false);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe("Draft");
    expect(rename).not.toHaveBeenCalled();
  });

  it("does not rename to the same name", () => {
    const rename = vi.fn();
    const { type, blur } = mountRename(rename);
    type("Draft");
    type("Original");
    blur();
    expect(rename).not.toHaveBeenCalled();
  });
});

describe("editing the title of a note in the browser", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function mountNote(note = makeNote(), { focused = true } = {}) {
    const db = fakeNotesDb(note);
    let status = "";
    function NoteTitle() {
      const draft = useDraft(note, db.save);
      status = draft.status;
      return createElement(TitleInput, {
        title: draft.title,
        onDraftChange: draft.setTitle,
        onDraftRevert: () => void draft.flush(),
      });
    }
    const title = controls(mountElement(createElement(NoteTitle)).container);
    if (focused) title.focus();
    return { ...db, ...title, status: () => status, savedTitle: () => db.rows.get(note.id)?.title };
  }

  const settle = () => act(() => vi.runAllTimersAsync());

  it("autosaves, and Escape returns to the last committed title", async () => {
    const { input, type, press, focus, savedTitle, status } = mountNote();
    type("Autosaved");
    expect(status()).toBe("saving");
    await settle();
    expect(savedTitle()).toBe("Autosaved");
    expect(status()).toBe("saved");

    type("Committed");
    press("Enter");
    await settle();
    focus();
    type("Reverted");
    await settle();
    expect(savedTitle()).toBe("Reverted");
    expect(press("Escape")).toEqual({ prevented: true, reachedPage: false });
    // The old title is stored at once, not after the next pause.
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(savedTitle()).toBe("Committed");
    await settle();
    expect(input.value).toBe("Committed");
    expect(status()).toBe("saved");
  });

  it("writes nothing when Escape comes before the autosave", async () => {
    const { input, type, press, stats, status } = mountNote();
    type("Temporary");
    expect(press("Escape")).toEqual({ prevented: true, reachedPage: false });
    await settle();
    expect(input.value).toBe("Initial");
    expect(stats.updates).toBe(0);
    expect(status()).toBe("saved");
  });

  it("restores an empty title after an autosave without a focus event, but not while composing", async () => {
    const { input, type, press, savedTitle } = mountNote(makeNote({ title: "" }), { focused: false });
    type("Temp");
    await settle();
    expect(press("Escape", true).prevented).toBe(false);
    expect(savedTitle()).toBe("Temp");
    press("Escape");
    await settle();
    expect(input.value).toBe("");
    expect(savedTitle()).toBe("");
  });

  it("restores the title when Escape comes during an autosave", async () => {
    const { input, type, press, holdNext, savedTitle, status } = mountNote();
    const autosave = holdNext();
    type("InFlight");
    await settle();
    await autosave.entered;
    press("Escape");
    expect(input.value).toBe("Initial");
    autosave.release();
    await settle();
    expect(input.value).toBe("Initial");
    expect(savedTitle()).toBe("Initial");
    expect(status()).toBe("saved");
  });
});
