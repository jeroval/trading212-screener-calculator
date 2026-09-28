# Préparer sa déclaration annuelle : CTO Trading 212

## But de la page

Cette page couvre exclusivement les revenus et cessions du compte-titres Trading 212 reconstituables depuis les données importées. Elle ne calcule pas la déclaration complète du foyer. Les documents Trading 212 et les montants préremplis restent à rapprocher avant de reporter un montant.

Les relevés annuels et formulaires officiels servent à contrôler les opérations exportées. Les valeurs personnelles de documents de référence ne sont ni copiées ni préremplies.

Le PDF de l’application est un relevé de travail, pas un IFU officiel 2561. Il ne transmet rien à l’administration. Le relevé Trading 212 et les montants préremplis demeurent les pièces de rapprochement.

## Parcours suggéré

1. Sélectionner l’année de revenus et vérifier que l’historique importé couvre toute cette année.
2. Vérifier la résidence fiscale et l’entité qui tient chaque compte étranger ; ajouter le 3916 et la case 8UU si le compte entre dans le champ déclaratif.
3. Sur la 2047, qualifier les revenus de source étrangère par pays et catégorie, en rapprochant le brut et la retenue du relevé du payeur.
4. Reporter chaque revenu sur la case 2042 de même nature ; examiner séparément l’éligibilité et le plafond des crédits 8PL/8VL.
5. Calculer les cessions et les compensations avant de reporter 3VG ou 3VH ; suivre les pertes antérieures sur 2074 ou 2074-CMV selon la situation.
6. Examiner l’option 2OP à l’échelle de la déclaration complète du foyer ; cette page reste limitée au CTO Trading 212.

## Montants boursiers et limites de reconstitution

| Affichage | Règle utilisée | Ce qui reste à vérifier |
| --- | --- | --- |
| Dividendes bruts estimés | Montant `Total` encaissé + retenue exportée, pour les actions classées comme dividendes ordinaires et seulement lorsque les deux montants sont exploitables. | Le CSV ne prouve pas la nature juridique du revenu, l’éligibilité 2DC, la ventilation 2DC / 2TS ni le pays fiscal de source. Comparer au relevé fiscal annuel. |
| Flux de dividendes spéciaux | Les paiements compensatoires, ajustements et lignes exonérées sont comptés comme flux à qualifier, pas incorporés au brut ordinaire estimé. Leurs retenues visibles restent dans le total général des retenues. | Ne pas les reclasser sans le relevé annuel et la notice fiscale. Ces flux ne sont pas ventilés dans le tableau géographique des dividendes ordinaires. |
| Intérêts sur espèces / autres intérêts | Montant brut reconstitué à partir du net exporté et de la retenue disponible. Le prêt de titres est séparé. | Nature fiscale, brut, retenue et case de déclaration à confirmer avec le justificatif. |
| Rémunération du prêt de titres | Montant net reçu observé dans le CSV. | Le brut et la catégorie fiscale ne sont pas inventés ; ne pas l’ajouter automatiquement aux intérêts de la case 2TR. |
| Cessions de titres | Somme annuelle des champs `Result` des ventes calculables, compensée entre gains et pertes pour produire un indicateur de résultat net. | Ce n’est pas une plus-value imposable certifiée. Contrôler prix de revient, frais, opérations sur titres, devise, reports et nécessité de la 2074 / 2074-CMV. Les moins-values antérieures ne sont pas saisies ni imputées par cette page. |
| Prélèvements | Total des retenues sur revenus plus les taxes sur transactions présentes dans le CSV. Les deux catégories restent séparées dans le détail par pays associé. | Une retenue affichée n’est pas automatiquement un crédit d’impôt. Une taxe sur transaction n’est pas automatiquement un crédit imputable. |

Le tableau par pays est en lecture seule. Les taxes de transaction sont attribuées d’après les libellés Trading 212 documentés (SDRT : Royaume-Uni ; French transaction tax : France). Pour les retenues de dividendes, le pays est estimé depuis le préfixe ISIN : il identifie un pays d’émission indicatif, pas nécessairement la source du revenu ni l’État qui a prélevé l’impôt. Les taux présentés sont des rapports effectifs montant/assiette exportée ; ils ne sont ni des taux légaux, ni les limites d’une convention fiscale, ni des montants déclarables.

Le PDF utilise un fond blanc, texte sombre et traits légers afin de rester lisible à l’impression tout en limitant l’usage d’encre.

