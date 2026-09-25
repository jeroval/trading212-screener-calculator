# ADR 0003 — Séparation stricte des sources CSV et API

- Statut : accepté
- Date : 2026-09-25

## Contexte

Un export CSV et l'API Trading 212 peuvent couvrir des périodes différentes, comporter des identifiants distincts ou présenter des délais de mise à jour. Leur fusion automatique rendrait les doublons et les écarts difficiles à expliquer.

## Décision

Les données CSV et API restent deux jeux indépendants. Le sélecteur de source active détermine le jeu utilisé par les calculs et les vues. Aucun événement récent de l'API n'est injecté silencieusement dans l'historique CSV.

## Conséquences

- chaque indicateur garde une provenance compréhensible ;
- changer de source recalcule l'ensemble des vues ;
- les rapprochements signalent les écarts sans prétendre les corriger ;
- une éventuelle fusion devra être explicite, réversible et précédée d'une stratégie de dédoublonnage documentée.
