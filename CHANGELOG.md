# Journal des évolutions

Ce fichier décrit les changements visibles ou importants de Portfolio Studio.

Les évolutions en cours restent dans **À publier**. Lors d’une publication, elles sont déplacées sous un numéro de version au format `MAJEURE.MINEURE.CORRECTIF`, puis un tag Git correspondant est créé, par exemple `v1.3.1`.

## À publier — cible 2.5.0

### Ajouté

- Commande unique `tools/verify.py` et intégration continue Windows/Linux pour vérifier les vues générées, le Python et les tests dans un navigateur réel.
- Tests JavaScript exécutables des calculs financiers et des invariants de données, sans dépendance Node.js.
- Décisions d'architecture, contrat de l'API locale et guide de dépannage destinés aux contributeurs.
- Version explicite du format des instantanés locaux, avec lecture compatible des fichiers antérieurs.
- Empreinte reproductible des ressources front-end afin d'éviter les versions de cache mises à jour manuellement.
- Benchmark navigateur facultatif du parsing et du dédoublonnage sur données synthétiques.
- Socle juridique et communautaire pour la distribution libre du projet personnel : licence MIT, notice juridique, politique de confidentialité locale, droits tiers, règles de contribution, cadre d’assistance et checklist de publication.
- Formulaire GitHub d’anomalie imposant l’utilisation de données fictives et redirection des vulnérabilités vers le signalement privé afin d’éviter la publication de secrets ou de données financières.
- Le screener permet désormais de dérouler chaque instrument pour consulter ses achats et ventes, regroupés par date avec montant total, quantité, prix moyen exécuté et résultat réalisé.
- Courbe de capital interpolé combinant la trésorerie reconstruite et une valorisation géométrique des positions entre les prix de transaction, avec ancrage final sur l’instantané API lorsqu’il existe.
- Détail de la méthode et de la couverture au survol de chaque point estimé.
- Indicateur « Performance MAX » indépendant de la période sélectionnée, affichant en euros et en pourcentage l’écart entre la valeur actuelle du compte et les apports nets depuis l’ouverture.
- Séparation visuelle entre la situation globale du compte et les indicateurs ajustés à la période sélectionnée.
- Sélection simultanée de plusieurs courbes de capital afin de superposer notamment le capital interpolé et les apports nets cumulés depuis l’origine, y compris lorsque l’affichage est limité à une période récente.
- Décomposition vérifiable du résultat net réalisé en plus-values, moins-values, distributions et frais, avec des groupes repliables détaillant chaque composante au clic.
- Treemap enrichie avec tickers boursiers simplifiés, échelle relative du rouge foncé au vert clair selon la performance latente et infobulles indiquant le montant investi, le gain ou la perte colorisé et le dernier prix connu.
- Outils de tri et de filtrage dans les en-têtes de colonnes des tableaux compatibles : tri ascendant ou descendant, recherche textuelle et filtres à choix lorsque des valeurs pertinentes sont disponibles.
- Nouvelle calculatrice de projection avec quatre paramètres (placement initial, versement mensuel, performance annuelle et durée), un capital final estimé et deux courbes comparant le capital versé au capital total composé.
- Rééquilibrage repensé : scénarios d’investissement, de retrait ou d’achats et ventes, aperçu de l’effet avant décision et indicateur d’alignement aux pondérations cibles.
- Synthèse de dépenses par carte avec évolution périodique, dépenses, frais et cashback documentés, catégories, indicateurs de période et opérations récentes.
- Nouvelle synthèse fiscale annuelle orientée vers les principaux montants et rubriques à vérifier, avec export imprimable en PDF, suivi facultatif des moins-values antérieures et liens vers les formulaires DGFiP pertinents.
- Tests de navigateur supplémentaires pour les tableaux, les vues carte et rééquilibrage, les calculs financiers et les invariants des données.

### Modifié

