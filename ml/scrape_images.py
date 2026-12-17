"""Optional image augmentation by keyword search (PDF §3, FastFood-style method).

Searches a public image index (DuckDuckGo HTML endpoint) for a dish keyword,
downloads the top results into <out>/<class_name>/, deduplicates by content
hash, and keeps only decodable JPEG/PNG/WebP files under --max-bytes.

    python ml/scrape_images.py --keywords "ghormeh sabzi" "جوجه کباب" --per-keyword 30

Respect site terms and copyright: scraped images are for local research/training
only; redistribute only with the rights holders' permission. This tool is a
data-collection aid, not a production dependency — the app never scrapes at runtime.
"""
from __future__ import annotations

import argparse
import hashlib
import html
import io
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from PIL import Image  # noqa: E402

USER_AGENT = "Mozilla/5.0 (FitAI research dataset builder; local training use only)"
SEARCH_ENDPOINT = "https://duckduckgo.com/html/?q={query}+filetype%3Ajpg"


def _fetch(url: str, timeout: float = 20.0) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:  # noqa: S310 - explicit research tool
        return resp.read()


def search_image_urls(keyword: str, limit: int) -> list[str]:
    raw = _fetch(SEARCH_ENDPOINT.format(query=urllib.parse.quote(keyword))).decode("utf-8", "ignore")
    urls = re.findall(r'class="result__image"[^>]*src="([^"]+)"', raw)
    if not urls:
        urls = re.findall(r'(https?://[^\s"\'<>]+\.(?:jpg|jpeg|png|webp))', raw)
    seen: list[str] = []
    for url in urls:
        url = html.unescape(url)
        if url not in seen:
            seen.append(url)
        if len(seen) >= limit:
            break
    return seen


def collect(keyword: str, out_dir: Path, per_keyword: int = 20, max_bytes: int = 5_000_000,
            delay: float = 1.0) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    saved, hashes = 0, set()
    for url in search_image_urls(keyword, per_keyword * 2):
        if saved >= per_keyword:
            break
        time.sleep(delay)  # polite rate limiting
        try:
            data = _fetch(url)
        except Exception:
            continue
        if len(data) > max_bytes:
            continue
        digest = hashlib.sha256(data).hexdigest()
        if digest in hashes:
            continue
        try:
            with Image.open(io.BytesIO(data)) as img:
                if img.width < 64 or img.height < 64:
                    continue
                img.convert("RGB").save(out_dir / f"{keyword.replace(' ', '_')}_{saved:03d}.jpg", quality=88)
        except Exception:
            continue
        hashes.add(digest)
        saved += 1
    return saved


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--keywords", nargs="+", required=True, help="dish names, e.g. 'ghormeh sabzi'")
    ap.add_argument("--out", type=Path, default=Path(__file__).resolve().parent / "data" / "scraped")
    ap.add_argument("--per-keyword", type=int, default=20)
    args = ap.parse_args()
    total = 0
    for keyword in args.keywords:
        slug = keyword.strip().lower().replace(" ", "_")
        n = collect(keyword, args.out / slug, per_keyword=args.per_keyword)
        print(f"{keyword}: saved {n} images -> {args.out / slug}")
        total += n
    print(f"Done: {total} images")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
