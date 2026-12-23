import { ChangeSet, type Text } from "@codemirror/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SyncToClient } from "../src/shared/protocol.js";
import { MAX_WAIT_MS, PAUSE_MS, SyncClient } from "../src/shared/sync-client.js";
import { SyncServer } from "../src/shared/sync-server.js";
import { changeBetween, textOf } from "../src/shared/text.js";

/** A document with VS Code's rules: asynchronous edits that fail when the text moved on meanwhile. */
class FakeDocument {
  readonly server: SyncServer;
  version = 0;
  edits = 0;
  refused = 0;
  readOnly = false;
  undoStack: Text[] = [];
  delay = () => 5;

  constructor(text: string) {
    this.server = new SyncServer(textOf(text), {
      apply: async (changes, base) => {
        const version = this.version;
        await wait(this.delay());
        if (this.readOnly || version !== this.version) return false;
        expect(base.eq(this.server.text)).toBe(true);
        this.edits++;
        this.change(changes);
        await wait(this.delay());
        return true;
      },
      onRefused: () => this.refused++,
    });
  }

  get text() {
    return this.server.text.toString();
  }

  change(changes: ChangeSet, revealFor: Editor["handle"] | null = null) {
    this.version++;
    this.undoStack.push(this.server.text);
    this.server.documentChanged(changes, revealFor);
  }

  insert(at: number, text: string) {
    this.change(ChangeSet.of({ from: at, insert: text }, this.server.text.length));
  }

  undo(editor: Editor) {
    const previous = this.undoStack.pop()!;
    this.change(changeBetween(this.text, previous.toString()), editor.handle);
    this.undoStack.pop();
  }
}

class Editor {
  value: string;
  writes = 0;
  reveals = 0;
  dropped = false;
  readonly client: SyncClient;
  readonly handle = { post: (m: SyncToClient) => void (this.dropped || setTimeout(() => this.client.receive(m), 1)) };

  constructor(readonly document: FakeDocument) {
    this.value = document.text;
    document.server.add(this.handle);
    this.client = new SyncClient(this.value, document.server.version, {
      read: () => this.value,
      write: (text, reveal) => {
        this.value = text;
        this.writes++;
        if (reveal) this.reveals++;
      },
      post: (m) => void setTimeout(() => void document.server.receive(this.handle, m), 1),
    });
  }

