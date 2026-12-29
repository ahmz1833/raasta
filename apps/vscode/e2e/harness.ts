import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { chromium, expect as baseExpect, test as base, type Browser, type Frame, type Page } from "@playwright/test";
import type * as VSCode from "vscode";

const app = resolve(import.meta.dirname, "..");
const DRIVER_PORT = "driver-port";
type HostFunction<A extends unknown[], R> = (vscode: typeof VSCode, ...args: A) => R | Promise<R>;

/** Playwright's own `poll` waits longer after each try, up to a second, which most tests would spend several times. */
const poll: typeof baseExpect.poll = (actual, options) =>
  baseExpect.poll(actual, {
    intervals: [50, 100],
    ...(typeof options === "string" ? { message: options } : options),
  });
export const expect = Object.assign(baseExpect.configure({}), { poll });

/** The driver writes its port when the extension host of a window has started. */
const waitForDriver = (dir: string) =>
  expect
    .poll(() => existsSync(join(dir, DRIVER_PORT)), { message: "The window did not load", timeout: 40_000 })
    .toBe(true);

export interface FolderOptions {
  files: Record<string, string | Buffer>;
  settings?: Record<string, unknown>;
  /** Runs once the files exist, such as to commit them. */
  before?(folder: string): void;
  /** Load the window again with the folder as its workspace, for what happens or is read only at the start. */
  restart?: boolean;
}

const SETTINGS = {
  "workbench.startupEditor": "none",
  "telemetry.telemetryLevel": "off",
  "update.mode": "none",
  "extensions.autoUpdate": false,
  "extensions.autoCheckUpdates": false,
  "chat.disableAIFeatures": true,
  "workbench.secondarySideBar.defaultVisibility": "hidden",
  "security.workspace.trust.enabled": false,
  "git.openRepositoryInParentFolders": "never",
  "window.dialogStyle": "custom",
  "workbench.colorTheme": "Default Dark Modern",
};

/**
 * A VS Code with its own profile, driven through real input events. The tests of a worker share its window, and
 * each has a folder of its own in the workspace, as VS Code and Raasta remember things by the path of a file.
 */
export class Workbench {
  private workspace = "";
  private folder = "";
  private folders = 0;

  private constructor(
    private readonly dir: string,
    readonly page: Page,
    private readonly browser: Browser,
    private readonly process: ChildProcess,
    private readonly token: string,
  ) {}

  static async launch(): Promise<Workbench> {
    const dir = mkdtempSync(join(tmpdir(), "raasta-vscode-"));
    mkdirSync(join(dir, "user/User"), { recursive: true });
    writeFileSync(join(dir, "user/User/settings.json"), JSON.stringify(SETTINGS));

    const token = randomUUID();
    const log = openSync(join(dir, "code.log"), "w");
    const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env;
    const child = spawn(
      process.env.RAASTA_VSCODE!,
      [
        `--user-data-dir=${join(dir, "user")}`,
        `--extensions-dir=${join(dir, "extensions")}`,
        `--extensionDevelopmentPath=${process.env.RAASTA_EXTENSION ?? app}`,
        `--extensionDevelopmentPath=${join(app, "e2e/driver")}`,
        // Chromium picks a free port and writes it to DevToolsActivePort.
        "--remote-debugging-port=0",
        ...(process.env.RAASTA_HEADED ? [] : ["--ozone-platform=headless"]),
        "--no-sandbox",
        "--disable-gpu",
        "--password-store=basic",
        "--skip-welcome",
        "--skip-release-notes",
      ],
      {
        env: { ...env, RAASTA_DRIVER_PORT_FILE: join(dir, DRIVER_PORT), RAASTA_DRIVER_TOKEN: token },
        stdio: ["ignore", log, log],
        detached: true,
      },
    );
    try {
      await waitForDriver(dir);
      const [debugPort] = readFileSync(join(dir, "user/DevToolsActivePort"), "utf8").split("\n");
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
      const findPage = () =>
        browser
          .contexts()[0]!
          .pages()
          .find((p) => p.url().includes("workbench"));
      await expect.poll(findPage, { timeout: 10_000 }).toBeDefined();
      const page = findPage()!;
      page.setDefaultTimeout(10_000);
      // The headless window starts tiny, and Chromium stops drawing webviews that fall outside it.
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      const workbench = new Workbench(dir, page, browser, child, token);
      await workbench.warmUp();
      return workbench;
    } catch (error) {
      Workbench.kill(child);
      throw new Error(
        `VS Code did not start: ${String(error)}\n${readFileSync(join(dir, "code.log"), "utf8").slice(-2000)}`,
      );
    }
  }

