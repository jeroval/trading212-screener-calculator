# Portfolio Studio

> [!IMPORTANT]
> **Projet personnel, libre, expérimental et non officiel.** Portfolio Studio a été développé par son auteur pour analyser ses propres données. Son code source est partagé en l'état à des fins de transparence, d'apprentissage et de contribution, sans fourniture d'un service géré pour autrui. Il n'est ni affilié à Trading 212, ni approuvé, sponsorisé ou exploité par Trading 212. Il ne fournit aucun conseil en investissement, fiscal ou juridique et ne transmet aucun ordre au courtier.

Le code propre au projet est distribué sous [licence MIT](LICENSE). Avant utilisation ou contribution, consultez les [informations juridiques](LEGAL.md), la [politique de confidentialité locale](PRIVACY.md), les [consignes de sécurité](SECURITY.md), les [droits et services tiers](THIRD_PARTY_NOTICES.md), les [règles de contribution](CONTRIBUTING.md) et le [cadre d’assistance](SUPPORT.md). La licence du code ne confère aucun droit sur l'API, les services, les marques ou les données de Trading 212.

L’interface peut être basculée à tout moment entre **🇫🇷 Français** et **🇬🇧 English (UK)** depuis le sélecteur situé dans l’en-tête. Le choix est conservé localement dans le navigateur et s’applique aussi aux vues chargées après un import ou une synchronisation.

Application locale d'analyse d'exports Trading 212.

L'architecture est volontairement locale : les calculs et le parsing borné des CSV sont exécutés dans le navigateur, tandis que le connecteur conserve les secrets Trading 212 uniquement en mémoire. Un hébergement public doit distribuer seulement les fichiers statiques ; consultez [`SECURITY.md`](SECURITY.md) avant tout déploiement.

## Ouvrir l'application

Les lanceurs sont disponibles à la racine :

- **Windows** : double-cliquez sur `ouvrir-portfolio-studio-windows.cmd` ;
- **Linux** : double-cliquez sur `ouvrir-portfolio-studio-linux.desktop`.

Ils démarrent le connecteur local puis ouvrent automatiquement Portfolio Studio dans le navigateur. Sous Linux, le raccourci fonctionne sans fenêtre de terminal ; s’il est déjà actif, il ouvre simplement l’application existante.

### Windows

Le mode CSV fonctionne directement : double-cliquez sur `index.html`.

Pour utiliser la version complète avec l’API Trading 212 :

