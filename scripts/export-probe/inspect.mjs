import { getDocument, GlobalWorkerOptions } from "/pdf.min.mjs";
import { generate } from "/engines.mjs";

GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

async function inspect({ bytes, position }, render) {
  const task = getDocument({ data: bytes.slice() });
  try {
    const pdf = await task.promise;
    const pages = [];
    const links = [];
    const previews = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const { items } = await page.getTextContent();
      pages.push(items.map((item) => item.str + (item.hasEOL ? "\n" : "")).join(""));
      for (const annotation of await page.getAnnotations()) {
        if (annotation.url) links.push(annotation.url);
        if (annotation.dest) {
          const target =
            typeof annotation.dest === "string" ? await pdf.getDestination(annotation.dest) : annotation.dest;
          if (target) links.push((await pdf.getPageIndex(target[0])) + 1);
        }
      }
      if (!render) continue;
      const canvas = document.createElement("canvas");
      const viewport = page.getViewport({ scale: 1.5 });
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      if (n <= 2) previews.push(canvas.toDataURL().split(",")[1]);
    }
    const previewBytes = await pdf.getData();
    return {
      pages,
      links,
      position,
      sameBytes: bytes.length === previewBytes.length && bytes.every((value, i) => value === previewBytes[i]),
      previews,
    };
  } finally {
    await task.destroy();
  }
}

export async function probe(engine, data) {
  const { before, after, timing } = await generate(engine, data);
  const first = await inspect(before, false);
  const { previews, ...result } = await inspect(after, true);
  const [cover, ...tables] = result.pages;
  const allRows = tables.join(" ").match(/R\d{3}/g) ?? [];
  const checks = {
    code: cover.includes(data.code),
    blockPosition:
      first.position?.page === 1 &&
      result.position?.page === 2 &&
      first.position.y > result.position.y &&
      result.position.x === 36 &&
      result.position.y === 36,
    pageBreak: first.pages[0].includes("R001") && !cover.includes("R001") && tables[0]?.includes("R001"),
    rows: allRows.length === 80 && allRows.every((r, i) => Number(r.slice(1)) === i + 1),
    repeatHeaders: tables.length > 1 && tables.every((page) => data.header.every((cell) => page.includes(cell))),
    digits: tables.every((page) => page.includes(data.row[2])),
    externalLink: result.links.includes(data.url),
    internalLink: first.links.includes(1) && result.links.includes(2),
    sameBytes: first.sameBytes && result.sameBytes,
  };
  return { checks, timing, result, initialPosition: first.position, previews, pdf: after.bytes.toBase64() };
}
