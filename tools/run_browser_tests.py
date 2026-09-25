#!/usr/bin/env python3
"""Exécute les tests JavaScript sans dépendance npm dans Chromium ou Edge."""

from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
TEST_PAGES = tuple(sorted((ROOT / "tests" / "browser").glob("*.html")))


def browser_binary() -> str:
    candidates = [
        os.environ.get("BROWSER_BINARY"),
        shutil.which("chrome"),
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        shutil.which("msedge"),
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return str(candidate)
    raise SystemExit(
        "Aucun navigateur Chromium/Edge trouvé. Définissez BROWSER_BINARY ou utilisez --skip-browser."
    )


def main() -> None:
    executable = browser_binary()
    if not TEST_PAGES:
        raise SystemExit("Aucune page de test navigateur trouvée.")
    for test_page in TEST_PAGES:
        with tempfile.TemporaryDirectory(prefix="portfolio-browser-tests-") as profile:
            command = [
                executable,
                "--headless=new",
                "--disable-gpu",
                "--no-sandbox",
                "--no-first-run",
                "--no-default-browser-check",
                "--allow-file-access-from-files",
                f"--user-data-dir={profile}",
                "--dump-dom",
                test_page.resolve().as_uri(),
            ]
            completed = subprocess.run(
                command,
                cwd=ROOT,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=60,
                check=False,
            )
        output = completed.stdout
        print(f"\n-- {test_page.name} --")
        if completed.returncode or 'data-status="passed"' not in output or "0 failure(s)" not in output:
            print(output)
            if completed.stderr:
                print(completed.stderr)
            raise SystemExit(completed.returncode or 1)
        result_start = output.find('<pre id="results">')
        result_end = output.find("</pre>", result_start)
        summary = output[result_start:result_end].replace('<pre id="results">', "")
        print(summary)


if __name__ == "__main__":
    main()
