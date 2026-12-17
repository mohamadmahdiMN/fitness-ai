import { create } from 'zustand';
import i18n, { applyDocumentDirection, type AppLanguage } from '@/i18n';

interface LanguageStore {
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
}

export const useLanguageStore = create<LanguageStore>((set) => ({
  language: (localStorage.getItem('fitai-lang') as AppLanguage) || 'fa',
  setLanguage: (lang) => {
    localStorage.setItem('fitai-lang', lang);
    i18n.changeLanguage(lang);
    applyDocumentDirection(lang);
    set({ language: lang });
  },
}));

export function useLanguage() {
  const language = useLanguageStore((s) => s.language);
  const setLanguage = useLanguageStore((s) => s.setLanguage);
  return { language, setLanguage };
}
