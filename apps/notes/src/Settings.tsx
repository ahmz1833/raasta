import { MERMAID_STYLES, type MermaidStyle } from "@raasta/renderer";
import { translations } from "./i18n";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Direction } from "radix-ui";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LanguageContext, type Language, useT } from "./i18n";
import { useTheme } from "./Themes";
import { useFonts } from "./Fonts";
import s from "./Settings.module.css";

type LayoutDirection = "ltr" | "rtl";
export const Preferences = createContext({
  dark: false,
  mermaidStyle: "default" as MermaidStyle,
  icon: import.meta.env.BASE_URL + "mark.svg",
  dir: "ltr" as LayoutDirection,
  openSettings: () => {},
});

function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function Settings({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>(() => (preference("language") === "fa" ? "fa" : "en"));
  return (
    <LanguageContext.Provider value={lang}>
      <Appearance setLang={setLang}>{children}</Appearance>
    </LanguageContext.Provider>
  );
}

// Mount inside the portal so both elements exist when observation starts.
function SettingsBody({ children }: { children: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const outer = viewport.current!;
    const inner = content.current!;
    const resize = () => {
      outer.style.height = inner.offsetHeight + "px";
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={viewport} className={`${s.settingsBody} min-h-0 overflow-x-hidden overflow-y-auto`}>
      <div ref={content} className="px-5 pb-6 max-[500px]:px-3.5">
        {children}
      </div>
    </div>
  );
}

function Appearance({ children, setLang }: { children: ReactNode; setLang: (v: Language) => void }) {
  const lang = useContext(LanguageContext);
  const t = useT();
  const copy = translations[lang].settings;
  const theme = useTheme(lang);
  const fonts = useFonts(lang);
  const [mermaidStyle, setMermaidStyle] = useState<MermaidStyle>(() => {
    const stored = preference("mermaidStyle");
    return MERMAID_STYLES.find((style) => style === stored) ?? "default";
  });
  const [direction, setDirection] = useState(() => preference("direction") || "auto");
  const dir: LayoutDirection = direction === "ltr" || direction === "rtl" ? direction : lang === "fa" ? "rtl" : "ltr";
  const [open, setOpen] = useState(false);
  const openerRef = useRef<HTMLElement | null>(null);
  const langId = useId();
  const dirId = useId();
  const diagramId = useId();

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.lang = lang;
    root.dir = dir;
    root.classList.toggle("dark", theme.dark);
    root.style.colorScheme = theme.dark ? "dark" : "light";
    root.style.setProperty("--family", fonts.family);
    root.style.setProperty("--font-sans", fonts.family);
    root.style.setProperty("--notes-font-mono", fonts.mono);
    root.style.setProperty("--rst-font-mono", fonts.mono);
    root.style.fontFamily = fonts.family;

    for (const [key, value] of Object.entries(theme.style)) {
      if (key.startsWith("--") && value != null) {
        root.style.setProperty(key, String(value));
      }
    }
  }, [lang, dir, theme.dark, theme.style, fonts.family, fonts.mono]);

  useEffect(() => {
    document.title = t("Raasta Notes");
    try {
      localStorage.setItem("language", lang);
      localStorage.setItem("direction", direction);
      localStorage.setItem("mermaidStyle", mermaidStyle);
    } catch {
      /* Keep preferences in memory. */
    }
  }, [lang, direction, mermaidStyle, t]);

  const openSettings = useCallback(() => {
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setOpen(true);
  }, []);

  useLayoutEffect(() => {
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon) favicon.href = theme.icon;
    const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (color) color.content = theme.accent;
  }, [theme.icon, theme.accent]);

  const preferences = useMemo(
    () => ({ dark: theme.dark, icon: theme.icon, dir, mermaidStyle, openSettings }),
    [theme.dark, theme.icon, dir, mermaidStyle, openSettings],
  );

  return (
    <Direction.Provider dir={dir}>
      <TooltipProvider delayDuration={350} skipDelayDuration={120}>
        <Preferences.Provider value={preferences}>
          {children}
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
              showCloseButton={false}
              dir={dir}
              lang={lang}
              className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0"
              onCloseAutoFocus={(e) => {
                const opener = openerRef.current;
                openerRef.current = null;
                if (opener?.isConnected) {
                  e.preventDefault();
                  opener.focus();
                  return;
                }
                const fallback = document.querySelector<HTMLElement>(`button[aria-label="${t("Toggle notes")}"]`);
                if (fallback?.isConnected) {
                  e.preventDefault();
                  fallback.focus();
                }
              }}
            >
              <header className="flex shrink-0 items-center justify-between gap-3 border-b border-solid border-border bg-background px-5 py-3.5 max-[500px]:px-3.5">
                <div className="min-w-0">
                  <DialogTitle className="truncate">{t("Settings")}</DialogTitle>
                  <DialogDescription className="sr-only">{copy.description}</DialogDescription>
                </div>
                <DialogClose asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("Close settings")}
                    className="size-8 shrink-0 rounded-md border-0 bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </DialogClose>
              </header>

              <Tabs defaultValue="general" className="flex min-h-0 flex-1 flex-col gap-0">
                <div className="shrink-0 bg-background px-5 pt-3.5 pb-3 max-[500px]:px-3.5">
                  <TabsList className={s.settingsTabs} aria-label={t("Settings")}>
                    <TabsTrigger value="general">{copy.general}</TabsTrigger>
                    <TabsTrigger value="appearance">{t("Appearance")}</TabsTrigger>
                    <TabsTrigger value="fonts">{t("Fonts")}</TabsTrigger>
                  </TabsList>
                </div>

                <SettingsBody>
                  <TabsContent value="general" className={`${s.settingsTabPanel} pt-1`}>
                    <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-4">
                      <div className="grid min-w-0 gap-1.5">
                        <Label htmlFor={langId} className="text-xs font-medium text-muted-foreground">
                          {t("Language")}
                        </Label>
                        <Select value={lang} onValueChange={(v) => setLang(v as Language)}>
                          <SelectTrigger id={langId} className={`${s.selectChevronAnimated} w-full min-w-0`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="en">English</SelectItem>
                            <SelectItem value="fa">{translations.fa.language}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="grid min-w-0 gap-1.5">
                        <Label htmlFor={dirId} className="text-xs font-medium text-muted-foreground">
                          {t("Layout direction")}
                        </Label>
                        <Select value={direction} onValueChange={setDirection}>
                          <SelectTrigger id={dirId} className={`${s.selectChevronAnimated} w-full min-w-0`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="auto">{t("Automatic")}</SelectItem>
                            <SelectItem value="ltr">{t("Left to right")}</SelectItem>
                            <SelectItem value="rtl">{t("Right to left")}</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </TabsContent>

                  <TabsContent value="appearance" className={`${s.settingsTabPanel} pt-1`}>
                    {theme.panel}
                    <div className="mt-4 grid gap-1.5">
                      <Label htmlFor={diagramId} className="text-xs font-medium text-muted-foreground">
                        {t("Mermaid style")}
                      </Label>
                      <Select value={mermaidStyle} onValueChange={(v) => setMermaidStyle(v as MermaidStyle)}>
                        <SelectTrigger id={diagramId} className="w-full">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MERMAID_STYLES.map((style) => (
                            <SelectItem key={style} value={style}>
                              {copy.mermaidStyles[style]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </TabsContent>

                  <TabsContent value="fonts" className={`${s.settingsTabPanel} pt-1`}>
                    {fonts.panel}
                  </TabsContent>
                </SettingsBody>
              </Tabs>
            </DialogContent>
          </Dialog>
        </Preferences.Provider>
      </TooltipProvider>
    </Direction.Provider>
  );
}
