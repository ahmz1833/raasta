import type { AssetAdapter, AssetRef } from "@raasta/core";
import { sleep } from "./motion";

/** A fake network: chunks of progress with jitter, then an object URL. Nothing leaves the browser. */
export function createMockAssets(opts: { durationMs?: number } = {}): AssetAdapter {
  const duration = opts.durationMs ?? 1800;
  return {
    accept: "image/*",
    maxSize: 8 * 1024 * 1024,
    async upload(file, ctx): Promise<AssetRef> {
      const steps = 14;
      for (let i = 1; i <= steps; i++) {
        if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
        await sleep((duration / steps) * (0.6 + Math.random() * 0.8));
        ctx.onProgress(i / steps);
      }
      return { url: URL.createObjectURL(file), alt: file.name.replace(/\.[^.]+$/, ""), name: file.name, mime: file.type };
    },
  };
}

/** A small generated poster (brand gradient + baseline mark) used for the simulated upload. */
export async function makeDemoImage(): Promise<File> {
  const c = document.createElement("canvas");
  c.width = 960;
  c.height = 400;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 960, 400);
  grad.addColorStop(0, "#f2a93b");
  grad.addColorStop(0.5, "#f6efe2");
  grad.addColorStop(1, "#13908a");
  g.fillStyle = grad;
  g.fillRect(0, 0, 960, 400);
  g.strokeStyle = "#14181f";
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 18;
  const line = (pts: Array<[number, number]>) => {
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
  };
  line([[300, 290], [660, 290]]);
  line([[300, 200], [440, 200]]);
  line([[410, 166], [446, 200], [410, 234]]);
  line([[660, 200], [520, 200]]);
  line([[550, 166], [514, 200], [550, 234]]);
  line([[480, 120], [480, 290]]);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/png"));
  return new File([blob], "raasta-poster.png", { type: "image/png" });
}

/** Feeds files to a WYSIWYG surface through a synthetic paste, the same path a real paste takes. */
export function pasteFiles(target: Element, files: File[]): boolean {
  try {
    const dt = new DataTransfer();
    for (const f of files) dt.items.add(f);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  } catch {
    return false;
  }
}

export function pasteText(target: Element, text: string): boolean {
  try {
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true });
    target.dispatchEvent(ev);
    return ev.defaultPrevented;
  } catch {
    return false;
  }
}
