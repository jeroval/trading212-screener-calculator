# Mémoire des cycles d'amélioration

Cette page conserve les résultats utiles aux prochains changements. Elle complète `AGENTS.md` sans remplacer ses règles.

## Tenir la mémoire

- Enregistrer les observations de première main avec leur source, date, population et conditions quand ces éléments sont disponibles.
- Définir le signal, la référence et les critères avant le changement ; ajouter le résultat après vérification.
- Distinguer l'état du code, le résultat des contrôles techniques et l'effet observé pour les utilisateurs.
- Décrire ce qui a aidé ou échoué et les conditions correspondantes. Un échec local n'est pas une loi générale ; des résumés répétés ne sont pas de nouvelles preuves.
- Garder les entrées brèves et renvoyer vers le diff, l'issue ou le rapport qui contient les détails.
- Ne jamais stocker de données financières réelles, de secrets, de clés ou d'informations personnelles.

## Leçons réutilisables

### Ce qui a aidé

Aucune leçon issue d'un cycle documenté pour le moment.

### Ce qui n'a pas aidé

Aucun échec documenté pour le moment. Les cycles futurs pourront consigner les tentatives infructueuses avec leur contexte.

## Journal des cycles

Pour chaque amélioration justifiée, commencer une entrée avant le changement, puis la compléter. Ne pas créer d'entrée pour une simple activité sans résultat ni apprentissage utile.

### Modèle d'entrée

#### [AAAA-MM-JJ] Titre court

- **Besoin ou signal :**
- **Source, date, personnes concernées et conditions :**
- **État de référence :**
- **Hypothèse et critère de réussite :**
- **Critère de non-dégradation :**
- **Changement et fichiers concernés :**
- **État :** proposé / en cours / réalisé / annulé
- **Vérification technique :** commande et résultat, ou non exécutée
- **Effet utilisateur :** non observé / observé avec source et période / inconclusif
- **Ce qui a aidé ou échoué, et dans quelles conditions :**
- **Décision et déclencheur de reprise :**


#### [2026-09-28] Réduire les commandes redondantes du contrôle qualité

- **Besoin ou signal :** l'utilisateur a demandé de réduire les informations du contrôle qualité, puis a demandé une nouvelle amélioration.
- **Source, date, personnes concernées et conditions :** demande directe de l'utilisateur du projet, conversation du 2026-09-28 ; revue statique du tableau actuel, sans observation externe ni autre participant.
- **État de référence :** les filtres Bloquantes, À vérifier et Technique figuraient à la fois dans les compteurs du résumé et dans une seconde rangée sous la liste d'anomalies.
- **Hypothèse et critère de réussite :** garder les compteurs comme point unique de sélection et remplacer la seconde rangée par Afficher tout, visible seulement lorsqu'un filtre est actif ; la sélection, l'état annoncé et la remise à zéro restent utilisables au clavier.
- **Critère de non-dégradation :** aucun type d'anomalie ni détail ne devient inaccessible ; le filtre actif reste identifiable, la remise à zéro rend le focus au titre des anomalies, et le nouveau libellé est traduit en anglais.
- **Changement et fichiers concernés :** les compteurs pilotent désormais le filtre ; le bouton de remise à zéro est conditionnel, l'état actif est visible et le focus est transféré au titre. Sources : `src/views/data/api-report.html`, `assets/js/app/quality-dashboard.js`, `assets/css/data-imports.css`, `assets/js/translations/en-gb.js`. Vues régénérées dans `assets/js/generated/views-bundle.js` ; empreinte synchronisée dans `assets/js/shell.js` et `index.html`. Cette entrée couvre uniquement cette simplification ; les autres changements déjà présents dans le workspace relèvent du cycle précédent.
- **État :** réalisé.
- **Vérification technique :** `py -3 tools/build_views.py` a écrit le paquet de vues ; `py -3 tools/sync_asset_version.py` a synchronisé l'empreinte `asset-233ed67db641` ; `git diff --check` n'a signalé aucune erreur d'espacement, avec un avertissement Git sur la normalisation CRLF de `assets/js/generated/views-bundle.js`. Suite de tests non exécutée.
- **Effet utilisateur :** non observé ; la réduction d'une rangée par défaut est établie par le code, pas par une observation d'usage.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** la comparaison du résumé et du panneau d'anomalies a révélé la duplication. Une première insertion du style de focus a séparé un sélecteur CSS groupé ; la relecture du diff l'a détectée avant la génération finale et la règle a été replacée sans couper le style existant.
- **Décision et déclencheur de reprise :** conserver le changement en attendant un retour d'usage ; reprendre si les compteurs ne sont pas découverts comme filtres, si la navigation clavier perd le focus ou si un contrôle de parcours révèle une régression.


