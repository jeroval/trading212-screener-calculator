---
name: fiabilite-financiere
description: Examiner ou modifier des calculs, projections, estimations fiscales, imports ou affichages de données financières dans Portfolio Studio. À utiliser dès qu'une valeur financière ou une donnée de compte peut changer.
---

# Fiabilité financière

Préserver la traçabilité, les limites et la confidentialité des résultats financiers.

## Sources du projet

Lire uniquement les références pertinentes :

- `docs/architecture.md` pour les modules, les jeux de données et les fichiers générés ;
- `CONTRIBUTING.md` pour les limites des contributions et les données de test ;
- `PRIVACY.md` et `SECURITY.md` pour les données locales et le connecteur ;
- `docs/fiscal-dashboard-methodology.md` pour les estimations fiscales.

## Vérifier le sens du résultat

- Identifier la source, la couverture, la devise, la période et les hypothèses nécessaires au calcul.
- Garder distincts données observées, estimations, projections et valeurs manquantes. Ne pas inventer un taux de change, une assiette fiscale, une classification ou un historique absent.
- Préserver la séparation des sources CSV et API. Ne pas ajouter de route d'ordre, de modification ou d'annulation chez le courtier.
- Pour une règle fiscale ou réglementaire qui peut changer, consulter une source officielle actuelle et noter le millésime applicable. Ne pas présenter l'outil comme un avis financier, fiscal ou juridique.
- Vérifier les cas limites pertinents : période partielle, devise non convertible, valeur nulle ou invalide, opération spéciale, doublon et historique de prix de revient incomplet.

## Protéger les données

- Utiliser uniquement des données fictives, synthétiques ou publiques autorisées pour les exemples et contrôles.
- Ne jamais inscrire dans le dépôt, le journal d'amélioration ou les sorties : exports réels, montants personnels, identifiants de compte ou de transaction, clés ou secrets.
- Conserver les clés API en mémoire du connecteur ; ne pas ajouter de stockage navigateur, journalisation ou mise en cache de réponses financières.
- En revue seule, signaler les limites et éléments à valider ; ne pas certifier la conformité d'un calcul sur la seule base d'une inspection.

Pour une modification de code, vérifier les conséquences et contrôler le résultat avec les outils pertinents du projet.
