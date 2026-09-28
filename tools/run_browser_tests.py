#!/usr/bin/env python3
"""Exécute les tests JavaScript sans dépendance npm dans Chromium ou Edge."""

from __future__ import annotations

import html
import os
import re
import signal
import shutil
import subprocess
import tempfile
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
TEST_PAGES = tuple(sorted((ROOT / "tests" / "browser").glob("*.html")))


def run_with_timeout(command: list[str], timeout: int) -> subprocess.CompletedProcess[str]:
    options: dict[str, object] = {"cwd": ROOT}
    if os.name == "nt":
        options["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        options["start_new_session"] = True

    with (
        tempfile.TemporaryFile(mode="w+t", encoding="utf-8", errors="replace") as stdout_file,
        tempfile.TemporaryFile(mode="w+t", encoding="utf-8", errors="replace") as stderr_file,
    ):
        process = subprocess.Popen(command, stdout=stdout_file, stderr=stderr_file, **options)
        try:
            returncode = process.wait(timeout=timeout)
        except subprocess.TimeoutExpired as error:
            if os.name == "nt":
                try:
                    subprocess.run(
                        ["taskkill", "/PID", str(process.pid), "/T", "/F"],
                        capture_output=True,
                        timeout=10,
                        check=False,
                    )
                except (OSError, subprocess.TimeoutExpired):
                    pass
            else:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass

            if process.poll() is None:
                process.kill()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
            stdout_file.seek(0)
            stderr_file.seek(0)
            error.stdout = stdout_file.read()
            error.stderr = stderr_file.read()
            raise

        stdout_file.seek(0)
        stderr_file.seek(0)
        return subprocess.CompletedProcess(
            command,
            returncode,
            stdout_file.read(),
            stderr_file.read(),
        )


def captured_text(output: str | bytes | None) -> str:
    if isinstance(output, bytes):
        return output.decode("utf-8", errors="replace")
    return output or ""


def browser_binary() -> str:
    configured = os.environ.get("BROWSER_BINARY")
    if configured:
        if Path(configured).is_file():
            return configured
        raise SystemExit(f"BROWSER_BINARY pointe vers un fichier introuvable : {configured}")

    candidates = [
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
    print(f"Navigateur utilisé : {executable}", flush=True)
    version: subprocess.CompletedProcess[str] | None = None
    version_output = os.environ.get("BROWSER_VERSION", "").strip()
    if not version_output:
        try:
            version = run_with_timeout([executable, "--version"], timeout=15)
        except (OSError, subprocess.TimeoutExpired):
            version = None
        version_output = (version.stdout or version.stderr).strip() if version else ""
    print(f"Version du navigateur : {version_output or 'inconnue'}", flush=True)
    if version and version.returncode:
        raise SystemExit(f"La commande --version du navigateur a échoué (code {version.returncode}).")

    for test_page in TEST_PAGES:
        started = time.monotonic()
        print(f"\n-- {test_page.name} --", flush=True)
        try:
            with tempfile.TemporaryDirectory(prefix="portfolio-browser-tests-") as profile:
                command = [
                    executable,
                    "--disable-gpu",
                    "--no-sandbox",
                    "--no-first-run",
                    "--no-default-browser-check",
                    "--disable-background-networking",
                    "--disable-component-update",
                    "--disable-extensions",
                    "--disable-sync",
                    "--disable-background-mode",
                    "--allow-file-access-from-files",
                    f"--user-data-dir={profile}",
                    "--dump-dom",
                    test_page.resolve().as_uri(),
                ]
                if "headless-shell" not in Path(executable).name.lower():
                    command.insert(1, "--headless=new")
                completed = run_with_timeout(command, timeout=60)
        except subprocess.TimeoutExpired as error:
            duration = time.monotonic() - started
            print(f"Délai dépassé pour {test_page.name} après {duration:.2f} s (limite : 60 s).")
            if error.stdout:
                print("Sortie partielle du navigateur :")
                print(captured_text(error.stdout)[:12000])
            if error.stderr:
                print("Sortie d’erreur partielle du navigateur :")
                print(captured_text(error.stderr)[:12000])
            raise SystemExit(1) from error
        output = completed.stdout
        duration = time.monotonic() - started
        if completed.returncode or 'data-status="passed"' not in output or "0 failure(s)" not in output:
            print(f"Échec de {test_page.name} après {duration:.2f} s (code navigateur {completed.returncode}).")
            results = re.search(r'<pre\b[^>]*id="results"[^>]*>(.*?)</pre>', output, flags=re.DOTALL)
            if results:
                print(html.unescape(results.group(1)))
            elif output:
                print("Sortie HTML du navigateur (début) :")
                print(output[:12000])
            if completed.stderr:
                print("Sortie d’erreur du navigateur :")
                print(completed.stderr[:12000])
            raise SystemExit(completed.returncode or 1)
        result_start = output.find('<pre id="results">')
        result_end = output.find("</pre>", result_start)
        summary = html.unescape(output[result_start + len('<pre id="results">'):result_end])
        print(f"Réussi en {duration:.2f} s — {summary.splitlines()[-1] if summary else 'résultat vide'}")
        print(summary)


if __name__ == "__main__":
    main()
