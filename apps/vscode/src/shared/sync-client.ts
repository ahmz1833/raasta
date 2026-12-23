import { ChangeSet, type Text } from "@codemirror/state";
import type { SyncToClient, SyncToHost } from "./protocol.js";
import { changeBetween, textOf } from "./text.js";

export interface EditorPort {
  /** Current text of the editor, with LF line endings. */
  read(): string;
  write(text: string, reveal: boolean): void;
  post(message: SyncToHost): void;
}

/** One push is one undo step, so typing is sent at pauses rather than on every key. */
export const PAUSE_MS = 400;
export const MAX_WAIT_MS = 1500;

/** Keeps one editor in step with the document, moving unsent typing over edits made elsewhere. */
export class SyncClient {
  private last: string;
  /** The document as of `version`, without this editor's unconfirmed changes. */
  private confirmed: Text;
  private inflight: { id: number; changes: ChangeSet } | null = null;
  private pending: ChangeSet | null = null;
  private pushId = 0;
  private composing = false;
  private resyncing = false;
  private held: SyncToClient[] = [];
  private whenSent: Array<() => void> = [];
  private pause: ReturnType<typeof setTimeout> | undefined;
  private limit: ReturnType<typeof setTimeout> | undefined;

  constructor(
    text: string,
    private version: number,
    private readonly port: EditorPort,
  ) {
    this.last = text;
    this.confirmed = textOf(text);
  }

  get settled(): boolean {
    return !this.inflight && !this.pending;
  }

  /** Record what the user changed since the last look at the editor. */
  capture(): void {
    const text = this.port.read();
    if (text === this.last) return;
    const change = changeBetween(this.last, text);
    this.pending = this.pending ? this.pending.compose(change) : change;
    this.last = text;
    this.schedule();
  }

  /** Send everything now; `done` runs once the document contains it. */
  flush(done?: () => void): void {
    if (done) this.whenSent.push(done);
    this.capture();
    this.send();
  }

  /** Changing the text under an input method would cancel the composition, so updates wait for its end. */
  setComposing(composing: boolean): void {
    this.composing = composing;
    if (composing) return;
    this.capture();
    for (const message of this.held.splice(0)) this.receive(message);
  }

  receive(message: SyncToClient): void {
    if (this.composing) {
      this.held.push(message);
      return;
    }
    switch (message.type) {
      case "ack":
        return this.confirm();
      case "reject":
        this.capture();
        if (this.inflight) {
          this.pending = this.pending ? this.inflight.changes.compose(this.pending) : this.inflight.changes;
          this.inflight = null;
        }
        return this.send();
      case "update":
        if (this.resyncing) return;
        if (message.version !== this.version + 1) {
          this.resyncing = true;
          return this.port.post({ type: "resync" });
        }
        this.version = message.version;
        if (message.own) return this.confirm();
        return this.merge(ChangeSet.fromJSON(message.changes), message.reveal);
      case "resync": {
        this.resyncing = false;
        this.capture();
        this.version = message.version;
        if (message.discard) {
          this.inflight = null;
          this.pending = null;
          this.confirmed = textOf(message.text);
          this.last = message.text;
          this.port.write(message.text, false);
          return this.send();
        }
        if (this.inflight && this.inflight.id <= message.applied) {
          this.confirmed = this.inflight.changes.apply(this.confirmed);
          this.inflight = null;
        }
        this.merge(changeBetween(this.confirmed.toString(), message.text), false);
        return this.send();
      }
    }
  }

  private confirm(): void {
    if (this.inflight) this.confirmed = this.inflight.changes.apply(this.confirmed);
    this.inflight = null;
    if (this.whenSent.length) this.send();
    else if (this.pending) this.schedule();
  }

  private merge(remote: ChangeSet, reveal: boolean): void {
    this.capture();
    this.confirmed = remote.apply(this.confirmed);
    let change = remote;
    if (this.inflight) {
      const own = this.inflight.changes;
      this.inflight = { id: this.inflight.id, changes: own.map(change) };
      change = change.map(own, true);
    }
    if (this.pending) {
      const own = this.pending;
      this.pending = own.map(change);
      change = change.map(own, true);
    }
    if (change.empty) return;
    this.last = change.apply(textOf(this.last)).toString();
    this.port.write(this.last, reveal);
  }

  private schedule(): void {
    clearTimeout(this.pause);
    this.pause = setTimeout(() => this.send(), PAUSE_MS);
    this.limit ??= setTimeout(() => this.send(), MAX_WAIT_MS);
  }

  private send(): void {
    clearTimeout(this.pause);
    clearTimeout(this.limit);
    this.limit = undefined;
    if (this.inflight) return;
    if (this.pending?.empty) this.pending = null;
    if (this.pending) {
      this.inflight = { id: ++this.pushId, changes: this.pending };
      this.pending = null;
      this.port.post({
        type: "push",
        id: this.inflight.id,
        version: this.version,
        changes: this.inflight.changes.toJSON(),
      });
      return;
    }
    for (const done of this.whenSent.splice(0)) done();
  }
}