  type(text: string, at = this.value.length) {
    this.value = this.value.slice(0, at) + text + this.value.slice(at);
    this.client.capture();
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("changeBetween", () => {
  it("covers only what differs and keeps surrogate pairs whole", () => {
    expect(changeBetween("abcd", "abXd").toJSON()).toEqual([2, [1, "X"], 1]);
    expect(changeBetween("a", "a").empty).toBe(true);
    const change = changeBetween("x😀y", "x😁y");
    change.iterChanges((from, to) => expect([from, to]).toEqual([1, 3]));
    expect(change.apply(textOf("x😀y")).toString()).toBe("x😁y");
  });
});

describe("sync", () => {
  it("sends typing at a pause, as one edit, without writing it back", async () => {
    const doc = new FakeDocument("سلام\n");
    const a = new Editor(doc);
    for (const c of "hello") {
      a.type(c);
      await vi.advanceTimersByTimeAsync(50);
    }
    expect(doc.edits).toBe(0);
    await vi.advanceTimersByTimeAsync(PAUSE_MS + 50);
    expect(doc.text).toBe("سلام\nhello");
    expect(doc.edits).toBe(1);
    expect(a.writes).toBe(0);
    expect(a.client.settled).toBe(true);
  });

  it("does not hold back continuous typing for long", async () => {
    const doc = new FakeDocument("");
    const a = new Editor(doc);
    for (let i = 0; i < 40; i++) {
      a.type("x");
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(doc.text.length).toBeGreaterThanOrEqual(40 - (MAX_WAIT_MS / 100 + 1));
  });

  it("runs the flush callback only when the document has the text", async () => {
    const doc = new FakeDocument("");
    const a = new Editor(doc);
    a.type("draft");
    let seen = "";
    a.client.flush(() => (seen = doc.text));
    await vi.advanceTimersByTimeAsync(50);
    expect(seen).toBe("draft");
  });

  it("holds outside edits during composition", async () => {
    const doc = new FakeDocument("ab");
    const a = new Editor(doc);
    a.client.setComposing(true);
    a.type("سل", 1);
    doc.insert(0, ">> ");
    await vi.advanceTimersByTimeAsync(50);
    expect(a.writes).toBe(0);
    a.type("ام", 3);
    a.client.setComposing(false);
    expect(a.value).toBe(">> aسلامb");
    await vi.advanceTimersByTimeAsync(1000);
    expect(doc.text).toBe(">> aسلامb");
  });

  it("keeps text typed inside a range deleted elsewhere", async () => {
    const doc = new FakeDocument("one two three");
    const a = new Editor(doc);
    a.type("NEW", 6);
    doc.change(ChangeSet.of({ from: 4, to: 8 }, doc.text.length));
    await vi.advanceTimersByTimeAsync(1000);
    expect(doc.text).toBe("one NEWthree");
    expect(a.value).toBe(doc.text);
  });

  it("reveals an undo only in the editor that asked for it", async () => {
    const doc = new FakeDocument("");
    const [a, b] = [new Editor(doc), new Editor(doc)];
    a.type("x");
    a.client.flush(() => doc.undo(a));
    await vi.advanceTimersByTimeAsync(100);
    expect([a.value, b.value, doc.text]).toEqual(["", "", ""]);
    expect([a.reveals, b.reveals]).toEqual([1, 0]);
  });

  it("recovers from lost messages without repeating its own edit", async () => {
    const doc = new FakeDocument("base");
    const a = new Editor(doc);
    a.type("1");
    a.dropped = true;
    a.client.flush();
    await vi.advanceTimersByTimeAsync(50);
    doc.insert(0, "x");
    await vi.advanceTimersByTimeAsync(50);
    a.dropped = false;
    a.type("2");
    doc.insert(0, "y");
    await vi.advanceTimersByTimeAsync(3000);
    expect(doc.text).toBe("yxbase12");
    expect(a.value).toBe(doc.text);
  });

  it("gives up on a read-only document and shows its text again", async () => {
    const doc = new FakeDocument("fixed");
    doc.readOnly = true;
    const a = new Editor(doc);
    a.type("!");
    await vi.advanceTimersByTimeAsync(2000);
    expect(doc.refused).toBe(1);
    expect(a.value).toBe("fixed");
    expect(a.client.settled).toBe(true);
  });

  it("refuses malformed changes", async () => {
    const doc = new FakeDocument("text");
    const a = new Editor(doc);
    for (const changes of [[99], ["x"], [[-1]], [2, [1, "a"]]])
      await Promise.all([
        doc.server.receive(a.handle, { type: "push", id: 1, version: 0, changes }),
        vi.advanceTimersByTimeAsync(20),
      ]);
    expect(doc.text).toBe("text");
  });

  it("converges and loses no typed character under random concurrent edits", async () => {
    for (let seed = 1; seed <= 150; seed++) {
      let state = seed;
      const random = (n: number) => (state = (state * 48271) % 2147483647) % n;
      const doc = new FakeDocument("الف beta 😀\n\ngamma\n");
      doc.delay = () => random(30);
      const editors = [new Editor(doc), new Editor(doc)];
      let typed = 0;
      for (let step = 0; step < 60; step++) {
        const editor = editors[random(2)]!;
        const roll = random(10);
        if (roll < 5) {
          editor.type("•", random(editor.value.length + 1));
          typed++;
        } else if (roll < 7) doc.insert(random(doc.text.length + 1), "o");
        else if (roll === 7) {
          // Delete outside, but never a typed marker, so every one must survive.
          const at = doc.text.indexOf("o");
          if (at >= 0) doc.change(ChangeSet.of({ from: at, to: at + 1 }, doc.server.text.length));
        } else if (roll === 8) editor.client.flush();
        else editor.client.setComposing(random(2) === 0);
        await vi.advanceTimersByTimeAsync(random(120));
      }
      for (const e of editors) e.client.setComposing(false);
      await vi.advanceTimersByTimeAsync(10_000);
      expect([editors[0]!.value, editors[1]!.value], `seed ${seed}`).toEqual([doc.text, doc.text]);
      expect(doc.text.split("•").length - 1, `seed ${seed}`).toBe(typed);
      expect(editors.every((e) => e.client.settled)).toBe(true);
    }
  });
});
