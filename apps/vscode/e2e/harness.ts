import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chromium, expect, test as base, type Browser, type Frame, type Page } from "@playwright/test";
import type * as VSCode from "vscode";

const app = resolve(import.meta.dirname, "..");
type HostFunction<A extends unknown[], R> = (vscode: typeof VSCode, ...args: A) => R | Promise<R>;

export interface LaunchOptions {
  files: Record<string, string | Buffer>;
  settings?: Record<string, unknown>;
  before?(workspace: string): void;
}

const freePort = () =>
  new Promise<number>((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => done(port));
    });
  });

/** A separate VS Code with its own profile, driven through real input events. */
export class Workbench {
  private constructor(
    readonly dir: string,
    readonly page: Page,
    private readonly browser: Browser,
    private readonly process: ChildProcess,
    private readonly driver: { port: number; token: string },
  ) {}

  static async launch({ files, settings = {}, before }: LaunchOptions): Promise<Workbench> {
    const dir = mkdtempSync(join(tmpdir(), "raasta-vscode-"));
    const workspace = join(dir, "work");
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(workspace, name)), { recursive: true });
      writeFileSync(join(workspace, name), content);
    }
    mkdirSync(join(dir, "user/User"), { recursive: true });
    const quiet = {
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
    writeFileSync(join(dir, "user/User/settings.json"), JSON.stringify({ ...quiet, ...settings }));
    before?.(workspace);

    const [port, debugPort] = [await freePort(), await freePort()];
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
        `--remote-debugging-port=${debugPort}`,
        ...(process.env.RAASTA_HEADED ? [] : ["--ozone-platform=headless"]),
        "--no-sandbox",
        "--disable-gpu",
        "--password-store=basic",
        "--skip-welcome",
        "--skip-release-notes",
        workspace,
      ],
      {
        env: { ...env, RAASTA_DRIVER_PORT: String(port), RAASTA_DRIVER_TOKEN: token },
        stdio: ["ignore", log, log],
        detached: true,
      },
    );
    try {
      const request = () =>
        fetch(`http://127.0.0.1:${port}`, {
          method: "POST",
          headers: { authorization: token },
          body: '{"source":"() => 1","args":[]}',
        });
      await expect(async () => expect((await request()).ok).toBe(true)).toPass({ timeout: 40_000, intervals: [200] });
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`);
      const page = browser
        .contexts()[0]!
        .pages()
        .find((p) => p.url().includes("workbench"))!;
      page.setDefaultTimeout(10_000);
      // The headless window starts tiny, and Chromium stops drawing webviews that fall outside it.
      const session = await page.context().newCDPSession(page);
      await session.send("Emulation.setDeviceMetricsOverride", {
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      return new Workbench(dir, page, browser, child, { port, token });
    } catch (error) {
      Workbench.kill(child);
      throw new Error(
        `VS Code did not start: ${String(error)}\n${readFileSync(join(dir, "code.log"), "utf8").slice(-2000)}`,
      );
    }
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
    return join(this.dir, "work", file);
  }

  read(file: string): Buffer {
    return readFileSync(this.path(file));
  }

  write(file: string, content: string): void {
    writeFileSync(this.path(file), content);
  }

  /** Run a self-contained function in the extension host. */
  async host<A extends unknown[], R>(fn: HostFunction<A, R>, ...args: A): Promise<R> {
    const response = await fetch(`http://127.0.0.1:${this.driver.port}`, {
      method: "POST",
      headers: { authorization: this.driver.token, connection: "close" },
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

export const test = base.extend<{ launch(options: LaunchOptions): Promise<Workbench> }>({
  launch: async ({}, use, info) => {
    const open: Workbench[] = [];
    await use(async (options) => {
      const bench = await Workbench.launch(options);
      open.push(bench);
      return bench;
    });
    for (const bench of open) {
      if (info.status !== info.expectedStatus)
        await info.attach("workbench", {
          body: await bench.page.screenshot().catch(() => Buffer.alloc(0)),
          contentType: "image/png",
        });
      await bench.close();
    }
  },
});

export { expect };
