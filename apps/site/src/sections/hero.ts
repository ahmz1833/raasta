import type { EditorController } from "@raasta/core";
import { HERO_STRIP_TEXT, WELCOME_DOC } from "../demo/docs";
import { t, type MessageKey } from "../i18n";
import { createMockAssets } from "../lib/assets";
import { BidiStage, type Order } from "../lib/bidi-flip";
import { $, h } from "../lib/dom";
import { mountEditor } from "../lib/editor";
import { reducedMotion, sleep, watchVisible } from "../lib/motion";

interface KeyBeat {
  key: string;
  labelKey: MessageKey;
  snippet: string;
}

const AUTOTYPE_BEATS: KeyBeat[] = [
  { key: "Shift+Space", labelKey: "hero.keyZwnj", snippet: "\n\n**می‌توانید** همین‌جا بنویسید — " },
  { key: "`code`", labelKey: "hero.keyBold", snippet: "کد `align()` " },
  { key: "> ", labelKey: "hero.keyQuote", snippet: "و نیم‌فاصله‌ها سر جایشان می‌مانند." },
];

function initHeroStrip(): void {
  const strip = $("#hero-strip");
  const stageHost = $("#hero-strip-stage");
  const replayBtn = strip?.querySelector<HTMLButtonElement>(".strip-replay");
  if (!strip || !stageHost) return;

  const stage = new BidiStage({ isolate: true });
  stage.set(HERO_STRIP_TEXT);
  stageHost.replaceChildren(stage.root);
  strip.dataset.order = stage.current;

  let visible = false;
  let busy = false;
  let timer: number | null = null;

  const setOrder = async (order: Order, animate = true) => {
    strip.dataset.order = order;
    await stage.show(order, animate);
  };

  const clearTimer = () => {
    if (timer != null) {
      window.clearTimeout(timer);
      timer = null;
    }
  };

  const cycle = async () => {
    if (busy || !visible || reducedMotion()) return;
    busy = true;
    try {
      await setOrder("memory", true);
      await sleep(1700);
      if (!visible) return;
      await setOrder("screen", true);
    } finally {
      busy = false;
      if (visible && !reducedMotion()) {
        clearTimer();
        timer = window.setTimeout(() => void cycle(), 3600);
      }
    }
  };

  replayBtn?.addEventListener("click", () => {
    clearTimer();
    const next: Order = stage.current === "screen" ? "memory" : "screen";
    void setOrder(next, true);
  });

  if (reducedMotion()) {
    strip.dataset.order = "screen";
    return;
  }

  watchVisible(strip, (isVis) => {
    visible = isVis;
    clearTimer();
    if (isVis) {
      timer = window.setTimeout(() => void cycle(), 1600);
    }
  });
}

async function runAutotype(editor: EditorController, host: HTMLElement): Promise<void> {
  const bar = $("#autotype");
  const keysEl = $("#autotype-keys");
  const stopBtn = $("#autotype-stop");
  if (!bar || !keysEl || !stopBtn || reducedMotion()) return;

  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    bar.hidden = true;
    cleanup();
  };

  const onUserInput = () => stop();
  const cleanup = () => {
    host.removeEventListener("pointerdown", onUserInput, true);
    host.removeEventListener("keydown", onUserInput, true);
    host.removeEventListener("focusin", onUserInput, true);
    stopBtn.removeEventListener("click", stop);
  };

  host.addEventListener("pointerdown", onUserInput, { capture: true, passive: true });
  host.addEventListener("keydown", onUserInput, { capture: true, passive: true });
  host.addEventListener("focusin", onUserInput, { capture: true, passive: true });
  stopBtn.addEventListener("click", stop);

  // Brief pause so the hero entrance finishes before the subtle typing flourish begins.
  await sleep(1400);
  if (stopped || document.activeElement && host.contains(document.activeElement)) {
    cleanup();
    return;
  }

  bar.hidden = false;
  let current = WELCOME_DOC.trimEnd();

  for (const beat of AUTOTYPE_BEATS) {
    if (stopped) return;
    keysEl.replaceChildren(
      h(
        "span",
        { class: "keycap" },
        h("span", { text: beat.key }),
        h("span", { class: "keycap-label", text: t(beat.labelKey) }),
      ),
    );
    for (const ch of beat.snippet) {
      if (stopped) return;
      current += ch;
      editor.setValue(current, { emit: false, markClean: true });
      await sleep(ch === " " ? 55 : 32);
    }
    await sleep(520);
  }

  if (!stopped) {
    await sleep(700);
    bar.hidden = true;
    cleanup();
  }
}

/** Hero BiDi strip + live hero editor (mounted right after first paint so paint never blocks). */
export function initHero(): void {
  initHeroStrip();

  const host = $("#hero-editor");
  if (!host) return;

  const startMount = () => {
    void mountEditor(host, {
      preset: "cms",
      mode: "wysiwyg",
      value: WELCOME_DOC,
      assets: createMockAssets({ durationMs: 1400 }),
      layout: { height: "100%", minHeight: "100%" },
      onReady(editor) {
        void runAutotype(editor, host);
      },
    });
  };

  if (typeof globalThis.requestIdleCallback === "function") {
    globalThis.requestIdleCallback(startMount, { timeout: 600 });
  } else {
    globalThis.setTimeout(startMount, 50);
  }
}
