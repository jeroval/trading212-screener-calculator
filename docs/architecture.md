# Architecture de Portfolio Studio

Ce document sert de point d’entrée aux personnes qui découvrent le projet. L’application reste volontairement sans étape de compilation JavaScript ; les lanceurs démarrent seulement le connecteur local et ouvrent le navigateur.

## Organisation des dossiers

```text
.
├── assets/
│   ├── css/                      # base, fonctionnalités et responsive
│   └── js/
│       ├── app/                  # logique applicative par domaine
│       ├── generated/            # fichiers produits automatiquement
│       ├── translations/         # catalogues de libellés par langue
│       ├── i18n.js               # moteur de traduction
│       └── shell.js              # navigation et chargement
├── docs/                         # documentation technique
├── server/                       # serveur local et API Trading 212
├── src/views/
│   ├── dashboard/                # synthèse, performance et portefeuille
│   ├── data/                     # sources, imports et diagnostic API
│   ├── analytics/                # activité, carte, frais et revenus
│   └── planning/                 # projections, fiscalité et rééquilibrage
├── tests/                        # tests unitaires et d’intégration
├── tools/                        # outils de développement
├── index.html                    # point d’entrée technique du navigateur
├── ouvrir-portfolio-studio-linux.desktop  # raccourci Linux à double-clic
└── ouvrir-portfolio-studio-windows.cmd
```

## Modules JavaScript

`assets/js/shell.js` charge les modules dans cet ordre :

1. `core.js` — état partagé, formats, confidentialité et journalisation navigateur ;
2. `table-tools.js` — tri et filtrage local commun aux grilles de données ;
3. `financial-calculations.js` — calculs financiers purs et testables, sous `domain/` ;
4. `account-core.js` — sources, couverture et rapprochement du compte ;
5. `trading212-api.js` — connexion locale, synchronisation et rapport API ;
6. `portfolio-data.js` — import CSV, validation et calcul du modèle de portefeuille ;
7. `chart-primitives.js` — primitives SVG et formatage commun des graphiques ;
8. `dashboard-charts.js` — périodes, graphiques, positions et heatmap ;
9. `activity-card.js` — activité générale et dashboard de la carte ;
10. `income-tax.js` — frais, dividendes et fiscalité ;
11. `planning.js` — projections et rééquilibrage ;
12. `investor-profile.js` — statistiques de comportement et profil observé ;
13. `bootstrap.js` — rendu global, événements DOM et démarrage.

Ce sont des scripts classiques, et non des modules ES, afin de rester compatibles avec `file://`. Leur ordre est donc un contrat explicite : une fonction partagée doit être définie avant le module qui l’utilise. Le tableau `APPLICATION_SCRIPTS` de `shell.js` est la source de vérité.

## Conventions de nommage

- JavaScript, CSS et HTML : noms de fichiers en `kebab-case`.
- Python : noms de modules et de fonctions en `snake_case`.
- Classes Python : `PascalCase`.
- Constantes : `UPPER_SNAKE_CASE` en Python et JavaScript.
- Fonctions JavaScript : verbe suivi du domaine en `camelCase`, par exemple `renderCardDashboard`.
- Identifiants HTML : préfixe du domaine en `camelCase`, par exemple `cardCashbackRate`.
- Fichiers générés : uniquement sous un dossier `generated/` et jamais modifiés manuellement.

## Ajouter ou modifier une vue

1. Modifier le fragment dans `src/views/`.
2. Ajouter le nom de route dans `assets/js/shell.js` si la vue est nouvelle.
3. Ajouter les calculs au module métier concerné dans `assets/js/app/`.
4. Ajouter les traductions statiques dans `assets/js/translations/en-gb.js`.
5. Régénérer le paquet hors ligne :

   ```powershell
   py -3 tools/build_views.py
   py -3 tools/sync_asset_version.py
   ```

6. Lancer tous les tests :

   ```powershell
   py -3 tools/verify.py
   ```

## Flux de données

```text
CSV local ───────────────┐
                        ├─> jeu de données actif ─> analyse ─> vues
API Trading 212 ─> serveur local ┘
```

Les jeux CSV et API restent séparés. Le sélecteur de source choisit lequel alimente l’état partagé `S`. Les clés API restent dans la mémoire du processus Python ; le navigateur ne reçoit que les réponses nécessaires à l’affichage.

Les journaux du serveur suivent ECS en JSON ligne par ligne. Le détail des champs et des jeux de données est documenté dans [`logging.md`](logging.md).

## Organisation de la navigation

- **Tableaux de bord** : vue exécutive, performance, portefeuille, transactions et profil observé.
- **Revenus & dépenses** : dividendes, frais et carte Trading 212.
- **Planification** : projections, rééquilibrage et fiscalité.
- **Données & configuration** : imports, qualité des données et diagnostic API.

Chaque information détaillée possède une vue de référence unique. Le tableau de bord ne conserve que les indicateurs de synthèse ; la performance mensuelle appartient à `performance.html`, la heatmap à `positions.html`, les revenus à `dividends.html` et les coûts à `costs.html`.

## Tests et fichiers générés

- `test_data_quality_audit.py` vérifie l’audit des exports.
- `test_trading212_connector.py` démarre réellement le serveur sur un port local éphémère et teste ses routes.
- `test_coverage_interface.py` vérifie la cohérence entre les vues, les modules, les traductions et le paquet généré.

`assets/js/generated/views-bundle.js` doit toujours être régénéré après une modification de `src/views/`. Le test correspondant échoue si le paquet ne reflète plus les sources.

`tools/sync_asset_version.py` calcule une empreinte reproductible des vues, styles et scripts, puis la reporte dans `index.html` et `shell.js`. La vérification globale échoue si cette empreinte n'a pas été actualisée après une modification front-end.

Le benchmark facultatif `py -3 tools/benchmark_frontend.py --rows 10000` mesure le parsing et le dédoublonnage dans le navigateur réel. Il vérifie le nombre de lignes et de clés, mais n'impose pas de seuil de temps dépendant de la machine.
