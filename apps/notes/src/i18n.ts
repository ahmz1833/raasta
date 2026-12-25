import { createContext, useContext } from 'react'

export type Language = 'en' | 'fa'

export const LanguageContext = createContext<Language>('en')

const fa: Record<string, string> = {
  'Unsaved edits. Discard and switch workspaces?':
    'تغییرات ذخیره نشده‌اند. کنار گذاشته شوند و فضای کاری تغییر کند؟',
  Workspaces: 'فضاهای کاری',
  Browser: 'مرورگر',
  'Open local folder': 'باز کردن پوشه محلی',
  'Open Markdown file': 'باز کردن فایل مارک‌داون',
  'New browser workspace': 'فضای کاری جدید در مرورگر',
  'Workspace name': 'نام فضای کاری',
  'Refresh from disk': 'تازه‌سازی از دیسک',
  'Forget access': 'فراموش کردن دسترسی',
  'On disk': 'روی دیسک',
  'Move this file to .raasta-trash?': 'فایل به پوشهٔ .raasta-trash منتقل شود؟',
  'Only empty local folders can be deleted.': 'فقط پوشه‌های محلی خالی را می‌توان حذف کرد.',
  'File changed on disk. Export your draft and reload from disk.':
    'فایل روی دیسک تغییر کرده است. پیش‌نویس را برون‌بری و فایل را دوباره بارگیری کنید.',
  'Reload from disk': 'بارگیری مجدد از دیسک',
  'Discard this draft and reload from disk?': 'پیش‌نویس کنار گذاشته شود و فایل از دیسک بارگیری شود؟',
  'Open the containing folder to manage files.': 'برای مدیریت فایل‌ها پوشهٔ حاوی فایل را باز کنید.',
  'Folder or file access denied.': 'اجازهٔ دسترسی به فایل یا پوشه داده نشد.',
  'Direct folder access requires a supported desktop browser and HTTPS or localhost.':
    'دسترسی مستقیم به پوشه به مرورگر دسکتاپ سازگار و HTTPS یا localhost نیاز دارد.',
  'Invalid filename.': 'نام فایل نامعتبر است.',
  'That name is already in use.': 'این نام قبلاً استفاده شده است.',
  'Invalid YAML frontmatter.': 'فرادادهٔ YAML نامعتبر است.',
  'Unsupported YAML tags.': 'قالب برچسب‌های YAML پشتیبانی نمی‌شود.',
  'Unclosed YAML frontmatter.': 'بخش فرادادهٔ YAML بسته نشده است.',

  // App & Workspace
  'Raasta Notes': 'یادداشت‌های راستا',
  'Cannot open local storage. Check your browser storage permissions and reload.':
    'دسترسی به حافظه محلی ممکن نیست. مجوزهای ذخیره‌سازی مرورگر را بررسی کنید و صفحه را دوباره بارگذاری کنید.',
  'Opening notes…': 'در حال باز کردن یادداشت‌ها…',
  'Could not organize notes.': 'سازمان‌دهی یادداشت‌ها انجام نشد.',
  'Could not complete the action.': 'انجام این عملیات ممکن نشد.',
  'Permanently delete this note from this device?': 'این یادداشت برای همیشه از این دستگاه حذف شود؟',
  'This note changed in another tab. Reload before deleting.':
    'این یادداشت در زبانه دیگری تغییر کرده است. پیش از حذف، صفحه را دوباره بارگذاری کنید.',
  'Close notes': 'بستن یادداشت‌ها',
  'Toggle notes': 'نمایش یا پنهان کردن یادداشت‌ها',
  'New note': 'یادداشت جدید',
  'New note in': 'یادداشت جدید در',
  'Search notes': 'جست‌وجوی یادداشت‌ها',
  Search: 'جست‌وجو',
  'Clear filters': 'پاک کردن فیلترها',
  Notes: 'یادداشت‌ها',
  Untitled: 'بدون عنوان',
  'Empty note': 'یادداشت خالی',
  'No matching notes': 'یادداشتی مطابق جست‌وجو یافت نشد',
  'No notes here': 'یادداشتی اینجا نیست',
  'Import Markdown': 'درون‌ریزی مارک‌داون',
  'Saved locally': 'به‌صورت محلی ذخیره شد',
  'Saving…': 'در حال ذخیره…',
  'Update app': 'به‌روزرسانی برنامه',
  'Edit note': 'ویرایش یادداشت',
  'Reading view': 'نمای مطالعه',
  'Toggle reading view (Ctrl/⌘ E)': 'تغییر نمای مطالعه (Ctrl/⌘ E)',
  Edit: 'ویرایش',
  Read: 'مطالعه',
  'Export Markdown': 'برون‌ریزی مارک‌داون',
  Export: 'برون‌ریزی',
  'Delete note': 'حذف یادداشت',
  'Changed in another tab. Export your draft before reloading.':
    'در زبانه دیگری تغییر کرده است. پیش از بارگذاری مجدد، از پیش‌نویس خود برون‌ریزی بگیرید.',
  'Save failed. Export your draft to keep a copy.':
    'ذخیره ناموفق بود. برای نگهداری یک نسخه، از پیش‌نویس خود برون‌ریزی بگیرید.',
  'Note title': 'عنوان یادداشت',
  'Start writing…': 'شروع به نوشتن کنید…',

  // Organize & Folders
  Files: 'فایل‌ها',
  'Collapse all': 'بستن همه',
  'Expand all': 'باز کردن همه',
  'All notes': 'همه یادداشت‌ها',
  Unfiled: 'بدون پوشه',
  Folders: 'پوشه‌ها',
  'New folder': 'پوشه جدید',
  'New subfolder': 'زیرپوشه جدید',
  'Folder name': 'نام پوشه',
  'Parent folder': 'پوشه والد',
  Root: 'ریشه',
  Save: 'ذخیره',
  'Cancel folder': 'انصراف',
  Rename: 'تغییر نام',
  'Delete folder': 'حذف پوشه',
  'Move folder': 'جابه‌جایی پوشه',
  'Delete this folder? Its notes will move to Unfiled.':
    'این پوشه حذف شود؟ یادداشت‌های آن به «بدون پوشه» منتقل می‌شوند.',
  'Delete this folder? Its notes and subfolders will move up one level.':
    'این پوشه حذف شود؟ یادداشت‌ها و زیرپوشه‌های آن یک سطح بالاتر منتقل می‌شوند.',
  Tags: 'برچسب‌ها',
  'Move to folder': 'انتقال به پوشه',
  'Remove tag': 'حذف برچسب',
  'Add tag': 'افزودن برچسب',
  Add: 'افزودن',

  // Settings
  Settings: 'تنظیمات',
  'Close settings': 'بستن تنظیمات',
  Appearance: 'ظاهر',
  Fonts: 'فونت‌ها',
  Language: 'زبان',
  'Layout direction': 'جهت چیدمان',
  Automatic: 'خودکار',
  'Left to right': 'چپ‌به‌راست',
  'Right to left': 'راست‌به‌چپ',

  // Errors & Validation (markdown.ts, db.ts, organization.ts)
  'Invalid file': 'فایل نامعتبر است',
  'Unsupported file type: expected .md, .markdown, or .txt':
    'نوع فایل پشتیبانی نمی‌شود: پسوند فایل باید ‎.md، ‎.markdown یا ‎.txt باشد',
  'Folder no longer exists.': 'این پوشه دیگر وجود ندارد.',
  'That folder already exists.': 'پوشه‌ای با این نام از قبل وجود دارد.',
  'Note was deleted.': 'این یادداشت حذف شده است.',
  'Enter a name without slashes or control characters.':
    'نامی بدون اسلش یا کاراکترهای کنترلی وارد کنید.',
  'A folder cannot contain itself.': 'یک پوشه نمی‌تواند درون خودش قرار بگیرد.',
}

const identity = (english: string) => english
const translateFa = (english: string) => (Object.hasOwn(fa, english) ? fa[english] : english)

export function useT(): (english: string) => string {
  return useContext(LanguageContext) === 'fa' ? translateFa : identity
}
