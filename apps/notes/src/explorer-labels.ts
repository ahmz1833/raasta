import { useContext } from 'react'
import { LanguageContext } from './i18n'

const faExplorer: Record<string, string> = {
  Create: 'ایجاد',
  'More actions for': 'عملیات بیشتر برای',
  Open: 'باز کردن',
  'Move to…': 'انتقال به…',
  'Moved note to': 'یادداشت منتقل شد به',
  'Moved note to root': 'یادداشت به ریشه منتقل شد',
  'Moved folder to': 'پوشه منتقل شد به',
  'Moved folder to root': 'پوشه به ریشه منتقل شد',
  Cancel: 'انصراف',
  Delete: 'حذف',
  'Drop to move to root': 'برای انتقال به ریشه اینجا رها کنید',
  'No other folders': 'پوشه دیگری وجود ندارد',
  'Change icon': 'تغییر نماد',
  'Choose an icon or emoji for this folder.': 'یک نماد یا ایموجی برای این پوشه انتخاب کنید.',
  'Choose an icon or emoji for this workspace.': 'یک نماد یا ایموجی برای این فضای کاری انتخاب کنید.',
  'Search icons and emoji…': 'جست‌وجوی نماد و ایموجی…',
  Icons: 'نمادها',
  Emoji: 'ایموجی',
  'No matching icons': 'نمادی یافت نشد',
  'No matching emoji': 'ایموجی‌ای یافت نشد',
  'Remove icon': 'حذف نماد',
  'Use emoji': 'استفاده از ایموجی',
  Pinned: 'سنجاق‌شده',
  'Pin note': 'سنجاق کردن یادداشت',
  'Unpin note': 'برداشتن سنجاق',
  Unpin: 'برداشتن سنجاق',
}

const identity = (english: string) => english
const translateFa = (english: string) =>
  Object.hasOwn(faExplorer, english) ? faExplorer[english] : english

export function useExplorerT(): (english: string) => string {
  return useContext(LanguageContext) === 'fa' ? translateFa : identity
}
