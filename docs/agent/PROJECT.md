# Portfolio Studio — point de reprise agent

Repères courts pour reprendre le travail. Vérifier l’état du dépôt et les fichiers concernés avant de s’appuyer sur ces notes.

## Projet et limites

- Application locale d’analyse d’exports Trading 212 ; le dépôt précise qu’elle n’est ni officielle ni un service géré.
- Interface HTML/CSS/JavaScript classique, sans compilation JavaScript. Le connecteur local est écrit en Python.
- Les jeux CSV et API sont séparés. Le projet ne place, ne modifie et n’annule aucun ordre.
- Pour les essais, utiliser des données fictives ou synthétiques. Ne pas exposer ni versionner exports personnels, secrets ou journaux locaux.

## Repères de travail

- Architecture, modules, ordre de chargement et fichiers générés : [`docs/architecture.md`](../architecture.md).
- Usage, démarrage et contexte produit : [`README.md`](../../README.md).
- Contrôles de contribution et données de test : [`CONTRIBUTING.md`](../../CONTRIBUTING.md).
- Connecteur, sécurité et confidentialité : `SECURITY.md`, `PRIVACY.md` et `docs/api-contract.md`.
- Fiscalité : lire `docs/fiscal-dashboard-methodology.md` avec le skill `fiabilite-financiere`.
- Cycle d’amélioration et mémoire : [`docs/amelioration-continue.md`](../amelioration-continue.md). Ne pas y ajouter les tâches ordinaires sans apprentissage réutilisable.

## Instructions et skills IA

- Socle **V0.4.0** : `AGENTS.md`, `AGENT_SYSTEM.md` et les trois modules gouvernés `docs/agent/reference/{BOOTSTRAP,ENGINEERING,LEARNING}.md`. Lire le module concerné via le routage d’`AGENT_SYSTEM.md` ; ne pas charger les trois à chaque tâche.
- `AGENT_SYSTEM.md` est lu par renvoi explicite d’`AGENTS.md` ; son nom seul ne garantit pas sa découverte par le client.
- Les skills locaux sont dans `.agents/skills/` : `amelioration-continue`, `decouverte-produit`, `fiabilite-financiere` et `revue-parcours`. Utiliser seulement celui dont le périmètre correspond.
- `.github/agents/creation-valeur.agent.md` est un agent personnalisé ciblant VS Code ; ce n’est pas un skill Codex.
- Les règles, skills et mémoires IA sans données sensibles peuvent être versionnés avec le projet. Garder les clés, secrets, exports réels, journaux et réglages personnels hors du dépôt.

### Couverture de l'environnement de développement

| Capacité | Chemin ou commande | État et preuve |
|---|---|---|
| Démarrage et validation | `README.md`, `tools/verify.py` | Présents ; validation complète définie. |
| Commandes VS Code | `.vscode/tasks.json` | Diagnostic, génération des vues, serveur local et vérification qualité ; les mêmes scripts servent à la CLI/CI. Syntaxe vérifiée, essai dans l'interface VS Code non effectué. |
| CI GitHub | `.github/workflows/quality.yml` | Matrice Python 3.10/3.14 sur Ubuntu/Windows ; résultat distant à vérifier sur GitHub. |
| Instructions et skills | Cinq fichiers gouvernés et `.agents/skills/` | Cohérence structurelle contrôlée par `tests/test_agent_environment.py` ; chargement effectif par d'autres clients non établi. |
| Dépendances et intégrations externes | Aucun ajout par cette mise à jour | Connexion Codex/MCP, confiance du workspace et réglages distants ne sont pas établis par les fichiers du dépôt. |

## Commandes reproductibles

```powershell
# Vérification complète prévue par la CI, navigateur requis pour le dernier volet
py -3 -X faulthandler tools/verify.py

# Isoler les contrôles Python et les vues si le navigateur manque
py -3 -X faulthandler tools/verify.py --skip-browser

# Après modification d’une vue source
py -3 tools/build_views.py
py -3 tools/sync_asset_version.py
```

Pour une vue, modifier `src/views/`, puis régénérer les fichiers dérivés ; ne pas éditer `assets/js/generated/` directement. Le contrôle complet comprend vues, empreintes, compilation Python, tests Python et tests navigateur.

## Référence d’initialisation

Le 29 septembre 2026, `py -3 -X faulthandler tools/verify.py` a réussi localement sous Windows, Python 3.14.7 et Chrome Headless Shell 154.0.8037.57. Cela ne valide pas les autres lignes de la matrice GitHub Actions ni les usages réels ; relancer les contrôles pertinents après toute modification.
