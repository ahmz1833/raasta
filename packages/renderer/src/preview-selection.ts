export type SourceSelect = (line: number, intent: "select" | "open") => void;

export function observeSelection(content: HTMLElement, source: () => string | null, cb: SourceSelect): () => void {
  const doc = content.ownerDocument;
  function reveal(event?: MouseEvent) {
    const selection = doc.getSelection();
    const range = selection?.rangeCount && !selection.isCollapsed ? selection.getRangeAt(0) : null;
    const selected = range && content.contains(range.commonAncestorContainer) ? range : null;
    const node = selected?.startContainer ?? (event?.target as Node | undefined);
    if (!node) return;
    const el = node.nodeType === 1 ? (node as Element) : node.parentElement;
    if (!el || el.closest("input, textarea, button, [contenteditable=true]")) return;
    const block = el.closest<HTMLElement>("[data-source-line]");
    if (!block || !content.contains(block)) return;
    const start = Number(block.dataset.sourceLine);
    const end = Number(block.dataset.sourceEndLine ?? start);
    if (!Number.isSafeInteger(start) || start < 1 || !Number.isSafeInteger(end) || end < start) return;

    let line = start;
    if (selected && end > start) {
      // Count logical breaks, independent of word wrapping and the visual order of BiDi runs.
      const prefix = doc.createRange();
      prefix.selectNodeContents(block);
      prefix.setEnd(selected.startContainer, selected.startOffset);
      line += prefix.toString().split(/\r\n?|\n/).length - 1;
      if (block.localName === "pre") {
        const opening = source()?.split(/\r\n?|\n/, start)[start - 1] ?? "";
        if (/(?:`{3,}|~{3,})/.test(opening)) line++;
      }
    }
    cb(Math.min(line, end), event ? "open" : "select");
  }
  const onSelection = () => reveal();
  doc.addEventListener("selectionchange", onSelection);
  content.addEventListener("dblclick", reveal);
  return () => {
    doc.removeEventListener("selectionchange", onSelection);
    content.removeEventListener("dblclick", reveal);
  };
}
