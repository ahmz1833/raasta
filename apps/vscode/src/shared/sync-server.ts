import { ChangeSet, type Text } from "@codemirror/state";
import type { SyncToClient, SyncToHost } from "./protocol.js";

export interface SyncClientHandle {
  post(message: SyncToClient): void;
}

export interface DocumentPort {
  /** Applies `changes` to the document whose text is `base`. False when it was changed meanwhile or is read-only. */
  apply(changes: ChangeSet, base: Text): Promise<boolean>;
  /** An editor's change was refused for good and dropped. */
  onRefused(): void;
}

const MAX_ATTEMPTS = 3;

/**
 * Orders the edits of every editor open on one document. The document is the authority: an
 * editor's push only applies to the version it was made against, and a late one is sent back
 * so that the editor can move it over what it missed.
 */
export class SyncServer {
  version = 0;
  private readonly clients = new Map<SyncClientHandle, { applied: number; refusals: number }>();
  private inflight: { client: SyncClientHandle; expected: Text; id: number } | null = null;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    public text: Text,
    private readonly port: DocumentPort,
  ) {}

  get size(): number {
    return this.clients.size;
  }

  add(client: SyncClientHandle): void {
    this.clients.set(client, { applied: 0, refusals: 0 });
  }

  remove(client: SyncClientHandle): void {
    this.clients.delete(client);
  }

  /** Runs after every push received so far. */
  enqueue<T>(task: () => T | Promise<T>): Promise<T> {
    const run = this.queue.then(task);
    this.queue = run.catch((error: unknown) => console.error("[raasta]", error));
    return run;
  }

  /** Call for every change of the document, whoever made it. */
  documentChanged(changes: ChangeSet, revealFor: SyncClientHandle | null = null): void {
    this.text = changes.apply(this.text);
    this.version++;
    // Comparing the outcome also recognizes an edit that VS Code reports in another shape.
    let author: SyncClientHandle | null = null;
    if (this.inflight?.expected.eq(this.text)) {
      author = this.inflight.client;
      this.settle(this.inflight);
    }
    const json: unknown = changes.toJSON();
    for (const client of this.clients.keys()) {
      client.post({
        type: "update",
        version: this.version,
        changes: json,
        own: client === author,
        reveal: client === revealFor,
      });
    }
  }

  /** The document no longer matches the changes it reported; start over from its text. */
  reset(text: Text): void {
    this.text = text;
    this.version++;
    for (const client of this.clients.keys()) this.resync(client, false);
  }

  receive(client: SyncClientHandle, message: SyncToHost): Promise<void> {
    return this.enqueue(async () => {
      if (!this.clients.has(client)) return;
      if (message.type === "resync") this.resync(client, false);
      else await this.push(client, message);
    });
  }

  private async push(client: SyncClientHandle, message: Extract<SyncToHost, { type: "push" }>): Promise<void> {
    if (message.version !== this.version) return client.post({ type: "reject" });
    let changes: ChangeSet;
    try {
      changes = ChangeSet.fromJSON(message.changes);
      if (changes.length !== this.text.length) throw new RangeError("Change does not fit the document");
    } catch {
      return this.resync(client, true);
    }
    const inflight = { client, expected: changes.apply(this.text), id: message.id };
    this.inflight = inflight;
    const ok = await this.port.apply(changes, this.text).catch(() => false);
    if (this.inflight !== inflight) return;
    this.inflight = null;
    if (ok) {
      this.settle(inflight);
      return client.post({ type: "ack" });
    }
    const state = this.clients.get(client);
    if (!state) return;
    state.refusals = message.version === this.version ? state.refusals + 1 : 0;
    if (state.refusals < MAX_ATTEMPTS) return client.post({ type: "reject" });
    state.refusals = 0;
    this.resync(client, true);
    this.port.onRefused();
  }

  private settle(push: { client: SyncClientHandle; id: number }): void {
    this.inflight = null;
    const state = this.clients.get(push.client);
    if (state) {
      state.applied = push.id;
      state.refusals = 0;
    }
  }

  private resync(client: SyncClientHandle, discard: boolean): void {
    const applied = this.clients.get(client)?.applied ?? 0;
    client.post({ type: "resync", version: this.version, text: this.text.toString(), applied, discard });
  }
}
