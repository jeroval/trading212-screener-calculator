# Dépannage

## Le lanceur Windows demande Python

Installez Python 3.10 ou plus récent depuis python.org en cochant **Add python.exe to PATH**, fermez le terminal puis double-cliquez à nouveau sur `ouvrir-portfolio-studio-windows.cmd`. Dans PowerShell, `py -3 --version` doit afficher la version détectée.

## Le port 8000 est déjà utilisé

Une instance peut déjà fonctionner : ouvrez `http://127.0.0.1:8000`. Sinon, fermez l'ancien terminal avec `Ctrl+C`, puis relancez le lanceur. Le projet évite volontairement de tuer automatiquement un processus inconnu.

## Une vue semble ancienne ou incomplète

Depuis la racine, lancez `py -3 tools/build_views.py`, puis rechargez la page. `py -3 tools/verify.py` vérifie aussi que le paquet généré correspond exactement aux fragments sous `src/views/`.

## La connexion API échoue

Vérifiez que la clé est active, que l'environnement choisi est correct et que ses permissions de lecture couvrent le compte, le portefeuille et l'historique. Redémarrer le connecteur efface la session en mémoire : il faut alors saisir à nouveau la clé et le secret.

## Une synchronisation historique reste en attente

Les rapports pluriannuels sont découpés par année et soumis aux quotas Trading 212. Ouvrez **Données & configuration → Sources & imports → Diagnostics API avancés**, puis `logs/history.ndjson` et `logs/trading212-api.ndjson`. N'envoyez jamais ces fichiers sans vérifier qu'ils ne révèlent pas d'informations personnelles.

## Réinitialiser les instantanés locaux

Arrêtez le connecteur, sauvegardez puis déplacez `local-data/portfolio-snapshots.json` hors du projet. Le prochain démarrage recréera le fichier, mais l'historique de valorisation local déplacé ne sera plus visible tant qu'il n'est pas restauré.

## Vérification du dépôt

`py -3 tools/verify.py` contrôle le paquet de vues, compile le Python, exécute les tests unitaires et d'intégration, puis lance les tests JavaScript dans Edge ou Chromium. Utilisez `--skip-browser` seulement sur une machine dépourvue de navigateur compatible.
