# FitAI — AI Nutrition & Fitness Coach (FA/EN, RTL/LTR)

Personalised meal plans, workout programs, AI food-photo scanning and a live
AI coach — in Persian (RTL, default) and English (LTR). Full mapping of the
project specification (PDF §1–§6) to this codebase: [`docs/PROJECT_ANALYSIS.md`](docs/PROJECT_ANALYSIS.md).

## Features

- **Onboarding → scientific targets**: BMI, Mifflin-St Jeor BMR, TDEE, goal
  calories, macros and hydration from `src/lib/nutrition/calculator.ts`.
- **7-day meal plan + weekly workout split** (Gemini when `VITE_GEMINI_API_KEY`
  is set, deterministic offline engine otherwise; allergies/diets enforced,
  calories rescaled to target).
- **Food scanner**: OpenCV-style photo quality gate → trained Food-101/CAFSD
  recognizer hint (FastAPI) → vision LLM items → three-tier nutrition
  resolution — **local Iranian DB → USDA FoodData Central → AI estimate** —
  every item labelled by source. Adjust grams, confirm to the daily diary.
- **Dynamic adaptation**: daily check-ins + food/workout logs feed 14-day
  analytics; the AI adjusts calories (±300, never below BMR) and regenerates
  versioned plans with explanations in both languages.
- **AI coach chat**: live-profile-aware; streams over the FastAPI WebSocket
  when the backend is configured, with provider/mock fallbacks.
- **Health report** (`/report`): printable summary for clinics, coaches,
  insurers and corporate wellness — targets, 14-day adherence, plan history.

## Architecture

```
React+TS (Vite) ──► FastAPI backend ──► PostgreSQL (system of record)
                        │                users · profiles · food_items · food_logs
Gemini API (optional) ◄─┘                plans · progress · chat (+ uploads dir)
            ├── /auth/signup|login|me     (own JWT, PBKDF2 password hashing)
            ├── /nutrition/calculate      (Mifflin-St Jeor port)
            ├── /foods/usda/search|resolve  (USDA FDC, server-side key)
            ├── /vision/quality|recognize   (OpenCV + trained model)
            └── /coach/ws                 (WebSocket token streaming)
ML pipeline (ml/): Food-101 + CAFSD → features → sklearn → models/food_model.pkl
                   JFB-style evaluation → reports/
```

Database: **plain PostgreSQL** (PDF §4) — no hosted BaaS. `docker compose up`
starts PostgreSQL 16 + the backend (seeded foods + demo account).

## Quickstart

### Frontend

```bash
npm install
cp .env.example .env   # VITE_API_URL (backend); Gemini key optional
npm run dev            # http://localhost:5173
```

Quality gates (must pass): `npm run verify`
(i18n parity en=fa → typecheck → production build).

### Backend + PostgreSQL (FastAPI)

Easiest — everything in Docker (Postgres on host port 55432, backend on 8000,
foods + demo account seeded automatically):

```bash
docker compose up            # demo login: demo@fitai.local / FitAI-Demo-2026!x
```

Or manually against any PostgreSQL 16:

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows; source .venv/bin/activate on macOS/Linux
pip install -r requirements.txt
copy .env.example .env        # DATABASE_URL=postgresql+psycopg://fitai:fitai@localhost:5432/fitai
python scripts/seed.py        # tables + 76 foods + demo user
uvicorn app.main:app --reload --port 8000
pytest tests -q               # 13 tests (SQLite temp DB by default)
# Against real PostgreSQL:
#   $env:FITAI_TEST_DATABASE_URL="postgresql+psycopg://fitai:fitai@localhost:55432/fitai_test"; pytest tests -q
```

### ML food recognizer

```bash
# Demo (synthetic data, seconds — proves the pipeline + serving contract):
python ml/train.py --demo
python ml/evaluate.py --demo     # fresh held-out set, macro F1 + confusion matrix

# Real training (Food-101 download + local CAFSD folder, class-per-folder layout):
backend\.venv\Scripts\python ml/train.py --download-food101 --cafsd-root data/cafsd
backend\.venv\Scripts\python ml/evaluate.py --data-root data/jfb

# Optional augmentation by keyword image search (FastFood-style):
python ml/scrape_images.py --keywords "ghormeh sabzi" "جوجه کباب" --per-keyword 30
```

Outputs: `ml/models/food_model.pkl` (served by the backend when present),
`ml/reports/train_metrics.json`, `ml/reports/eval_metrics.json` + `eval_confusion.csv`.

### Database

Plain PostgreSQL. Canonical schema: `backend/app/models.py` (SQLAlchemy);
`db/schema.sql` is the generated DDL for inspection/psql provisioning.
`db/seed_foods.sql` holds the 76 curated bilingual foods. Tables are created
idempotently on backend startup; `backend/scripts/seed.py` seeds foods + demo user.

## Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_GEMINI_API_KEY`, `VITE_GEMINI_MODEL` | frontend `.env` | Live AI (empty = offline mock) |
| `VITE_API_URL` | frontend `.env` | FastAPI backend base URL (default `http://localhost:8000`) |
| `DATABASE_URL` | backend `.env` | PostgreSQL connection string |
| `JWT_SECRET` | backend `.env` | Signs our JWT access tokens |
| `AUTH_DISABLED` | backend `.env` | Local-dev only token bypass (seeded dev user) |
| `USDA_FDC_API_KEY` | backend `.env` | USDA FoodData Central (server-side only) |
| `ML_MODEL_PATH` | backend `.env` | Trained recognizer path |

Never expose Gemini/USDA keys from the browser in production — proxy them
through the FastAPI backend (USDA already works this way).

## Project structure

```
src/            React app (pages, i18n en/fa, AI providers, services)
backend/        FastAPI service (auth/JWT, CRUD, USDA, vision, WS) + pytest + Dockerfile
ml/             Dataset download/ingestion, feature extraction, train/evaluate/scrape
db/             schema.sql (generated DDL) + seed_foods.sql (76 curated foods)
docker-compose.yml  PostgreSQL 16 + backend stack
docs/           PROJECT_ANALYSIS.md — spec (§1–§6) → implementation evidence
scripts/        check-i18n quality gate
```
