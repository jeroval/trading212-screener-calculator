#!/usr/bin/env python3
"""Écrit un résumé lisible du job GitHub Actions dans son récapitulatif."""

from __future__ import annotations

import os
from pathlib import Path


CHECKS = (
    ("Récupération du dépôt", "CHECKOUT_RESULT"),
    ("Installation Python", "PYTHON_SETUP_RESULT"),
    ("Installation de Chrome", "CHROME_SETUP_RESULT"),
    ("Vues générées", "VIEWS_RESULT"),
    ("Versions des ressources", "ASSETS_RESULT"),
    ("Compilation Python", "COMPILE_RESULT"),
    ("Tests Python", "PYTHON_TESTS_RESULT"),
    ("Tests navigateur", "BROWSER_TESTS_RESULT"),
)


def outcome_label(outcome: str) -> str:
    return {
        "success": "✅ Réussi",
        "failure": "❌ Échec",
        "cancelled": "⏹️ Annulé",
        "skipped": "⏭️ Ignoré",
    }.get(outcome, "— Non exécuté")


def main() -> None:
    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if not summary_path:
        raise SystemExit("GITHUB_STEP_SUMMARY n'est pas défini.")

    rows = "\n".join(
        f"| {name} | {outcome_label(os.environ.get(variable, ''))} |"
        for name, variable in CHECKS
    )
    repository = os.environ.get("GITHUB_REPOSITORY", "")
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    run_url = (
        f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}"
        f"/{repository}/actions/runs/{run_id}"
        if repository and run_id
        else ""
    )
    commit = os.environ.get("COMMIT_SHA", "")
    commit_url = (
        f"{os.environ.get('GITHUB_SERVER_URL', 'https://github.com')}"
        f"/{repository}/commit/{commit}"
        if repository and commit
        else ""
    )
    commit_link = f"[`{commit[:12]}`]({commit_url})" if commit_url else f"`{commit[:12]}`"
    metadata = [
        f"- Branche / tag : `{os.environ.get('BRANCH_NAME', 'inconnu')}`",
        f"- Déclencheur : `{os.environ.get('TRIGGER_EVENT', 'inconnu')}`",
        f"- Plateforme : `{os.environ.get('MATRIX_OS', 'inconnue')}`",
        f"- Python : `{os.environ.get('MATRIX_PYTHON', 'inconnu')}`",
        f"- Chrome : `{os.environ.get('CHROME_VERSION', 'non installé')}`",
        f"- Commit : {commit_link}",
    ]
    if run_url:
        metadata.append(f"- [Ouvrir les logs détaillés de ce job]({run_url})")

    content = "\n".join(
        [
            f"## Contrôles qualité — {os.environ.get('MATRIX_OS', 'plateforme inconnue')} · Python {os.environ.get('MATRIX_PYTHON', '?')}",
            "",
            *metadata,
            "",
            "| Contrôle | Résultat |",
            "|---|---|",
            rows,
            "",
            "Les logs de l’étape en échec contiennent le détail de l’erreur.",
            "",
        ]
    )
    with Path(summary_path).open("a", encoding="utf-8") as summary_file:
        summary_file.write(content)


if __name__ == "__main__":
    main()
