# Contrôle avant publication d'une version

Cette liste constitue un garde-fou de publication. Elle ne remplace pas une analyse juridique lorsqu'un hébergement, une monétisation, une collecte de données ou une nouvelle intégration tierce est envisagée.

## Périmètre du projet

- [ ] Le projet reste présenté comme personnel, expérimental, libre et non officiel.
- [ ] Aucun texte, visuel ou nom ne laisse croire à une affiliation ou une approbation de Trading 212.
- [ ] Aucun conseil personnalisé, portefeuille modèle ou promesse de rendement n'a été ajouté.
- [ ] Aucun endpoint de passage, modification ou annulation d'ordre n'est accessible.
- [ ] Les calculs estimés sont identifiés comme tels avec leurs hypothèses et limites.

## Données et secrets

- [ ] Aucun CSV, instantané, journal, capture ou fixture ne contient de donnée réelle.
- [ ] Aucun secret n'apparaît dans le diff ou l'historique destiné à être publié.
- [ ] `manual_data/`, `data/`, `local-data/`, `logs/` et les fichiers `.env*` restent exclus.
- [ ] Les exemples utilisent uniquement des données fictives ou irréversiblement synthétiques.
- [ ] Les exports neutralisent toujours les formules de tableur.

## API et sécurité

- [ ] Le connecteur écoute uniquement sur `127.0.0.1`.
- [ ] Les clés restent en mémoire et disparaissent à la déconnexion ou à l'arrêt.
- [ ] La liste blanche des endpoints reste limitée à la consultation et aux exports historiques.
- [ ] Les contrôles Host, Origin, Fetch Metadata et jeton éphémère restent actifs.
- [ ] Les réponses financières utilisent `Cache-Control: no-store`.
- [ ] Les limites de fichiers, cellules, réponses et durées restent actives.

## Droits et documentation

- [ ] `LICENSE`, `LEGAL.md`, `PRIVACY.md`, `SECURITY.md` et `THIRD_PARTY_NOTICES.md` sont cohérents.
- [ ] Toute nouvelle dépendance ou ressource tierce est identifiée avec sa licence.
- [ ] Toute nouvelle collecte, télémétrie ou ressource distante est documentée avant activation.
- [ ] Les traductions française et anglaise des avertissements visibles sont synchronisées.
- [ ] Une évolution commerciale ou hébergée a fait l'objet d'une documentation et d'une analyse séparées.

## Validation

```powershell
py -3 tools/build_views.py
py -3 -m unittest discover -s tests -v
git diff --check
git status --short
```

- [ ] Le paquet de vues généré correspond aux sources.
- [ ] Tous les tests passent.
- [ ] Le diff final ne contient que les fichiers attendus.
- [ ] La publication GitHub reste une action manuelle du propriétaire du dépôt.
