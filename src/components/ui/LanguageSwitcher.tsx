import { Languages } from 'lucide-react';
import { useLanguageStore } from '@/store/languageStore';
import { cn } from '@/utils/cn';

export function LanguageSwitcher() {
  const { language, setLanguage } = useLanguageStore();
  return (
    <div className="inline-flex items-center rounded-full border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900">
      <Languages className="mx-1.5 size-3.5 text-slate-400" />
      {(['fa', 'en'] as const).map((lang) => (
        <button
          key={lang}
          onClick={() => setLanguage(lang)}
          className={cn(
            'rounded-full px-3 py-1 text-xs font-semibold transition-colors',
            language === lang
              ? 'bg-emerald-600 text-white'
              : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
          )}
        >
          {lang === 'fa' ? 'فارسی' : 'EN'}
        </button>
      ))}
    </div>
  );
}
