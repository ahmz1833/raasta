# webviewهای VS Code و CSP

راستا در webview مربوط به VS Code و زیر یک Content Security Policy سخت‌گیرانه هم کار می‌کند. این صفحه برای ساختن افزونهٔ خودتان است. اگر فقط می‌خواهید در VS Code فایل ویرایش کنید، [افزونهٔ راستا](/fa/guide/vscode) را نصب کنید. کد همین افزونه یک [نمونهٔ کامل](https://github.com/ahmz1833/raasta/tree/main/apps/vscode) هم هست.

## در webview {#in-a-webview}

```ts
import { applyTheme, createEditor, themeFromCssVariables, VSCODE_THEME } from "@raasta/editor";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };
const vscode = acquireVsCodeApi();
const isDark = () => document.body.classList.contains("vscode-dark");

const editor = createEditor(document.getElementById("root")!, {
  format: "md",
  theme: isDark() ? "dark" : "light",
  styleNonce: document.querySelector<HTMLMetaElement>('meta[name="style-nonce"]')?.content,
  onChange: (value) => vscode.postMessage({ type: "edit", value }),
  onOpenLink: (href) => vscode.postMessage({ type: "openLink", href }),
});

applyTheme(editor.root, themeFromCssVariables(VSCODE_THEME));
```

در این نمونه، افزونهٔ شما باید nonce را در یک تگ `<meta name="style-nonce">` بنویسد. `VSCODE_THEME` رنگ‌های VS Code را به رنگ‌های راستا وصل می‌کند تا ویرایشگر از تم کاربر پیروی کند.

وقتی فایل بیرون از ویرایشگر تغییر می‌کند، متن جدید را طوری بارگذاری کنید که ویرایش‌شده به حساب نیاید:

```ts
window.addEventListener("message", (event) => {
  if (event.data.type === "externalEdit") editor.setValue(event.data.text, { markClean: true });
});
```

VS Code خودش همهٔ ویرایش‌های سند را ثبت می‌کند. اگر می‌خواهید واگرد هم در اختیار آن باشد، `history` را بدهید و نتیجه را با `revealChange` اعمال کنید تا مکان‌نما به محل تغییر برود:

```ts
createEditor(document.getElementById("root")!, {
  history: {
    undo: () => vscode.postMessage({ type: "undo" }),
    redo: () => vscode.postMessage({ type: "redo" }),
  },
});

editor.setValue(textAfterUndo, { markClean: true, revealChange: true });
```

کادر جست‌وجوی خود VS Code وقتی در webview باز می‌شود که پنل آن `enableFindWidget: true` داشته باشد و جایگزینی ندارد. فقط یکی از این دو را نگه دارید: یا آن گزینه را ننویسید، یا `features.findReplace` را `false` کنید.

نشانی پیوندها از داخل سند می‌آید، پس افزونه باید پیش از باز کردن آن را بررسی کند.

## Content Security Policy {#content-security-policy}

| دستور                 | دلیل                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `style-src 'nonce-…'` | همین nonce را در `styleNonce` هم بدهید. برای نمودارهای Mermaid، حالت متن خام و مرورگرهایی لازم است که constructable stylesheet ندارند |
| `font-src`            | قلم‌های ریاضی. جایی را مجاز کنید که باندلر شما قلم‌ها را در آن می‌گذارد                                                               |
| `img-src`             | هر جایی که تصویرهایتان ذخیره می‌شوند                                                                                                  |

راستا هیچ‌وقت کدی را از داخل سند اجرا نمی‌کند.

## قلم‌های ریاضی {#math-fonts}

قلم‌ها همراه پکیج هستند و چیزی از سرور دیگری دریافت نمی‌شود. اگر باندلر شما نمی‌تواند آن‌ها را سرو کند، پوشهٔ `dist/fonts` از KaTeX را کپی کنید و نشانی‌اش را در `katexFontsUrl` بگذارید. `katexFontsUrl: false` قلم‌ها را حذف می‌کند.

## رنگ‌های برنامه‌های دیگر {#other-apps-colors}

`themeFromCssVariables` با هر مجموعه‌ای از متغیرهای CSS کار می‌کند:

```ts
import { applyTheme, themeFromCssVariables } from "@raasta/editor";

applyTheme(editor.root, themeFromCssVariables({ bg: "--app-background", fg: "--app-text" }));
```
