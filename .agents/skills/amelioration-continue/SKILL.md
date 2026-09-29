---
name: amelioration-continue
description: Effectuer une boucle bornée d'amélioration du code ou du produit, puis mémoriser ce qui a fonctionné, échoué ou reste inconnu. À utiliser pour une demande d'amélioration continue, pas pour chaque petite correction sans besoin de retour d'expérience.
---

# Amélioration continue

Réaliser une amélioration justifiée et laisser une trace utile au prochain cycle, sans créer du travail pour remplir une boucle.

## Avant d'agir

- Respecter les limites de `AGENTS.md`. Un appel correspond à un cycle. N'enchaîner plusieurs cycles que si l'utilisateur fixe une limite explicite de nombre, de durée ou de budget.
- Lire `docs/amelioration-continue.md` et vérifier l'état Git avant toute modification. Préserver les changements existants et ne pas les inclure dans la trace.
- Choisir un signal concret : retour ou problème documenté, défaut reproductible, échec de vérification, coût de maintenance démontré ou mesure existante pertinente. Une intuition issue d'une lecture du code reste une hypothèse.
- Avant de modifier le code, noter dans le journal le signal et sa source, l'état de référence, l'hypothèse, le critère de réussite et le critère de non-dégradation. Ne pas réécrire ces critères après le résultat ; ajouter une correction datée si une erreur indépendante est découverte.
- S'il n'existe aucune amélioration suffisamment justifiée, expliquer le manque de preuve et s'arrêter.

## Réaliser et vérifier

- Effectuer un changement cohérent et limité. N'élargir le périmètre que si un défaut découvert rendrait la solution incomplète ou dangereuse.
- Suivre `CONTRIBUTING.md` et `docs/architecture.md` pour les commandes et conventions pertinentes. Après une modification de vue, régénérer les fichiers dérivés avec les commandes du projet plutôt que de modifier manuellement `assets/js/generated/`.
- Exécuter les contrôles pertinents au changement, notamment `py -3 tools/verify.py` quand la modification de code le justifie. Consigner la commande et son résultat exact. Ne pas assimiler réussite technique et bénéfice utilisateur.
- Si le changement échoue, examiner le résultat, corriger seulement avec une information nouvelle, puis noter l'échec et sa condition. Ne pas répéter la même tentative sans nouvel élément.

## Mémoriser et terminer

- Mettre à jour l'entrée commencée dans `docs/amelioration-continue.md` : fichiers touchés, vérifications et résultats, ce qui a aidé ou échoué, dans quelles conditions, décision et déclencheur de reprise.
- Distinguer l'état du changement, sa vérification technique et l'effet utilisateur. Indiquer explicitement quand l'effet utilisateur n'a pas été observé ou reste inconclusif.
- Ne promouvoir une pratique comme leçon réutilisable que si l'observation la justifie ; conserver les échecs avec leur contexte au lieu d'en faire une règle universelle.
- N'inscrire aucun CSV réel, montant personnel, identifiant, clé ou secret. Ne pas modifier `AGENTS.md` dans cette Skill : ses propres règles exigent un mandat explicite.
- Terminer après le cycle demandé, si aucun prochain pas n'est justifié, ou à la limite fixée. Restituer les changements, les résultats et la condition de reprise.
