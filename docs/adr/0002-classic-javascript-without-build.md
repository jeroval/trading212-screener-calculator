# ADR 0002 — JavaScript classique sans chaîne de compilation

- Statut : accepté
- Date : 2026-09-25

## Contexte

Le mode CSV doit pouvoir être ouvert localement et le projet doit rester accessible à un contributeur disposant seulement de Python et d'un navigateur moderne.

## Décision

L'interface utilise des scripts JavaScript classiques chargés dans l'ordre déclaré par `assets/js/shell.js`. Les calculs financiers purs sont regroupés sous `assets/js/domain/`, les fonctions de présentation sous `assets/js/app/` et les fragments HTML sous `src/views/`.

Le navigateur réel exécute les tests JavaScript sans dépendance npm. Le paquet de vues hors ligne est généré par `tools/build_views.py` et vérifié sans réécriture par `tools/verify.py`.

## Conséquences

- aucune installation Node.js n'est nécessaire ;
- l'ordre des scripts constitue un contrat explicite et testé ;
- les nouveaux calculs doivent privilégier des fonctions pures testables ;
- une migration vers un framework ou un bundler ne sera envisagée que si un besoin mesuré justifie son coût.
