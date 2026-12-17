"""Test harness: real JWT auth against a throwaway database.

Default DB is a temp SQLite file. Set FITAI_TEST_DATABASE_URL to a PostgreSQL
URL (e.g. postgresql+psycopg://fitai:fitai@localhost:5432/fitai_test) to run
the identical suite against real PostgreSQL — tables are dropped/recreated.
"""
import os
import sys
import tempfile
import uuid
from pathlib import Path

_tmp_db = Path(tempfile.mkdtemp()) / "fitai-test.db"
os.environ.setdefault("DATABASE_URL", os.getenv("FITAI_TEST_DATABASE_URL", f"sqlite:///{_tmp_db}"))
os.environ["JWT_SECRET"] = "test-secret-for-pytest-only-0123456789abcdef"
os.environ["AUTH_DISABLED"] = "false"
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, get_engine, init_db  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _database():
    engine = get_engine()
    Base.metadata.drop_all(engine)
    init_db()
    yield
    Base.metadata.drop_all(engine)


@pytest.fixture(scope="session")
def client() -> TestClient:
    return TestClient(app)


def _signup(client: TestClient) -> dict:
    email = f"user-{uuid.uuid4().hex[:10]}@test.local"
    res = client.post("/api/v1/auth/signup", json={"email": email, "password": "password123"})
    assert res.status_code == 201, res.text
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(scope="session")
def auth_headers(client) -> dict:
    return _signup(client)


@pytest.fixture()
def fresh_headers(client) -> dict:
    """A brand-new user per test (isolation checks)."""
    return _signup(client)


@pytest.fixture()
def sample_image_bytes() -> bytes:
    import io

    import numpy as np
    from PIL import Image

    rng = np.random.default_rng(7)
    arr = rng.integers(90, 170, size=(96, 96, 3), dtype=np.uint8)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")
    return buf.getvalue()
