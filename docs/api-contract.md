# Contrat de l'API locale

Le connecteur sert uniquement l'interface locale sur `http://127.0.0.1:8000`. Ce contrat décrit les routes maintenues entre le navigateur et le processus Python ; il ne s'agit pas d'une API publique.

## Protection des requêtes

`GET /api/trading212/status` fournit un `requestToken` propre au processus après validation de l'hôte local. Toutes les autres routes API exigent :

- `X-Portfolio-Request: 1` ;
- `X-Portfolio-Token: <requestToken>` ;
- un hôte local et, lorsqu'ils sont présents, une origine, un référent et des métadonnées Fetch cohérents.

Les réponses financières utilisent `Cache-Control: no-store`. Les erreurs applicatives sont des objets JSON `{ "error": "…" }`.

## Routes

| Méthode | Route | Corps / réponse principale | Statuts usuels |
|---|---|---|---|
| `GET` | `/api/trading212/status` | disponibilité, connexion, environnement, version, jeton | `200`, `403` |
| `POST` | `/api/trading212/connect` | `{ apiKey, secret, environment }` ; renvoie l'instantané | `200`, `400`, erreur amont |
| `DELETE` | `/api/trading212/session` | efface les identifiants en mémoire | `200`, `403` |
| `GET` | `/api/trading212/snapshot` | compte, positions, ordres et référentiels utiles | `200`, `401`, erreur amont |
| `POST` | `/api/trading212/history/sync` | `{ from: YYYY-MM-DD, to: YYYY-MM-DD }` | `202`, `400`, `409` |
| `GET` | `/api/trading212/history/status` | état du travail historique | `200`, `403` |
| `GET` | `/api/trading212/history/result` | état et lignes lorsque le travail est terminé | `200`, `409` |
| `GET` | `/api/trading212/activity` | ordres, dividendes et transactions récents | `200`, `401`, erreur amont |
| `POST` | `/api/debug/client-log` | événement de diagnostic filtré | `202`, `400` |

La liste des endpoints Trading 212 autorisés est fermée dans `ALLOWED_UPSTREAM_REQUESTS`. Elle ne contient aucune route de passage, modification ou annulation d'ordre.

## Compatibilité des instantanés

`local-data/portfolio-snapshots.json` est une liste bornée à 3 660 journées. Chaque enregistrement possède `schemaVersion: 1`. Les fichiers historiques sans ce champ sont lus comme la version 1 ; une version future inconnue est ignorée afin de ne pas interpréter silencieusement un format incompatible.