  /**
   * Open each editor once by itself. When a profile's first two webviews of a type load together, as in a diff,
   * VS Code can leave one blank for good: it waits for a service worker that has already claimed its pages.
   */
  private async warmUp(): Promise<void> {
    const file = join(this.dir, "warm-up.md");
    writeFileSync(file, "x\n");
    for (const type of ["raasta.preview", "raasta.editor"]) {
      await this.host(
        async (vscode, path, type) =>
          void (await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(path), type)),
        file,
        type,
      );
      await this.view();
      await this.command("workbench.action.closeAllEditors");
    }
  }

  async openFolder({ files, settings, before, restart = false }: FolderOptions): Promise<void> {
    const shared = join(this.dir, "work");
    this.folder = join(shared, String(++this.folders));
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(this.path(name)), { recursive: true });
      writeFileSync(this.path(name), content);
    }
    before?.(this.folder);

    const workspace = restart ? this.folder : shared;
    // Before the window loads, because some settings are read only then.
    await this.applySettings({ ...SETTINGS, ...settings });
    if (restart || this.workspace !== workspace) {
      await this.load("vscode.openFolder", workspace);
      this.workspace = workspace;
      return;
    }
    if (existsSync(this.path(".git")))
      await this.host(async (vscode, folder) => {
        const git = await vscode.extensions.getExtension("vscode.git")!.activate();
        await git.getAPI(1).openRepository(vscode.Uri.file(folder));
      }, this.folder);
  }

  /** Close what a test left open, without a trace of its unsaved changes. */
  async reset(): Promise<void> {
    await this.page.keyboard.press("Escape");
    // Resting on a button, it would show a tooltip in the next test.
    await this.page.mouse.move(0, 0);
    await this.host(async (vscode, folder) => {
      const run = vscode.commands.executeCommand;
      while (vscode.window.tabGroups.all.some((group) => group.tabs.length))
        await run("workbench.action.revertAndCloseActiveEditor");
      await run("notifications.clearAll");
      // An untrusted workspace has no Git.
      const git = await vscode.extensions.getExtension("vscode.git")?.activate();
      if (git?.getAPI(1).getRepository(vscode.Uri.file(folder))) await run("git.close", vscode.Uri.file(folder));
    }, this.folder);
  }

  private get settingsFile(): string {
    return join(this.dir, "user/User/settings.json");
  }

  /** Change the settings in the open window. A changed file may reach VS Code late, even after a reload. */
  private async applySettings(settings: Record<string, unknown>): Promise<void> {
    const current = JSON.parse(readFileSync(this.settingsFile, "utf8")) as Record<string, unknown>;
    const changes = Object.keys({ ...current, ...settings })
      .filter((key) => !isDeepStrictEqual(current[key], settings[key]))
      .map((key) => ({ key, value: settings[key] }));
    await this.host(async (vscode, changes) => {
      const configuration = vscode.workspace.getConfiguration();
      for (const { key, value } of changes)
        // Older versions of VS Code refuse the settings that they do not have.
        if (configuration.inspect(key)?.defaultValue !== undefined)
          await configuration.update(key, value, vscode.ConfigurationTarget.Global);
    }, changes);
  }

  reload(): Promise<void> {
    return this.load("workbench.action.reloadWindow");
  }

  /** Run a command that loads the window again, and wait for the new extension host. */
  private async load(command: string, folder?: string): Promise<void> {
    const started = this.host(
      (vscode, command, folder) => {
        const args = folder ? [vscode.Uri.file(folder), { forceReuseWindow: true }] : [];
        void vscode.commands.executeCommand(command, ...args);
      },
      command,
      folder,
    );
    // The request above already has the port, so from here on the file can only come from the new extension host.
    rmSync(join(this.dir, DRIVER_PORT));
    // The old one may stop before it answers.
    await started.catch(() => {});
    await waitForDriver(this.dir);
  }

  private static kill(child: ChildProcess) {
    try {
      process.kill(-child.pid!, "SIGKILL");
    } catch {
      /* Already gone. */
    }
  }

  async close(): Promise<void> {
    await Promise.race([this.browser.close().catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
    Workbench.kill(this.process);
    rmSync(this.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }

  path(file: string): string {
    return join(this.folder, file);
  }

  read(file: string): Buffer {
    return readFileSync(this.path(file));
  }

  write(file: string, content: string): void {
    writeFileSync(this.path(file), content);
  }

  /** Run a self-contained function in the extension host. */
  async host<A extends unknown[], R>(fn: HostFunction<A, R>, ...args: A): Promise<R> {
    const response = await fetch(`http://127.0.0.1:${readFileSync(join(this.dir, DRIVER_PORT), "utf8")}`, {
      method: "POST",
      headers: { authorization: this.token, connection: "close" },
      body: JSON.stringify({ source: fn.toString(), args }),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(text);
    return JSON.parse(text) as R;
  }

  command(id: string, ...args: unknown[]): Promise<void> {
    return this.host(async (vscode, id, args) => void (await vscode.commands.executeCommand(id, ...args)), id, args);
  }

  document(file: string) {
    return this.host((vscode, path) => {
      const d = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === path);
      return d ? { text: d.getText().replace(/\r\n/g, "\n"), dirty: d.isDirty, version: d.version } : null;
    }, this.path(file));
  }

  /** Edit as another extension, Git or a formatter would. */
  edit(file: string, line: number, character: number, text: string): Promise<boolean> {
    return this.host(
      async (vscode, path, line, character, text) => {
        const edit = new vscode.WorkspaceEdit();
        edit.insert(vscode.Uri.file(path), new vscode.Position(line, character), text);
        return vscode.workspace.applyEdit(edit);
      },
      this.path(file),
      line,
      character,
      text,
    );
  }

  configure(key: string, value: unknown): Promise<void> {
    return this.host(
      async (vscode, key, value) =>
        void (await vscode.workspace.getConfiguration().update(key, value, vscode.ConfigurationTarget.Global)),
      key,
      value,
    );
  }

  tab() {
    return this.host((vscode) => {
      const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
      if (input instanceof vscode.TabInputCustom) return input.viewType;
      if (input instanceof vscode.TabInputTextDiff) return "text diff";
      return input instanceof vscode.TabInputText ? "text" : "other";
    });
  }

  tabCount(): Promise<number> {
    return this.host((vscode) => vscode.window.tabGroups.all.reduce((n, g) => n + g.tabs.length, 0));
  }

  async open(file: string): Promise<EditorView> {
    await this.host(
      async (vscode, path) =>
        void (await vscode.commands.executeCommand("vscode.open", vscode.Uri.file(path), { preview: false })),
      this.path(file),
    );
    return this.view();
  }

  /** The Raasta editor or preview in an editor group (1-based). */
  async view(group = 1): Promise<EditorView> {
    let found: Frame | undefined;
    await expect(async () => {
      const visible: Array<{ frame: Frame; x: number }> = [];
      for (const frame of this.page.frames()) {
        if (!frame.url().startsWith("vscode-webview:") || !frame.parentFrame()?.url().startsWith("vscode-webview:"))
          continue;
        const shown = await frame
          .evaluate(
            () =>
              !!document.querySelector(".rst-editor, .raasta-preview, .raasta-diff") &&
              document.visibilityState === "visible" &&
              innerWidth > 0,
          )
          .catch(() => false);
        // VS Code keeps hidden webviews in place with `visibility: hidden`.
        const element = shown && (await frame.parentFrame()!.frameElement());
        const box = element && (await element.isVisible()) && (await element.boundingBox());
        if (box && box.width > 0) visible.push({ frame, x: box.x });
      }
      visible.sort((a, b) => a.x - b.x);
      found = visible[group - 1]?.frame;
      expect(found).toBeDefined();
    }).toPass({ timeout: 20_000, intervals: [100] });
    return new EditorView(this, found!, group);
  }
}

export type Mode = "wysiwyg" | "source" | "split";

/** One Raasta editor, observed through its DOM only, as a user would see it. */
export class EditorView {
  constructor(
    private readonly bench: Workbench,
    readonly frame: Frame,
    private readonly group: number,
  ) {}

  get root() {
    return this.frame.locator(".rst-editor, .raasta-preview, .raasta-diff");
  }

  async setMode(mode: Mode): Promise<void> {
    await this.frame.locator(`.rst-mode-switch button[data-mode="${mode}"]`).dispatchEvent("click");
    await expect(this.root).toHaveAttribute("data-mode", mode);
  }

  /** Put the caret before or after `text`, through the browser's selection. */
  async caret(text: string, side: "before" | "after" = "before"): Promise<void> {
    await this.bench.command(`workbench.action.focus${this.group === 1 ? "First" : "Second"}EditorGroup`);
    // VS Code focuses the frame around a webview first and the webview 50 ms later. A key in between gets lost.
    await this.bench.page.evaluate(() => new Promise((done) => setTimeout(done, 60)));
    await expect(async () => {
      await this.frame.evaluate(
        ({ text, side }) => {
          const surface = document.querySelector<HTMLElement>(".cm-content, .ProseMirror")!;
          surface.focus();
          const walker = document.createTreeWalker(surface, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const at = node.textContent!.indexOf(text);
            if (at >= 0) return getSelection()!.collapse(node, at + (side === "after" ? text.length : 0));
          }
          throw new Error(`No text node with "${text}"`);
        },
        { text, side },
      );
      expect(await this.caretText()).toMatch(
        side === "after" ? new RegExp(`${escape(text)}\\|`) : new RegExp(`\\|${escape(text)}`),
      );
    }).toPass({ timeout: 5000 });
  }

  /** The caret's line or paragraph, with `|` at the caret. */
  caretText(): Promise<string> {
    return this.frame.evaluate(() => {
      const { focusNode, focusOffset } = getSelection()!;
      const element = focusNode instanceof Element ? focusNode : focusNode?.parentElement;
      const block = element?.closest(".cm-line, p, h1, h2, h3, li, td");
      if (!focusNode || !block) return "";
      const range = document.createRange();
      range.selectNodeContents(block);
      range.setEnd(focusNode, focusOffset);
      const before = range.toString();
      return `${before}|${block.textContent!.slice(before.length)}`;
    });
  }

  text(): Promise<string> {
    return this.frame.locator(".cm-content, .ProseMirror").first().innerText();
  }
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Fixtures {
  openFolder(options: FolderOptions): Promise<Workbench>;
}

export const test = base.extend<Fixtures, { workbench: Workbench }>({
  // Playwright replaces the worker after a failed test, and VS Code with it.
  workbench: [
    async ({}, use) => {
      const workbench = await Workbench.launch();
      await use(workbench);
      await workbench.close();
    },
    { scope: "worker", timeout: 60_000 },
  ],
  openFolder: async ({ workbench }, use, info) => {
    await use(async (options) => {
      await workbench.openFolder(options);
      return workbench;
    });
    if (info.status === info.expectedStatus) return workbench.reset();
    await info.attach("workbench", {
      body: await workbench.page.screenshot().catch(() => Buffer.alloc(0)),
      contentType: "image/png",
    });
  },
});
