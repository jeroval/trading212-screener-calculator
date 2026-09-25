# Informations juridiques et avertissements

Dernière mise à jour : 25 septembre 2026.

## 1. Statut du projet

Portfolio Studio a été développé par son auteur pour analyser ses propres données financières. Il ne constitue pas un service conçu ou exploité pour gérer les comptes d'autres personnes. Son code source est rendu publiquement accessible, en l'état, à des fins de transparence, d'apprentissage, d'audit et de contribution communautaire.

La disponibilité publique du code permet à chacun de l'étudier et de l'utiliser selon la licence applicable, mais le mainteneur n'exploite pas de compte utilisateur, ne connecte pas les comptes d'autrui et ne fournit pas de service d'accès à l'API pour le compte de tiers.

Le logiciel peut contenir des erreurs, des fonctions incomplètes ou des changements incompatibles entre deux versions. Il n'est pas présenté comme un service professionnel, un produit financier réglementé, un logiciel comptable certifié ou un outil fiscal homologué.

## 2. Projet indépendant et non officiel

Portfolio Studio est un projet indépendant. Il n'est ni affilié à Trading 212, ni approuvé, sponsorisé, certifié ou exploité par Trading 212.

« Trading 212 » et les autres noms, marques et signes distinctifs cités appartiennent à leurs titulaires respectifs. Ils sont utilisés uniquement pour décrire la compatibilité du logiciel avec des exports ou une interface fournis par ce courtier. Cette mention ne crée aucun partenariat ni droit sur ces marques.

## 3. Licence libre

Le code propre au projet est distribué sous [licence MIT](LICENSE). Cette licence autorise notamment l'utilisation, l'étude, la modification et la redistribution du code, sous réserve de conserver la notice de droit d'auteur et la licence.

La licence MIT porte uniquement sur les éléments dont les auteurs du projet détiennent les droits. Elle ne confère aucun droit sur :

- l'API, les services, les logiciels, les marques ou les données de Trading 212 ;
- les données de marché ou contenus fournis par un tiers ;
- les composants tiers éventuellement soumis à leur propre licence ;
- les données personnelles ou financières d'un utilisateur.

