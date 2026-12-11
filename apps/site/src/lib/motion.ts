const reduceQuery = matchMedia("(prefers-reduced-motion: reduce)");

export const reducedMotion = (): boolean => reduceQuery.matches;

type Kind = "theme" | "locale" | "preset" | "tab";

/**
 * Runs a DOM update inside a View Transition when the browser supports it and motion is allowed.
 * `kind` lands on `<html data-vt>` so CSS can choreograph each transition differently.
 */
export function transition(kind: Kind, update: () => void, opts: { direction?: "forward" | "back" } = {}): Promise<void> {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void>; ready: Promise<void> } };
  if (!doc.startViewTransition || reducedMotion() || document.visibilityState !== "visible") {
    update();
    return Promise.resolve();
  }
  const html = document.documentElement;
  html.dataset.vt = kind;
  if (opts.direction) html.dataset.vtDir = opts.direction;
  try {
    const vt = doc.startViewTransition(update);
    return vt.finished.catch(() => undefined).finally(() => {
      delete html.dataset.vt;
      delete html.dataset.vtDir;
    });
  } catch {
    delete html.dataset.vt;
    update();
    return Promise.resolve();
  }
}

/** Scroll-driven reveals in CSS where supported; IntersectionObserver adds `.is-in` elsewhere. */
export function initReveals(root: ParentNode = document): void {
  const html = document.documentElement;
  if (reducedMotion()) return;
  if (CSS.supports("animation-timeline: view()")) {
    html.classList.add("sda");
    return;
  }
  html.classList.add("io-reveal");
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
  );
  for (const el of root.querySelectorAll(".reveal")) io.observe(el);
}

/** Calls `fn` once when `el` comes near the viewport (lazy editor mounting). */
export function whenNear(el: Element, fn: () => void, rootMargin = "600px 0px"): void {
  if (!("IntersectionObserver" in window)) return void fn();
  const io = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      io.disconnect();
      fn();
    },
    { rootMargin },
  );
  io.observe(el);
}

/** Tracks visibility to pause loops offscreen. */
export function watchVisible(el: Element, fn: (visible: boolean) => void, threshold = 0.25): () => void {
  const io = new IntersectionObserver((entries) => fn(entries.some((e) => e.isIntersecting)), { threshold });
  io.observe(el);
  return () => io.disconnect();
}

export const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
