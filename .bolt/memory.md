# Project memory

## Product intent & audience

- FitAI: bilingual (English/Persian, full RTL/LTR) AI nutrition & fitness app — calorie/macro tracking, AI food photo scanning, meal & workout plans, progress-based plan adaptation, and an AI coach chat.
- Academic context: spec references Food-101 + CAFSD datasets, JFB evaluation, and thesis chapters — built as a student proposal; Python ML module (`ml/`) deferred/out of scope for web preview.
- Original spec assumed Docker + FastAPI + Postgres; adapted to Vite/React + Supabase (auth, DB, storage) because the environment previews web apps only. Zero external API keys required to run.

## Brand personality & voice

- Health-tech, scientific but friendly; celebratory micro-feedback (e.g., toast after logging a meal).
- Fully bilingual — every UI string, food name, health tip, and AI output localized; Persian primary for Iranian/Central Asian audience.

## Visual design & UX direction

- Tailwind CSS, lucide-react icons, `@/` path alias for modules.
- Light/Dark theme toggle (instant), instant EN/FA language switch.
- RTL-aware patterns: date-picker arrows flip in RTL; forbidden physical Tailwind classes (`ml-`, `mr-`, `pl-`, `pr-`, `text-left/right`, `border-l/r`) — use logical properties instead.
- Dashboard: calorie ring, macro bars, water tracker, weight/calorie charts (recharts-style), 30-day consistency heatmap.
- Food Scanner: photo diagnostics card (Quality Score 0–100, Sharpness, Lighting with CLAHE auto-enhance), per-item confidence pills, Nutrition Source badges (Local DB / USDA FDC / AI Estimate), grams slider + 0.5x–2x presets with live recalculation, catalog search modal for missing items.
- Plans: 7-day tabs (Sat–Fri in FA, Mon–Sun EN), version badges (v1/v2), adaptation-reason banner, one-click "Log this meal".
- Coach: two-column desktop / mobile drawer; sessions sidebar; status pill + live-context pill; quick-prompt chips; streaming bubbles with copy and auto-growing input (Enter send / Shift+Enter newline).
- Workouts: interactive session mode — exercise checkboxes, rest countdown (60s/90s), completion modal.
- Health constraints baked in: adaptation never targets below BMR, max ±300 kcal adjustment.

## Decisions, constraints & rationale

- Supabase replaces FastAPI/Postgres/Docker: RLS keeps per-user data private; storage bucket for meal photos; email/password auth required (no tokens/passwords stored in memory).
- Mock AI provider runs in-app so the app works fully offline; live providers (OpenAI-compatible / Gemini / OpenRouter / regional gateways like AvalAI/MetisAI/Liara) are designed to activate via env vars only, zero code change.
- Nutrition engine computed client-side: BMI, BMR (Mifflin-St Jeor), TDEE, macros, water.
- Seeded food DB: 76 bilingual items (Iranian dishes + global staples) with per-100g nutrition.
- i18n parity: EN/FA JSON must match exactly; a `check:i18n` script is planned but not yet built.
- WebSocket coach (per spec) replaced with streaming chat via app services; reconnect/backoff/heartbeat concepts retained in design.

## Open questions & assumptions

- Deferred features: plan version-history drawers, USDA FDC integration (needs API key), Python ML module, i18n audit script, README/AI_API_SETUP docs.
- Backend verification suite (pytest, rate limiting, MIME validation, IDOR scoping) not yet applicable in Supabase architecture — may map to RLS/edge functions later.
- Live AI provider credentials flow (env-key activation and curl verification steps) still unverified end-to-end.