Consultez également [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 4. Utilisation expérimentale de l'API

Le connecteur facultatif a été développé pour l'usage personnel de son auteur. Lorsqu'une autre personne choisit d'utiliser sa propre copie du code, celle-ci est exécutée localement avec ses propres identifiants, uniquement sur l'adresse de boucle locale et avec une liste fermée d'opérations de consultation et d'export historique. Portfolio Studio ne transmet aucun ordre d'achat, de vente, de modification ou d'annulation.

La publication de ce code ne constitue pas une affirmation selon laquelle Trading 212 aurait approuvé le projet ou autorisé chaque utilisation possible. L'accès à l'API et aux données associées demeure soumis aux conditions applicables de Trading 212. Chaque utilisateur doit vérifier qu'il est autorisé à créer une clé, à utiliser l'API et à traiter les données obtenues dans son pays et pour son compte.

Les conditions, permissions, quotas, données et fonctionnalités de l'API peuvent évoluer ou être retirés indépendamment du projet. Le maintien du connecteur n'est donc pas garanti. Le projet pourra adapter, suspendre ou retirer cette intégration en cas d'évolution technique, contractuelle, réglementaire ou de demande légitime d'un titulaire de droits.

## 5. Absence de conseil et d'intermédiation

Portfolio Studio produit des calculs, classements, graphiques et simulations à partir des données choisies par l'utilisateur. Il ne fournit :

- aucun conseil en investissement ou recommandation personnalisée ;
- aucune gestion de portefeuille ou exécution d'ordre ;
- aucun démarchage, courtage ou service d'intermédiation ;
- aucun conseil fiscal, comptable ou juridique ;
- aucune garantie de rendement, de résultat ou d'adéquation à un objectif.

Les pondérations et hypothèses utilisées dans les simulations sont saisies par l'utilisateur. Toute décision d'investissement, déclaration fiscale ou action effectuée auprès d'un courtier doit être vérifiée à partir des documents officiels et, lorsque nécessaire, avec un professionnel qualifié.

## 6. Estimations et qualité des résultats

Certains résultats reposent sur un historique incomplet, des conversions de devises, une interpolation géométrique des prix ou la méthode Modified Dietz. Les prix de transaction ne sont pas nécessairement des cours de clôture. L'interpolation peut masquer la volatilité entre deux observations et les performances affichées peuvent différer de celles du courtier.

Les montants absents, non convertibles ou non calculables doivent rester signalés comme tels. Une valeur estimée ne doit pas être interprétée comme une donnée officielle. L'utilisateur doit contrôler les données sources, la couverture temporelle, les hypothèses, les exclusions et les résultats avant toute utilisation.

## 7. Absence de garantie et responsabilité

Dans toute la mesure permise par le droit applicable, le logiciel est fourni « en l'état » et « selon disponibilité », sans garantie expresse ou implicite d'exactitude, d'exhaustivité, de disponibilité, de sécurité absolue, de compatibilité ou d'adéquation à un usage particulier.

Les auteurs et contributeurs ne garantissent pas que le logiciel sera exempt d'erreurs, que l'API restera accessible ou que les calculs correspondront aux résultats d'un courtier, d'une administration ou d'un professionnel.

Dans les limites permises par la loi, les auteurs et contributeurs ne sauraient être tenus responsables des décisions prises sur la seule base du logiciel, d'une perte de données, d'une indisponibilité, d'un manque à gagner ou d'un dommage indirect lié à son utilisation. Rien dans le présent document n'exclut une responsabilité qui ne peut légalement être exclue ou limitée.

Le téléchargement, la copie, l'utilisation ou la contribution au code ne crée aucun mandat, contrat de gestion, devoir fiduciaire, relation de conseil, relation d'agence, partenariat ou obligation de surveillance entre le mainteneur et l'utilisateur. Aucun support, délai de correction, maintenance, disponibilité ou compatibilité future n'est garanti.

## 8. Responsabilités de l'utilisateur

L'utilisateur demeure responsable :

- de la protection et de la révocation de ses clés et secrets ;
- du choix des permissions accordées à une clé API ;
- de l'utilisation de données qu'il est autorisé à traiter ;
- du respect des conditions de son courtier et des lois applicables ;
- de la vérification des calculs et documents exportés ;
- de ses sauvegardes et de la sécurité de son appareil ;
- de ne jamais publier de données financières ou d'identifiants réels dans une issue, une capture ou un dépôt Git.

Une clé potentiellement exposée doit être révoquée immédiatement auprès de son émetteur.

## 9. Données personnelles et sécurité

Le fonctionnement local et les traitements de données sont décrits dans [PRIVACY.md](PRIVACY.md). Les mesures de sécurité et la procédure de signalement figurent dans [SECURITY.md](SECURITY.md).

Une vulnérabilité ne doit pas être publiée avec un secret ou des données réelles. Utilisez de préférence le signalement privé GitHub du dépôt.

Les questions et anomalies ordinaires sont encadrées par [SUPPORT.md](SUPPORT.md). Les contributions sont soumises aux règles de provenance, de confidentialité et de licence décrites dans [CONTRIBUTING.md](CONTRIBUTING.md).

## 10. Périmètre de cette notice

Cette notice correspond à la distribution gratuite du code et à son exécution locale. Elle ne suffit pas, à elle seule, pour exploiter une offre hébergée ou payante. Un tel service devrait notamment préciser l'identité de l'éditeur et de l'hébergeur, ses conditions commerciales, son régime de responsabilité, ses traitements de données, ses sous-traitants et, le cas échéant, les droits des consommateurs.

Les mentions et la licence peuvent évoluer avec le projet. La version applicable à une copie du logiciel est celle incluse dans cette copie.

En cas de contradiction sur les droits accordés sur le code propre au projet, le texte de la licence MIT prévaut. Les autres documents décrivent le périmètre, les risques, le traitement local et les conditions applicables aux éléments tiers ; ils n'étendent pas les droits accordés par leurs titulaires.
