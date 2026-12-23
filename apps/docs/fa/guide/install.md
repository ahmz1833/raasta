# نصب راستا

پکیجی را نصب کنید که برنامهٔ شما import می‌کند. راستا به شکل ES module و همراه با تعریف‌های TypeScript منتشر می‌شود، پس برای برنامه‌های مرورگر به یک باندلر مثل Vite نیاز دارید. هر شش پکیج روی npm عمومی‌اند و نصبشان به ورود نیاز ندارد.

| کاربرد                                      | npm                            | pnpm                        |
| ------------------------------------------- | ------------------------------ | --------------------------- |
| JavaScript، TypeScript یا `<raasta-editor>` | `npm install @raasta/editor`   | `pnpm add @raasta/editor`   |
| React و React DOM نسخهٔ ۱۸ به بعد            | `npm install @raasta/react`    | `pnpm add @raasta/react`    |
| HTML روی سرور یا پیش‌نمایش در مرورگر        | `npm install @raasta/renderer` | `pnpm add @raasta/renderer` |
| تجزیه، تبدیل به متن و ابزارهای متن دوجهته   | `npm install @raasta/core`     | `pnpm add @raasta/core`     |

پکیج editor هر دو موتور ویرایش را همراه دارد و API پکیج core را هم در اختیارتان می‌گذارد. پکیج React خودش ویرایشگر را نصب می‌کند. هر پکیجی را که مستقیماً import می‌کنید به وابستگی‌های برنامه هم اضافه کنید. مثلاً اگر در یک برنامهٔ React فایل CSS را از `@raasta/editor` می‌گیرید، خود این پکیج هم باید در وابستگی‌ها باشد. برای کارهای سطح پایین‌تر می‌توانید `@raasta/source` و `@raasta/wysiwyg` را جداگانه نصب کنید.

## تنظیم KaTeX {#configure-katex}

تجزیه‌گر فرمول به نسخهٔ قدیمی‌تری از KaTeX وابسته است که آسیب‌پذیری [GHSA-238p-pmpm-9mq7](https://github.com/advisories/GHSA-238p-pmpm-9mq7) را دارد. override موجود در مخزن راستا فقط روی خود آن مخزن اثر دارد. بنابراین پیش از نصب هر کدام از پکیج‌ها، همین override را در برنامهٔ خودتان هم قرار دهید. اگر از قبل override دیگری دارید، اول آن را بررسی کنید.

با npm، دستورهای زیر را در پوشهٔ `package.json` اصلی برنامه اجرا کنید و به‌جای `@raasta/editor` پکیج موردنظرتان را از جدول بالا بنویسید.

```sh
npm pkg set 'overrides.micromark-extension-math.katex=^0.19.1'
npm install @raasta/editor
npm ls katex
```

با pnpm 12، این تنظیم را به `pnpm-workspace.yaml` اصلی اضافه کنید و بعد دستور `pnpm add` مناسب را اجرا کنید.

```yaml
overrides:
  "micromark-extension-math>katex": "^0.19.1"
```

## شروع کار با راستا {#start-using-raasta}

- [اولین ویرایشگر](/fa/guide/quick-start) را در یک برنامهٔ مرورگر بسازید. استایل‌ها خودکار بارگذاری می‌شوند.
- [راستا را به فرم، برنامهٔ React یا سرور وصل کنید](/fa/integrate/javascript).
- در [آزمایشگاه](https://raastaeditor.ir/lab/?lang=fa) حالت‌ها، پیش‌تنظیم‌ها و تنظیمات جهت را امتحان کنید.

## ارتقا یا مهاجرت از فایل‌های محلی {#upgrade-or-migrate-from-local-archives}

همهٔ وابستگی‌های مستقیم به راستا را روی یک نسخه نگه دارید. اگر در `package.json` ورودی‌های `file:` برای راستا دارید، نسخهٔ موردنظر npm را جایشان بگذارید، ورودی‌هایی را که فقط برای نصب فایل‌های محلی لازم بودند حذف کنید و lockfile را با پکیج‌منیجر خود دوباره بسازید. نتیجه را با `npm ls @raasta/core @raasta/editor` یا `pnpm why @raasta/core` بررسی کنید. تا وقتی بیلدهایی با lockfile قبلی در جریان است، فایل‌های قدیمی را نگه دارید.

اگر برنامه هم editor و هم renderer را import می‌کند، برای به‌روزرسانی `npm install @raasta/editor@latest @raasta/renderer@latest` را اجرا کنید و `package.json` و lockfile را با هم commit کنید.

## نصب از GitHub Releases {#install-from-github-releases}

برای نصب از یک فایل ثابت یا یک نسخهٔ قدیمی‌تر، `raasta-vX.Y.Z.zip` را از [GitHub Releases](https://github.com/ahmz1833/raasta/releases) دانلود کنید. آرشیوهای کد منبع که خود GitHub می‌سازد به بیلد نیاز دارند. فایل ZIP را کنار برنامه‌تان باز کنید، طوری که شش فایل پکیج در `../raasta-packages` باشند. این فایل‌ها باید در دسترس هر سیستمی باشند که از lockfile شما نصب می‌کند.

در Linux، فایل‌ها را با `(cd ../raasta-packages && sha256sum -c SHA256SUMS)` بررسی کنید. در macOS داخل همان پوشه `shasum -a 256 -c SHA256SUMS` را اجرا کنید. فایل `SHA256SUMS` که جداگانه در صفحهٔ انتشار آمده، مقدار مربوط به خود ZIP را هم دارد.

اول override مربوط به KaTeX را اعمال کنید و بعد همهٔ پکیج‌های محلی را با هم نصب کنید تا نسخه‌های داخلی درست پیدا شوند. برای ویرایشگر و Web Component این دستور را اجرا کنید.

```sh
npm install ../raasta-packages/raasta-core-*.tgz \
  ../raasta-packages/raasta-renderer-*.tgz \
  ../raasta-packages/raasta-source-*.tgz \
  ../raasta-packages/raasta-wysiwyg-*.tgz \
  ../raasta-packages/raasta-editor-*.tgz
```

برای React از `npm install ../raasta-packages/*.tgz` استفاده کنید. برای رندر روی سرور، فقط فایل‌های core و renderer را با هم نصب کنید.

## بیلد از کد منبع {#build-from-a-checkout}

از نسخه‌های Node و pnpm که در `package.json` اصلی مشخص شده‌اند استفاده کنید و در ریشهٔ مخزن این دستورها را اجرا کنید.

```sh
pnpm install --frozen-lockfile
pnpm build
mkdir -p ../raasta-packages
pnpm -r --filter './packages/*' pack --pack-destination "$PWD/../raasta-packages"
```

اگر پکیج‌ها را بازنشر می‌کنید، فایل‌های `LICENSE` و `NOTICE` را همراهشان نگه دارید. کد منبع هر نسخه در تگ Git همان نسخه موجود است.
