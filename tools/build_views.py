#!/usr/bin/env python3
"""Génère le paquet de vues utilisé lorsque index.html est ouvert en file://."""

import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "views"
OUTPUT = ROOT / "assets" / "js" / "generated" / "views-bundle.js"


def main() -> None:
    pages = {
        path.stem: path.read_text(encoding="utf-8")
        for path in sorted(VIEWS.rglob("*.html"))
    }
    content = (
        "// Fichier généré par tools/build_views.py. Ne pas modifier manuellement.\n"
        "window.PORTFOLIO_VIEWS = "
        + json.dumps(pages, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    OUTPUT.write_text(content, encoding="utf-8")
    print(f"{len(pages)} vues écrites dans {OUTPUT.name}")


if __name__ == "__main__":
    main()
