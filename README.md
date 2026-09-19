# Portfolio Studio

Application locale d'analyse d'exports Trading 212.

## Ouvrir l'application

Double-cliquez simplement sur `index.html`. Aucun serveur, terminal ou logiciel supplémentaire n'est nécessaire pour utiliser Portfolio Studio.

Pour ouvrir directement la version complète avec l’API et les journaux, double-cliquez sur **Démarrer Portfolio Studio.desktop** à la racine du dépôt. Ce lanceur démarre le connecteur s’il est arrêté puis ouvre automatiquement <http://127.0.0.1:8000/>.

## Mode développement facultatif

```sh
python3 -m http.server
```

Ouvrir ensuite <http://localhost:8000>. Ce mode sert uniquement au développement dans VS Code.

## Connexion API Trading 212

Le mode CSV continue à fonctionner par simple double-clic. Pour activer les positions et valorisations actuelles, lancez le connecteur local :

```sh
./start-connected.sh
```

Après une mise à jour du connecteur, redémarrez proprement l’instance locale avec `./start-connected.sh --restart`. La session API conservée en mémoire sera effacée et il faudra saisir à nouveau la clé.

### Journaux de diagnostic

Pour activer les diagnostics détaillés :

```sh
./start-connected.sh --restart --debug
```

Les journaux sont séparés par domaine, limités à 5 Mo par fichier et conservent cinq archives :

- `logs/connector.log` : démarrage, arrêt et état des sessions locales ;
- `logs/access.log` : méthode, chemin, statut HTTP, durée, identifiant de requête et navigateur ;
- `logs/trading212-api.log` : endpoint appelé, durée, statut et compteurs de quota renvoyés par Trading 212 ;
- `logs/history.log` : découpage annuel, génération, attente et téléchargement des rapports ;
- `logs/frontend.log` : erreurs JavaScript, promesses rejetées et événements importants de l’interface ;
- `logs/tiingo-api.log` : endpoint, statut et durée des appels de cours, sans jeton ni données financières personnelles ;
- `logs/errors.log` : agrégation de tous les avertissements et erreurs.

Le dossier `logs/` est ignoré par Git. Les corps des requêtes API, les lignes financières, les clés, les secrets, les cookies et les en-têtes d’authentification ne sont jamais journalisés. Pour suivre tous les journaux :

```sh
tail -F logs/*.log
```

Le navigateur s’ouvre sur l’interface de connexion. Utilisez une clé nouvellement créée avec uniquement les permissions de lecture **account data**, **portfolio** et **history**. La clé et le secret sont transmis au connecteur local, conservés uniquement en mémoire et jamais placés dans `localStorage`, dans le projet ou dans Git. Arrêter le connecteur efface la session.

Le fichier **Démarrer Portfolio Studio.desktop** reste dans le dépôt : vous pouvez le copier sur le bureau, l’épingler ou en créer d’autres raccourcis selon vos préférences.

L’API fournit les positions, cours et résultats latents actuels. Le bouton **Synchroniser l’historique** demande également à Trading 212 des rapports CSV annuels contenant les ordres, dividendes, intérêts, frais et mouvements de trésorerie. Ces rapports sont fusionnés avec les CSV locaux et les doublons sont ignorés. La préparation de plusieurs années peut prendre quelques minutes à cause des quotas officiels.

## Cours historiques Tiingo