#### [2026-09-28] Aligner le compteur sur la liste filtrée

- **Besoin ou signal :** le badge d'anomalies peut afficher le nombre global alors que la liste visible ne contient qu'une catégorie filtrée.
- **Source, date, personnes concernées et conditions :** inspection statique de `renderQualityIssueList` le 2026-09-28 ; le compteur prend `issues.length` tandis que les lignes sont construites depuis `visible`. Aucun retour utilisateur externe n'est disponible.
- **État de référence :** après un filtre Bloquantes, À vérifier ou Technique, le badge peut ne pas correspondre au nombre de lignes affichées.
- **Hypothèse et critère de réussite :** afficher `visible.length` dans le badge ; avec Tout, le nombre reste le total, et avec une catégorie il correspond au résultat filtré, y compris zéro.
- **Critère de non-dégradation :** les compteurs de catégorie en haut gardent leurs totaux globaux ; filtres, reset, détails et comportement sans données restent inchangés.
- **Changement et fichiers concernés :** le badge utilise le nombre d’anomalies visibles dans le filtre courant. Fichier source : `assets/js/app/quality-dashboard.js` ; empreinte mise à jour dans `assets/js/shell.js` et `index.html`.
- **État :** réalisé.
- **Vérification technique :** `py -3 tools/sync_asset_version.py` a synchronisé l’empreinte `asset-72a6053a18e7` ; `git diff --check` n’a signalé aucune erreur d’espacement, avec l’avertissement Git de normalisation CRLF pour le paquet de vues déjà modifié. Suite de tests non exécutée.
- **Effet utilisateur :** non observé ; seule la cohérence entre badge et lignes affichées est vérifiée dans le code.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** la comparaison des tableaux `issues` et `visible` a permis d’isoler l’incohérence ; aucun échec nouveau constaté.
- **Décision et déclencheur de reprise :** conserver ce résultat jusqu’à un retour d’usage ; reprendre si le badge est interprété comme le total global pendant un filtre.

#### [2026-09-29] Vérifier la structure des instructions et skills agentiques

- **Besoin ou signal :** le dépôt versionne maintenant son environnement d'agent IA ; une erreur de nom ou de métadonnées pourrait rendre un skill introuvable sans faire échouer la CI.
- **Source, date, personnes concernées et conditions :** inspection du dépôt et de `AGENT_SYSTEM.md` §6 le 2026-09-29 ; règle locale demandant des contrôles automatisés pour les règles vérifiables mécaniquement. Aucun défaut réel ni incident d'utilisation observé.
- **État de référence :** aucun test dédié aux références de démarrage ni aux métadonnées des skills ; suite Python précédemment observée à 93 tests.
- **Hypothèse et critère de réussite :** un test `unittest` sans dépendance supplémentaire détectera les références de continuité manquantes, les skills sans front matter valide, les noms divergents du dossier et les doublons.
- **Critère de non-dégradation :** aucune modification des fichiers maîtres ou des skills ; les contrôles existants gardent leur périmètre et la suite Python demeure verte.
- **Changement et fichiers concernés :** à compléter après réalisation.
- **État :** en cours.
- **Vérification technique :** à exécuter après le changement.
- **Effet utilisateur :** non observé ; le contrôle vise à prévenir une régression de configuration, pas à établir un gain d'usage.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** à compléter après vérification.
- **Décision et déclencheur de reprise :** à compléter après vérification.
- **Changement et fichiers concernés :** ajout de `tests/test_agent_environment.py`, qui vérifie la chaîne `AGENTS.md` → `AGENT_SYSTEM.md` → fichiers de continuité, ainsi que le front matter, la correspondance nom/dossier et l'unicité des skills. Le premier essai échouait car il exigeait à tort que `AGENT_SYSTEM.md` référence directement le journal ; le test a été ajusté pour suivre la référence réelle du skill `amelioration-continue`.
- **État :** réalisé.
- **Vérification technique :** `py -3 -X faulthandler -m unittest tests.test_agent_environment -v` : 2 tests réussis après correction. `py -3 -X faulthandler tools/verify.py --skip-browser` : compilation Python, vues générées, empreinte et 95 tests Python réussis. Les tests navigateur ont été omis.
- **Effet utilisateur :** non observé ; la CI peut désormais signaler certaines erreurs de structure des instructions et skills, mais le contrôle ne prouve pas que Codex les charge réellement.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** le premier contrôle a révélé que le journal est référencé par le skill et non par `AGENT_SYSTEM.md`. Vérifier la chaîne effective a permis de corriger le test sans ajouter une référence redondante au fichier maître.
- **Décision et déclencheur de reprise :** garder ce contrôle avec les tests Python existants ; reprendre si l'organisation des fichiers de continuité change ou si la CI ne découvre plus automatiquement ce module.

