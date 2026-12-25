import type { DefaultTheme, LocaleSpecificConfig } from "vitepress";

const REPO = "https://github.com/ahmz1833/raasta";
const SITE = "https://raastaeditor.ir/";

export const fa: LocaleSpecificConfig<DefaultTheme.Config> & { label: string } = {
  label: "فارسی",
  lang: "fa",
  dir: "rtl",
  title: "مستندات راستا",
  titleTemplate: ":title · راستا",
  description: "مستندات راستا، ویرایشگر Markdown و MDX که از ابتدا برای فارسی ساخته شده است.",
  themeConfig: {
    siteTitle: "راستا",
    nav: [
      { text: "خانه", link: `${SITE}?lang=fa`, target: "_self", noIcon: true },
      { text: "آزمایشگاه", link: `${SITE}lab/?lang=fa`, target: "_self", noIcon: true },
    ],
    outline: { level: [2, 3], label: "در این صفحه" },
    editLink: { pattern: `${REPO}/edit/main/apps/docs/:path`, text: "ویرایش این صفحه در GitHub" },
    lastUpdated: { text: "آخرین به‌روزرسانی", formatOptions: { dateStyle: "long", forceLocale: true } },
    docFooter: { prev: "صفحهٔ قبل", next: "صفحهٔ بعد" },
    footer: { message: "منتشرشده با مجوز GNU GPL v3.0" },
    darkModeSwitchLabel: "ظاهر",
    lightModeSwitchTitle: "رفتن به تم روشن",
    darkModeSwitchTitle: "رفتن به تم تیره",
    sidebarMenuLabel: "منو",
    returnToTopLabel: "برگشت به بالا",
    langMenuLabel: "تغییر زبان",
    skipToContentLabel: "رفتن به محتوا",
    notFound: {
      title: "صفحه پیدا نشد",
      quote: "شاید نشانی این صفحه عوض شده باشد.",
      linkLabel: "رفتن به صفحهٔ اول مستندات",
      linkText: "صفحهٔ اول مستندات",
    },
    sidebar: [
      {
        text: "شروع",
        items: [
          { text: "معرفی", link: "/fa/" },
          { text: "نصب", link: "/fa/guide/install" },
          { text: "اولین ویرایشگر", link: "/fa/guide/quick-start" },
          { text: "افزونهٔ VS Code", link: "/fa/guide/vscode" },
          { text: "یادداشت‌های راستا", link: "/fa/guide/notes" },
        ],
      },
      {
        text: "کار با ویرایشگر",
        items: [
          { text: "حالت‌ها", link: "/fa/editor/modes" },
          { text: "نوشتن و قالب‌بندی", link: "/fa/editor/writing" },
          { text: "فارسی و متن ترکیبی", link: "/fa/editor/bidi" },
          { text: "میان‌برهای صفحه‌کلید", link: "/fa/editor/shortcuts" },
        ],
      },
      {
        text: "تنظیمات",
        items: [
          { text: "پیش‌تنظیم‌ها", link: "/fa/config/presets" },
          { text: "گزینه‌ها", link: "/fa/config/options" },
          { text: "نوار ابزار و منوها", link: "/fa/config/toolbar" },
          { text: "تم و CSS", link: "/fa/config/theming" },
          { text: "زبان‌ها", link: "/fa/config/languages" },
        ],
      },
      {
        text: "اتصال به برنامه",
        items: [
          { text: "JavaScript", link: "/fa/integrate/javascript" },
          { text: "Web Component", link: "/fa/integrate/web-component" },
          { text: "React", link: "/fa/integrate/react" },
          { text: "رندر بدون ویرایشگر", link: "/fa/integrate/renderer" },
          { text: "کامپوننت‌های MDX", link: "/fa/integrate/components" },
          { text: "تصویر و آپلود", link: "/fa/integrate/assets" },
          { text: "webviewهای VS Code و CSP", link: "/fa/integrate/vscode" },
          { text: "امنیت", link: "/fa/integrate/security" },
        ],
      },
      {
        text: "مرجع API",
        items: [
          { text: "ویرایشگر", link: "/fa/api/editor" },
          { text: "فرمان‌ها", link: "/fa/api/commands" },
          { text: "React", link: "/fa/api/react" },
          { text: "Renderer", link: "/fa/api/renderer" },
          { text: "Core", link: "/fa/api/core" },
          { text: "موتورها", link: "/fa/api/engines" },
        ],
      },
      {
        text: "کمک",
        items: [
          { text: "رفع مشکل", link: "/fa/help/troubleshooting" },
          { text: "فهرست تغییرات (انگلیسی)", link: `${REPO}/blob/main/CHANGELOG.md` },
        ],
      },
    ],
  },
};

export const faSearch: DefaultTheme.LocalSearchOptions["translations"] = {
  button: { buttonText: "جست‌وجو", buttonAriaLabel: "جست‌وجو" },
  modal: {
    displayDetails: "نمایش جزئیات",
    resetButtonTitle: "پاک کردن جست‌وجو",
    backButtonTitle: "بستن جست‌وجو",
    noResultsText: "نتیجه‌ای پیدا نشد برای",
    footer: { selectText: "انتخاب", navigateText: "حرکت", closeText: "بستن" },
  },
};
