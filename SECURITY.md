# Sécurité de Portfolio Studio

## Modèle de confiance

Portfolio Studio suit une architecture locale par défaut :

- les CSV et les calculs financiers restent dans le navigateur ;
- le parsing des CSV est effectué dans un Web Worker borné ;
- la clé et le secret Trading 212 restent uniquement dans la mémoire du connecteur local ;
- le connecteur écoute exclusivement sur `127.0.0.1` ;
- aucune route de passage, modification ou annulation d'ordre n'est autorisée ;
- les réponses financières ne doivent jamais être mises en cache ou journalisées.

Un serveur public doit seulement distribuer les fichiers statiques. Le connecteur Python actuel est mono-utilisateur et ne doit jamais être exposé directement sur Internet.

## Protections du connecteur local

Chaque lancement génère une capacité aléatoire temporaire. Les routes sensibles exigent simultanément :

- un hôte de boucle locale exact ;
- une origine locale cohérente lorsqu'elle est présente ;
- un contexte Fetch Metadata local ;
- l'en-tête applicatif attendu ;
- la capacité aléatoire du processus.

Les appels sortants Trading 212 sont limités à une liste blanche d'endpoints de consultation et de génération d'exports historiques. Les URLs de téléchargement sont revalidées après chaque redirection et les destinations privées sont refusées.

## Limites de ressources

- 25 fichiers CSV par sélection ;
- 25 Mo par fichier ;
- 250 000 opérations par source ;
- 128 colonnes et 100 000 caractères par cellule ;
- 30 secondes par tâche de parsing dans le navigateur ;
- 25 Mo par réponse JSON Trading 212 ;
- 50 Mo par rapport historique téléchargé.

Ces plafonds protègent la mémoire et la disponibilité. Ils pourront être ajustés après mesure, mais ne doivent pas être supprimés.

## Exigences pour un hébergement public

L'origine publique doit :

- être servie uniquement en HTTPS avec HSTS ;
- utiliser les en-têtes CSP, anti-framing, nosniff et Permissions Policy du connecteur ;
- servir les scripts depuis sa propre origine, sans publicité ni script analytique tiers ;
- publier des ressources immuables versionnées ;
- ne jamais mettre en cache une réponse contenant des données financières ;
- ne jamais collecter les clés API, CSV, positions, transactions ou résultats calculés ;
- ne jamais exposer le connecteur local derrière un reverse proxy public.

La chaîne de publication doit utiliser MFA, des branches protégées, une revue obligatoire, des dépendances verrouillées et des artefacts signés pour le connecteur distribué.

## Données conservées localement

Les données importées restent en mémoire dans le navigateur. Seules les préférences non sensibles de langue et de masquage utilisent `localStorage`.

Une clé API et son secret doivent être traités comme un mot de passe. Ils ne doivent jamais être placés dans un fichier `.env`, le code source, la configuration VS Code ou le stockage du navigateur. Fermer le connecteur ou utiliser **Déconnecter** efface la session gardée en mémoire.

Le connecteur conserve facultativement un instantané quotidien assaini dans `local-data/portfolio-snapshots.json`, sur l'ordinateur de l'utilisateur. Cet instantané contient des montants, positions, tickers et ISIN, mais aucun identifiant API. Le dossier est exclu de Git, protégé par des permissions locales restrictives et n'est jamais servi par HTTP.

Les journaux excluent les identifiants et les données financières. Ils peuvent toutefois contenir des métadonnées techniques comme les dates, chemins locaux, versions de navigateur et durées d'appel ; ils doivent être relus avant toute transmission à un tiers.

Les exports CSV produits par l'application neutralisent les cellules pouvant être interprétées comme des formules par un tableur. Cette protection doit être conservée pour toute nouvelle fonction d'export.

## Validation avant publication

Exécuter :

```sh
python -m unittest discover -s tests -v
```

Vérifier également :

- qu'aucun secret ou CSV personnel n'apparaît dans `git status` ;
- que tout fichier de démonstration est intégralement anonymisé ;
- que le connecteur refuse un `Host` externe et un jeton local incorrect ;
- que les endpoints d'ordre Trading 212 restent absents de la liste blanche ;
- que le Worker CSV est autorisé par la CSP et servi depuis la même origine ;
- que les réponses API portent `Cache-Control: no-store`.

Les calculs fiscaux restent des aides au contrôle et ne remplacent ni un IFU officiel ni un conseil professionnel.

## Signalement

Une vulnérabilité ne doit pas être publiée avec des données réelles, une clé API ou un secret. Utilisez le canal privé de signalement du dépôt lorsqu'il est configuré. Révoquez immédiatement toute clé Trading 212 potentiellement exposée.
