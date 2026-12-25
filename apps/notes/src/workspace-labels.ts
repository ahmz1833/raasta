import { useContext } from 'react'
import { LanguageContext } from './i18n'

const faWorkspace: Record<string, string> = {
  'Quick switch': 'پرش سریع',
  'Quick switch (Ctrl/⌘ K)': 'پرش سریع (Ctrl/⌘ K)',
  'Jump to note or command…': 'پرش به یادداشت یا فرمان…',
  'No notes found.': 'یادداشتی یافت نشد.',
  Actions: 'عملیات',
  'Create a new note': 'ایجاد یادداشت جدید',
  'Toggle reading view': 'تغییر نمای مطالعه',
  'Focus mode': 'حالت تمرکز',
  Focus: 'تمرکز',
  'Toggle focus mode': 'تغییر حالت تمرکز',
  'Exit focus mode': 'خروج از حالت تمرکز',
  'Open settings': 'باز کردن تنظیمات',
  'Toggle notes (sidebar)': 'نمایش یا پنهان کردن پنل یادداشت‌ها',
  'Note deleted': 'یادداشت حذف شد',
  'Markdown imported': 'مارک‌داون درون‌ریزی شد',
  'Drop to import Markdown': 'برای درون‌ریزی مارک‌داون رها کنید',
  'Could not import files': 'درون‌ریزی فایل‌ها انجام نشد',
  'Markdown exported': 'مارک‌داون برون‌ریزی شد',
  'Delete note?': 'حذف یادداشت؟',
  'This note will be permanently deleted from this device.':
    'این یادداشت برای همیشه از این دستگاه حذف می‌شود.',
  'This note will be permanently deleted from this device:':
    'این یادداشت برای همیشه از این دستگاه حذف می‌شود:',
  Delete: 'حذف',
  Cancel: 'انصراف',
  Current: 'فعلی',
  'Search notes and commands': 'جست‌وجوی یادداشت‌ها و فرمان‌ها',
  'Notes sidebar': 'پنل یادداشت‌ها',
}

const identity = (english: string) => english
const translateFa = (english: string) =>
  Object.hasOwn(faWorkspace, english) ? faWorkspace[english] : english

export function useWorkspaceT(): (english: string) => string {
  return useContext(LanguageContext) === 'fa' ? translateFa : identity
}
