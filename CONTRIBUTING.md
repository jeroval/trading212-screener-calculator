# Contribuer à Portfolio Studio

Merci de contribuer à ce projet personnel, libre, expérimental et non officiel.

## Cadre de contribution

En proposant une contribution, vous confirmez que :

- vous avez le droit de soumettre le code, les textes et les ressources concernés ;
- votre contribution peut être distribuée sous la licence MIT du projet ;
- elle ne contient aucun secret, identifiant, export financier ou donnée personnelle réelle ;
- elle ne copie pas une interface, une documentation, une donnée ou un contenu tiers sans autorisation ;
- toute dépendance ou ressource tierce ajoutée est identifiée avec sa licence ;
- les limites, hypothèses et sources d'un nouveau calcul financier sont documentées ;
- vous n'introduisez aucun endpoint de passage, modification ou annulation d'ordre.

Une contribution ne crée aucune relation de travail, de mandat, de partenariat ou d'agence avec le mainteneur.

## Données de test

Utilisez uniquement :

- des données entièrement fictives ;
- des données synthétiques ne permettant pas de retrouver une personne ;
- des données publiques dont la licence autorise explicitement cet usage.

Ne modifiez jamais un export réel pour le présenter comme anonymisé sans avoir vérifié toutes les colonnes, métadonnées, identifiants et valeurs susceptibles de permettre une réidentification.

## Sécurité

Une vulnérabilité, une clé exposée ou un défaut susceptible d'affecter des données financières doit être signalé avec le canal privé GitHub. Ne créez pas d'issue publique contenant une preuve d'exploitation, une clé ou des données réelles.

Consultez [SECURITY.md](SECURITY.md) avant toute modification du connecteur, du parseur, des exports ou des en-têtes de sécurité.

## Vérifications attendues

Avant une pull request :

```powershell
py -3 tools/build_views.py
py -3 tools/sync_asset_version.py
py -3 tools/verify.py
```

Vérifiez ensuite `git status` et le contenu complet du diff. Les dossiers `manual_data/`, `data/`, `local-data/` et `logs/` ne doivent contenir aucune donnée ajoutée au commit.

## Acceptation

Le maintien d'une contribution dans le projet reste à la discrétion du mainteneur. Une contribution peut être adaptée ou retirée, notamment pour des raisons de sécurité, de qualité, de licence, de confidentialité ou de conformité avec les services tiers.
