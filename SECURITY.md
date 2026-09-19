# Sécurité et confidentialité

Ne publiez jamais d'exports Trading 212 réels dans un ticket, une pull request ou un commit. Ces fichiers peuvent révéler les actifs détenus, les montants investis, les transactions et des identifiants d'opérations.

Avant toute publication :

1. vérifier `git status` ;
2. confirmer que les fichiers `data/*.csv` sont ignorés ;
3. anonymiser intégralement tout fichier de démonstration ;
4. ne pas utiliser les calculs fiscaux comme substitut à un IFU officiel ou à un conseil professionnel.

Pour signaler une vulnérabilité, privilégiez un échange privé avec le mainteneur plutôt qu'un ticket public contenant des données réelles.
