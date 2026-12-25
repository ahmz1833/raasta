import type { LocalHandle } from "../storage/files";

declare global {
  const __NOTES_PWA__: boolean | undefined;
}

const MARKDOWN_FILE = /\.(md|markdown)$/i;
const ACCESS_DENIED_ERROR = "Folder or file access denied.";
const UNSUPPORTED_PICKER_ERROR = "Direct folder access requires a supported desktop browser and HTTPS or localhost.";

export function isPwaEnabled(): boolean {
  return typeof __NOTES_PWA__ === "boolean" ? __NOTES_PWA__ : true;
}

export function isSecureContext(): boolean {
  if (typeof window === "undefined") return true;
  return window.isSecureContext !== false;
}

export function canPickFolder(): boolean {
  return typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";
}

export function canPickMarkdownFile(): boolean {
  return typeof window !== "undefined" && typeof window.showOpenFilePicker === "function";
}

export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  if (!canPickFolder()) throw new Error(UNSUPPORTED_PICKER_ERROR);
  return window.showDirectoryPicker({ mode: "readwrite" });
}

export async function pickMarkdownFile(): Promise<FileSystemFileHandle> {
  if (!canPickMarkdownFile()) throw new Error(UNSUPPORTED_PICKER_ERROR);
  const [file] = await window.showOpenFilePicker({
    types: [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown"] } }],
    excludeAcceptAllOption: true,
  });
  if (!file || !MARKDOWN_FILE.test(file.name)) throw new Error("Invalid file");
  return file;
}

export async function ensureHandlePermission(
  handle: LocalHandle,
  mode: FileSystemPermissionMode = "readwrite",
): Promise<boolean> {
  const options = { mode } as const;
  if (typeof handle.queryPermission === "function") {
    if ((await handle.queryPermission(options)) === "granted") return true;
  }
  if (typeof handle.requestPermission === "function") {
    return (await handle.requestPermission(options)) === "granted";
  }
  return false;
}

export async function assertHandlePermission(
  handle: LocalHandle,
  mode: FileSystemPermissionMode = "readwrite",
): Promise<void> {
  if (!(await ensureHandlePermission(handle, mode))) {
    throw new Error(ACCESS_DENIED_ERROR);
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
    if (!storage || typeof storage.persist !== "function") return false;
    if (typeof storage.persisted === "function" && (await storage.persisted())) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}

export type RegisterSWFunction = (options?: {
  onNeedRefresh?: () => void;
  onRegisterError?: (error: unknown) => void;
}) => (reloadPage?: boolean) => Promise<void>;

export type ServiceWorkerOptions = {
  onUpdateAvailable: (applyUpdate: () => Promise<void>) => void;
  onError?: (error: unknown) => void;
  enabled?: boolean;
  loadRegisterSW?: () => Promise<{ registerSW: RegisterSWFunction }>;
};

export function registerServiceWorker({
  onUpdateAvailable,
  onError,
  enabled = isPwaEnabled(),
  loadRegisterSW = () => import("virtual:pwa-register"),
}: ServiceWorkerOptions): () => void {
  if (!enabled || !isSecureContext() || typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return () => {};
  }

  let disposed = false;
  void loadRegisterSW()
    .then(({ registerSW }) => {
      if (disposed) return;
      const updateSW = registerSW({
        onNeedRefresh() {
          if (!disposed) onUpdateAvailable(() => updateSW(true));
        },
        onRegisterError(error) {
          if (!disposed) onError?.(error);
        },
      });
    })
    .catch((error) => {
      if (!disposed) onError?.(error);
    });

  return () => {
    disposed = true;
  };
}

export function openExternalLink(href: string) {
  if (!/^(?:https?:\/\/|mailto:|tel:)/i.test(href)) return false;
  window.open(href, "_blank", "noopener,noreferrer");
  return true;
}
