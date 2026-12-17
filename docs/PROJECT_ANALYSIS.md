# FitAI — Deep Analysis Against the Project Specification (PDF §1–§6)

This document maps every requirement in the project proposal PDF to concrete,
working code in this repository, records what was missing, and shows what was
built to close each gap. Start-to-finish flow:

```
Photo of meal ──► OpenCV quality gate ──► Food recognizer (Food-101 + CAFSD model,
                                          served by FastAPI) ──► hint to vision LLM
                └─► Vision LLM (Gemini / offline mock) identifies items + grams
                └─► Nutrition resolver: local Iranian DB ─► USDA FDC (via backend)
                    ─► AI estimate   (source labelled on every item)
                └─► User adjusts grams ─► food log ─► dashboard / analytics
Profile ──► Mifflin-St Jeor calculator ──► 7-day meal plan + weekly workout split
Check-ins + food logs + workouts ──► analytics ──► dynamic adaptation (±300 kcal,
never below BMR) ──► new plan versions ──► printable report for clinic/gym/insurer
```

---

## §1 — Subject, societal/industrial use, revenue potential

| Industry / organisation | Use in this product | How the code serves it today |
|---|---|---|
| Nutrition clinics & hospitals — patient treatment/monitoring (high) | Clinician reviews adherence, weight trend and plan versions | **Report page** (`src/pages/ReportPage.tsx`): printable (PDF) report with profile metrics, daily targets, 14-day calorie/protein adherence, workout count, plateau flag, full plan-version history + non-diagnostic disclaimer |
| Sports clubs & coaches — training/nutrition planning (medium–high) | Coach-supervised programming | Workout plans respect location/equipment/days; completions feed adaptation; report export for coach review |
| Ministry of Health & public bodies — public health, data collection (medium, governmental) | Population-level programme data | All data model fields (profiles, logs, adherence) are structured for aggregation; RLS keeps per-user ownership |
| Insurance companies — risk reduction, wellness discounts (high) | Objective adherence evidence | Report page adherence %s (calorie/protein/workout) over 14 days |
| Food industry & restaurants — targeted marketing, nutrition transparency (medium–high) | Verified per-100g nutrition | USDA-verified macros (`usda_fdc_id`, migration `20261212160000`) give auditable values |
| Corporate wellness — employee productivity (high) | Org wellness dashboards (future B2B tier) | Report export is the per-employee artefact; server tier (FastAPI) is where tenant rollups belong |
| Ordinary users — personal fitness (very high, subscription) | Direct-to-consumer app | This is the shipped product: signup → onboarding → plans → scanner → coach → adaptation |

**Gap found:** the B2B/clinical use-cases in §1 had no artefact — a coach or
clinic could not obtain a shareable record. **Closed by** the Report page.

## §2 — Target market & key differentiator

Markets: sports clubs, nutrition consultancies, fitness clinics, health-app
stores. **Differentiator (keep verbatim, it is now implemented):**

> Personalised nutrition + training plans generated from the user's own
> biometrics, goal and activity level — and **continuously updated from the
> user's recorded progress and feedback**.

Implementation evidence:
- `src/lib/nutrition/calculator.ts` — BMI, Mifflin-St Jeor BMR, TDEE, target
  calories, goal/diet-aware macros, water (pure functions, single source).
- `src/lib/ai/mockProvider.ts` + `geminiProvider.ts` — deterministic offline
  engine and live Gemini engine behind one `AIProvider` interface; plans are
  hard-validated (7 days × 4 meals, daily calories rescaled to ±0% of target,
  allergy/dietary vetoes, never-below-BMR adaptation floor).
- `src/lib/services/adaptation.ts` — `computeAnalytics` (weight delta/weekly
  rate, plateau, adherence, energy/sleep) → `runDynamicAdaptation` writes new
  plan versions and re-targets the profile. Triggered from the Progress page.

## §3 — Project phases