#### [2026-09-29] Guider le premier démarrage

- **Besoin ou signal :** l'utilisateur souhaite mieux guider le premier usage après l'audit. La demande vise les personnes qui ouvrent l'application sans source chargée.
- **Source, date, personnes concernées et conditions :** demande directe du 2026-09-29, complétée par l'inspection statique de l'écran initial. Aucun essai utilisateur externe n'est disponible.
- **État de référence :** le tableau de bord présente des métriques vides ; l'import CSV est disponible dans l'en-tête, mais le parcours suivant et l'alternative API ne sont pas indiqués.
- **Hypothèse et critère de réussite :** un guide temporaire sur l'état vide, en trois étapes (importer, vérifier, explorer), avec un CTA branché sur l'import existant et une option API facultative, rendra le prochain geste compréhensible sans ajouter de données ou d'état persistant.
- **Critère de non-dégradation :** guide masqué dès qu'une source contient des données ou qu'une session API est établie ; import existant toujours accessible ; texte traduit en anglais ; parcours utilisable au clavier et sur écran étroit ; aucun changement aux calculs ou au traitement des données.
- **Changement et fichiers concernés :** ajout dans `src/views/dashboard/summary.html` d'un guide en trois étapes avec import CSV principal, accès API facultatif et rappel de vérification après import. `assets/js/app/bootstrap.js` pilote son affichage selon les données et la visite des vues Sources & imports / Contrôle qualité. `assets/css/features.css` fournit la mise en page responsive et le focus clavier ; `assets/js/translations/en-gb.js` ajoute les libellés anglais. `assets/js/generated/views-bundle.js` a été régénéré ; l'empreinte des ressources est actualisée dans `assets/js/shell.js` et `index.html`.
- **État :** réalisé.
- **Vérification technique :** `py -3 tools/build_views.py` et `py -3 tools/sync_asset_version.py` exécutés ; les deux commandes `--check` confirment les fichiers générés et l'empreinte `asset-905e447f9a36` à jour. `git diff --check` ne signale pas d'erreur de whitespace. Aucun test automatisé ni navigateur n'a été lancé dans ce cycle.
- **Effet utilisateur :** non observé ; la clarté reste à valider avec des personnes découvrant le produit.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** les contrôles existants servent de destinations du guide ; l'import et la connexion n'ont pas été dupliqués. L'état de visite reste en mémoire de session, sans stockage supplémentaire.
- **Décision et déclencheur de reprise :** garder le guide comme point de départ ; reprendre après retour d'une personne découvrant l'application ou si l'API n'est pas trouvable depuis le lien proposé.

#### [2026-09-29] Réduire l'encombrement des diagnostics API

