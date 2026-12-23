# زبان‌ها

زبان با دو تنظیم مستقل مشخص می‌شود:

- **`locale`** زبان رابط کاربری است، یعنی نوار ابزار، منوها و پیام‌ها. مقدارش `"en"` یا `"fa"` است.
- **`contentLanguage`** زبان سند است و روی غلط‌یابی، متن چسبانده‌شده و جهت بلوک‌های بدون حرف اثر دارد. هر برچسب زبانی مثل `"en-GB"`، `"fa"`، `"ar"` یا `"he"` را می‌پذیرد و اگر آن را تعیین نکنید، از `locale` پیروی می‌کند.

```ts
// English interface for a Persian document
createEditor(host, { locale: "en", contentLanguage: "fa" });
```

جهت بلوکی که حرف دارد همیشه از متن خودش می‌آید. [فارسی و متن ترکیبی](/fa/editor/bidi#direction) را ببینید.

## تعیین جهت‌ها {#override-directions}

`dir` جهت بلوک‌های بدون حرف را مشخص می‌کند و `uiDir` جهت نوار ابزار و منوها را. معمولاً به هیچ‌کدام نیاز ندارید، چون هر دو از زبان‌ها به دست می‌آیند.

## تغییر متن‌های رابط کاربری {#change-the-wording}

هر متنی از رابط کاربری را می‌توانید با `messages` عوض کنید:

```ts
createEditor(host, {
  messages: {
    placeholder: "Write your article…",
    "mode.wysiwyg": "Editor",
  },
});
```

کلیدها در [فهرست پیام‌های انگلیسی](https://github.com/ahmz1833/raasta/blob/main/packages/core/src/i18n/en.ts) آمده‌اند. برای ترجمهٔ رابط کاربری به زبانی دیگر، همهٔ کلیدها را بدهید و اگر آن زبان راست‌به‌چپ است `uiDir` را هم تنظیم کنید.
