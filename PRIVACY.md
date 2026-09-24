# Confidentialité et traitement local des données

Dernière mise à jour : 25 septembre 2026.

## Principe général

Dans sa version actuelle, Portfolio Studio est conçu pour fonctionner localement. Le mainteneur du projet n'exploite aucun serveur applicatif recevant les CSV, positions, transactions, résultats, clés ou secrets des utilisateurs.

## Données traitées sur l'appareil

Le logiciel peut traiter localement :

- les fichiers CSV sélectionnés par l'utilisateur ;
- les transactions, positions, revenus, frais et mouvements de trésorerie qu'ils contiennent ;
- les réponses obtenues directement par le connecteur local auprès de l'API ;
- les résultats et graphiques calculés dans le navigateur ;
- les préférences de langue et de confidentialité ;
- les instantanés et journaux locaux décrits ci-dessous.

Ces données ne sont pas téléversées vers le mainteneur du projet.

## Connexion facultative à Trading 212

Lorsque l'utilisateur active volontairement le connecteur :

1. la clé et le secret sont transmis par le navigateur au connecteur exécuté sur `127.0.0.1` ;
2. ils restent uniquement en mémoire pendant la session ;
3. le connecteur appelle directement les domaines API de Trading 212 ;
4. la déconnexion ou l'arrêt du connecteur efface les identifiants conservés en mémoire.

Trading 212 traite alors les requêtes et données conformément à ses propres conditions et informations de confidentialité. Portfolio Studio n'est pas responsable de ces traitements tiers.

## Stockage local

- Les CSV et calculs restent en mémoire pendant la session du navigateur.
- La langue et le mode confidentialité peuvent être conservés dans `localStorage`.
- Le connecteur peut enregistrer un instantané quotidien dans `local-data/portfolio-snapshots.json`.
- Les journaux de diagnostic ne sont écrits que lorsque leur mode est activé et sont placés dans `logs/`.
- Les dossiers `local-data/`, `logs/`, `data/` et `manual_data/` ne doivent jamais être publiés.

Pour effacer les données locales, fermez la page et le connecteur, supprimez les fichiers présents dans `local-data/` et `logs/`, puis effacez les données du site local dans les paramètres du navigateur si vous souhaitez également supprimer les préférences.

## Cookies et mesure d'audience

La version distribuée n'intègre ni publicité, ni outil de mesure d'audience tiers, ni traceur de profilage. Elle n'a pas besoin d'un cookie publicitaire pour fonctionner.

Un hébergeur statique, un reverse proxy ou GitHub peut néanmoins traiter des données techniques telles que l'adresse IP, l'horodatage et le navigateur selon sa propre politique. Toute personne qui déploie une copie publique devient responsable de documenter sa configuration, ses journaux, ses sous-traitants et ses éventuels traceurs.

## Contributions et assistance

Les issues, discussions et pull requests GitHub sont publiques sauf indication contraire. N'y publiez jamais :

- de clé ou secret API ;
- de CSV ou relevé réel ;
- de numéro de compte, identifiant de transaction ou donnée fiscale ;
- de capture affichant des montants ou informations personnelles non masqués.

Les informations volontairement transmises au mainteneur pour une demande d'assistance ou un signalement sont utilisées uniquement pour examiner cette demande. Utilisez le canal privé de sécurité lorsqu'une publication créerait un risque.

## Portée

Cette politique décrit le logiciel tel qu'il est distribué et exécuté localement. Elle devra être remplacée ou complétée avant l'ajout d'un compte en ligne, d'une télémétrie, d'un hébergement traitant des données financières ou d'un service commercial.
