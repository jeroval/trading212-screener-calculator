# Sécurité et confidentialité

Ne publiez jamais d'exports Trading 212 réels dans un ticket, une pull request ou un commit. Ces fichiers peuvent révéler les actifs détenus, les montants investis, les transactions et des identifiants d'opérations.

Une clé API et son secret doivent être traités comme un mot de passe. Si l'un d'eux a été partagé dans un message, une capture d'écran, un journal ou un dépôt, révoquez immédiatement la clé depuis Trading 212 et créez-en une nouvelle. Pour Portfolio Studio, accordez uniquement les droits de lecture `account data`, `portfolio` et `history` ; n'accordez jamais de permission de passage ou d'annulation d'ordres.

Le connecteur local conserve la clé et le secret uniquement en mémoire vive pendant son exécution. Il ne faut pas les ajouter à un fichier `.env`, au code source, au stockage du navigateur ou à la configuration VS Code. Fermer le lanceur actif ou utiliser le bouton **Déconnecter** efface la session locale.

Le serveur local ne publie que les fichiers nécessaires à l’interface : `index.html`, `assets/` et `src/views/`. Les dossiers de données, journaux, sources serveur, tests, outils, fichiers cachés et métadonnées Git ne sont jamais servis par HTTP. Les requêtes dont l’hôte n’est pas une adresse loopback sont refusées.

Les instantanés quotidiens de valorisation sont enregistrés dans `local-data/portfolio-snapshots.json` avec des permissions locales restrictives. Ils contiennent des montants, positions, tickers et ISIN, mais aucun identifiant API. Ce dossier est ignoré par Git : ne le publiez pas et sauvegardez-le uniquement sur un support de confiance.

Les journaux de développement excluent les identifiants et les données financières, mais peuvent contenir des métadonnées techniques comme les dates, chemins locaux, versions de navigateur et durées d'appel. Relisez toujours les fichiers de `logs/` avant de les transmettre à un tiers.

Les exports CSV générés par l’application neutralisent les cellules pouvant être interprétées comme des formules par un tableur. Conservez cette protection pour toute nouvelle fonction d’export.

Avant toute publication :

1. vérifier `git status` ;
2. confirmer que les fichiers `data/*.csv` sont ignorés ;
3. anonymiser intégralement tout fichier de démonstration ;
4. rechercher accidentellement toute clé ou tout secret avant le commit ;
5. ne pas utiliser les calculs fiscaux comme substitut à un IFU officiel ou à un conseil professionnel.

Pour signaler une vulnérabilité, privilégiez un échange privé avec le mainteneur plutôt qu'un ticket public contenant des données réelles.
