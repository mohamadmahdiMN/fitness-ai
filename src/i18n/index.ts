import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import fa from './locales/fa.json';

export type AppLanguage = 'en' | 'fa';

const stored = (typeof window !== 'undefined' && localStorage.getItem('fitai-lang')) as AppLanguage | null;
const initial: AppLanguage = stored === 'en' ? 'en' : 'fa';

i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    fa: { translation: fa },
  },
  lng: initial,
  fallbackLng: 'fa',
  interpolation: { escapeValue: false },
});

export function applyDocumentDirection(lang: AppLanguage) {
  document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.documentElement.lang = lang;
}

applyDocumentDirection(initial);

export default i18n;
