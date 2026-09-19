# Portfolio Studio

Application locale d'analyse d'exports Trading 212.

## Ouvrir l'application

Double-cliquez simplement sur `index.html`. Aucun serveur, terminal ou logiciel supplémentaire n'est nécessaire pour utiliser Portfolio Studio.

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

Le navigateur s’ouvre sur l’interface de connexion. Utilisez une clé nouvellement créée avec uniquement les permissions de lecture **account data** et **portfolio**. La clé et le secret sont transmis au connecteur local, conservés uniquement en mémoire et jamais placés dans `localStorage`, dans le projet ou dans Git. Arrêter le connecteur efface la session.

L’instantané API et l’historique CSV restent deux sources distinctes : l’API fournit les positions, cours et résultats latents actuels, tandis que les CSV alimentent les analyses historiques, fiscales et mensuelles.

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
