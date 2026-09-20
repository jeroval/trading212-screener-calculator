# Portfolio Studio

L’interface peut être basculée à tout moment entre **🇫🇷 Français** et **🇬🇧 English (UK)** depuis le sélecteur situé dans l’en-tête. Le choix est conservé localement dans le navigateur et s’applique aussi aux vues chargées après un import ou une synchronisation.

Application locale d'analyse d'exports Trading 212.

## Ouvrir l'application

Double-cliquez simplement sur `index.html`. Aucun serveur, terminal ou logiciel supplémentaire n'est nécessaire pour utiliser Portfolio Studio.

### Windows

Le mode CSV fonctionne directement : double-cliquez sur `index.html`.

Pour utiliser la version complète avec l’API Trading 212 :

1. Installez [Python 3.10 ou plus récent](https://www.python.org/downloads/windows/) en cochant **Add python.exe to PATH** pendant l’installation.
2. Double-cliquez sur **`start-connected.cmd`** à la racine du dépôt.
3. Gardez la fenêtre ouverte pendant l’utilisation. `Ctrl+C` arrête le connecteur et efface la session API conservée en mémoire.

Le lanceur trouve automatiquement `py`, `python` ou `python3`, vérifie la version de Python, démarre le connecteur puis ouvre <http://127.0.0.1:8000/> dans le navigateur par défaut.

### Linux

Pour ouvrir directement la version complète avec l’API et les journaux, double-cliquez sur **Démarrer Portfolio Studio.desktop** à la racine du dépôt. Ce lanceur démarre le connecteur s’il est arrêté puis ouvre automatiquement <http://127.0.0.1:8000/>.

## Mode développement facultatif

```sh
python3 -m http.server
```

Sous Windows, la commande équivalente est `py -3 -m http.server`.

Ouvrir ensuite <http://localhost:8000>. Ce mode sert uniquement au développement dans VS Code.

## Connexion API Trading 212

Le mode CSV continue à fonctionner par simple double-clic. Pour activer les positions et valorisations actuelles, lancez le connecteur local :

```sh
./start-connected.sh
```

Sous Windows :

```powershell
.\start-connected.cmd
```

Après une mise à jour du connecteur, redémarrez proprement l’instance locale avec `./start-connected.sh --restart`. La session API conservée en mémoire sera effacée et il faudra saisir à nouveau la clé.

Sous Windows, utilisez `.\start-connected.cmd -Restart`.

### Journaux de diagnostic

Pour activer les diagnostics détaillés :

```sh
./start-connected.sh --restart --debug
```

Sous Windows :

```powershell
.\start-connected.cmd -Restart -DebugMode
```

Les journaux sont séparés par domaine, limités à 5 Mo par fichier et conservent cinq archives :

- `logs/connector.log` : démarrage, arrêt et état des sessions locales ;
- `logs/access.log` : méthode, chemin, statut HTTP, durée, identifiant de requête et navigateur ;
- `logs/trading212-api.log` : endpoint appelé, durée, statut et compteurs de quota renvoyés par Trading 212 ;
- `logs/history.log` : découpage annuel, génération, attente et téléchargement des rapports ;
- `logs/frontend.log` : connexions, imports et événements importants de l’interface ;
- `logs/dashboard.log` : erreurs de calcul, graphiques incomplets, panneaux en échec et contrôles de rendu ;
- `logs/errors.log` : agrégation de tous les avertissements et erreurs.

Le dossier `logs/` est ignoré par Git. Les corps des requêtes API, les lignes financières, les clés, les secrets, les cookies et les en-têtes d’authentification ne sont jamais journalisés. Pour suivre tous les journaux :

```sh
tail -F logs/*.log
```

Sous Windows PowerShell, vous pouvez suivre le journal principal avec :

```powershell
Get-Content .\logs\connector.log -Wait
```

Le navigateur s’ouvre sur l’interface de connexion. Utilisez une clé nouvellement créée avec uniquement les permissions de lecture **account data**, **portfolio** et **history**. La clé et le secret sont transmis au connecteur local, conservés uniquement en mémoire et jamais placés dans `localStorage`, dans le projet ou dans Git. Arrêter le connecteur efface la session.

Le fichier **Démarrer Portfolio Studio.desktop** reste dans le dépôt : vous pouvez le copier sur le bureau, l’épingler ou en créer d’autres raccourcis selon vos préférences.

L’API fournit les positions, cours et résultats latents actuels. Le bouton **Synchroniser l’historique** demande également à Trading 212 des rapports annuels contenant les ordres, dividendes, intérêts, frais et mouvements de trésorerie. La préparation de plusieurs années peut prendre quelques minutes à cause des quotas officiels.

Les données API et les fichiers CSV locaux sont conservés dans deux jeux strictement séparés. Une connexion ou une actualisation API active le jeu API ; un import de fichier active le jeu CSV. Lorsque les deux existent, le sélecteur **Source active** permet de basculer toutes les vues et tous les calculs. Aucune opération API n’est fusionnée silencieusement avec une opération CSV.

La page **Rapport API** complète cette synchronisation avec des fonctions strictement en lecture seule :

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

Après une modification des fichiers de `views/`, régénérez ce paquet :

```sh
python3 scripts/build-views.py
```

Sous Windows, utilisez `py -3 scripts/build-views.py`.

### Avec VS Code

1. Ouvrir le dossier dans VS Code.
2. Installer les extensions recommandées lorsque VS Code le propose.
3. Ouvrir la vue **Exécuter et déboguer**.
4. Choisir Chrome ou Edge puis appuyer sur `F5`.

La tâche VS Code démarre automatiquement le serveur local sur le port `8000`.

## Structure

- `index.html` : coque de l'application et menu principal.
- `shell.js` : chargement des outils, navigation et routes URL.
- `views.bundle.js` : copie générée des vues pour le fonctionnement direct en `file://`.
- `app.js` : import CSV, calculs et interactions financières.
- `styles.css` : design system et mise en page responsive.
- `views/` : une vue HTML indépendante par outil.
- `scripts/build-views.py` : génération du paquet de vues hors ligne.
- `scripts/audit_portfolio_data.py` : audit en lecture seule de la qualité des exports CSV.
- `scripts/trading212_connector.py` : passerelle locale en lecture seule vers l’API Trading 212.
- `start-connected.sh` : lancement simple du mode API connecté.
- `start-connected.cmd` et `start-connected.ps1` : lancement du mode API connecté sous Windows.
- `tests/` : tests automatisés du connecteur et de ses protections.
- `data/` : exports Trading 212 chargés automatiquement.

Chaque outil possède une route partageable, par exemple `#performance`, `#projections` ou `#tax`.

La page **Profil investisseur** (`#profile`) synthétise le comportement réellement observé : performance simple et rendement annualisé pondéré par les flux, fréquence d’activité, durée de détention FIFO, régularité des ventes, concentration et allocation par classe d’actifs. L’évaluation du risque indique séparément les dimensions disponibles et manquantes ; elle ne transforme pas les seules transactions en profil réglementaire ou en recommandation d’investissement.

La page **Carte Trading 212** (`#card`) sépare les paiements `Card debit`, le cashback et les frais de carte. Elle calcule les dépenses, le coût net, le panier moyen, la fréquence d’utilisation et le taux de cashback, puis présente une évolution mensuelle, les principaux commerçants et les dernières opérations. Les catégories sont estimées localement à partir de `Name` et `Notes` ; elles restent explicitement signalées comme telles lorsque Trading 212 ne fournit pas une catégorie officielle.

La page **Rééquilibrage** compare toutes les positions ouvertes à des pondérations cibles modifiables. Avec l’API, elle utilise les valeurs de marché et les liquidités disponibles ; avec des CSV seuls, elle reste utilisable mais signale explicitement que les coûts restants ne sont qu’une approximation des poids actuels. Deux modes sont proposés : achats seulement, ou achats et ventes. Un seuil d’ordre minimum, un nouvel apport, une répartition égale et l’allocation stratégique 45/40/15 peuvent être simulés. Les recommandations restent locales et aucun endpoint de passage d’ordre n’est appelé.

La page **Déclaration fiscale** n’essaie pas de fabriquer un IFU : l’IFU est normalement établi par l’établissement payeur. Elle choisit automatiquement l’année de revenus correspondant à la campagne (`déclaration N = revenus N − 1`), compare les catégories détectées dans les CSV aux rubriques à contrôler et relègue les calculs détaillés dans une section avancée. Par défaut, l’année proposée est celle de la campagne courante lorsqu’elle existe dans les données importées.

Les graphiques temporels disposent d’une accroche au point le plus proche. Faites glisser horizontalement sur un graphique pour dessiner une zone et appliquer cette période à l’ensemble du tableau de bord. Le bouton **Retour** restaure la plage précédente. L’intervalle peut être regroupé par mois, trimestre ou année depuis la barre supérieure.

Le bouton en forme d’œil active le mode confidentialité : les montants monétaires sont masqués à l’écran, tandis que les pourcentages, quantités et dates restent lisibles. Ce choix est conservé localement dans le navigateur.

## Données personnelles

Les exports CSV placés dans `data/` sont ignorés par Git. Ils peuvent contenir des informations financières personnelles et ne doivent pas être publiés sur GitHub.

L'application charge éventuellement `data/sample.csv` lorsqu'un exemple anonymisé est présent. Sinon, utilisez le bouton **Importer CSV**.

### Importer plusieurs années

Le sélecteur CSV accepte plusieurs fichiers simultanément. Vous pouvez également revenir plus tard dans **Données & imports** pour ajouter d'autres exports à la session courante.

Les exports dont les périodes se chevauchent sont fusionnés. Le dédoublonnage utilise d'abord la colonne `ID` de Trading 212 puis, en son absence — notamment pour les dividendes — une empreinte des champs de l'opération. Le nombre d'occurrences identiques au sein d'un même fichier est préservé. Les fichiers sources ne sont jamais modifiés.

La vue **Données & imports** contrôle aussi les valeurs invalides, les historiques de positions incomplets, les prix de revient impossibles à reconstituer et les montants en devise sans taux exploitable. Les splits et distributions ajustent les quantités sans créer artificiellement un gain ou une perte. Les paiements par carte sont traités comme des sorties de trésorerie ; les frais de carte, de dépôt et de conversion sont comptés dans les coûts explicites.

### Audit reproductible des CSV

Pour contrôler les exports de `manual_data/` sans les modifier :

```sh
python3 scripts/audit_portfolio_data.py manual_data
```

Sous Windows, utilisez `py -3 scripts/audit_portfolio_data.py manual_data`.

Ajoutez `--json` pour obtenir le détail exploitable par un autre outil. Une sortie avec le code `1` signifie qu’au moins une donnée bloque la fiabilité d’un agrégat : nombre invalide, montant non convertible, vente sans historique suffisant ou base fiscale nulle inexpliquée. Les montants en devise sans taux réel sont exclus et signalés ; ils ne sont jamais additionnés comme des euros et le taux `1` n’est jamais utilisé comme approximation. Un ajustement implicite de quantité n’est accepté que pour une clôture dont le prix de revient exporté correspond au coût reconstitué à 1 % près, et reste visible comme avertissement.

Les dates sont classées selon `Time (UTC)`. Pour la préparation fiscale, vérifiez manuellement les opérations proches du changement d'année, les conventions fiscales et tout prix de revient signalé par le contrôle qualité.

## Préparer un commit

```sh
git status
git add .
git commit -m "Initialise Portfolio Studio"
```

Vérifiez toujours que votre CSV personnel n'apparaît pas dans `git status` avant de publier.
