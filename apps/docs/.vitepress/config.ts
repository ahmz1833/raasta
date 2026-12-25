import { defineConfig, postcssIsolateStyles } from "vitepress";
import postcssRTLCSS from "postcss-rtlcss";
import { fa, faSearch } from "./fa";

/** `/docs/` under the same base as the landing page. */
const base = `${process.env.SITE_BASE ?? "/"}docs/`;
const REPO = "https://github.com/ahmz1833/raasta";
const SITE = "https://raastaeditor.ir/";

export default defineConfig({
  lang: "en",
  title: "Raasta Docs",
  titleTemplate: ":title · Raasta",
  description: "Documentation for Raasta, the Persian-first Markdown and MDX editor.",
  base,
  cleanUrls: true,
  lastUpdated: true,
  head: [["link", { rel: "icon", type: "image/svg+xml", href: `${base}favicon.svg` }]],
  // Keep VitePress's element styles out of the live editors, which sit in `.vp-raw`.
  vite: {
    css: {
      postcss: {
        plugins: [
          postcssIsolateStyles({ includeFiles: [/vp-doc\.css/, /base\.css/] }),
          // Mirrors VitePress's own styles. `:where` keeps their specificity.
          postcssRTLCSS({ ltrPrefix: ':where([dir="ltr"])', rtlPrefix: ':where([dir="rtl"])' }),
        ],
      },
    },
  },
  locales: { root: { label: "English", lang: "en" }, fa },
  themeConfig: {
    logo: "/favicon.svg",
    siteTitle: "Raasta",
    nav: [
      { text: "Home", link: SITE, target: "_self", noIcon: true },
      { text: "Lab", link: `${SITE}lab/`, target: "_self", noIcon: true },
    ],
    search: { provider: "local", options: { locales: { fa: { translations: faSearch } } } },
    outline: [2, 3],
    socialLinks: [{ icon: "github", link: REPO }],
    editLink: { pattern: `${REPO}/edit/main/apps/docs/:path`, text: "Edit this page on GitHub" },
    footer: { message: "Released under the GNU GPL v3.0." },
    sidebar: [
      {
        text: "Getting started",
        items: [
          { text: "Introduction", link: "/" },
          { text: "Install", link: "/guide/install" },
          { text: "Your first editor", link: "/guide/quick-start" },
          { text: "VS Code extension", link: "/guide/vscode" },
          { text: "Raasta Notes", link: "/guide/notes" },
        ],
      },
      {
        text: "Using the editor",
        items: [
          { text: "Modes", link: "/editor/modes" },
          { text: "Writing and formatting", link: "/editor/writing" },
          { text: "Persian and mixed text", link: "/editor/bidi" },
          { text: "Keyboard shortcuts", link: "/editor/shortcuts" },
        ],
      },
      {
        text: "Configuration",
        items: [
          { text: "Presets", link: "/config/presets" },
          { text: "Options", link: "/config/options" },
          { text: "Toolbar and menus", link: "/config/toolbar" },
          { text: "Themes and CSS", link: "/config/theming" },
          { text: "Languages", link: "/config/languages" },
        ],
      },
      {
        text: "Integration",
        items: [
          { text: "JavaScript", link: "/integrate/javascript" },
          { text: "Web Component", link: "/integrate/web-component" },
          { text: "React", link: "/integrate/react" },
          { text: "Rendering without an editor", link: "/integrate/renderer" },
          { text: "MDX components", link: "/integrate/components" },
          { text: "Images and uploads", link: "/integrate/assets" },
          { text: "VS Code webviews and CSP", link: "/integrate/vscode" },
          { text: "Security", link: "/integrate/security" },
        ],
      },
      {
        text: "API reference",
        items: [
          { text: "Editor", link: "/api/editor" },
          { text: "Commands", link: "/api/commands" },
          { text: "React", link: "/api/react" },
          { text: "Renderer", link: "/api/renderer" },
          { text: "Core", link: "/api/core" },
          { text: "Engines", link: "/api/engines" },
        ],
      },
      {
        text: "Help",
        items: [
          { text: "Troubleshooting", link: "/help/troubleshooting" },
          { text: "Changelog", link: `${REPO}/blob/main/CHANGELOG.md` },
        ],
      },
    ],
  },
});
