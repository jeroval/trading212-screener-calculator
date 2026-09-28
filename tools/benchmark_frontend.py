#!/usr/bin/env python3
"""Mesure le parsing CSV et la création des clés sans fixer de seuil fragile."""

from __future__ import annotations

import argparse
import html
import json
import re
import subprocess
import tempfile
from pathlib import Path

from run_browser_tests import browser_binary


ROOT = Path(__file__).resolve().parent.parent
PAGE = ROOT / "tools" / "benchmark-data.html"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--rows", type=int, default=10_000, help="Nombre de lignes synthétiques (maximum 250 000).")
    args = parser.parse_args()
    rows = max(1, min(args.rows, 250_000))
    with tempfile.TemporaryDirectory(prefix="portfolio-benchmark-") as profile:
        completed = subprocess.run([
            browser_binary(), "--headless=new", "--disable-gpu", "--no-sandbox",
            "--no-first-run", "--no-default-browser-check", "--allow-file-access-from-files",
            f"--user-data-dir={profile}", "--dump-dom", f"{PAGE.resolve().as_uri()}?rows={rows}",
        ], cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60, check=False)
    match = re.search(r'<pre id="results">([^<]+)</pre>', completed.stdout)
    if completed.returncode or not match:
        raise SystemExit(completed.stderr or "Résultat du benchmark introuvable.")
    result = json.loads(html.unescape(match.group(1)))
    if result["rows"] != rows or result["uniqueKeys"] != rows:
        raise SystemExit(f"Invariant du benchmark invalide : {result}")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
