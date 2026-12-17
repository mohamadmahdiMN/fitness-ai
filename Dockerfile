# Single full-stack image for Railway / any container host:
#   stage 1  Node builds the Vite SPA (same-origin API calls)
#   stage 2  FastAPI + PostgreSQL client serves the API, coach WebSocket, uploads
#            and the built SPA from one port (STATIC_DIR).

# ---------- frontend build ----------
FROM node:22-alpine AS frontend
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY index.html tailwind.config.js postcss.config.js vite.config.ts ./
COPY tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY public ./public
COPY src ./src
# Build-time config (Railway passes service variables as Docker build args).
# VITE_API_URL is intentionally left empty: production builds call the same origin.
ARG VITE_GEMINI_API_KEY=
ARG VITE_GEMINI_MODEL=
ARG VITE_API_URL=
ENV VITE_GEMINI_API_KEY=${VITE_GEMINI_API_KEY} \
    VITE_GEMINI_MODEL=${VITE_GEMINI_MODEL} \
    VITE_API_URL=${VITE_API_URL}
RUN npm run build

# ---------- backend + static SPA ----------
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    STATIC_DIR=/app/dist \
    UPLOADS_DIR=/app/uploads \
    SEED_FOODS_SQL=/app/seed/seed_foods.sql \
    ML_MODEL_PATH=/app/ml/food_model.pkl
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/scripts ./scripts
COPY db/seed_foods.sql ./seed/seed_foods.sql
COPY ml/models/food_model.pkl ./ml/food_model.pkl
COPY --from=frontend /web/dist ./dist
RUN mkdir -p /app/uploads
EXPOSE 8000
# Seed foods + demo account (idempotent), then serve API + SPA on $PORT.
CMD ["sh", "-c", "python scripts/seed.py && exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