| Phase (PDF) | Status | Evidence |
|---|---|---|
| Research & needs analysis | Done (proposal) | This document; bilingual fa/en requirement drove i18n-first design (LTR/RTL) |
| Analysis & design (features, arch, DB, UI) | Done | `backend/app/models.py` + `db/schema.sql` (10 PostgreSQL tables, FKs/indexes); routes in `src/App.tsx`; AGENTS.md rules |
| Data preparation & model training | **Built this pass** | `ml/datasets.py` (Food-101 download + CAFSD local ingestion), `ml/features.py`, `ml/train.py` |
| Food-recognition model: Food-101 + CAFSD | **Built this pass** | `ml/train.py --food101-root … --cafsd-root …`; CAFSD supplies Iranian dishes (ghormeh sabzi, joojeh kabab, fesenjan…) = competitive advantage |
| Nutrition lookup from USDA FDC API after recognition | **Built this pass** | `backend/app/usda.py` + `src/lib/nutrition/resolver.ts` Tier-2 (`usda_fdc`); key stays server-side |
| Optional web-scraping augmentation (FastFood-style keyword image search) | **Built this pass** | `ml/scrape_images.py` (polite rate-limit, dedup, size/quality filters, copyright note) |
| Testing & evaluation on JFB (verified labels) | **Built this pass** | `ml/evaluate.py` → accuracy/macro-P/R/F1/confusion matrix + CSV; backend pytest suite (8 tests) |
| Deployment & documentation | **Built this pass** | `backend/Dockerfile`, README quickstarts, this file; frontend deploys via existing `vercel.json` |

**Design decision honoured:** calories are *never* estimated from pixels by a
trained regressor. The pipeline is *classify the dish → look up per-100g macros*
(local curated DB first for Iranian coverage, USDA FDC second, vision estimate
last). Each logged item records which tier supplied it (`local_db` / `usda_fdc`
/ `ai_estimate`) — in the UI badges and in `food_logs.items` JSONB.

## §4 — Technology stack

| PDF requirement | Implementation |
|---|---|
| React + TypeScript UI | React 18 + TS + Vite + Tailwind (`package.json`) |
| Python + FastAPI backend | **`backend/`** (new): `app.main` exposes calculator, USDA proxy/resolver, vision quality + recognition, health, and the coach WebSocket |
| PostgreSQL database | **Plain PostgreSQL 16** via SQLAlchemy/psycopg (`DATABASE_URL`); `db/schema.sql` + `db/seed_foods.sql`; provided by `docker-compose.yml`. All data access goes through the backend; ownership scoped by JWT subject (`users.id`) |
| ML / image processing with OpenCV + Python | `backend/app/cv.py` (Laplacian sharpness, brightness classes, colour richness, CLAHE via OpenCV with Pillow fallback) + browser mirror `src/lib/cv/imageProcessor.ts`; recognizer features shared as FEATURE_VERSION 1 |
| Vision/LLM models via API | Gemini provider (`geminiProvider.ts`) with strict JSON schemas + dietary vetoes; deterministic mock engine as fallback |
| JWT authentication | Own auth in `backend/app/security.py`: PBKDF2-HMAC-SHA256 password hashing, HS256 JWT access tokens (`JWT_SECRET`, 7-day expiry), `users` table; `AUTH_DISABLED` is a dev-only seeded-user bypass |
| WebSocket realtime | **`backend/app/main.py` `/api/v1/coach/ws`** + `src/lib/realtime/coachSocket.ts`; frontend tries WS first when `VITE_API_URL` is set, then falls back to the streaming provider chain |

The backend is the single data layer: the frontend talks only to FastAPI
(`VITE_API_URL`, default `http://localhost:8000`), which owns PostgreSQL,
auth and uploads. Graceful degradation lives in the AI tier instead —
Gemini → offline mock engine — so the product never hard-fails on AI errors,
while data persistence is always durable in PostgreSQL.

## §5 — AI/ML techniques used

1. **Rule-based clinical math** — Mifflin-St Jeor BMR, activity multipliers,
   goal deltas (−500/+300/−150/+200 kcal), protein-per-kg macro splits with
   keto/muscle variants, hydration estimate. Pure, unit-tested in both TS
   (via UI) and Python (`backend/tests/test_api.py` asserts hand-computed values).
