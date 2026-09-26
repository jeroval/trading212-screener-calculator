# Méthode de la synthèse fiscale personnelle

## À quoi sert ce document

Le dashboard donne une vue annuelle courte pour préparer la déclaration française à partir de l’historique importé de Trading 212. Les rapports eToro et Scalable Capital fournis montrent la même hiérarchie utile : une synthèse des montants par rubrique/case fiscale, puis des annexes détaillées. Seule cette hiérarchie inspire l’écran ; ni leurs montants personnels, ni leur classement fiscal, ni leurs annexes ne sont repris.

Le PDF produit par Portfolio Studio est un relevé de travail, pas un IFU. La DGFiP définit l’IFU 2561 comme une déclaration récapitulative établie et transmise par l’établissement payeur. Un relevé reconstitué localement ne peut pas remplacer ce document, ni certifier les cases à déclarer. Les règles et cases dépendent aussi du millésime et de la situation du foyer.

## Contenu de l’écran

- Année de revenus sélectionnée.
- Dividendes bruts estimés à rapprocher des cases 2DC / 2TS ; l’export ne permet pas de ventiler les deux cases.
- Intérêts candidats à 2TR, hors prêt de titres.
- Plus-value nette estimée (3VG), moins-value de l’année (3VH) et détail repliable des reports antérieurs.
- Total des retenues visibles dans l’export, clairement signalé comme différent d’un crédit d’impôt à reporter en 8VL.
- Annexe repliable de rapprochement 2047, intégrée à cette même page : revenus de dividendes groupés par préfixe ISIN et nature exportée, pays à confirmer, retenue à rapprocher et taux à saisir depuis la notice officielle.
- Quelques vérifications et liens vers les formulaires officiels.

La page ne liste ni les transactions ni les titres. Le pays affiché est une suggestion dérivée du préfixe ISIN, pas une preuve du pays de source fiscale : il doit être confirmé avec le justificatif. Le PDF est imprimé en A4 portrait, fond blanc, texte sombre et traits légers ; les annexes repliables sont ouvertes pendant l’impression.

## Calculs affichés et limites

| Indicateur | Reconstitution | Limite principale |
| --- | --- | --- |
| Dividendes bruts | Net reçu + retenue exportée en valeur absolue | Estimable seulement si les retenues nécessaires sont présentes et convertibles ; l’export ne classe pas l’éligibilité 2DC / 2TS ni le pays fiscal de source. |
| Intérêts | Somme des intérêts sur espèces et des autres intérêts dont le brut est reconstituable | Candidat de rapprochement seulement ; la catégorie fiscale doit être vérifiée. Les intérêts de prêt de titres restent exclus de ce total. |
| Retenues | Somme des retenues exportées pour les catégories de revenus suivies | Ce n’est pas un montant automatiquement déductible de l’impôt. L’annexe propose un regroupement indicatif par ISIN, à confirmer avant tout rapprochement par pays. |
| Rapprochement 2047 | Par groupe pays suggéré/nature exportée, le crédit provisoire est le plus faible entre l’impôt étranger saisi et le revenu net multiplié par le taux saisi | Le taux, le pays, la nature et le montant doivent être confirmés avec le relevé et la notice du millésime. Les groupes avec retenues manquantes ne produisent pas de crédit avant rapprochement manuel. Le plafond de l’impôt français, les règles 8TK et les paiements compensatoires ne sont pas calculés. |
| 3VG / 3VH indicatives | Résultats `Market sell` exportés, compensés au niveau annuel ; les soldes antérieurs saisis sont imputés du plus ancien au plus récent sur un gain net positif | `Result` ne certifie pas le prix de revient fiscal ni le traitement des opérations sur titres. Contrôler avec les justificatifs et la 2074 / 2074-CMV. |

Les calculs bloquent l’affichage des montants proposés pour la déclaration lorsque la devise de base n’est pas l’EUR. Aucune conversion fiscale n’est inventée. Les montants incomplets restent signalés comme tels.

## Points importants avant de déclarer

- Comparer avec les montants préremplis et les justificatifs de Trading 212 ; ne pas recopier une estimation automatiquement.
- Confirmer les cases de dividendes et d’intérêts selon la nature réelle des revenus et le formulaire du millésime.
- Pour des revenus étrangers, la 2047 demande de qualifier les revenus et leur pays de source. Une retenue exportée ne suffit pas à calculer un crédit 8VL : la convention, l’impôt effectivement supporté et les plafonds doivent être vérifiés.
- La case de confirmation, le taux 2047 et la retenue saisis dans l’annexe ne sont pas des données certifiées automatiquement par l’application. Le calcul fourni est un outil de rapprochement, pas un montant définitif à recopier.
- Une moins-value n’est pas une réduction immédiate d’impôt : vérifier compensation et reports avec la 2074-CMV.
- Vérifier séparément toute obligation liée à un compte détenu à l’étranger, selon l’entité juridique qui tient le compte et la situation du contribuable.

## Formulaires de référence

- [IFU 2561 — formulaire et notices](https://www.impots.gouv.fr/formulaire/2561/declaration-recapitulative-des-operations-sur-valeurs-mobilieres-et-revenus-de-capi)
- [Déclaration 2042 et annexes](https://www.impots.gouv.fr/formulaire/2042/declaration-des-revenus)
- [Déclaration 2047 — revenus encaissés à l’étranger](https://www.impots.gouv.fr/formulaire/2047/declaration-des-revenus-encaisses-letranger)
- [Notice 2047 des revenus 2025 — millésime 2026](https://www.impots.gouv.fr/sites/default/files/formulaires/2047/2026/2047_5490.pdf)
- [Déclaration 2074 — plus et moins-values](https://www.impots.gouv.fr/formulaire/2074/declaration-des-plus-ou-moins-values-realisee)
- [Fiche 2074-CMV — compensation et suivi des moins-values](https://www.impots.gouv.fr/formulaire/2074-cmv/declaration-des-plus-ou-moins-values)
- [Déclaration 3916 / 3916-bis — comptes détenus à l’étranger](https://www.impots.gouv.fr/formulaire/3916/declaration-par-un-resident-dun-compte-letranger-ou-dun-contrat-de-capitalisation-o)

Les formulaires et notices doivent être revérifiés à chaque campagne. Cette page ne constitue ni une validation fiscale complète ni un service de conseil fiscal.

## Confidentialité

Les calculs ont lieu dans le navigateur. Les reports de moins-values et les rapprochements de retenues saisis sont conservés dans le stockage local du navigateur ; aucune déclaration ou aucun ordre n’est transmis.
