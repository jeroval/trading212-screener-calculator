# ADR 0001 — Architecture locale par défaut

- Statut : accepté
- Date : 2026-09-25

## Contexte

Portfolio Studio manipule des historiques financiers et des identifiants API sensibles. Le projet doit rester simple à lancer sur Windows et Linux, sans service distant administré par le projet.

## Décision

Les CSV sont analysés dans le navigateur. Le connecteur Python écoute uniquement sur l'interface locale et conserve les identifiants Trading 212 en mémoire. Les instantanés persistés sont limités aux données de valorisation nécessaires. Les journaux, données locales et exports personnels restent hors de Git.

## Conséquences

- aucune infrastructure distante ni compte Portfolio Studio n'est requis ;
- la confidentialité dépend principalement du poste de l'utilisateur ;
- le connecteur doit conserver ses contrôles Host, Origin, Fetch Metadata et jeton éphémère ;
- une future version hébergée nécessiterait une décision d'architecture et un modèle de menace distincts.