2. **Supervised food image classification** — 152-d colour/texture descriptor
   (RGB/HSV histograms, 8×8 grey, colour moments, gradients) + StandardScaler
   + LogisticRegression, trained on Food-101 + CAFSD class folders
   (`ml/train.py`). Served by FastAPI (`backend/app/recognizer.py`); when its
   confidence ≥ 0.5 the prediction is passed to the vision LLM as a hint —
   augmentation, never override — and USDA macros are attached server-side.
3. **Vision-language model** — Gemini identifies *all* visible items, portions
   in grams and bilingual summaries under a strict JSON schema; output is
   normalised/clamped and empty detections are rejected.
4. **Plan generation under hard constraints** — calorie rescaling to target,
   allergy/dietary (vegan/vegetarian/keto) veto lists with plant-based
   qualifier handling, equipment-aware workout splits.
5. **Dynamic adaptation (feedback loop)** — 14-day analytics → bounded calorie
   adjustment (±300, floor = BMR) + regenerated, versioned plans; explanation
   text generated in both languages and stored as `adaptation_reason`.
6. **Coach chat** — context-injected (live profile, remaining kcal) LLM
   streaming, with a deterministic server-side rule coach over WebSocket and
   an offline mock as final fallback. Three degradation layers, zero hard fails.

## §6 — References

- Boshell, G. et al. *Food-101 — Mining Discriminative Components…* (Food-101 dataset, ETH Zürich).
- CAFSD dataset documentation (Iranian/Central-Asian food classes) — project dataset source, §3.
- JFB dataset (verified-label evaluation set) — project evaluation source, §3.
- USDA FoodData Central API guide — https://fdc.nal.usda.gov/api-guide.html (nutrient ids 208/203/204/205/291).
- Mifflin, M.D. et al. (1990). A new predictive equation for resting energy expenditure. *Am J Clin Nutr*.
- OpenCV documentation (CLAHE, Laplacian) — https://docs.opencv.org
- FastAPI, React, TypeScript, PostgreSQL, SQLAlchemy, scikit-learn official docs.

## Verification performed (this pass)

| Check | Result |
|---|---|
| `npm run verify` (i18n parity + typecheck + build) | ✅ 324 keys en=fa, build green, Report chunk lazy-loaded |
| `pytest backend/tests` | ✅ 13 passed — on temp SQLite **and** on real PostgreSQL 16 (`FITAI_TEST_DATABASE_URL=postgresql+psycopg://fitai:fitai@localhost:55432/fitai_test`): auth/JWT flow, profile server-side metrics, food-log CRUD + image upload/serving, plan versioning, progress merge-upsert, chat, calculator hand-checked values, USDA fixture parser, vision, WebSocket |
| Docker stack (`docker compose up db`, seed) | ✅ PostgreSQL 16 healthy; `backend/scripts/seed.py` seeded **76 foods + demo user** into the `fitai` database |
| `ml/train.py --demo` | ✅ 400 synthetic images, 10 classes, held-out accuracy 1.0000 (plumbing proof, not real-world accuracy) |
| `ml/evaluate.py --demo` | ✅ accuracy/F1 1.0000 on 120 fresh images, confusion matrix written |
| Real server smoke (`uvicorn` + `/api/v1/health`) | ✅ `food_model_loaded: true` |
| Trained-model serving check | ✅ FastAPI recognizer loads `ml/models/food_model.pkl` and labels demo images |
| Live USDA lookup | ⚠️ Blocked in this sandbox (DNS to `api.nal.usda.gov` fails); client is fixture-tested — set `USDA_FDC_API_KEY` where egress exists |

## Known limits / next steps (honest)

- Demo model accuracy (1.0) is synthetic-data plumbing evidence only. Real
  accuracy requires training on actual Food-101 + CAFSD images
  (`ml/train.py --download-food101 --cafsd-root …`) and evaluating on JFB.
- The deterministic WebSocket coach mirrors the offline mock rules; wiring a
  server-side Gemini key into `backend/app/coach.py` is the production upgrade.
- Tenant rollups (clinic/insurer/corporate dashboards) belong in the FastAPI
  tier on top of the PostgreSQL schema; the per-user Report artefact ships now.
- Meal photos are stored on local disk (`UPLOADS_DIR`, served under `/uploads`);
  production should move them to object storage with signed URLs.
