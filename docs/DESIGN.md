# Design graphique de Portfolio Studio

Le tableau de bord place le capital en premier, puis les résultats de la période et la courbe qui permet de les interpréter. **Sources et imports** sépare l’ajout des fichiers du contrôle de leur couverture. À l’ouverture, le bouton CSV et l’accès facultatif à l’API précèdent un aperçu signalé comme fictif. Les trois cartes sous l’aperçu décrivent le parcours d’import, de vérification et d’analyse. Après import, la courbe et les indicateurs utilisent les données locales.

## Analytics Dashboard

Le fond gris clair, les cartes blanches et les accents bleu et ambre reprennent l’entrée **Analytics Dashboard** de UI UX Pro Max. L’accueil adapte le titre, les cartes translucides et le graphique de présentation de la démo au parcours de Portfolio Studio. [Démo de référence](https://uupm.cc/demo/saas-analytics-dashboard) · [Palette de référence](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/data/colors.csv#L8)

| Usage | Couleur | Variable CSS |
|---|---|---|
| Fond principal | `#F8FAFC` | `--bg` |
| Panneaux et cartes | `#FFFFFF` | `--card` |
| Surface secondaire | `#E9EEF6` | `--card2` |
| Bordure de panneau | `#DBEAFE` | `--line` |
| Texte principal | `#1E3A8A` | `--text` |
| Légendes et métadonnées | `#475569` | `--muted` |
| Action principale, sélection et focus | `#1E40AF` | `--action`, `--accent`, `--focus` |
| Résultat positif | `#166534` | `--green` |
| Résultat négatif ou erreur | `#B91C1C` | `--red` |
| Texte d’avertissement | `#92400E` | `--warning-text` |
| Série des flux externes | `#D97706` | `--amber` |
| Série du capital interpolé | `#3B82F6` | `--capital-line` |

Le vert et le rouge signalent les gains et les pertes. L’ambre foncé sert aux libellés d’avertissement pour garder un contraste lisible sur les fonds clairs. Les graphiques de comparaison ont leurs propres couleurs de série. [Variables de la palette](../assets/css/base.css)

Le capital est affiché dans la couleur du texte principal. Les alertes portent un libellé, la navigation active combine un trait latéral et `aria-current`, et la série interpolée est en pointillés. Les séries décochées restent identifiables par leur nom.

Les cartes de synthèse utilisent des chiffres tabulaires. Elles occupent une rangée sur ordinateur et deux sur mobile. La courbe ajuste le nombre de dates à sa largeur. La page défile lorsque les détails dépassent l’écran et les commandes de période restent accessibles dans l’en-tête. Sur mobile, le menu défile horizontalement et les actions peuvent passer à la ligne.

## Vérification du 26 novembre 2026

Vérification dans Chrome 158.0.8127.89 sous Windows, depuis `index.html` en mode local. L’essai d’import utilise 12 opérations fictives sur 11 mois. Les quatre indicateurs affichent les mêmes valeurs qu’avec la version anthracite.

| Contrôle | Observé |
|---|---|
| Premier import à 390 × 844 | Le bouton descendait à 1 076 px et tient désormais dans le premier écran, à 462 px du haut. Le choix de fichier a été ouvert avec la barre d’espace. |
| Synthèse à 1440 × 1000 | Le graphique débordait de son panneau de 124 px de haut. Le graphique de 290 px et sa légende tiennent dans le panneau de 379 px. |
| Navigation à 320 px, clavier et langue | Aucun débordement horizontal de la page de synthèse à 320 px. Le focus est visible sur la navigation et l’import. Échap ferme le graphique agrandi et restitue le focus. L’en-tête passe en anglais. |
| Contrastes ciblés | Bouton d’accueil 8,72:1. Sur surface secondaire, texte secondaire 6,50:1, gains 6,12:1, pertes 5,55:1 et texte d’avertissement 6,09:1. Focus sur sélection 8,01:1. Courbe bleue sur blanc 3,68:1. |
| Premier import invalide | Le motif « Format Trading 212 non reconnu » est enregistré. L’accueil reste affiché sans message d’erreur visible. Ce comportement a été reproduit sur les deux révisions. |

Les mesures de contraste ciblent les couples du tableau, avec les seuils de 4,5:1 pour le texte courant et de 3:1 pour les éléments graphiques utiles. [WCAG 2.2, contraste du texte](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html) · [WCAG 2.2, contraste des composants et graphiques](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)

Le [test navigateur de disposition](../tests/browser/summary-layout.html) rejoue le premier accès mobile et la disposition après import avec `py -3 tools/verify.py`. Les essais sur téléphone et au lecteur d’écran restent à valider.
