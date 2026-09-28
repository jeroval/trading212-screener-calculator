#!/usr/bin/env python3
"""Installe le Chrome Headless Shell stable de Chrome for Testing pour la CI."""

from __future__ import annotations

import json
import os
import platform
import shutil
import stat
import tempfile
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath


RELEASES_URL = (
    "https://googlechromelabs.github.io/chrome-for-testing/"
    "last-known-good-versions-with-downloads.json"
)


def platform_id() -> str:
    system = platform.system()
    machine = platform.machine().lower()
    if system == "Linux" and machine in {"x86_64", "amd64"}:
        return "linux64"
    if system == "Windows" and machine in {"amd64", "x86_64"}:
        return "win64"
    raise SystemExit(f"Chrome Headless Shell non pris en charge : {system} {machine}")


def write_github_output(name: str, value: str) -> None:
    output_path = os.environ.get("GITHUB_OUTPUT")
    if output_path:
        with Path(output_path).open("a", encoding="utf-8") as output:
            output.write(f"{name}={value}\n")


def main() -> None:
    target_platform = platform_id()
    request = urllib.request.Request(RELEASES_URL, headers={"User-Agent": "portfolio-browser-tests"})
    with urllib.request.urlopen(request, timeout=45) as response:
        release_data = json.load(response)

    stable = release_data["channels"]["Stable"]
    version = stable["version"]
    downloads = stable["downloads"]["chrome-headless-shell"]
    download_url = next(
        (item["url"] for item in downloads if item["platform"] == target_platform),
        None,
    )
    if not download_url:
        raise SystemExit(f"Aucun Chrome Headless Shell {version} pour {target_platform}.")

    runner_temp = Path(os.environ.get("RUNNER_TEMP", tempfile.gettempdir()))
    runner_temp.mkdir(parents=True, exist_ok=True)
    install_root = Path(tempfile.mkdtemp(prefix="portfolio-headless-shell-", dir=runner_temp))
    archive_path = install_root / "chrome-headless-shell.zip"
    extract_root = install_root / "browser"
    extract_root.mkdir()

    download_request = urllib.request.Request(
        download_url,
        headers={"User-Agent": "portfolio-browser-tests"},
    )
    with urllib.request.urlopen(download_request, timeout=120) as response:
        with archive_path.open("wb") as archive_file:
            shutil.copyfileobj(response, archive_file, length=1024 * 1024)

    with zipfile.ZipFile(archive_path) as archive:
        for member in archive.infolist():
            relative_path = PurePosixPath(member.filename)
            if (
                relative_path.is_absolute()
                or ".." in relative_path.parts
                or "\\" in member.filename
                or (relative_path.parts and ":" in relative_path.parts[0])
            ):
                raise SystemExit(f"Chemin inattendu dans l’archive Chrome : {member.filename!r}")
        archive.extractall(extract_root)
    archive_path.unlink()

    executable_name = "chrome-headless-shell.exe" if os.name == "nt" else "chrome-headless-shell"
    executable = next(extract_root.rglob(executable_name), None)
    if not executable or not executable.is_file():
        raise SystemExit(f"Exécutable {executable_name} introuvable dans l’archive Chrome.")
    if os.name != "nt":
        executable.chmod(executable.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)

    print(f"Chrome Headless Shell installé : {version}", flush=True)
    print(f"Navigateur utilisé : {executable}", flush=True)
    write_github_output("chrome-version", version)
    write_github_output("chrome-path", str(executable))


if __name__ == "__main__":
    main()
