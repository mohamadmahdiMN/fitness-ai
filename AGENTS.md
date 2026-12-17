# PROJECT-WIDE RULES

## 1. Language & Localization
- The app is fully bilingual: Persian (fa, default, RTL) and English (en, LTR).
- EVERY user-visible string must exist in BOTH `src/i18n/locales/en.json` and `src/i18n/locales/fa.json` with identical keys. Never hardcode UI text.
- Default language is `"fa"`; persist choice in localStorage; sync to the server profile when signed in.
- `document.documentElement.dir` must always match the active language (`rtl` for fa, `ltr` for en).

## 2. RTL/LTR Styling Discipline
- Use ONLY logical Tailwind CSS classes. Forbidden: `ml-*`, `mr-*`, `pl-*`, `pr-*`, `text-left`, `text-right`, `border-l`, `border-r`, and any `left-*`/`right-*` positioning that assumes direction.
- Use instead: `ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`, `text-end`, `border-s`, `border-e`, `start-*`, `end-*`.
- Icons with direction (arrows, chevrons) must flip via `rtl:rotate-180` or conditional rotation.

## 3. Fonts & Theme
- Load Vazirmatn (300–800) + Inter (400–800) from Google Fonts in `index.html`.
- `[dir="rtl"]` renders Vazirmatn; `[dir="ltr"]` renders Inter (configured in `tailwind.config.js`).
- Dark mode via `class` strategy; both light and dark palettes must meet WCAG AA contrast.

## 4. Data & Domain Rules
- All scientific calculations (BMI, BMR Mifflin-St Jeor, TDEE, target calories, macros, water) live in `src/lib/nutrition/calculator.ts` as pure functions. Never duplicate the math in UI code.
- All user data lives in plain PostgreSQL, accessed only via the FastAPI backend (`backend/`). Ownership is scoped server-side by the JWT subject (`users.id`); never trust client-supplied user ids.
- Mock AI provider (`src/lib/ai/mockProvider.ts`) is the deterministic offline engine; every generated plan must stay within ±5% of target calories and fully respect dietary preferences, allergies, and the active language.
- Nutrition sources must be labeled: `local_db`, `usda_fdc`, or `ai_estimate`.

## 5. Quality Gates
- `npm run build` must pass with zero TypeScript errors before finishing any task.
- `npm run check:i18n` must pass with 100% key parity between en.json and fa.json.
- Persian numerals/dates (Jalali) for fa; Latin numerals/Gregorian for en — via `src/utils/formatters.ts`.
- No emojis anywhere in UI text.