- Les panneaux de projection et de rééquilibrage ont été réorganisés pour clarifier l’ordre de lecture et mieux s’adapter à la largeur disponible, y compris sur écran étroit.
- La synthèse fiscale privilégie les montants annuels plutôt que l’affichage systématique des transactions et des titres ; les estimations restent accompagnées de leur portée et de leurs limites.
- Les textes et composants ajoutés aux vues sont intégrés à la traduction française / anglais britannique.

### Corrigé

- Le libellé « Cashback » n'est plus altéré en « Liquiditésback » par la traduction partielle de « Cash ».
- Le libellé « Synchroniser l’historique » n’est plus retraduit partiellement par le moteur bilingue.
- La date la plus ancienne de chaque historique importé est désormais utilisée par défaut comme point de départ à 0 €, tout en restant modifiable ou supprimable dans le panneau de couverture.
- La courbe distincte « Valeur du portefeuille API », redondante avec le dernier point du capital interpolé, a été retirée. L’aide précise désormais que l’historique est estimé tandis que la dernière valeur est directement observée lors de la synchronisation API.
- Le survol des graphiques utilise désormais les coordonnées réellement rendues du SVG : le mois sélectionné suit correctement l’axe vertical de la souris, y compris lorsque le graphique est redimensionné.
- Le bandeau contenant le titre, les actions, la période, l’intervalle et le zoom reste visible pendant le défilement sur toutes les vues, avec une disposition compacte sous la navigation mobile.
- Sur grand écran, ce bandeau occupe toute la largeur disponible jusqu’au bord droit, rejoint directement la navigation latérale et aligne ses contrôles sur une ligne compacte lorsque l’espace le permet.
- La navigation latérale commence désormais exactement en haut de l’écran, sans la marge héritée des encadrés génériques.
- Les angles de la navigation latérale sont désormais carrés afin qu’elle rejoigne les bords de l’écran sans creux visibles.
- La séparation verticale entre la navigation et le bandeau supérieur a été retirée afin de former une surface visuelle continue.
- La bordure inférieure du bandeau supérieur a également été retirée pour éliminer le trait clair au-dessus du contenu.
- La période dynamique est désormais affichée une seule fois dans le bandeau supérieur, sans répéter l’intervalle déjà indiqué par son sélecteur ; les rappels de période présents dans les vues sont masqués.
- Sur les écrans de bureau suffisamment grands, le tableau de bord adapte désormais ses deux rangées de panneaux à la hauteur visible du navigateur ; le graphique et la treemap se redimensionnent, tandis que les détails trop longs défilent à l’intérieur de leur panneau.
- Le rapprochement distingue désormais clairement la « Situation historique » MAX de la « Période sélectionnée » ; la période et la portée du filtre sont affichées uniquement au-dessus des indicateurs concernés.
- La conversion des retenues à la source de l’export Trading 212 utilise désormais le sens de conversion propre à ce champ et arrondit chaque prélèvement au centime avant cumul, ce qui évite de surestimer le total affiché.
- Les montants estimés de retenue fiscale sont présentés comme des prélèvements détectés à vérifier : ils ne sont pas assimilés automatiquement à un crédit d’impôt déductible.

### Supprimé

- Courbe et dernière valeur « Capital reconstitué », redondantes avec le capital interpolé conservé comme estimation historique principale.

### Sécurité

- Les écritures concurrentes d'instantanés sont sérialisées et utilisent un fichier temporaire unique avant remplacement atomique.
- Tous les dossiers nommés `manual_data` et leur contenu sont désormais ignorés par Git.
- Le serveur HTTP applique une liste blanche de fichiers statiques et bloque les dossiers sensibles, les traversées de chemins, les liens sortant du projet et les noms d’hôte non locaux.
- Une politique CSP et des en-têtes d’isolation du navigateur réduisent les risques d’injection, de framing et de chargement de ressources externes.
- Les exports CSV neutralisent les cellules susceptibles d’être exécutées comme formules par Excel ou LibreOffice.
- Les rapports historiques refusent les URL non HTTPS, les ports inhabituels, les destinations locales ou privées et les redirections vers ces destinations.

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
