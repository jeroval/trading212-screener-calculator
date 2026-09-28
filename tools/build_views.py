#!/usr/bin/env python3
"""Génère ou vérifie le paquet de vues utilisé en mode ``file://``."""

import argparse
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "views"
OUTPUT = ROOT / "assets" / "js" / "generated" / "views-bundle.js"


def build_content() -> str:
    pages = {
        path.stem: path.read_text(encoding="utf-8")
        for path in sorted(VIEWS.rglob("*.html"))
    }
    return (
        "// Fichier généré par tools/build_views.py. Ne pas modifier manuellement.\n"
        "window.PORTFOLIO_VIEWS = "
        + json.dumps(pages, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Vérifier le paquet sans modifier le fichier généré.",
    )
    args = parser.parse_args()
    content = build_content()
    if args.check:
        current = OUTPUT.read_text(encoding="utf-8") if OUTPUT.exists() else ""
        if current != content:
            raise SystemExit(
                "Le paquet de vues est obsolète. Exécutez : py -3 tools/build_views.py"
            )
        print("Paquet de vues à jour")
        return
    with OUTPUT.open("w", encoding="utf-8", newline="") as output:
        output.write(content)
    print(f"Paquet de vues écrit dans {OUTPUT.name}")


if __name__ == "__main__":
    main()
