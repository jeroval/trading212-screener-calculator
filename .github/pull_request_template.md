## Version ciblée

Version prévue : `vX.Y.Z`

- [ ] Majeure — changement incompatible
- [ ] Mineure — nouvelle fonctionnalité compatible
- [ ] Corrective — correction ou amélioration compatible
- [ ] Sans nouvelle version — documentation ou maintenance interne uniquement

## Objet

Résumer le besoin et le résultat obtenu en quelques phrases.

## Évolutions

### Ajouté

-

### Modifié

-

### Corrigé

-

### Supprimé

-

Supprimer les catégories qui ne s’appliquent pas.

## Motivation et impact

Expliquer pourquoi ce changement est utile, les vues concernées et ses éventuelles limites.

## Journal des évolutions

- [ ] La section **À publier** de `CHANGELOG.md` est à jour.
- [ ] Aucun changement visible par l’utilisateur ne nécessite une entrée dans le journal.

## Vérifications

- [ ] Les tests passent avec `py -3 -m unittest discover -s tests`.
- [ ] L’application démarre avec le lanceur de la plateforme.
- [ ] Les différentes vues restent accessibles depuis le menu.
- [ ] L’import d’un CSV Trading 212 fonctionne si la modification le concerne.
- [ ] Les calculs modifiés ont été vérifiés sur un jeu de données de test.
- [ ] La mise en page a été contrôlée sur ordinateur et sur écran étroit si l’interface change.
- [ ] Les vues générées ont été reconstruites avec `py -3 tools/build_views.py` lorsqu’une vue source change.
- [ ] Aucun export financier personnel, secret ou fichier de `local-data/` n’est ajouté au commit.

## Droits, données et périmètre

- [ ] Je dispose des droits nécessaires sur le code, les textes et les ressources proposés et j'accepte leur distribution sous licence MIT.
- [ ] Toute dépendance, donnée ou ressource tierce ajoutée est identifiée avec sa licence ou son autorisation.
- [ ] La contribution ne contient aucune donnée réelle, clé, secret, identifiant de compte ou information fiscale personnelle.
- [ ] Aucun endpoint de passage, modification ou annulation d'ordre n'est ajouté.
- [ ] Le projet reste présenté comme personnel, expérimental, non officiel et sans affiliation avec Trading 212.
- [ ] Les hypothèses et limites de tout nouveau calcul financier sont documentées.

## Captures d’écran

Ajouter un avant/après pour toute modification visuelle, ou indiquer « Sans objet ».

## Risques et retour arrière

Indiquer les risques connus et comment revenir à la version précédente si nécessaire.
