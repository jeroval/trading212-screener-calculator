#!/usr/bin/env python3
"""Calcule et synchronise l'empreinte des ressources servies au navigateur."""

from __future__ import annotations

import argparse
import hashlib
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
INDEX = ROOT / "index.html"
SHELL = ROOT / "assets" / "js" / "shell.js"
ASSET_DIRECTORIES = (ROOT / "assets" / "css", ROOT / "assets" / "js", ROOT / "src" / "views")
SHELL_VERSION_PATTERN = re.compile(r"(const ASSET_VERSION = ')[^']+(';)")
QUERY_VERSION_PATTERN = re.compile(r"(\?v=)[^\"']+")
TEXT_SUFFIXES = {".css", ".html", ".js"}


def source_files() -> list[Path]:
    return sorted(
        path
        for directory in ASSET_DIRECTORIES
        for path in directory.rglob("*")
        if path.is_file()
    )


def expected_version() -> str:
    digest = hashlib.sha256()
    for path in source_files():
        content = path.read_bytes()
        if path.suffix.lower() in TEXT_SUFFIXES:
            content = content.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
        if path == SHELL:
            content = SHELL_VERSION_PATTERN.sub(r"\1<fingerprint>\2", content.decode("utf-8")).encode("utf-8")
        digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(content)
        digest.update(b"\0")
    return f"asset-{digest.hexdigest()[:12]}"


def current_versions() -> tuple[str | None, set[str]]:
    shell_match = SHELL_VERSION_PATTERN.search(SHELL.read_text(encoding="utf-8"))
    index_versions = set(re.findall(r"\?v=([^\"']+)", INDEX.read_text(encoding="utf-8")))
    return shell_match.group(0).split("'")[1] if shell_match else None, index_versions


def update(version: str) -> None:
    shell = SHELL_VERSION_PATTERN.sub(rf"\g<1>{version}\g<2>", SHELL.read_text(encoding="utf-8"))
    index = QUERY_VERSION_PATTERN.sub(rf"\g<1>{version}", INDEX.read_text(encoding="utf-8"))
    SHELL.write_text(shell, encoding="utf-8", newline="")
    INDEX.write_text(index, encoding="utf-8", newline="")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Échouer si l'empreinte n'est pas synchronisée.")
    parser.add_argument("--print", dest="print_only", action="store_true", help="Afficher seulement l'empreinte attendue.")
    args = parser.parse_args()
    version = expected_version()
    if args.print_only:
        print(version)
        return
    current_shell, current_index = current_versions()
    synchronized = current_shell == version and current_index == {version}
    if args.check:
        if not synchronized:
            raise SystemExit(
                f"Empreinte obsolète : attendu {version}, shell={current_shell}, index={sorted(current_index)}. "
                "Exécutez tools/sync_asset_version.py."
            )
        print(f"Empreinte des ressources à jour : {version}")
        return
    update(version)
    print(f"Empreinte des ressources synchronisée : {version}")


if __name__ == "__main__":
    main()
