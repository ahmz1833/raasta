import type { EditorController, EditorOptions, ParseResult } from "@raasta/core";
import type { MockAssets } from "./assets";
import type { FixtureMeta } from "./fixtures";
import type { Inspector, LoggedEvent } from "./inspector";
import type { WidthSetting, WorkbenchState } from "./state";

/** `window.__raasta` — the first six members are the locked contract (docs/CONTRACTS.md); the rest are workbench extras. */
export interface WorkbenchHooks {
  readonly editor: EditorController;
  ready: Promise<void>;
  setFixture(id: string): void;
  setOptions(o: Partial<EditorOptions>): void;
  setWidth(px: WidthSetting): void;
  fixtures: Record<string, string>;

  fixtureList: FixtureMeta[];
  /** Mock asset adapter; mutate `assets.settings` to change latency / failure. */
  assets: MockAssets;
  /** Editor events (newest last), as shown in the inspector. */
  events: LoggedEvent[];
  inspector: Inspector;
  /** Text most recently loaded (fixture / custom) — the round-trip baseline. */
  getBaseline(): string;
  /** Destroy and re-create the editor with the current value and options. */
  recreate(): EditorController;
  state: WorkbenchState;
  /** Load arbitrary MDX as the new baseline (like a fixture). */
  loadSource(text: string): void;
  /** Parse with the current editor's pipeline options and the sample component registry. */
  parse(source: string): ParseResult;
}

declare global {
  interface Window {
    __raasta: WorkbenchHooks;
    __xss?: unknown;
  }
}

export function installHooks(hooks: WorkbenchHooks): void {
  Object.defineProperty(window, "__raasta", { value: hooks, configurable: true, enumerable: false });
}