1. Installez [Python 3.10 ou plus récent](https://www.python.org/downloads/windows/) en cochant **Add python.exe to PATH** pendant l’installation.
2. Double-cliquez sur **`ouvrir-portfolio-studio-windows.cmd`** à la racine du dépôt.
3. Gardez la fenêtre ouverte pendant l’utilisation. `Ctrl+C` arrête le connecteur et efface la session API conservée en mémoire.

Le lanceur trouve automatiquement `py`, `python` ou `python3`, vérifie la version de Python, démarre le connecteur puis ouvre <http://127.0.0.1:8000/> dans le navigateur par défaut.

### Linux

Double-cliquez sur `ouvrir-portfolio-studio-linux.desktop`. Si KDE demande une confirmation, choisissez **Lancer** ou **Faire confiance et lancer**. Pour arrêter le connecteur, faites un clic droit sur le fichier puis choisissez **Actions → Arrêter le connecteur Portfolio Studio**.

Pour le démarrer depuis un terminal :

```sh
python3 -u -m server.trading212_connector
```

## Mode développement facultatif

```sh
python3 -m http.server
```

Sous Windows, la commande équivalente est `py -3 -m http.server`.

Ouvrir ensuite <http://localhost:8000>. Ce mode sert uniquement au développement dans VS Code.

## Connexion API Trading 212

Le mode CSV continue à fonctionner par simple double-clic. Pour activer les positions et valorisations actuelles, lancez le connecteur local :

```sh
python3 -u -m server.trading212_connector
```

Sous Windows :

```powershell
.\ouvrir-portfolio-studio-windows.cmd
```

Après une mise à jour du connecteur, fermez la fenêtre ou le terminal actif avec `Ctrl+C`, puis relancez le fichier correspondant au système. La session API conservée en mémoire sera effacée et il faudra saisir à nouveau la clé.

### Journaux de diagnostic

Pour activer les diagnostics détaillés :

```sh
python3 -u -m server.trading212_connector --debug
```

Sous Windows :

```powershell
.\ouvrir-portfolio-studio-windows.cmd --debug
```

Les journaux sont séparés par domaine, limités à 5 Mo par fichier et conservent cinq archives :

- `logs/connector.ndjson` : démarrage, arrêt et état des sessions locales ;
- `logs/access.ndjson` : méthode, chemin, statut HTTP, durée, identifiant de requête et navigateur ;
- `logs/trading212-api.ndjson` : endpoint appelé, durée, statut et compteurs de quota renvoyés par Trading 212 ;
- `logs/history.ndjson` : découpage annuel, génération, attente et téléchargement des rapports ;
- `logs/frontend.ndjson` : connexions, imports et événements importants de l’interface ;
- `logs/dashboard.ndjson` : erreurs de calcul, graphiques incomplets, panneaux en échec et contrôles de rendu ;
- `logs/errors.ndjson` : agrégation de tous les avertissements et erreurs.

Chaque ligne est un document JSON conforme aux conventions ECS 9.4.0, prêt à être lu par Elastic Agent ou Filebeat. Les champs HTTP, événements, erreurs et durées sont structurés ; consultez [`docs/logging.md`](docs/logging.md) pour le schéma et des exemples PowerShell.

Le dossier `logs/` est ignoré par Git. S’il n’est pas inscriptible, les journaux basculent dans `$XDG_STATE_HOME/portfolio-studio/logs` (ou `~/.local/state/portfolio-studio/logs`). Les corps des requêtes API, les lignes financières, les clés, les secrets, les cookies et les en-têtes d’authentification ne sont jamais journalisés. Pour suivre les journaux du dépôt :

```sh
tail -F logs/*.ndjson
```

Sous Windows PowerShell, vous pouvez suivre le journal principal avec :

```powershell
Get-Content .\logs\connector.ndjson -Wait
```

Le navigateur s’ouvre sur l’interface de connexion. Utilisez une clé nouvellement créée avec uniquement les permissions de lecture **account data**, **portfolio** et **history**. La clé et le secret sont transmis au connecteur local, conservés uniquement en mémoire et jamais placés dans `localStorage`, dans le projet ou dans Git. Arrêter le connecteur efface la session.

L’API fournit les positions, cours et résultats latents actuels. Le bouton **Synchroniser l’historique** demande également à Trading 212 des rapports annuels contenant les ordres, dividendes, intérêts, frais et mouvements de trésorerie. La préparation de plusieurs années peut prendre quelques minutes à cause des quotas officiels.

Les données API et les fichiers CSV locaux sont conservés dans deux jeux strictement séparés. Une connexion ou une actualisation API active le jeu API ; un import de fichier active le jeu CSV. Lorsque les deux existent, le sélecteur **Source active** permet de basculer toutes les vues et tous les calculs. Aucune opération API n’est fusionnée silencieusement avec une opération CSV.

Le panneau replié **Diagnostics API avancés**, dans **Sources & imports**, complète cette synchronisation avec des fonctions strictement en lecture seule :

- ventilation des liquidités disponibles, réservées et affectées aux paniers ;
- gains réalisés et latents tels que déclarés par Trading 212 ;
- positions enrichies avec ancienneté, poids, disponibilité, type et devise ;
- ordres actuellement en attente ;
- compteurs de quota observés pour chaque endpoint ;
- rapprochement explicite entre le réalisé API et le réalisé calculé depuis l’historique de la source active ;
- consultation des 50 événements les plus récents pour les ordres, dividendes et mouvements de compte.

Le chargement initial consomme au maximum cinq appels : compte, positions, ordres en attente, instruments et places de marché. Les deux référentiels sont mis en cache pendant 24 heures. Une actualisation courante utilise trois appels, et le bouton d’activité récente utilise trois appels supplémentaires puis garde le résultat cinq minutes. Les événements récents ne sont jamais fusionnés automatiquement avec les calculs de la source active : ils servent au contrôle et indiquent clairement lorsqu’une pagination supplémentaire existe.

## Couverture, bilan et instantanés

La synthèse distingue la **période affichée** de la **couverture réellement importée**. Tant que l’historique depuis l’ouverture n’est pas confirmé ou qu’aucune valeur initiale datée n’est fournie, les résultats issus d’une période partielle restent identifiés comme tels. Les dépôts, retraits, résultats réalisés et revenus restent visibles comme activité observée, sans être présentés comme les totaux du compte.

Une fois l’API connectée, le bilan rapproche la valeur actuelle avec les apports nets, le résultat réalisé, les revenus, les frais et le latent renvoyé par Trading 212. Un écart résiduel signale notamment un historique incomplet, une conversion de devise ou une opération non reconnue. La confirmation d’historique et la valeur initiale ne sont conservées que pendant la session du navigateur.

Le connecteur enregistre au maximum un instantané de valorisation par jour dans `local-data/portfolio-snapshots.json`. Une nouvelle actualisation le même jour remplace l’instantané précédent. Le fichier contient uniquement les valorisations utiles — jamais la clé ni le secret API — et le dossier `local-data/` est ignoré par Git. Cette collecte ne reconstitue pas le passé, mais permet de fiabiliser progressivement les performances de marché futures.

Le graphique **Évolution du capital** fonctionne dans les deux modes indépendamment :

- avec seulement des CSV, il sélectionne automatiquement **Capital reconstitué (CSV)** ;
- avec seulement la connexion API, il sélectionne automatiquement **Valeur du portefeuille (API)** et utilise les instantanés enregistrés ;
- avec les deux sources, le sélecteur global **Source active** recalcule tout le tableau de bord depuis la source choisie, sans mélange.

Les périodes, le zoom et le regroupement mensuel, trimestriel ou annuel fonctionnent également en mode API seul. Le premier jour de collecte ne fournit naturellement qu’un point : Trading 212 ne transmettant pas les anciennes valorisations quotidiennes, la courbe de marché exacte commence au premier instantané local et s’enrichit ensuite sans reconstituer artificiellement le passé.

Après une modification des fichiers de `src/views/`, régénérez le paquet hors ligne :

```sh
python3 tools/build_views.py
```

Sous Windows, utilisez `py -3 tools/build_views.py`.

### Avec VS Code

1. Ouvrir le dossier dans VS Code.
2. Installer les extensions recommandées lorsque VS Code le propose.
3. Ouvrir la vue **Exécuter et déboguer**.
4. Choisir Chrome ou Edge puis appuyer sur `F5`.

La tâche VS Code démarre automatiquement le serveur local sur le port `8000`.

## Structure

- `index.html` : point d’entrée volontairement conservé à la racine.
- `assets/css/` : feuille de style de l’application.
- `assets/js/app/` : modules JavaScript ordonnés par domaine métier.
- `assets/js/shell.js` : chargement des vues, navigation et routes URL.
- `assets/js/translations/` : catalogues de traduction de l’interface.
- `assets/js/i18n.js` : moteur de traduction et changement de langue.
- `assets/js/generated/` : paquet de vues généré pour le fonctionnement en `file://`.
- `src/views/` : une vue HTML indépendante par outil.
- `server/` : connecteur local sécurisé et strictement en lecture seule.
- `tools/` : génération des vues et audit des exports.
- `tests/` : tests d’interface, de données et d’intégration du connecteur.
- `ouvrir-portfolio-studio-windows.cmd` : lanceur Windows à ouvrir par double-clic.
- `ouvrir-portfolio-studio-linux.desktop` : lanceur graphique Linux à double-clic ; il démarre le connecteur et ouvre le navigateur.

La description des responsabilités, de l’ordre de chargement et des conventions de nommage se trouve dans [`docs/architecture.md`](docs/architecture.md).

La palette, la hiérarchie visuelle et les contrôles de lisibilité sont documentés dans [`docs/DESIGN.md`](docs/DESIGN.md).

Les décisions structurantes sont consignées dans [`docs/adr/`](docs/adr/). Le [`contrat de l’API locale`](docs/api-contract.md) et le [`guide de dépannage`](docs/troubleshooting.md) complètent la documentation destinée aux mainteneurs.

Pour vérifier l'ensemble du dépôt avec une seule commande :

```powershell
py -3 tools/verify.py
```

Chaque outil possède une route partageable, par exemple `#performance`, `#projections` ou `#tax`.

La page **Performance** (`#performance`) distingue désormais la performance cumulée estimée avec flux externes neutralisés (Modified Dietz), sa performance annualisée composée et le rendement pondéré par les flux (XIRR). Elle complète cette lecture par la volatilité annualisée, les drawdowns, les mois profitables, les meilleurs et pires mois ainsi que les séries positives et négatives. Les statistiques de ventes et les flux documentés sont regroupés dans **Plus / Moins-values** (`#activity`). La page **Dividendes et intérêts** (`#dividends`) distingue les intérêts sur liquidités de ceux issus du prêt de titres.

La page **Profil investisseur** (`#profile`) synthétise le comportement réellement observé : performance simple, fréquence d’activité, durée de détention FIFO, régularité des ventes, concentration et allocation par classe d’actifs. L’évaluation du profil indique séparément les dimensions disponibles et manquantes ; elle ne transforme pas les seules transactions en profil réglementaire ou en recommandation d’investissement.

La page **Carte Trading 212** (`#card`) tient sur un écran d’ordinateur et se réorganise sur les fenêtres plus étroites. Elle place la dépense nette au premier plan, montre sa décomposition vérifiable (`Card debit` + frais de carte − cashback), le taux de cashback, le paiement moyen et le pic de dépense, puis relie ces indicateurs à une chronologie, une répartition par catégorie et aux opérations récentes. La catégorie `Merchant category` exportée par Trading 212 est utilisée en priorité ; une estimation locale depuis le libellé du commerçant n’intervient qu’en repli et sa provenance reste visible. Tout montant non convertible est exclu des sous-totaux et rend les indicateurs complets indisponibles au lieu de produire un résultat trompeur.

La page **Calculatrice de rééquilibrage** guide l’utilisateur en trois étapes : préparer le montant, mesurer l’amélioration puis ajuster les pondérations cibles. Trois modes sont disponibles : investir sans vendre, retirer une somme par des ventes uniquement, ou simuler simultanément des achats et des ventes. Lors d’un retrait, les ventes sont réparties en priorité sur les positions surpondérées et tout montant non finançable est signalé. L’interface privilégie le nom officiel fourni par les métadonnées Trading 212 et transforme les identifiants techniques uniquement pour l’affichage (`NQSEd_EQ` devient par exemple `NQSE`) sans modifier les clés utilisées par les calculs. Avec l’API, elle utilise les valeurs de marché et les liquidités disponibles ; avec des CSV seuls, elle signale explicitement que les coûts restants ne sont qu’une approximation. Aucun portefeuille modèle ni allocation prédéfinie n’est proposé. Le résultat reste une simulation mathématique locale et aucun endpoint de passage d’ordre n’est appelé.

La page **Projections** (`#projections`) est une calculatrice d’intérêts composés compacte et responsive. Elle contient uniquement quatre paramètres : placement initial, versement mensuel, performance annuelle et nombre d’années. Le placement initial est prérempli depuis la valeur actuelle de l’API ou le capital reconstitué de la source active ; la performance reprend le XIRR affiché dans **Performance** lorsqu’il est calculable. La synthèse distingue le capital placé des intérêts générés ; le graphique compare le capital placé au capital total composé, qui inclut ces intérêts. Aucun frais ni impôt n’est déduit et aucune projection ne vaut promesse de rendement.

La page **Fiscalité** regroupe les estimations boursières de l’historique, une ventilation indicative des retenues et taxes visibles, et un guide des rubriques immobilières (location nue, meublée et vente). Les opérations spéciales liées aux dividendes ne sont pas assimilées automatiquement à des dividendes ordinaires ; leurs retenues restent toutefois dans le total observé. Le tableau par pays est en lecture seule et distingue pays d’émission estimé et véritable source fiscale. Les repères officiels couvrent notamment 2DC / 2TS, 2TR, 2AB, 2047, 2074 / 2074-CMV, 3916, 4BE, 2044, 2042-C-PRO, 2048-IMM et 3VZ. Les chiffres immobiliers doivent être rapprochés des justificatifs : ils ne figurent pas dans le CSV boursier et ne sont pas calculés par la page. Les références présentées sont celles de la campagne 2026 pour les revenus 2025 ; les autres millésimes sont à revérifier. Les limites et sources officielles sont documentées dans [`docs/fiscal-dashboard-methodology.md`](docs/fiscal-dashboard-methodology.md).

Les graphiques temporels disposent d’une accroche au point le plus proche. Faites glisser horizontalement sur un graphique pour dessiner une zone et appliquer cette période à l’ensemble du tableau de bord. Le bouton **Retour** restaure la plage précédente. L’intervalle peut être regroupé par mois, trimestre ou année depuis la barre supérieure.

Toutes les grilles de données proposent un tri croissant ou décroissant depuis chaque en-tête ainsi qu’un filtre par colonne. Le filtre accepte une saisie libre et des valeurs ou mots-clés détectés dans les données affichées ; plusieurs colonnes peuvent être combinées. Ces opérations restent locales à la session et ne transmettent aucune donnée.

Le bouton en forme d’œil active le mode confidentialité : les montants monétaires sont masqués à l’écran, tandis que les pourcentages, quantités et dates restent lisibles. Ce choix est conservé localement dans le navigateur.

## Données personnelles

Les exports CSV placés dans `data/` sont ignorés par Git. Ils peuvent contenir des informations financières personnelles et ne doivent pas être publiés sur GitHub.

L'application charge éventuellement `data/sample.csv` lorsqu'un exemple anonymisé est présent. Sinon, utilisez le bouton **Importer CSV**.

### Importer plusieurs années

Le sélecteur CSV accepte plusieurs fichiers simultanément. Vous pouvez également revenir plus tard dans **Sources & imports** pour ajouter d'autres exports à la session courante.

Les exports dont les périodes se chevauchent sont fusionnés. Le dédoublonnage utilise d'abord la colonne `ID` de Trading 212 puis, en son absence — notamment pour les dividendes — une empreinte des champs de l'opération. Le nombre d'occurrences identiques au sein d'un même fichier est préservé. Les fichiers sources ne sont jamais modifiés.

La vue **Sources & imports** contrôle aussi les valeurs invalides, les historiques de positions incomplets, les prix de revient impossibles à reconstituer et les montants en devise sans taux exploitable. Les splits et distributions ajustent les quantités sans créer artificiellement un gain ou une perte. Les paiements par carte sont traités comme des sorties de trésorerie ; les frais de carte, de dépôt et de conversion sont comptés dans les coûts explicites.

### Audit reproductible des CSV

Pour contrôler les exports de `manual_data/` sans les modifier :

```sh
python3 tools/audit_portfolio_data.py manual_data
```

Sous Windows, utilisez `py -3 tools/audit_portfolio_data.py manual_data`.

Ajoutez `--json` pour obtenir le détail exploitable par un autre outil. Une sortie avec le code `1` signifie qu’au moins une donnée bloque la fiabilité d’un agrégat : nombre invalide, montant non convertible, vente sans historique suffisant ou base fiscale nulle inexpliquée. Les montants en devise sans taux réel sont exclus et signalés ; ils ne sont jamais additionnés comme des euros et le taux `1` n’est jamais utilisé comme approximation. Un ajustement implicite de quantité n’est accepté que pour une clôture dont le prix de revient exporté correspond au coût reconstitué à 1 % près, et reste visible comme avertissement.

Les dates sont classées selon `Time (UTC)`. Pour la préparation fiscale, vérifiez manuellement les opérations proches du changement d'année, les conventions fiscales et tout prix de revient signalé par le contrôle qualité.

## Préparer un commit

```sh
git status
git add .
git commit -m "Initialise Portfolio Studio"
```

Vérifiez toujours que votre CSV personnel n'apparaît pas dans `git status` avant de publier.
