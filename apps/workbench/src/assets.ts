import type { AssetAdapter, AssetRef, PickerOptions, UploadContext } from "@raasta/core";

export interface MockAssetSettings {
  /** Total simulated upload time in ms. */
  latency: number;
  /** Number of progress callbacks over the latency window. */
  progressSteps: number;
  fail: boolean;
  /** Bytes; 0 = unlimited. */
  maxSize: number;
}

export interface MockAssets {
  settings: MockAssetSettings;
  adapter: AssetAdapter;
  /** `mock://` URL → displayable URL. */
  previews: Map<string, string>;
  uploads: Array<{ name: string; size: number; url?: string; error?: string }>;
}

const SAMPLE_COLORS = [
  ["#0ea5e9", "#6366f1"],
  ["#f97316", "#e11d48"],
  ["#22c55e", "#0d9488"],
  ["#a855f7", "#ec4899"],
  ["#eab308", "#84cc16"],
  ["#64748b", "#0f172a"],
] as const;

const SAMPLE_LABELS = ["کوه", "دریا", "جنگل", "شهر", "کویر", "شب"];

function sampleSvg(i: number): string {
  const [a, b] = SAMPLE_COLORS[i % SAMPLE_COLORS.length]!;
  const label = SAMPLE_LABELS[i % SAMPLE_LABELS.length]!;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="320" height="200" fill="url(#g)"/><circle cx="250" cy="55" r="26" fill="#fff" opacity=".7"/><path d="M0 200 L90 90 L160 160 L220 110 L320 200Z" fill="#000" opacity=".25"/><text x="24" y="44" font-family="Vazirmatn, sans-serif" font-size="26" fill="#fff">${label} ${i + 1}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const SAMPLE_IMAGES: AssetRef[] = SAMPLE_LABELS.map((label, i) => ({
  url: `mock://samples/sample-${i + 1}.svg`,
  alt: label,
  name: `sample-${i + 1}.svg`,
  mime: "image/svg+xml",
  width: 320,
  height: 200,
}));

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

let uploadSeq = 0;

export function createMockAssets(initial: Partial<MockAssetSettings> = {}): MockAssets {
  const settings: MockAssetSettings = { latency: 900, progressSteps: 6, fail: false, maxSize: 5 * 1024 * 1024, ...initial };
  const previews = new Map<string, string>();
  SAMPLE_IMAGES.forEach((ref, i) => previews.set(ref.url, sampleSvg(i)));
  const uploads: MockAssets["uploads"] = [];

  const adapter: AssetAdapter = {
    accept: "image/*",
    get maxSize() {
      return settings.maxSize > 0 ? settings.maxSize : undefined;
    },
    async upload(file: File, ctx: UploadContext): Promise<AssetRef> {
      const record: MockAssets["uploads"][number] = { name: file.name, size: file.size };
      uploads.push(record);
      const steps = Math.max(1, settings.progressSteps);
      for (let i = 1; i <= steps; i++) {
        await wait(settings.latency / steps, ctx.signal);
        // Fail midway so the placeholder has visibly started before it is removed.
        if (settings.fail && i >= Math.ceil(steps / 2)) {
          record.error = "Mock upload failed (forced)";
          throw new Error(record.error);
        }
        ctx.onProgress(i / steps);
      }
      const id = `${Date.now().toString(36)}-${++uploadSeq}`;
      const safeName = file.name.replace(/[^\w.\-]+/g, "_") || "file";
      const url = `mock://uploads/${id}/${safeName}`;
      previews.set(url, URL.createObjectURL(file));
      record.url = url;
      return { url, alt: file.name.replace(/\.[^.]+$/, ""), name: file.name, mime: file.type };
    },
    openPicker(opts: PickerOptions) {
      return openPickerModal(opts, previews);
    },
    resolvePreviewUrl(url: string): string {
      return previews.get(url) ?? url;
    },
  };

  return { settings, adapter, previews, uploads };
}

/** Minimal modal; resolves with selected refs or null when cancelled. */
function openPickerModal(opts: PickerOptions, previews: Map<string, string>): Promise<AssetRef[] | null> {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "wb-picker";
    dialog.setAttribute("data-wb", "picker");
    const title = document.createElement("h2");
    title.className = "wb-subtitle";
    title.textContent = opts.multiple ? "Pick images (mock)" : "Pick an image (mock)";
    const grid = document.createElement("div");
    grid.className = "wb-picker-grid";
    const selected = new Set<AssetRef>();
    for (const ref of SAMPLE_IMAGES) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "wb-picker-item";
      btn.setAttribute("data-wb-asset", ref.url);
      btn.setAttribute("aria-pressed", "false");
      const img = document.createElement("img");
      img.src = previews.get(ref.url) ?? "";
      img.alt = ref.alt ?? "";
      const cap = document.createElement("span");
      cap.textContent = ref.alt ?? ref.url;
      btn.append(img, cap);
      btn.addEventListener("click", () => {
        if (!opts.multiple) {
          selected.clear();
          grid.querySelectorAll("[aria-pressed=true]").forEach((b) => b.setAttribute("aria-pressed", "false"));
        }
        if (selected.has(ref)) selected.delete(ref);
        else selected.add(ref);
        btn.setAttribute("aria-pressed", String(selected.has(ref)));
      });
      btn.addEventListener("dblclick", () => {
        selected.clear();
        selected.add(ref);
        finish(true);
      });
      grid.append(btn);
    }
    const actions = document.createElement("div");
    actions.className = "wb-row wb-row--end";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "wb-btn";
    cancel.textContent = "Cancel";
    cancel.setAttribute("data-wb", "picker-cancel");
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "wb-btn wb-btn--primary";
    ok.textContent = "Insert";
    ok.setAttribute("data-wb", "picker-ok");
    actions.append(cancel, ok);
    dialog.append(title, grid, actions);

    let done = false;
    const finish = (accept: boolean) => {
      if (done) return;
      done = true;
      dialog.close();
      dialog.remove();
      resolve(accept && selected.size ? [...selected] : null);
    };
    cancel.addEventListener("click", () => finish(false));
    ok.addEventListener("click", () => finish(true));
    dialog.addEventListener("close", () => finish(false));
    document.body.append(dialog);
    dialog.showModal();
  });
}
