import { exportPdf, type ExportSource, type PdfOptions, type PdfArtifact } from "./index.js";
import { fontChoices } from "./fonts.js";
import { sourceStyle } from "./source.js";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";

GlobalWorkerOptions.workerSrc = new URL("../assets/pdf.worker.mjs", import.meta.url).href;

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
  css.textContent = `
    .rst-export{height:100%;min-height:360px;background:#fff;color:#202628;font:14px/1.45 system-ui;display:grid;grid-template-rows:auto minmax(0,1fr);direction:ltr;color-scheme:light;container-type:inline-size}
    .rst-export header{display:flex;align-items:center;gap:16px;padding:12px 56px 12px 20px;border-bottom:1px solid #dae2e3}
    .rst-export header strong{font-size:17px}.rst-export output{font-size:13px;color:#536567;flex:1}
    .rst-export button{background:#086960;color:white;border:0;border-radius:7px;padding:9px 14px;cursor:pointer;font:inherit}
    .rst-export button:disabled{opacity:.55;cursor:wait}
    .rst-export main{display:grid;grid-template-columns:290px 1fr;min-height:0}
    .rst-export aside{overflow:auto;padding:4px 18px 18px}
    .rst-export h3{font-size:12px;letter-spacing:.07em;text-transform:uppercase;margin:18px 0 10px;color:#526063}
    .rst-export label{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:7px 0;font-size:13px}
    .rst-export :is(select,input){font:inherit;accent-color:#086960}
    .rst-export :is(select,input:not([type=checkbox])){width:140px;border:1px solid #d1d9da;padding:5px;border-radius:5px;box-sizing:border-box;background:white;color:inherit}
    .rst-export article{background:#e7ebec;overflow:auto;padding:20px}
    .rst-export canvas{display:block;max-width:100%;height:auto;margin:0 auto 20px;box-shadow:0 2px 8px #24333825}
    .rst-export p{font-size:12px;color:#874200}
    @container(max-width:620px){.rst-export main{grid-template-columns:1fr;grid-template-rows:42% 58%}.rst-export header{gap:6px;padding-left:10px}.rst-export header strong{display:none}}
  `;
  const head = el("header", root);
  el("strong", head, "Export PDF");
  const status = el("output", head);
  const save = el("button", head, "Save PDF");
  save.type = "button";
  const main = el("main", root);
  const settings = el("aside", main);
  const preview = el("article", main);
  preview.setAttribute("aria-label", "PDF pages");
  let options = structuredClone(initial);
  let artifact: PdfArtifact | undefined;
  let revision = 0;
  let timer: number | undefined;
  let task: ReturnType<typeof getDocument> | undefined;
  let observer: IntersectionObserver | undefined;
  let warnings: HTMLElement;
  const win = doc.defaultView!;
  function schedule() {
    const token = ++revision;
    save.disabled = true;
    artifact = undefined;
    observer?.disconnect();
    if (settings.querySelector(":invalid")) {
      win.clearTimeout(timer);
      status.textContent = "Check settings";
      return;
    }
    status.textContent = "Updating…";
    win.clearTimeout(timer);
    timer = win.setTimeout(() => void render(token), 120);
  }
  async function render(token: number) {
    try {
      const file = await exportPdf(source, structuredClone(options));
      if (token !== revision) return;
      void task?.destroy();
      const loading = (task = getDocument({ data: file.bytes.slice() }));
      const pdf = await loading.promise;
      if (token !== revision) return;
      const pages = doc.createDocumentFragment();
      const current = (observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            current.unobserve(entry.target);
            const canvas = entry.target as HTMLCanvasElement;
            void pdf
              .getPage(Number(canvas.dataset.page))
              .then((page) => {
                if (token === revision)
                  return page.render({ canvas, viewport: page.getViewport({ scale: 1.6 }) }).promise;
              })
              .catch(() => {
                if (token !== revision) return;
                status.textContent = "Page preview unavailable";
                save.disabled = true;
                artifact = undefined;
              });
          }
        },
        { root: preview, rootMargin: "600px" },
      ));

      const first = await pdf.getPage(1);
      if (token !== revision) return;
      const viewport = first.getViewport({ scale: 1.6 });
      for (let i = 1; i <= pdf.numPages; i++) {
        const canvas = doc.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.dataset.page = String(i);
        canvas.setAttribute("aria-label", "Page " + i);
        pages.append(canvas);
        if (i === 1) {
          await first.render({ canvas, viewport }).promise;
          if (token !== revision) return;
        } else current.observe(canvas);
      }
      preview.replaceChildren(pages);
      warnings.textContent = file.warnings.join(" ");
      status.textContent = pdf.numPages + (pdf.numPages === 1 ? " page" : " pages");
      artifact = file;
      save.disabled = false;
    } catch (error) {
      if (token === revision) {
        status.textContent = "Export failed";
        warnings.textContent = String(error);
      }
    }
  }
  save.onclick = () => {
    if (!artifact) return;
    const url = URL.createObjectURL(new Blob([artifact.bytes], { type: "application/pdf" }));
    const a = doc.createElement("a");
    a.download = source.filename ?? "document.pdf";
    a.href = url;
    a.click();
    win.setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  function control(name: string) {
    const label = el("label", settings, name);
    return label;
  }
  function select(name: string, value: string, values: readonly string[], change: (value: string) => void) {
    const input = el("select", control(name));
    for (const v of values)
      el("option", input, v === "follow" ? "Follow preview" : v[0]!.toUpperCase() + v.slice(1)).value = v;
    input.value = value;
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
  ) {
    const input = el("input", control(name));
    if (typeof value === "boolean") {
      input.type = "checkbox";
      input.checked = value;
    } else if (typeof value === "number") {
      input.type = "number";
      input.required = true;
      input.min = String(min);
      input.max = String(max);
      input.step = "any";
      input.value = String(value);
    } else {
      input.type = "color";
      input.value = String(value).slice(0, 7);
    }
    input.oninput = () => {
      if (!input.validity.valid || input.value === "") {
        schedule();
        return;
      }
      change(
        (input.type === "checkbox" ? input.checked : input.type === "number" ? input.valueAsNumber : input.value) as T,
      );
      schedule();
    };
  }
  function controls() {
    settings.replaceChildren();
    const s = sourceStyle(source, options);
    el("h3", settings, "Appearance");
    select("Theme", options.mode ?? "follow", ["follow", "light", "dark"], (v) => {
      options.mode = v as PdfOptions["mode"];
      controls();
    });
    for (const [key, label] of [
      ["font", "Persian"],
      ["latinFont", "Latin"],
      ["codeFont", "Code"],
    ] as const)
      select(label, s[key], fontChoices[key], (v) => (options[key] = v));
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
    );
    const follow = el("button", settings, "Use editor spacing");
    follow.type = "button";
    follow.disabled = options.lineSpacing === undefined;
    follow.onclick = () => {
      delete options.lineSpacing;
      controls();
      schedule();
    };
    field("Text", s.ink, (v) => (options.ink = v));
    field("Paper color", s.background, (v) => (options.background = v));
    field("Headings", s.heading, (v) => (options.heading = v));
    el("h3", settings, "Page");
    select(
      "Paper",
      options.paper ?? "a4",
      ["a4", "a5", "us-letter"],
      (v) => (options.paper = v as PdfOptions["paper"]),
    );
    field("Landscape", options.landscape ?? false, (v) => (options.landscape = v));
    field("Margins (pt)", options.margin ?? 48, (v) => (options.margin = v), 24, 100);
    field("New page for chapters", options.breakBeforeHeadings ?? false, (v) => (options.breakBeforeHeadings = v));
    for (const key of ["frame", "grid"] as const) {
      el("h3", settings, key === "frame" ? "Page border" : "Table borders");
      select(
        "Style",
        s[key].kind,
        ["none", "solid", "dashed", "dotted"],
        (v) => (options[key] = { ...options[key], kind: v as typeof s.grid.kind }),
      );
      field("Width (pt)", s[key].width, (v) => (options[key] = { ...options[key], width: v }), 0.1, 6);
      field("Color", s[key].color, (v) => (options[key] = { ...options[key], color: v }));
    }
    field("Striped rows", s.stripes, (v) => (options.stripes = v));
    field("Table header", s.tint, (v) => (options.tint = v));
    el("h3", settings, "Page numbers");
    select(
      "Format",
      s.pageNumbers.format,
      ["none", "plain", "fraction", "full", "roman", "persian"],
      (v) => (options.pageNumbers = { ...options.pageNumbers, format: v as typeof s.pageNumbers.format }),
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
    const reset = el("button", settings, "Reset to preview");
    reset.type = "button";
    reset.onclick = () => {
      options = {};
      controls();
      schedule();
    };
    warnings = el("p", settings);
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
