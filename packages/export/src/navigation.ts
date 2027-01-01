import { icon, type Icon } from "./icons.js";

export function navigation(preview: HTMLElement, signal: AbortSignal) {
  const doc = preview.ownerDocument;
  const bar = doc.createElement("nav");
  bar.setAttribute("aria-label", "PDF navigation");
  bar.className = "rst-statusbar";
  bar.hidden = true;
  preview.after(bar);
  let zoom = 100;
  let page = 1;
  function tool(name: Icon, label: string, action: () => void) {
    const button = doc.createElement("button");
    button.className = "rst-toolbar-btn";
    button.title = label;
    button.setAttribute("aria-label", label);
    button.type = "button";
    button.append(icon(doc, name));
    button.onclick = action;
    bar.append(button);
    return button;
  }
  function readout() {
    const span = doc.createElement("span");
    bar.append(span);
    return span;
  }
  const prev = tool("up", "Previous page", () => go(page - 1));
  const count = readout();
  const next = tool("down", "Next page", () => go(page + 1));
  bar.appendChild(doc.createElement("i")).className = "rst-toolbar-sep";
  const minus = tool("minus", "Zoom out", () => scale(zoom - 10));
  const percent = readout();
  const plus = tool("plus", "Zoom in", () => scale(zoom + 10));
  bar.appendChild(doc.createElement("i")).className = "rst-toolbar-sep";
  tool("fit", "Fit width", () => scale(100));

  function stride() {
    const sheet = preview.firstElementChild;
    if (!sheet) return 1;
    const gap = parseFloat(doc.defaultView!.getComputedStyle(sheet).marginBottom);
    return Math.max(1, sheet.getBoundingClientRect().height + gap);
  }
  function go(n: number) {
    preview.scrollTop = (n - 1) * stride();
    update();
  }
  function update() {
    if (!preview.hasAttribute("data-rendered")) return;
    bar.hidden = false;
    const total = preview.childElementCount;
    page = Math.min(
      total,
      Math.floor((preview.scrollTop + Math.min(preview.clientHeight / 2, stride() / 2)) / stride()) + 1,
    );
    count.textContent = page + " / " + total;
    percent.textContent = zoom + "%";
    prev.disabled = page === 1;
    next.disabled = page === total;
    minus.disabled = zoom <= 50;
    plus.disabled = zoom >= 200;
  }
  function preserve(action: () => void) {
    const position = preview.scrollTop / stride();
    const left = preview.scrollLeft;
    action();
    preview.scrollTop = position * stride();
    preview.scrollLeft = left;
    update();
  }
  function scale(value: number) {
    const center = (preview.scrollLeft + preview.clientWidth / 2) / preview.scrollWidth;
    preserve(() => {
      zoom = value;
      preview.style.setProperty("--rst-export-width", zoom + "%");
    });
    preview.scrollLeft = center * preview.scrollWidth - preview.clientWidth / 2;
  }
  preview.addEventListener("scroll", update, { signal });
  const resize = new ResizeObserver(update);
  resize.observe(preview);
  signal.addEventListener("abort", () => resize.disconnect(), { once: true });
  return {
    preserve,
    get page() {
      return page;
    },
  };
}
