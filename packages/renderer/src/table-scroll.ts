import type { ComponentMountHandle } from "@raasta/core";

// Overlay scrollbars can stay invisible even on hover. Keep native panning and expose a
// draggable range only when the browser reserves no space for a horizontal track.
export function mountTableScroll(table: HTMLTableElement, label: string): ComponentMountHandle | undefined {
  const doc = table.ownerDocument;
  const Observer = doc.defaultView?.ResizeObserver;
  if (!Observer) return;

  const frame = doc.createElement("div");
  frame.className = "rst-table-frame";
  const bar = doc.createElement("input");
  bar.type = "range";
  bar.className = "rst-table-scroll";
  bar.hidden = true;
  bar.dir = table.dir;
  bar.setAttribute("aria-label", label);
  table.replaceWith(frame);
  frame.append(table, bar);

  const sign = table.dir === "rtl" ? -1 : 1;
  const sync = () => {
    bar.valueAsNumber = sign * table.scrollLeft;
  };
  const scroll = () => {
    table.scrollLeft = sign * bar.valueAsNumber;
  };
  const observer = new Observer(() => {
    const width = table.clientWidth;
    const total = table.scrollWidth;
    bar.hidden = !width || total <= width + 1 || table.offsetHeight - table.clientHeight > 2;
    if (bar.hidden) return;
    bar.max = String(total - width);
    bar.style.setProperty("--_rst-thumb", (width / total) * 100 + "%");
    sync();
  });
  observer.observe(table);
  // Fonts and images can resize the rows without changing the table's outer width.
  for (const section of table.children) observer.observe(section);
  table.addEventListener("scroll", sync, { passive: true });
  bar.addEventListener("input", scroll);
  return {
    destroy() {
      observer.disconnect();
      table.removeEventListener("scroll", sync);
      bar.removeEventListener("input", scroll);
    },
  };
}
