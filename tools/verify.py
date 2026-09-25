#!/usr/bin/env python3
"""Exécute tous les contrôles reproductibles du dépôt."""

from __future__ import annotations

import argparse
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


def run(label: str, *command: str) -> None:
    print(f"\n== {label} ==", flush=True)
    completed = subprocess.run(command, cwd=ROOT, check=False)
    if completed.returncode:
        raise SystemExit(completed.returncode)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--skip-browser",
        action="store_true",
        help="Ignorer les tests JavaScript exécutés dans Chromium/Edge.",
    )
    args = parser.parse_args()
    python = sys.executable
    run("Vues générées", python, "tools/build_views.py", "--check")
    run("Empreinte des ressources", python, "tools/sync_asset_version.py", "--check")
    run("Compilation Python", python, "-m", "compileall", "-q", "server", "tools", "tests")
    run("Tests Python", python, "-m", "unittest", "discover", "-s", "tests", "-v")
    browser_runner = ROOT / "tools" / "run_browser_tests.py"
    if not args.skip_browser and browser_runner.exists():
        run("Tests JavaScript dans le navigateur", python, str(browser_runner))
    print("\nTous les contrôles sont réussis.")


if __name__ == "__main__":
    main()
