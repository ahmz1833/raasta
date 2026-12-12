import { locale, onLocaleChange, setLocale } from "../i18n";
import { $, $$ } from "../lib/dom";
import { transition } from "../lib/motion";
import { setTheme, theme } from "../lib/theme";

const FA_DIGITS = "\u06f0\u06f1\u06f2\u06f3\u06f4\u06f5\u06f6\u06f7\u06f8\u06f9";
const toFaDigits = (s: string) => s.replace(/\d/g, (d) => FA_DIGITS[Number(d)]!);

function syncLocalizedNumbers(): void {
  const isFa = locale() === "fa";
  for (const el of $$<HTMLElement>("[data-num]")) {
    const raw = el.dataset.num ?? "";
    el.textContent = isFa ? toFaDigits(raw) : raw;
  }
}

/** Sticky header elevation, mobile drawer, theme/locale switches, button sheen, scroll-spy. */
export function initHeader(): void {
  const header = $(".site-header");
  const nav = $("#site-nav");
  const menuBtn = $<HTMLButtonElement>(".menu-toggle");

  // Sticky elevation
  if (header) {
    const onScroll = () => {
      header.dataset.elevated = window.scrollY > 8 ? "true" : "false";
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  // Mobile menu
  if (nav && menuBtn) {
    const setOpen = (open: boolean) => {
      menuBtn.setAttribute("aria-expanded", String(open));
      nav.dataset.open = String(open);
    };
    menuBtn.addEventListener("click", () => {
      setOpen(menuBtn.getAttribute("aria-expanded") !== "true");
    });
    nav.addEventListener("click", (e) => {
      if ((e.target as Element).closest("a")) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && menuBtn.getAttribute("aria-expanded") === "true") {
        setOpen(false);
        menuBtn.focus();
      }
    });
    document.addEventListener("click", (e) => {
      if (
        menuBtn.getAttribute("aria-expanded") === "true" &&
        !nav.contains(e.target as Node) &&
        !menuBtn.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    });
  }

  // Theme & language toggle buttons (works on both landing page and Lab)
  for (const btn of $$<HTMLButtonElement>('[data-action="theme"]')) {
    btn.addEventListener("click", () => {
      const next = theme() === "dark" ? "light" : "dark";
      void transition("theme", () => setTheme(next));
    });
  }

  for (const btn of $$<HTMLButtonElement>('[data-action="lang"]')) {
    btn.addEventListener("click", () => {
      const next = locale() === "fa" ? "en" : "fa";
      void transition("locale", () => setLocale(next), { direction: next === "fa" ? "forward" : "back" });
    });
  }

  // Pointer-following sheen on .btn
  document.addEventListener(
    "pointermove",
    (e) => {
      const btn = (e.target as Element | null)?.closest<HTMLElement>(".btn");
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      btn.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
      btn.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
    },
    { passive: true },
  );

  // Scroll-spy for section nav links
  const navLinks = $$<HTMLAnchorElement>('.site-nav a[href^="#"]');
  if (navLinks.length && "IntersectionObserver" in window) {
    const sections = navLinks
      .map((link) => ({ link, el: $(link.getAttribute("href")!) }))
      .filter((x): x is { link: HTMLAnchorElement; el: HTMLElement } => Boolean(x.el));
    const visible = new Set<HTMLElement>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.add(entry.target as HTMLElement);
          else visible.delete(entry.target as HTMLElement);
        }
        const active = sections.find((s) => visible.has(s.el));
        for (const s of sections) {
          if (active && s.el === active.el) s.link.setAttribute("aria-current", "true");
          else s.link.removeAttribute("aria-current");
        }
      },
      { rootMargin: "-25% 0px -55% 0px" },
    );
    for (const s of sections) io.observe(s.el);
  }

  // Localized digits for stats
  syncLocalizedNumbers();
  onLocaleChange(syncLocalizedNumbers);
}