Les opérations sans montant ou conversion exploitable restent signalées comme incomplètes. Le tableau n’invente pas de taux de change, d’assiette ni de crédit d’impôt. Si la devise de base n’est pas l’euro, les montants proposés pour rapprochement sont bloqués.

## Principales cases et formulaires du CTO à contrôler

- **2047 puis 2DC / 2TS / 2TR** : déclarer les revenus étrangers imposables en France par nature et pays. 2DC concerne les dividendes éligibles ; 2TS, les autres revenus distribués ; 2TR, les intérêts et produits de placement à revenu fixe. Reprendre le montant brut fiscal du justificatif et non le seul net crédité.
- **8PL / 8VL sur 2042-C** : 8PL reçoit les revenus nets de capitaux mobiliers et plus-values étrangers ouvrant droit à crédit ; 8VL reçoit le crédit calculé sur la 2047 conformément à la convention, dans sa limite. Une retenue étrangère peut dépasser le crédit imputable ; un taux exporté ou le total des retenues ne suffit pas.
- **2AB** : crédit concernant certains revenus de valeurs mobilières étrangères lorsque l’établissement payeur est établi en France et que la convention permet l’imputation. Ce n’est pas le total des retenues d’un courtier étranger.
- **2CK** : prélèvement forfaitaire non libératoire déjà versé à la source en France, à reprendre depuis l’IFU ou le montant prérempli lorsqu’il existe. Ce n’est pas une case pour les retenues étrangères sur dividendes.
- **2074 puis 3VG / 3VH sur 2042-C** : calculer le solde imposable après prix de revient, frais admissibles, opérations sur titres et compensation. La fiche **2074-CMV** sert aux compensations/suivi dans les cas où la notice dispense de déposer la 2074 ; elle ne remplace pas automatiquement la déclaration détaillée. Les moins-values nettes peuvent être reportées sur les plus-values de même nature des dix années suivantes ; elles ne diminuent pas directement l’impôt de l’année.
- **Frais et taxes de transaction** : pas de case de crédit d’impôt dédiée. Selon leur nature, les frais et taxes admissibles sont intégrés au prix de cession net ou au prix d’acquisition dans le calcul 2074 ; contrôler les justificatifs et la notice au lieu de déduire le total des taxes du CSV.
- **8UU / 3916** : pour un résident fiscal de France, vérifier si le compte détenu auprès de l’établissement étranger entre dans le champ déclaratif, puis cocher 8UU et déclarer les informations du compte sur le 3916. Le 3916-bis vise d’autres contrats/placements couverts par le formulaire ; ne pas le joindre automatiquement à tout compte-titres.
- **2OP** : option globale du foyer pour le barème progressif des revenus et gains concernés ; comparer les conséquences sur l’ensemble du foyer, pas sur ce seul portefeuille.

## Sources officielles DGFiP

Ces références concernent principalement la campagne 2026 pour les revenus 2025. Reprendre les formulaires et notices du millésime correspondant à l’année choisie dans l’application.

- [Brochure pratique 2026 — revenus 2025](https://www.impots.gouv.fr/www2/fichiers/documentation/brochure/ir_2026/pdf_integral/Brochure-IR-2026.pdf)
- [Formulaire 2042 et annexes](https://www.impots.gouv.fr/formulaire/2042/declaration-des-revenus)
- [Formulaire 2047 — revenus encaissés à l’étranger](https://www.impots.gouv.fr/formulaire/2047/declaration-des-revenus-encaisses-letranger)
- [Notice 2047 du millésime 2026 — revenus 2025](https://www.impots.gouv.fr/sites/default/files/formulaires/2047/2026/2047_5490.pdf)
- [Formulaire 2074 — plus ou moins-values mobilières](https://www.impots.gouv.fr/formulaire/2074/declaration-des-plus-ou-moins-values-realisee)
- [Formulaire 2074-CMV — compensation et suivi des moins-values](https://www.impots.gouv.fr/formulaire/2074-cmv/declaration-des-plus-ou-moins-values)
- [Formulaire 3916 / 3916-bis — comptes à l’étranger](https://www.impots.gouv.fr/formulaire/3916/declaration-par-un-resident-dun-compte-letranger-ou-dun-contrat-de-capitalisation-o)
Cette aide est un outil de préparation et de rapprochement, pas un avis fiscal personnalisé. Vérifier les formulaires, règles et justificatifs du bon millésime avant l’envoi de la déclaration.
