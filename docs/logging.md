# Journaux structurés ECS

Les journaux de Portfolio Studio utilisent le format NDJSON : chaque ligne est un document JSON indépendant conforme aux conventions de l’Elastic Common Schema (ECS) 9.4.0.

## Champs communs

Chaque événement contient au minimum :

- `@timestamp` — date UTC au format ISO 8601 ;
- `ecs.version` — version du schéma suivie ;
- `log.level` et `log.logger` — sévérité et source ;
- `service.name` et `service.version` — identité du connecteur ;
- `process.thread.name` — thread ayant produit l’événement ;
- `event.kind`, `event.module` et `event.dataset` — classification ;
- `message` — résumé lisible.

Les requêtes HTTP ajoutent notamment `http.request.*`, `http.response.*`, `url.*`, `user_agent.original`, `event.outcome` et `event.duration`. Selon ECS, `event.duration` est exprimé en nanosecondes.

Les champs sans équivalent ECS stable sont placés sous `custom`. Les valeurs simples utilisées pour filtrer sont placées sous `labels`.

## Exemple

```json
{"@timestamp":"2026-09-21T17:20:00.123Z","ecs":{"version":"9.4.0"},"log":{"level":"info","logger":"portfolio_studio.access"},"service":{"name":"portfolio-studio","version":"6"},"process":{"thread":{"name":"Thread-1"}},"event":{"kind":"event","module":"portfolio-studio","dataset":"portfolio-studio.access","action":"http-request","category":["web"],"type":["access"],"outcome":"success","duration":2500000},"message":"GET /api/trading212/status 200","http":{"request":{"id":"a1b2c3","method":"GET","body":{"bytes":0}},"response":{"status_code":200}},"url":{"path":"/api/trading212/status"}}
```

## Jeux de données

| Fichier | `event.dataset` | Contenu |
|---|---|---|
| `connector.ndjson` | `portfolio-studio.connector` | cycle de vie et session locale |
| `access.ndjson` | `portfolio-studio.access` | requêtes HTTP locales |
| `trading212-api.ndjson` | `portfolio-studio.upstream` | appels sortants Trading 212 |
| `history.ndjson` | `portfolio-studio.history` | génération des rapports historiques |
| `frontend.ndjson` | `portfolio-studio.frontend` | événements sûrs de l’interface |
| `dashboard.ndjson` | `portfolio-studio.dashboard` | diagnostics de calcul et de rendu |
| `errors.ndjson` | variable | copie des événements warning et error |

## Confidentialité

Le format structuré ne modifie pas la politique de confidentialité : les clés, secrets, en-têtes d’autorisation, corps de requêtes, lignes CSV et montants du portefeuille ne sont pas journalisés. La liste blanche appliquée aux événements du navigateur est conservée.

## Lecture locale

```powershell
Get-Content .\logs\errors.ndjson | ForEach-Object { $_ | ConvertFrom-Json } |
    Select-Object '@timestamp', message, @{Name='level'; Expression={$_.log.level}}
```

Les fichiers peuvent être ingérés par Filebeat ou Elastic Agent avec un parseur NDJSON. Les objets sont déjà imbriqués conformément aux recommandations ECS.

Références : [ECS](https://www.elastic.co/docs/reference/ecs), [champs de base](https://www.elastic.co/docs/reference/ecs/ecs-base) et [ECS Logging](https://www.elastic.co/docs/reference/ecs/logging/intro).
