import { exportPdf, type ExportSource, type PdfOptions, type PdfArtifact } from "./index.js";
import { savePdf } from "./save.js";
import { fontChoices } from "./fonts.js";
import { sourceStyle } from "./source.js";
import type { getDocument } from "pdfjs-dist";
import { icon, type Icon } from "./icons.js";
import { navigation } from "./navigation.js";
import { workspaceCss } from "./styles.js";

async function loadViewer() {
  const viewer = await import("pdfjs-dist");
  viewer.GlobalWorkerOptions.workerSrc = new URL("../assets/pdf.worker.mjs", import.meta.url).href;
  return viewer;
}

export function mount(root: HTMLElement, source: ExportSource, initial: PdfOptions, signal: AbortSignal) {
  const doc = root.ownerDocument;
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, parent: HTMLElement, text?: string) => {
    const child = doc.createElement(tag);
    if (text) child.textContent = text;
    parent.append(child);
    return child;
  };
  root.replaceChildren();
  const css = el("style", root);
  css.textContent = workspaceCss;
  const head = el("header", root);
  head.className = "rst-dialog-header";
  const mark = el("span", head);
  mark.className = "rst-dialog-symbol";
  mark.append(icon(doc, "file"));
  const title = el("div", head);
  title.className = "rst-export-title";
  el("strong", title, "Export PDF").className = "rst-dialog-title";
  el("small", title, source.filename ?? "document.pdf");
  const status = el("output", head);
  status.className = "rst-dialog-status";
  const reset = el("button", head, "Reset");
  reset.className = "rst-btn rst-export-reset";
  reset.setAttribute("aria-label", "Reset to defaults");
  reset.title = "Reset to defaults";
  reset.prepend(icon(doc, "reset"));
  reset.type = "button";
  reset.onclick = () => {
    options = {};
    controls();
    schedule();
  };
  const save = el("button", head, "Save PDF");
  save.className = "rst-btn rst-btn-primary";
  save.prepend(icon(doc, "save"));
  save.type = "button";
  const main = el("main", root);
  const settings = el("aside", main);
  const stage = el("div", main);
  stage.className = "rst-export-stage";
  const preview = el("article", stage);
  preview.tabIndex = 0;
  preview.setAttribute("aria-label", "PDF pages");
  const nav = navigation(preview, signal);
  let options = structuredClone(initial);
  let artifact: PdfArtifact | undefined;
  let revision = 0;
  let timer: number | undefined;
  let task: ReturnType<typeof getDocument> | undefined;
  let observer: IntersectionObserver | undefined;
  let warnings: HTMLElement;
  const win = doc.defaultView!;
  function state(value: "loading" | "ready" | "error", message: string) {
    root.dataset.state = value;
    status.textContent = message;
    preview.setAttribute("aria-busy", String(value === "loading"));
    save.disabled = value !== "ready";
  }
  function paper(width: number, height: number) {
    const sheet = doc.createElement("div");
    sheet.className = "rst-export-paper";
    sheet.dataset.pending = "";

    sheet.style.aspectRatio = width + " / " + height;
    return sheet;
  }
  function placeholder() {
    const width = options.paper === "a5" ? 672 : options.paper === "us-letter" ? 980 : 953;
    const height = options.paper === "a5" ? 953 : options.paper === "us-letter" ? 1267 : 1347;
    const sheet = options.landscape ? paper(height, width) : paper(width, height);
    sheet.setAttribute("aria-hidden", "true");
    preview.replaceChildren(sheet);
  }
  function fail(message: string, details: string) {
    state("error", message);
    artifact = undefined;
    warnings.textContent = details;
    if (!preview.hasAttribute("data-rendered")) {
      preview.replaceChildren();
      const problem = el("div", preview);
      problem.className = "rst-export-problem";
      el("strong", problem, message);
      el("p", problem, details);
      const retry = el("button", problem, "Retry");
      retry.className = "rst-btn";
      retry.type = "button";
      retry.onclick = schedule;
    }
  }
  function schedule() {
    const token = ++revision;
    artifact = undefined;
    observer?.disconnect();
    win.clearTimeout(timer);
    if (settings.querySelector(":invalid")) {
      state("error", "Check settings");
      if (!preview.hasAttribute("data-rendered")) preview.replaceChildren();
      return;
    }
    if (!preview.hasAttribute("data-rendered")) placeholder();
    state("loading", preview.hasAttribute("data-rendered") ? "Updating preview…" : "Preparing preview…");
    timer = win.setTimeout(() => void render(token), 120);
  }
  async function render(token: number) {
    try {
      const [file, viewer] = await Promise.all([exportPdf(source, structuredClone(options)), loadViewer()]);
      if (token !== revision) return;
      state("loading", "Rendering pages…");
      void task?.destroy();
      const loading = (task = viewer.getDocument({ data: file.bytes.slice() }));
      const pdf = await loading.promise;
      if (token !== revision) return;
      const anchor = Math.min(pdf.numPages, nav.page);
      const page = await pdf.getPage(anchor);
      if (token !== revision) return;
      const viewport = page.getViewport({ scale: 1.6 });
      const width = Math.ceil(viewport.width);
      const height = Math.ceil(viewport.height);
      const pages = doc.createDocumentFragment();
      async function paint(canvas: HTMLCanvasElement) {
        const n = Number(canvas.dataset.page);
        const target = n === anchor ? page : await pdf.getPage(n);
        if (token !== revision) return;
        await target.render({ canvas, viewport }).promise;
        if (token === revision) delete canvas.parentElement!.dataset.pending;
      }
      const current = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting || token !== revision) continue;
            current.unobserve(entry.target);
            const canvas = entry.target as HTMLCanvasElement;
            void paint(canvas).catch((error) => {
              if (token !== revision) return;
              delete canvas.parentElement!.dataset.pending;
              fail("Page preview unavailable", String(error));
            });
          }
        },
        { root: preview, rootMargin: "600px" },
      );
      observer = current;
      for (let i = 1; i <= pdf.numPages; i++) {
        const sheet = paper(width, height);
        const canvas = el("canvas", sheet);
        canvas.width = width;
        canvas.height = height;
        canvas.dataset.page = String(i);
        canvas.setAttribute("aria-label", "Page " + i);
        pages.append(sheet);
        if (i === anchor) {
          await paint(canvas);
          if (token !== revision) return;
        }
      }
      nav.preserve(() => {
        preview.replaceChildren(pages);
        preview.dataset.rendered = "";
      });
      for (const sheet of preview.querySelectorAll("[data-pending] canvas")) current.observe(sheet);
      warnings.textContent = file.warnings.join(" ");
      artifact = file;
      state("ready", pdf.numPages + (pdf.numPages === 1 ? " page" : " pages"));
    } catch (error) {
      if (token === revision) fail("Export failed", String(error));
    }
  }
  save.onclick = () => {
    if (artifact) savePdf(doc, artifact, source.filename);
  };
  let group: HTMLElement = settings;
  const collapsed = new Set<string>();
  function section(name: string, symbol: Icon) {
    const details = el("details", settings);
    details.open = !collapsed.has(name);
    const summary = el("summary", details, name);
    summary.prepend(icon(doc, symbol));
    summary.append(icon(doc, "down"));
    details.ontoggle = () => {
      if (!details.isConnected) return;
      if (details.open) collapsed.delete(name);
      else collapsed.add(name);
    };
    group = el("div", details);
  }
  function segments<T extends Icon>(name: string, value: T, choices: readonly T[], change: (value: T) => void) {
    const row = el("div", group);
    row.className = "rst-mode-switch";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", name);
    for (const key of choices) {
      const label = key[0]!.toUpperCase() + key.slice(1);
      const button = el("button", row, label);
      button.type = "button";
      button.className = "rst-mode-btn";
      button.title = label;
      button.dataset.choice = key;
      button.prepend(icon(doc, key));
      button.setAttribute("aria-pressed", String(key === value));
      button.onclick = () => {
        change(key);
        controls();
        settings.querySelector<HTMLButtonElement>(`[data-choice="${key}"]`)?.focus({ preventScroll: true });
        schedule();
      };
    }
  }
  function control(name: string) {
    return el("label", group, name);
  }
  function select(name: string, value: string, values: readonly string[], change: (value: string) => void) {
    const wrapper = el("span", control(name));
    wrapper.className = "rst-export-select";
    const input = el("select", wrapper);
    input.className = "rst-input";
    wrapper.append(icon(doc, "down"));
    for (const v of values) {
      const label =
        v === "us-letter" ? "US Letter" : v === "IRANSansWeb" ? "IRANSans" : v[0]!.toUpperCase() + v.slice(1);
      el("option", input, label).value = v;
    }
    if (values.includes(value)) input.value = value;
    input.onchange = () => {
      change(input.value);
      schedule();
    };
  }
  function field<T extends number | string | boolean>(
    name: string,
    value: T,
    change: (v: T) => void,
    min = 0,
    max = 100,
    step?: number,
  ) {
    const label = control(name);
    const input = el("input", label);
    let hex: HTMLElement | undefined;
    if (typeof value === "boolean") {
      input.type = "checkbox";
      input.checked = value;
    } else if (typeof value === "number") {
      input.type = "number";
      input.required = true;
      input.min = String(min);
      input.max = String(max);
      input.className = "rst-input";
      input.step = "any";
      input.value = String(value);
      syncStep();
    } else {
      input.type = "color";
      input.value = String(value).slice(0, 7);
      const picker = el("span", label);
      picker.className = "rst-input rst-export-color";
      picker.append(input);
      input.setAttribute("aria-label", name);
      hex = el("span", picker, input.value);
      hex.setAttribute("aria-hidden", "true");
    }
    function syncStep() {
      if (step === undefined) return;
      input.step = String(step);
      if (input.validity.stepMismatch) {
        const decimals = input.value.split(".")[1]?.length ?? 0;
        input.step = "1e-" + decimals;
      }
    }
    input.oninput = () => {
      syncStep();
      if (!input.validity.valid || input.value === "") {
        schedule();
        return;
      }
      if (hex) hex.textContent = input.value;
      change(
        (input.type === "checkbox" ? input.checked : input.type === "number" ? input.valueAsNumber : input.value) as T,
      );
      schedule();
    };
  }
  function controls() {
    const top = settings.scrollTop;
    const active = settings.contains(doc.activeElement)
      ? doc.activeElement?.closest("label")?.firstChild?.textContent
      : null;
    settings.replaceChildren();
    const s = sourceStyle(source, options);
    section("Appearance", "appearance");
    segments("Theme", s.mode, ["light", "dark"] as const, (v) => (options.mode = v));
    group = el("div", group);
    group.className = "rst-export-colors";
    field("Text", s.ink, (v) => (options.ink = v));
    field("Headings", s.heading, (v) => (options.heading = v));
    field("Paper", s.background, (v) => (options.background = v));
    section("Typography", "type");
    const choices = fontChoices(source);
    for (const [key, label] of [
      ["font", "Persian"],
      ["latinFont", "Latin"],
      ["codeFont", "Code"],
    ] as const)
      select(label, s[key], choices[key], (v) => (options[key] = v));
    field("Size (pt)", s.size, (v) => (options.size = v), 6, 48);
    field(
      "Line spacing",
      s.lineSpacing,
      (v) => {
        options.lineSpacing = v;
        follow.disabled = false;
      },
      0.7,
      1.5,
      0.1,
    );
    const follow = el("button", group, "Use editor spacing");
    follow.className = "rst-btn";
    follow.prepend(icon(doc, "reset"));
    follow.type = "button";
    follow.disabled = options.lineSpacing === undefined;
    follow.onclick = () => {
      delete options.lineSpacing;
      controls();
      schedule();
    };
    select(
      "Justify paragraphs",
      options.justifyParagraphs === "follow" ? "Follow editor" : options.justifyParagraphs === false ? "Off" : "On",
      ["On", "Off", "Follow editor"],
      (value) => {
        options.justifyParagraphs = value === "Follow editor" ? "follow" : value === "On";
      },
    );
    section("Page setup", "page");
    segments(
      "Orientation",
      options.landscape ? "landscape" : "portrait",
      ["portrait", "landscape"] as const,
      (v) => (options.landscape = v === "landscape"),
    );
    select(
      "Paper",
      options.paper ?? "a4",
      ["a4", "a5", "us-letter"],
      (v) => (options.paper = v as PdfOptions["paper"]),
    );
    field("Margins (pt)", options.margin ?? 48, (v) => (options.margin = v), 24, 100);
    field("New page for chapters", options.breakBeforeHeadings ?? false, (v) => (options.breakBeforeHeadings = v));
    for (const key of ["frame", "grid"] as const) {
      section(key === "frame" ? "Page border" : "Tables", key === "frame" ? "border" : "table");
      select("Style", s[key].kind, ["none", "solid", "dashed", "dotted"], (v) => {
        options[key] = { ...options[key], kind: v as typeof s.grid.kind };
        border.disabled = v === "none";
      });
      const border = el("fieldset", group);
      border.disabled = s[key].kind === "none";
      const parent = group;
      group = border;
      field("Width (pt)", s[key].width, (v) => (options[key] = { ...options[key], width: v }), 0.1, 6, 0.1);
      if (key === "frame")
        field("Edge margin (pt)", s.frame.margin, (margin) => (options.frame = { ...options.frame, margin }));
      field("Color", s[key].color, (v) => (options[key] = { ...options[key], color: v }));
      group = parent;
    }
    field("Striped rows", s.stripes, (v) => (options.stripes = v));
    field("Table header", s.tint, (v) => (options.tint = v));
    section("Page numbers", "numbers");
    field("Show page numbers", s.pageNumbers.enabled, (enabled) => {
      options.pageNumbers = { ...options.pageNumbers, enabled };
      numbering.disabled = !enabled;
    });
    const numbering = el("fieldset", group);
    numbering.disabled = !s.pageNumbers.enabled;
    group = numbering;
    select(
      "Format",
      s.pageNumbers.format,
      ["plain", "fraction", "full"],
      (v) => (options.pageNumbers = { ...options.pageNumbers, format: v as typeof s.pageNumbers.format }),
    );
    select(
      "Language",
      s.pageNumbers.language,
      ["auto", "english", "persian", "roman"],
      (v) => (options.pageNumbers = { ...options.pageNumbers, language: v as typeof s.pageNumbers.language }),
    );
    select(
      "Position",
      s.pageNumbers.align,
      ["left", "center", "right", "outside"],
      (v) => (options.pageNumbers = { ...options.pageNumbers, align: v as typeof s.pageNumbers.align }),
    );
    field(
      "Hide first number",
      s.pageNumbers.hideFirst,
      (v) => (options.pageNumbers = { ...options.pageNumbers, hideFirst: v }),
    );
    group = settings;
    warnings = el("p", settings);
    if (active) {
      const label = Array.from(settings.querySelectorAll("label")).find(
        (label) => label.firstChild?.textContent === active,
      );
      label?.control?.focus({ preventScroll: true });
    }
    settings.scrollTop = top;
  }
  signal.addEventListener("abort", () => {
    revision++;
    observer?.disconnect();
    win.clearTimeout(timer);
    void task?.destroy();
  });
  const refresh = () => {
    controls();
    schedule();
  };
  const rootStyle = source.editor.root.style;
  let spacing = rootStyle.getPropertyValue("--rst-line-spacing");
  const changes = new MutationObserver(() => {
    const next = rootStyle.getPropertyValue("--rst-line-spacing");
    if (spacing === next) return;
    spacing = next;
    if (options.lineSpacing === undefined) refresh();
  });
  changes.observe(source.editor.root, { attributes: true, attributeFilter: ["style"] });
  signal.addEventListener("abort", () => changes.disconnect(), { once: true });
  const offMode = source.editor.on?.("modeChange", refresh);
  if (offMode) signal.addEventListener("abort", offMode, { once: true });
  const unsubscribe = source.editor.on?.("change", schedule);
  if (unsubscribe) signal.addEventListener("abort", unsubscribe, { once: true });
  controls();
  schedule();
}
