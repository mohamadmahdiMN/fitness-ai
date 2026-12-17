"""Runtime configuration, read from environment variables (see backend/.env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BACKEND_DIR.parent


def _bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    app_name: str = "FitAI FastAPI Backend"
    version: str = "1.0.0"

    # Plain PostgreSQL (PDF §4). docker-compose.yml provides the default pair.
    database_url: str = field(
        default_factory=lambda: os.getenv(
            "DATABASE_URL", "postgresql+psycopg://fitai:fitai@localhost:5432/fitai"
        ).strip()
    )

    # JWT (HS256) for our own auth. Set a long random JWT_SECRET in production.
    jwt_secret: str = field(
        default_factory=lambda: os.getenv("JWT_SECRET", "fitai-dev-secret-change-in-production").strip()
    )
    jwt_expire_minutes: int = field(
        default_factory=lambda: int(os.getenv("JWT_EXPIRE_MINUTES", "10080"))  # 7 days
    )
    # Local development only: accept requests without a token as a seeded dev user.
    auth_disabled: bool = field(default_factory=lambda: _bool("AUTH_DISABLED", False))

    # Google Gemini (server-side coach). docker-compose maps VITE_GEMINI_API_KEY -> GEMINI_API_KEY.
    gemini_api_key: str = field(default_factory=lambda: os.getenv("GEMINI_API_KEY", "").strip())
    gemini_model: str = field(
        default_factory=lambda: (os.getenv("GEMINI_MODEL", "").strip() or "gemini-3.5-flash-lite")
    )

    # USDA FoodData Central. Free key: https://fdc.nal.usda.gov/api-key-signup
    usda_api_key: str = field(default_factory=lambda: os.getenv("USDA_FDC_API_KEY", "").strip())
    usda_base_url: str = field(
        default_factory=lambda: os.getenv("USDA_FDC_BASE_URL", "https://api.nal.usda.gov/fdc/v1").strip()
    )

    # Trained food-recognition model produced by ml/train.py (Food-101 + CAFSD).
    ml_model_path: str = field(
        default_factory=lambda: os.getenv(
            "ML_MODEL_PATH", str(REPO_DIR / "ml" / "models" / "food_model.pkl")
        ).strip()
    )

    # Uploaded meal photos (food-log images). Served read-only under /uploads.
    uploads_dir: str = field(
        default_factory=lambda: os.getenv("UPLOADS_DIR", str(BACKEND_DIR / "uploads")).strip()
    )

    cors_origins: tuple[str, ...] = field(
        default_factory=lambda: tuple(
            o.strip()
            for o in os.getenv("CORS_ORIGINS", "http://localhost:5173,http://localhost:4173").split(",")
            if o.strip()
        )
    )

    @property
    def usda_configured(self) -> bool:
        return bool(self.usda_api_key)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
