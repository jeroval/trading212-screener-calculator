# Journal des évolutions

Ce fichier décrit les changements visibles ou importants de Portfolio Studio.

Les évolutions en cours restent dans **À publier**. Lors d’une publication, elles sont déplacées sous un numéro de version au format `MAJEURE.MINEURE.CORRECTIF`, puis un tag Git correspondant est créé, par exemple `v1.3.1`.

## À publier

Aucune évolution enregistrée après la préparation de la version 1.3.1.

## 1.3.1 — 2026-09-22

### Ajouté

- Carte de répartition en surfaces, inspirée des treemaps de portefeuille, avec une surface proportionnelle à la pondération de chaque position.
- Affichage du ticker, du nom et du poids de chaque position, avec le détail complet au survol et au clavier.
- Journal des évolutions et modèle de Pull Request intégrant la version ciblée, les contrôles et la procédure de retour arrière.

### Modifié

- La répartition utilise les valeurs de marché actuelles lorsque les positions Trading 212 sont disponibles.
- Sans valeur de marché, le coût restant est présenté explicitement comme une approximation.
- La carte s’adapte aux écrans étroits sans faire déborder les noms de positions.

### Supprimé

- Ancien graphique en anneau et total du coût restant affiché en son centre.

## 1.2.0 — 2026-09-22

### Ajouté

- Agent IA local de création de valeur dans `.github/agents/creation-valeur.agent.md`.
- Tableau de bord de synthèse dédié, séparé des vues d’analyse détaillées.

### Modifié

- Navigation réorganisée entre tableaux de bord, revenus et dépenses, planification, données et configuration.
- Rendement annualisé pondéré par les flux regroupé dans la vue Performance.
- Gestion des sources clarifiée entre les données API et les imports CSV, sans fusion silencieuse.

## 1.1.0 — 2026-09-21

### Ajouté

- Architecture technique documentée et modules JavaScript séparés par domaine métier.
- Lanceurs dédiés pour Windows et Linux.
- Journaux structurés au format NDJSON suivant les conventions ECS.
- Tests de cohérence de l’interface, de qualité des données et de sécurité du connecteur.

### Modifié

- Sources HTML déplacées dans `src/views/` et paquet hors ligne généré dans `assets/js/generated/`.
- Outils de développement regroupés dans `tools/` et connecteur local regroupé dans `server/`.
- Feuilles de style et scripts monolithiques répartis dans `assets/`.

---

Pour chaque Pull Request qui modifie le comportement ou l’interface, mettre à jour la section **À publier**. Les corrections purement internes peuvent être omises si la Pull Request l’explique explicitement.
