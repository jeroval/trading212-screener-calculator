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