- **Besoin ou signal :** l'utilisateur doute de la pertinence du grand panneau « Diagnostics API avancés » dans Sources & imports.
- **Source, date, personnes concernées et conditions :** demande directe du 2026-09-29 et inspection statique des vues Sources & imports, Contrôle qualité et des rendus API. Aucun retour d'autre utilisateur ni mesure d'ouverture disponible.
- **État de référence :** le panneau est présent même sans connexion ; l'ouvrir révèle en une fois état/valeurs/rapprochement, quotas/métadonnées, positions/ordres et activité récente. Le contrôle qualité récapitule déjà les alertes et écarts.
- **Hypothèse et critère de réussite :** afficher le panneau seulement après connexion API, puis séparer son résumé des tables spécialisées afin que la première ouverture expose un résumé utile sans imposer tout le détail technique.
- **Critère de non-dégradation :** conserver l'accès aux quotas, positions, ordres et activité à la demande ; le bouton de chargement d'activité reste visible ; le clic de chargement révèle son résultat ; aucune requête API ni calcul supplémentaire n'est déclenché automatiquement ; libellés traduits en anglais et commandes utilisables au clavier.
- **Changement et fichiers concernés :** `src/views/data/data.html` renomme le panneau en « Détails de la connexion API » et place quotas, métadonnées, positions, ordres et activité dans un accordéon secondaire. `assets/js/app/trading212-api.js` masque le panneau tant que l'API n'est pas connectée et ouvre le sous-panneau quand la personne demande le chargement d'activité. `assets/css/data-imports.css` ajoute les styles responsive et de focus ; `assets/js/translations/en-gb.js` fournit les libellés anglais. Vues générées dans `assets/js/generated/views-bundle.js`, empreinte mise à jour dans `assets/js/shell.js` et `index.html`.
- **État :** réalisé.
- **Vérification technique :** `py -3 tools/build_views.py` et `py -3 tools/sync_asset_version.py` exécutés ; leurs commandes `--check` confirment le paquet et l'empreinte `asset-bc182f4cb277`. `git diff --check` ne signale pas d'erreur de whitespace. Aucun test automatisé ni navigateur n'a été lancé.
- **Effet utilisateur :** non observé ; l'ouverture plus légère est une hypothèse à confirmer par retour d'usage.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** l'inspection du rendu a séparé l'information de rapprochement, utile au contrôle, des tableaux techniques spécialisés. Le détail demeure disponible après connexion ; l'activité reste chargée uniquement à la demande et son accordéon s'ouvre alors automatiquement.
- **Décision et déclencheur de reprise :** conserver cette hiérarchie en attendant un retour d'usage ; reprendre si les détails avancés restent difficiles à trouver pour les personnes connectées ou si des utilisateurs les ouvrent sans parvenir à interpréter leurs données.

#### [2026-09-29] Retirer les diagnostics API de Sources & imports

- **Besoin ou signal :** l'utilisateur a rejeté l'accordéon imbriqué et précisé que le panneau de détails API ne doit pas figurer dans Sources & imports.
- **Source, date, personnes concernées et conditions :** correction directe de l'utilisateur le 2026-09-29, après inspection du panneau et de la première simplification. Aucun retour d'autres utilisateurs n'est disponible.
- **État de référence :** les diagnostics spécialisés occupaient 57 lignes de vue et dépendaient d'un chargement manuel de trois sources d'activité API ; le contrôle qualité avait déjà sa propre ligne de rapprochement.
- **Hypothèse et critère de réussite :** retirer l'interface et les chargeurs spécialisés de Sources & imports, tout en gardant le statut de rapprochement API dans Contrôle qualité.
- **Critère de non-dégradation :** connexion, actualisation et synchronisation d'historique restent accessibles ; les alertes API et le rapprochement restent consultables dans Contrôle qualité ; aucune requête d'activité n'est déclenchée en remplacement.
- **Changement et fichiers concernés :** suppression du panneau de `src/views/data/data.html`, de ses styles, de son rendu dans `assets/js/app/trading212-api.js` et du chargement d'activité qui déclenchait jusqu'à trois appels API. Le rapprochement est maintenant conservé dans `S.apiReconciliation` et présenté dans Contrôle qualité (`assets/js/app/core.js`, `assets/js/app/quality-dashboard.js`). Les appels d'actualisation des données ont été reliés à ce calcul (`assets/js/app/bootstrap.js`, `assets/js/app/portfolio-data.js`) ; les traductions et les attentes d'interface correspondantes ont été ajustées. Vue générée et empreinte mises à jour.
- **État :** réalisé.
- **Vérification technique :** les commandes `py -3 tools/build_views.py --check`, `py -3 tools/sync_asset_version.py --check` et `git diff --check` passent. Aucun test automatisé ni navigateur n'a été lancé. `node --check` n'a pas pu être exécuté, car Node.js n'est pas installé dans cet environnement.
- **Effet utilisateur :** non observé ; le retour direct confirme le rejet du panneau imbriqué et son absence souhaitée sur cette page.
- **Ce qui a aidé ou échoué, et dans quelles conditions :** la première tentative a réduit l'espace mais conservait précisément la structure de panneaux imbriqués que l'utilisateur ne souhaitait pas. La clarification a conduit à retirer le bloc et son chargement d'activité plutôt qu'à le déplacer. Le statut de rapprochement a été découplé de son ancien DOM pour le garder dans le contrôle qualité.
- **Décision et déclencheur de reprise :** garder Sources & imports centré sur import, connexion et couverture ; ne réintroduire un écran de diagnostic que sur demande ou preuve d'un besoin distinct.