Dans **Données & imports**, saisissez uniquement le jeton disponible sur la [page API Token de Tiingo](https://api.tiingo.com/account/api/token). Ne saisissez jamais le mot de passe du compte. Le jeton est validé par le connecteur local, conservé uniquement en mémoire puis effacé à la déconnexion ou à l’arrêt.

Portfolio Studio impose un budget local strict de **45 requêtes Tiingo par heure**, inférieur à la limite gratuite de 50. Les cours téléchargés sont placés dans `cache/tiingo/`, ignoré par Git. Toute période déjà couverte est relue localement sans appel ; une période élargie ne télécharge que les intervalles manquants. Le compteur est conservé après un redémarrage afin qu’un redémarrage du connecteur ne contourne pas cette protection.

La jauge **Quota Tiingo protégé** affiche en permanence les appels utilisés, les crédits disponibles et le délai avant la récupération du prochain crédit dans la fenêtre glissante d’une heure. Elle passe en orange à dix crédits restants et en rouge à trois. Son rafraîchissement consulte uniquement le compteur du connecteur local et ne consomme aucun appel Tiingo.

Le **Plan de suivi des cours** constitue la liste blanche Tiingo. Pour chaque titre, choisissez le symbole exact, la date de début et activez ou non la case **Suivre**. Les positions ouvertes de Trading 212 peuvent être proposées, mais elles restent désactivées tant que vous n’avez pas vérifié la correspondance du symbole. **Estimer sans télécharger** interroge uniquement le cache local. **Valider et synchroniser la sélection** est la seule action qui lance le lot Tiingo. Le serveur recalcule alors le coût et annule intégralement le lot avant le premier appel si le budget disponible est insuffisant.

Le bouton **Charger mon allocation prioritaire** installe la stratégie cible de 100 % décrite dans le projet : 45 % actions, 40 % obligations souveraines et indexées sur l’inflation, et 15 % actifs réels. Les dix lignes sont identifiées par ISIN, devise et poids cible. Les premiers achats et tickers Trading 212 sont rapprochés automatiquement après import des CSV. Les symboles Tiingo restent volontairement vides et les lignes désactivées jusqu’à vérification : un même ticker court peut désigner un instrument américain différent de l’UCITS européen détenu.

Le **Filtre économique** évite de consommer du quota sur des lignes négligeables. Par défaut, une ligne est recommandée si sa pondération cible, actuelle ou historique atteint 2 %, ou si elle représente au moins 1 % de la contribution absolue aux résultats. L’allocation prioritaire peut être conservée indépendamment de ces seuils. Pour les autres titres, la date suggérée commence au premier mois où la ligne devient significative. Le plafond par synchronisation est fixé à 12 appels par défaut et il est vérifié côté serveur avant le premier téléchargement. Une ligne exclue peut toujours être cochée manuellement comme exception explicite.

Après une modification des fichiers de `views/`, régénérez ce paquet :

```sh
python3 scripts/build-views.py
```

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
- `scripts/trading212_connector.py` : passerelle locale en lecture seule vers l’API Trading 212.
- `start-connected.sh` : lancement simple du mode API connecté.
- `tests/` : tests automatisés du connecteur et de ses protections.
- `data/` : exports Trading 212 chargés automatiquement.

Chaque outil possède une route partageable, par exemple `#performance`, `#projections` ou `#tax`.

Les graphiques temporels disposent d’une accroche au point le plus proche. Faites glisser horizontalement sur un graphique pour dessiner une zone et appliquer cette période à l’ensemble du tableau de bord. Le bouton **Retour** restaure la plage précédente. L’intervalle peut être regroupé par mois, trimestre ou année depuis la barre supérieure.

Le bouton en forme d’œil active le mode confidentialité : les montants monétaires sont masqués à l’écran, tandis que les pourcentages, quantités et dates restent lisibles. Ce choix est conservé localement dans le navigateur.

## Données personnelles

Les exports CSV placés dans `data/` sont ignorés par Git. Ils peuvent contenir des informations financières personnelles et ne doivent pas être publiés sur GitHub.

L'application charge éventuellement `data/sample.csv` lorsqu'un exemple anonymisé est présent. Sinon, utilisez le bouton **Importer CSV**.

### Importer plusieurs années

Le sélecteur CSV accepte plusieurs fichiers simultanément. Vous pouvez également revenir plus tard dans **Données & imports** pour ajouter d'autres exports à la session courante.

Les exports dont les périodes se chevauchent sont fusionnés. Le dédoublonnage utilise d'abord la colonne `ID` de Trading 212 puis, en son absence — notamment pour les dividendes — une empreinte des champs de l'opération. Le nombre d'occurrences identiques au sein d'un même fichier est préservé. Les fichiers sources ne sont jamais modifiés.

La vue **Données & imports** contrôle aussi les valeurs invalides, les historiques de positions incomplets, les prix de revient impossibles à reconstituer et les montants en devise sans taux exploitable. Les splits et distributions ajustent les quantités sans créer artificiellement un gain ou une perte. Les paiements par carte sont traités comme des sorties de trésorerie ; les frais de carte, de dépôt et de conversion sont comptés dans les coûts explicites.

Les dates sont classées selon `Time (UTC)`. Pour la préparation fiscale, vérifiez manuellement les opérations proches du changement d'année, les conventions fiscales et tout prix de revient signalé par le contrôle qualité.

## Préparer un commit

```sh
git status
git add .
git commit -m "Initialise Portfolio Studio"
```

Vérifiez toujours que votre CSV personnel n'apparaît pas dans `git status` avant de publier.
