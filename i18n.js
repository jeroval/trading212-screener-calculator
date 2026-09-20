'use strict';

(() => {
  const STORAGE_KEY = 'portfolio-studio-language';
  const SUPPORTED = new Set(['fr', 'en-GB']);

  // Les vues restent écrites en français : cette table traduit aussi les contenus
  // recréés dynamiquement par app.js, sans dupliquer les modèles HTML.
  const EN = {
    'Vue globale': 'Overview',
    'Données & imports': 'Data & imports',
    'Données et imports': 'Data and imports',
    'Synthèse': 'Summary',
    'Synthèse du portefeuille': 'Portfolio summary',
    'Rapport API': 'API report',
    'Rapport API Trading 212': 'Trading 212 API report',
    'Performance': 'Performance',
    'Analyse de performance': 'Performance analysis',
    'Positions': 'Holdings',
    'Screener des positions': 'Holdings screener',
    'Heatmap': 'Heatmap',
    'Heatmap des performances': 'Performance heatmap',
    'Analyse': 'Analysis',
    'Activité': 'Activity',
    'Activité et flux': 'Activity and cash flows',
    'Frais & change': 'Costs & FX',
    'Frais et taux de change': 'Costs and foreign exchange',
    'Dividendes': 'Dividends',
    'Dividendes et revenus': 'Dividends and income',
    'Outils': 'Tools',
    'Projections': 'Projections',
    'Projections patrimoniales': 'Wealth projections',
    'Rééquilibrage': 'Rebalancing',
    'Calculatrice de rééquilibrage': 'Rebalancing calculator',
    'Déclaration fiscale': 'Tax return',
    'Assistant de déclaration': 'Tax return assistant',
    'Calculs locaux': 'Local calculations',
    'Aucune donnée envoyée': 'No data is sent',
    'Analyse locale de votre export Trading 212': 'Local analysis of your Trading 212 export',
    'Changer la langue': 'Change language',
    'Langue': 'Language',
    'Langue de l’interface': 'Interface language',
    'Source active': 'Active source',
    'Fichiers CSV': 'CSV files',
    'Nouvelle fenêtre': 'New window',
    'Ouvrir cet outil dans une nouvelle fenêtre': 'Open this tool in a new window',
    'Masquer les montants': 'Hide amounts',
    'Afficher les montants': 'Show amounts',
    'Masquer les montants en euros': 'Hide euro amounts',
    'Afficher les montants en euros': 'Show euro amounts',
    'Exporter': 'Export',
    'Importer CSV': 'Import CSV',
    'Glissez sur un graphique pour zoomer': 'Drag across a chart to zoom',
    'Revenir à la plage précédente': 'Return to the previous range',
    'Retour': 'Back',
    'Intervalle': 'Interval',
    'Mensuel': 'Monthly',
    'Trimestriel': 'Quarterly',
    'Annuel': 'Yearly',
    'Zoom': 'Zoom',
    'Chargement des outils…': 'Loading tools…',
    'Impossible de charger les outils.': 'Unable to load the tools.',
    'Les imports restent dans votre navigateur. Les instantanés API quotidiens sont conservés localement et les métriques non calculables sont signalées.': 'Imports remain in your browser. Daily API snapshots are stored locally and unavailable metrics are clearly identified.',

    'Importer et connecter': 'Import and connect',
    'Déposez vos exports Trading 212 ou connectez l’API locale.': 'Drop your Trading 212 exports here or connect the local API.',
    'Glissez-déposez plusieurs fichiers CSV ici': 'Drag and drop multiple CSV files here',
    'ou cliquez sur Importer CSV dans l’en-tête': 'or click Import CSV in the header',
    'Fichiers chargés': 'Loaded files',
    'Déduplication': 'Deduplication',
    'Qualité des données': 'Data quality',
    'Connexion API Trading 212': 'Trading 212 API connection',
    'Clé API': 'API key',
    'Secret API': 'API secret',
    'Enregistrer et tester': 'Save and test',
    'Synchroniser': 'Sync',
    'Déconnecter': 'Disconnect',
    'Non connecté': 'Not connected',
    'Connecté': 'Connected',
    'Journal de diagnostic': 'Diagnostic log',
    'Télécharger les logs': 'Download logs',
    'Ajouter des exports Trading 212': 'Add Trading 212 exports',
    'Sélectionnez plusieurs CSV en une seule fois ou ajoutez de nouveaux fichiers plus tard.': 'Select several CSV files at once or add more files later.',
    'Choisir les fichiers CSV': 'Choose CSV files',
    'Les périodes peuvent se chevaucher : les opérations déjà présentes seront automatiquement ignorées.': 'Periods may overlap: transactions already present will be ignored automatically.',
    'Aucun fichier importé.': 'No file imported.',
    'Fichiers importés': 'Imported files',
    'Résultat du traitement de chaque fichier': 'Processing result for each file',
    'Fichier': 'File',
    'Lignes lues': 'Rows read',
    'Ajoutées': 'Added',
    'Doublons écartés': 'Duplicates discarded',
    'Règles de dédoublonnage': 'Deduplication rules',
    'Deux exports couvrant les mêmes mois peuvent être chargés sans doubler les opérations.': 'Two exports covering the same months can be loaded without duplicating transactions.',
    '1. Identifiant Trading 212': '1. Trading 212 identifier',
    '2. Empreinte de l’opération': '2. Transaction fingerprint',
    '3. Occurrences identiques préservées': '3. Identical occurrences preserved',
    '4. Chevauchements autorisés': '4. Overlaps allowed',
    '5. Ordre chronologique': '5. Chronological order',
    'Lorsque la colonne ID est renseignée, elle constitue la clé prioritaire.': 'When the ID column is present, it is used as the primary key.',
    'Après fusion, toutes les opérations sont retriées par date avant les calculs.': 'After merging, all transactions are sorted by date before calculations.',
    'Contrôles automatiques après fusion et dédoublonnage': 'Automatic checks after merging and deduplication',
    'Importez un ou plusieurs CSV pour lancer les contrôles.': 'Import one or more CSV files to run the checks.',
    'Historique des imports': 'Import history',
    'Vider la session': 'Clear session',
    'Environnement': 'Environment',
    'Compte réel': 'Live account',
    'Compte démo': 'Practice account',
    'Se connecter': 'Connect',
    'Actualiser': 'Refresh',
    'Synchroniser l’historique': 'Sync history',
    'Connecteur non détecté': 'Connector not detected',
    'Le mode CSV reste disponible sans connexion.': 'CSV mode remains available without a connection.',
    'Utilisez exclusivement une nouvelle clé en lecture seule avec les permissions « account data », « portfolio » et « history ». Le secret reste en mémoire dans le connecteur local et disparaît à son arrêt.': 'Only use a new read-only key with “account data”, “portfolio” and “history” permissions. The secret stays in the local connector memory and is cleared when it stops.',

    'Valeur du compte': 'Account value',
    'Positions ouvertes + liquidités': 'Open positions + cash',
    'Dépôts bruts': 'Gross deposits',
    'Retraits': 'Withdrawals',
    'Apports nets': 'Net funding',
    'Dépôts moins retraits': 'Deposits minus withdrawals',
    'Gain total': 'Total gain',
    'Valeur actuelle moins apports nets': 'Current value minus net funding',
    'Gain total en %': 'Total gain %',
    'Couverture des données': 'Data coverage',
    'Historique confirmé': 'History confirmed',
    'Historique complet': 'Complete history',
    'Historique inconnu': 'Unknown history',
    'Historique partiel': 'Partial history',
    'Première opération': 'First transaction',
    'Dernière opération': 'Last transaction',
    'Évolution du capital': 'Portfolio value over time',
    'Gains cumulés': 'Cumulative gains',
    'Flux externes nets': 'Net external cash flows',
    'Valeur du portefeuille (API)': 'Portfolio value (API)',
    'Capital reconstitué (CSV)': 'Reconstructed value (CSV)',
    'Capital reconstitué (historique API)': 'Reconstructed value (API history)',
    'Performance réalisée mensuelle': 'Monthly realised performance',
    'Allocation': 'Allocation',
    'Répartition du portefeuille': 'Portfolio allocation',
    'Principales lignes': 'Top holdings',
    'Aucune donnée': 'No data',
    'En attente de données': 'Waiting for data',
    'En attente de positions': 'Waiting for holdings',
    'Non disponible': 'Unavailable',
    'À calculer': 'To calculate',
    'À contrôler': 'Review required',
    'Non calculable': 'Unavailable',
    'Conversion manquante': 'Missing conversion',
    'Courbe partielle': 'Partial chart',

    'Performance du portefeuille': 'Portfolio performance',
    'Activité documentée': 'Documented activity',
    'Activité documentée par les CSV, sans cours historiques de fin de mois': 'Activity documented by CSV files, without historical month-end prices',
    'Résultat documenté rapporté au coût moyen, sans valorisation historique': 'Documented result relative to average cost, without historical valuation',
    'Rendement mensuel': 'Monthly return',
    'Volatilité annualisée': 'Annualised volatility',
    'Drawdown maximal': 'Maximum drawdown',
    'Meilleur mois': 'Best month',
    'Pire mois': 'Worst month',
    'Profit factor': 'Profit factor',
    'Non borné': 'Unbounded',
    'Mois positifs': 'Positive months',
    'Mois négatifs': 'Negative months',
    'Performance cumulée': 'Cumulative performance',
    'Performance par mois': 'Performance by month',
    'Performance réalisée mois par mois': 'Monthly realised performance',
    'Performance réalisée mensuelle de chaque instrument': 'Monthly realised performance for each instrument',
    'Moyenne mensuelle': 'Monthly average',
    'Ratio gain / perte': 'Gain/loss ratio',
    'Gain moyen': 'Average gain',
    'Perte moyenne': 'Average loss',
    'Meilleure vente': 'Best sale',
    'Pire vente': 'Worst sale',
    'Extrêmes': 'Extremes',
    'Statistiques': 'Statistics',

    'Positions ouvertes': 'Open positions',
    'Positions fermées': 'Closed positions',
    'Toutes les positions': 'All holdings',
    'Ouvertes': 'Open',
    'Fermées': 'Closed',
    'Tout': 'All',
    'Nom': 'Name',
    'Symbole': 'Ticker',
    'Quantité': 'Quantity',
    'Prix moyen': 'Average price',
    'Prix actuel': 'Current price',
    'Valeur': 'Value',
    'Poids': 'Weight',
    'Gain latent': 'Unrealised gain',
    'Gain réalisé': 'Realised gain',
    'Capital investi': 'Invested capital',
    'Trier par': 'Sort by',
    'Filtrer': 'Filter',
    'Rechercher': 'Search',
    'Minimum investi': 'Minimum invested',
    'Screener des lignes': 'Holdings screener',
    'Toutes les lignes': 'All holdings',
    'Position ouverte': 'Open position',
    'Toutes': 'All',
    'Actives sur la période': 'Active during the period',
    'Clôturées sur la période': 'Closed during the period',
    'Cours actuel': 'Current price',
    'Coût moyen': 'Average cost',
    'Coût restant': 'Remaining cost',
    'Latent': 'Unrealised',
    'Latent (%)': 'Unrealised (%)',
    'Résultat latent': 'Unrealised result',
    'Résultat total': 'Total result',
    'Contribution': 'Contribution',
    'Toutes les positions': 'All holdings',
    'Tous les instruments': 'All instruments',
    'Heatmap par ligne': 'Heatmap by holding',
    'Sur la période visible': 'Over the visible period',
    'Mode d’affichage': 'Display mode',
    'Capital minimum': 'Minimum capital',
    'Lignes': 'Holdings',

    'Opérations': 'Transactions',
    'Achats': 'Buys',
    'Ventes': 'Sells',
    'Dépôts': 'Deposits',
    'Flux de trésorerie': 'Cash flows',
    'Date': 'Date',
    'Type': 'Type',
    'Produit': 'Instrument',
    'Montant': 'Amount',
    'Devise': 'Currency',
    'Résultat': 'Result',
    'Frais': 'Costs',
    'Commissions': 'Commissions',
    'Spread estimé': 'Estimated spread',
    'Frais de change': 'FX fees',
    'Taux de change': 'Exchange rate',
    'Coût total': 'Total cost',
    'Répartition de l’activité': 'Activity breakdown',
    'Nombre d’opérations par catégorie': 'Number of transactions by category',
    'Flux mensuels': 'Monthly cash flows',
    'Dépôts, retraits, achats, ventes et revenus': 'Deposits, withdrawals, buys, sells and income',
    'Achats et ventes': 'Buys and sells',
    'Achats + ventes': 'Buys + sells',
    'Achats / ventes nets': 'Net buys / sells',
    'Impact par type': 'Impact by type',
    'Impact cumulé sur la période importée': 'Cumulative impact over the imported period',
    'Volume négocié': 'Trading volume',
    'Détail des coûts': 'Cost breakdown',
    'Coûts explicites': 'Explicit costs',
    'Carte et frais de dépôt': 'Card and deposit fees',
    'Taxes de transaction': 'Transaction taxes',
    'Tous les coûts': 'All costs',
    'Taux de coût': 'Cost rate',
    'Coûts ÷ volume négocié': 'Costs ÷ trading volume',
    'Évolution mensuelle des coûts': 'Monthly cost trend',
    'Volumes et taux de change observés dans les opérations': 'Volumes and exchange rates observed in transactions',
    'Analyse par devise': 'Analysis by currency',
    'Devise principale': 'Base currency',
    'Devises utilisées': 'Currencies used',
    'Montants convertis en euros': 'Amounts converted into euros',
    'Bid/ask absent du CSV': 'Bid/ask missing from CSV',
    'Revenus de dividendes': 'Dividend income',
    'Dividendes perçus': 'Dividends received',
    'Retenue à la source': 'Withholding tax',
    'Brut': 'Gross',
    'Net': 'Net',
    'Calendrier des dividendes perçus': 'Dividend payment calendar',
    'Date de paiement, montant brut estimé, retenue et net reçu': 'Payment date, estimated gross amount, withholding and net received',
    'Sources de revenus': 'Income sources',
    'Tous les revenus': 'All income',
    'Dividendes uniquement': 'Dividends only',
    'Intérêts uniquement': 'Interest only',
    'Principaux payeurs': 'Top payers',
    'Contribution aux dividendes perçus': 'Contribution to dividends received',
    'Dividendes nets': 'Net dividends',
    'Intérêts encaissés': 'Interest received',
    'Revenus nets': 'Net income',
    'Net encaissé': 'Net received',
    'Net reçu + retenue étrangère exportée': 'Net received + exported foreign withholding',
    'Brut estimé': 'Estimated gross',

    'Hypothèses': 'Assumptions',
    'Capital initial': 'Starting capital',
    'Versement mensuel': 'Monthly contribution',
    'Rendement annuel': 'Annual return',
    'Durée': 'Duration',
    'Inflation': 'Inflation',
    'Réinitialiser': 'Reset',
    'Projection': 'Projection',
    'Projection du patrimoine': 'Wealth projection',
    'Modifiez les paramètres pour simuler votre trajectoire.': 'Adjust the settings to simulate your trajectory.',
    'Capital initial (€)': 'Starting capital (€)',
    'Versement mensuel (€)': 'Monthly contribution (€)',
    'Inflation annuelle (%)': 'Annual inflation (%)',
    'Fiscalité estimée sur les gains (%)': 'Estimated tax on gains (%)',
    'Taux de retrait annuel (%)': 'Annual withdrawal rate (%)',
    'Horizon': 'Time horizon',
    'ans': 'years',
    'Scénarios prudent, central et dynamique': 'Cautious, central and dynamic scenarios',
    'Prudent (%)': 'Cautious (%)',
    'Central (%)': 'Central (%)',
    'Dynamique (%)': 'Dynamic (%)',
    'Décomposition du scénario central': 'Central scenario breakdown',
    'Capital brut': 'Gross value',
    'Capital net estimé': 'Estimated net value',
    'Après fiscalité simulée': 'After simulated tax',
    'Versements cumulés': 'Cumulative contributions',
    'Capital initial inclus': 'Starting capital included',
    'Revenu passif mensuel': 'Monthly passive income',
    'Selon le taux de retrait': 'Based on the withdrawal rate',
    'Capital net selon le rendement et l’horizon': 'Net value based on return and time horizon',
    'Matrice de sensibilité': 'Sensitivity matrix',
    'Capital projeté': 'Projected value',
    'Versements cumulés': 'Cumulative contributions',
    'Intérêts cumulés': 'Cumulative interest',

    'Pondération actuelle': 'Current weight',
    'Pondération cible': 'Target weight',
    'Écart': 'Drift',
    'Action proposée': 'Suggested action',
    'Montant à acheter': 'Amount to buy',
    'Montant à vendre': 'Amount to sell',
    'Contribution uniquement': 'Contributions only',
    'Rééquilibrage complet': 'Full rebalance',
    'Liquidités disponibles': 'Available cash',
    'Calculer': 'Calculate',
    'Rééquilibrage du portefeuille': 'Portfolio rebalancing',
    'Compare les poids actuels des positions ouvertes à vos pondérations cibles': 'Compare current open-holding weights with your target weights',
    'Portefeuille actuel': 'Current portfolio',
    'Nouvel apport': 'New contribution',
    'Mode de calcul': 'Calculation mode',
    'Achats seulement': 'Buys only',
    'Ordre minimum': 'Minimum order',
    'Utiliser les liquidités API disponibles': 'Use available API cash',
    'Renseignez les pondérations cibles': 'Enter target weights',
    'Cibles = poids actuels': 'Targets = current weights',
    'Répartition égale': 'Equal allocation',
    'Allocation cible 45/40/15': '45/40/15 target allocation',
    'Poids actuel': 'Current weight',
    'Poids projeté': 'Projected weight',
    'Montant proposé': 'Suggested amount',
    'Plan proposé': 'Suggested plan',
    'Achats proposés': 'Suggested buys',
    'Ventes proposées': 'Suggested sells',
    'Après simulation': 'After simulation',
    'Écart absolu aux cibles': 'Absolute target drift',
    'Écart actuel': 'Current drift',
    'Écart projeté': 'Projected drift',
    'Quantité indicative': 'Indicative quantity',

    'Déclaration de revenus': 'Income tax return',
    'Année des revenus': 'Income year',
    'Année de déclaration': 'Tax return year',
    'Plus-values réalisées': 'Realised capital gains',
    'Moins-values réalisées': 'Realised capital losses',
    'Dividendes bruts': 'Gross dividends',
    'Crédit d’impôt étranger': 'Foreign tax credit',
    'Flat tax estimée': 'Estimated flat tax',
    'À reporter': 'To report',
    'À vérifier': 'Check required',
    'Avertissement': 'Warning',
    'Ce rapport est une aide au calcul et ne remplace pas un IFU ni un conseil fiscal.': 'This report is a calculation aid and does not replace an IFU or professional tax advice.',
    'Vous ne remplissez pas un IFU': 'You are not completing an IFU',
    'L’IFU est normalement établi par le courtier ou la banque. Ici, vous préparez et contrôlez votre déclaration de revenus française.': 'An IFU is normally issued by your broker or bank. Here, you prepare and check your French income tax return.',
    'Importez des opérations pour choisir une déclaration': 'Import transactions to choose a tax return',
    'Je prépare': 'I am preparing',
    'Règle d’année': 'Year rule',
    'Déclaration N': 'Tax return N',
    'N − 1': 'N − 1',
    'Voir les calculs et le détail des opérations': 'View calculations and transaction details',
    'Ce que je dois vérifier dans ma déclaration': 'What I need to check in my tax return',
    'Complétez seulement ce qui manque': 'Only complete what is missing',
    'Comparez avant de saisir': 'Compare before entering figures',
    'Revenus documentés': 'Documented income',
    'Plus-values sur cessions': 'Capital gains on disposals',
    'Moins-values sur cessions': 'Capital losses on disposals',
    'Résultat net des cessions': 'Net result on disposals',
    'Plus-values moins moins-values de l’année': 'Capital gains minus capital losses for the year',
    'Détail préparatoire des cessions': 'Disposal preparation details',
    'Exporter l’aide CSV': 'Export CSV worksheet',
    'Exporter les cessions CSV': 'Export disposals CSV',
    'Rubrique / case à rechercher': 'Section / box to look for',
    'Montant détecté': 'Detected amount',
    'Ce que je fais': 'What I do',
    'Checklist avant de valider': 'Checklist before submission',
    'Comprendre l’IFU — DGFiP': 'Understanding the IFU — DGFiP',
    'Formulaire 2047 officiel': 'Official form 2047',

    'Quotas et limites': 'Quotas and limits',
    'Derniers ordres historiques': 'Latest historical orders',
    'Derniers dividendes': 'Latest dividends',
    'Derniers mouvements': 'Latest transactions',
    'Maximum 50 éléments': 'Up to 50 items',
    'Non chargé': 'Not loaded',
    'Charger': 'Load',
    'Sur demande': 'On demand',
    '1 requête API': '1 API request',
    'Rapprochement du compte': 'Account reconciliation',
    'Valeur totale API': 'Total API value',
    'Liquidités': 'Cash',
    'Valeur de marché': 'Market value'
  };

  Object.assign(EN, {
    '= revenus encaissés et cessions réalisées pendant': '= income received and disposals realised during',
    'Action': 'Action', 'Activité uniquement': 'Activity only', 'Affecté aux paniers': 'Allocated to pies',
    'Ajouts successifs autorisés': 'Successive additions allowed',
    'Ancienneté, disponibilité, concentration et contribution au latent': 'Age, availability, concentration and contribution to unrealised gains',
    'Année': 'Year', 'Apport + liquidités sélectionnées': 'Contribution + selected cash',
    'Apports et résultats documentés dans la couverture importée': 'Funding and results documented in the imported coverage',
    'Apports observés + résultats documentés': 'Observed funding + documented results',
    'Après dédoublonnage': 'After deduplication', 'Après opérations simulées': 'After simulated transactions',
    'Après seuil minimum': 'After minimum threshold', 'Attribution des gains réalisés': 'Realised gain attribution',
    'Aucun compteur reçu.': 'No counters received.', 'Aucun ordre chargé.': 'No orders loaded.',
    'Aucune métadonnée.': 'No metadata.', 'Aucune position ouverte disponible.': 'No open holdings available.',
    'Aujourd’hui': 'Today', 'Avant fiscalité estimée': 'Before estimated tax', 'Bilan net du compte': 'Net account result',
    'Budget ajouté': 'Added budget',
    'Calculé uniquement depuis les opérations importées pour l’année de revenus sélectionnée': 'Calculated only from transactions imported for the selected income year',
    'Capital cible': 'Target value', 'Capital cible (€)': 'Target value (€)', 'Capital final net': 'Final net value',
    'Capital reconstitué CSV': 'Reconstructed CSV value',
    'Ces chiffres servent au rapprochement. Ils ne constituent ni un IFU officiel ni une validation fiscale.': 'These figures support reconciliation. They are neither an official IFU nor tax validation.',
    'Ces projections sont purement illustratives : rendement régulier, versements mensuels constants et fiscalité appliquée uniquement aux gains finaux. Elles ne constituent ni une promesse de rendement ni un conseil d’investissement.': 'These projections are illustrative only: steady returns, constant monthly contributions and tax applied only to final gains. They are neither a promise of returns nor investment advice.',
    'Cette aide ne transmet rien à l’administration et ne remplace pas un IFU, la notice officielle ou un conseil fiscal. Les cases peuvent évoluer selon le millésime et votre situation.': 'This tool sends nothing to the tax authority and does not replace an IFU, official guidance or tax advice. Boxes may change with the tax year and your circumstances.',
    'Cette page n’invente aucune valeur manquante. Les événements API récents servent au contrôle et restent séparés des agrégats de la source active.': 'This page does not invent missing values. Recent API events are used for checks and remain separate from active-source aggregates.',
    'Champ du résumé maintenu': 'Maintained summary field', 'Charger l’activité récente': 'Load recent activity',
    'Cibles : —': 'Targets: —', 'Cliquez sur un en-tête pour trier': 'Click a heading to sort',
    'Cliquez sur « Charger l’activité récente » · 1 requête API': 'Click “Load recent activity” · 1 API request',
    'Clé en lecture seule': 'Read-only key', 'Connectez l’API depuis Données & imports.': 'Connect the API from Data & imports.',
    'Connectez l’API ou importez un CSV.': 'Connect the API or import a CSV file.', 'Connexion API requise.': 'API connection required.',
    'Connexion Trading 212': 'Trading 212 connection',
    'Contribution de chaque instrument au résultat des ventes': 'Each instrument’s contribution to sale results',
    'Conversion': 'Conversion', 'Converties en EUR': 'Converted into EUR', 'Corrigée de l’inflation': 'Adjusted for inflation',
    'Couverture et fiabilité': 'Coverage and reliability', 'Couverture temporelle': 'Time coverage',
    'Coût': 'Cost', 'Coût estimé': 'Estimated cost', 'Créé le': 'Created on', 'Date initiale': 'Start date',
    'Depuis': 'Since', 'Derniers compteurs reçus, distincts pour chaque endpoint': 'Latest counters received, separate for each endpoint',
    'Dernière opération connue': 'Latest known transaction', 'Disponible': 'Available',
    'Dividendes bruts estimés': 'Estimated gross dividends',
    'Dividendes et autres revenus par instrument': 'Dividends and other income by instrument',
    'Dividendes et intérêts': 'Dividends and interest', 'Dividendes nets ÷ coût ouvert': 'Net dividends ÷ open cost',
    'Données importées': 'Imported data', 'Doublons': 'Duplicates', 'Drawdown : —': 'Drawdown: —',
    'Déclaration 2024': 'Tax return 2024', 'Déclaration 2025': 'Tax return 2025', 'Déclaration 2026': 'Tax return 2026',
    'Définir la fiabilité ou une valeur initiale': 'Set reliability or a starting value',
    'Dépôts observés': 'Observed deposits', 'Dépôts − retraits': 'Deposits − withdrawals', 'Effacer': 'Clear',
    'En mode API, les poids utilisent les valeurs de marché renvoyées par Trading 212. En mode CSV seul, le calcul utilise le coût restant comme approximation et ne prétend pas représenter la pondération de marché actuelle. Les frais, taxes, écarts de cours et arrondis d’exécution ne sont pas estimés.': 'In API mode, weights use market values returned by Trading 212. In CSV-only mode, remaining cost is used as a proxy and does not claim to represent current market weights. Fees, taxes, price differences and execution rounding are not estimated.',
    'En panier': 'In a pie', 'Endpoint': 'Endpoint', 'Espérance par vente': 'Expected result per sale',
    'Exécuté': 'Executed', 'Fiabilité': 'Reliability',
    'Formule : apports nets = dépôts − retraits ; gain = valeur actuelle − apports nets ; gain (%) = gain ÷ apports nets.': 'Formula: net funding = deposits − withdrawals; gain = current value − net funding; gain (%) = gain ÷ net funding.',
    'Frais annuels (%)': 'Annual fees (%)', 'Frais de conversion, retenues, taxes et autres coûts': 'FX fees, withholding, taxes and other costs',
    'Frais et taxes': 'Fees and taxes', 'France et Royaume-Uni': 'France and United Kingdom',
    'Gain moyen ÷ perte moyenne': 'Average gain ÷ average loss', 'Gain réalisé pondéré': 'Weighted realised gain',
    'Gain sur flux observés': 'Gain on observed cash flows', 'Gains bruts': 'Gross gains', 'Gains ÷ pertes': 'Gains ÷ losses',
    'Historique des paiements': 'Payment history', 'Horaires étendus': 'Extended hours',
    'ID ou empreinte identique': 'Matching ID or fingerprint',
    'Importe les ordres, dividendes, intérêts, frais et mouvements de trésorerie.': 'Imports orders, dividends, interest, fees and cash movements.',
    'Importez un historique pour évaluer sa couverture.': 'Import history to assess its coverage.',
    'Instantané connecté': 'Connected snapshot', 'Instrument': 'Instrument', 'Instruments distincts': 'Distinct instruments',
    'Intérêts espèces et prêt de titres': 'Cash and securities-lending interest', 'Investissements + trésorerie': 'Investments + cash',
    'Jamais enregistré': 'Never recorded',
    'Je confirme que les données commencent à l’ouverture du compte': 'I confirm that the data starts when the account was opened',
    'Jusqu’au': 'Until', 'La clé API doit également posséder la permission « history ».': 'The API key must also have the “history” permission.',
    'La confirmation et la valeur initiale restent dans cette session du navigateur. Une valeur de départ permet une performance de période, mais ne reconstitue pas les années antérieures.': 'The confirmation and starting value remain in this browser session. A starting value enables period performance but does not reconstruct earlier years.',
    'La fiabilité dépend de la couverture importée.': 'Reliability depends on imported coverage.',
    'La période affichée ne remplace jamais l’historique réellement disponible': 'The displayed period never replaces the history actually available',
    'Latent API': 'API unrealised gain',
    'Le dédoublonnage ne supprime que des opérations strictement identiques ou partageant le même ID. Deux ordres distincts exécutés à la même seconde restent conservés s’ils possèdent des montants ou identifiants différents.': 'Deduplication removes only strictly identical transactions or transactions sharing the same ID. Two distinct orders executed in the same second are kept when their amounts or identifiers differ.',
    'Le gain réalisé pondéré est fondé sur les ventes présentes dans l’export. Le rendement mensuel reste une estimation : résultat du mois ÷ coût moyen investi. Une performance TWR exacte nécessite la valeur de marché de chaque ligne en fin de mois.': 'The weighted realised gain is based on sales in the export. Monthly return remains an estimate: monthly result ÷ average invested cost. Exact TWR performance requires each holding’s market value at month end.',
    'Le spread et le slippage exigent un prix bid/ask ou un cours de référence horodaté au moment de l’ordre. Le CSV Trading 212 ne fournit que le prix exécuté.': 'Spread and slippage require a bid/ask price or timestamped reference price at order time. The Trading 212 CSV provides only the execution price.',
    'Lecture seule — aucun ordre ne peut être créé ou annulé ici': 'Read only — no order can be created or cancelled here',
    'Les cibles sont conservées pendant cette session. Leur somme doit être égale à 100 %.': 'Targets are kept for this session. Their sum must equal 100%.',
    'Les dates fiscales sont classées selon la colonne « Time (UTC) ». Une période importée courte n’est jamais assimilée automatiquement à l’historique complet du compte. Vérifiez manuellement les opérations proches du changement d’année et les prix de revient signalés.': 'Tax dates are classified using the “Time (UTC)” column. A short imported period is never automatically treated as the account’s complete history. Manually check transactions near year end and any flagged cost bases.',
    'Les deux sources restent visibles séparément': 'Both sources remain visible separately',
    'Les intérêts et dividendes peuvent être préremplis. Le résultat des ventes de titres doit généralement être vérifié et saisi par le contribuable.': 'Interest and dividends may be pre-filled. Results from security sales generally need to be checked and entered by the taxpayer.',
    'Les montants proposés sont une simulation en lecture seule. Aucun ordre n’est envoyé au courtier.': 'Suggested amounts are a read-only simulation. No order is sent to the broker.',
    'Les positions ouvertes sont affichées par défaut et triées selon leur coût restant. Pour les positions clôturées, le capital historique correspond au coût estimé des titres achetés et vendus. Une position clôturée n’apparaît dans le filtre de période que si elle a eu une activité sur cette période. Un tiret indique que l’export ne contient pas de base de rendement fiable.': 'Open holdings are shown by default and sorted by remaining cost. For closed holdings, historical capital is the estimated cost of securities bought and sold. A closed holding appears in a period filter only when it had activity during that period. A dash means the export has no reliable return basis.',
    'Limite': 'Limit', 'Liquidités négociables': 'Available trading cash', 'Marché': 'Market', 'Maximum': 'Maximum',
    'Meilleure et moins bonne vente individuelle': 'Best and worst individual sale', 'Meilleures lignes': 'Top holdings',
    'Minimum': 'Minimum', 'Mode': 'Mode', 'Moins-value': 'Capital loss',
    'Montants mensuels selon le mode fiscal sélectionné': 'Monthly amounts under the selected tax mode',
    'Métadonnées officielles mises en cache': 'Official cached metadata', 'Net + retenues étrangères': 'Net + foreign withholding',
    'Nombre d’ordres': 'Number of orders', 'Objectif atteint': 'Target reached', 'Opérations uniques': 'Unique transactions',
    'Ordres en attente': 'Pending orders', 'Ouverte le': 'Opened on', 'Paiements': 'Payments',
    'Par vente gagnante': 'Per winning sale', 'Par vente perdante': 'Per losing sale', 'Paramètres': 'Settings',
    'Part': 'Share', 'Payeurs': 'Payers', 'Performance (%)': 'Performance (%)', 'Plus-value': 'Capital gain',
    'Plus-values (€)': 'Capital gains (€)', 'Portefeuille actuel · API Trading 212': 'Current portfolio · Trading 212 API',
    'Position': 'Holding', 'Positions clôturées': 'Closed holdings',
    'Positions et valorisation actuelles via l’API officielle': 'Current holdings and valuation via the official API',
    'Positions ouvertes au coût restant': 'Open holdings at remaining cost', 'Positions ouvertes enrichies': 'Enriched open holdings',
    'Premier instantané local': 'First local snapshot', 'Première opération connue': 'First known transaction',
    'Prix de cession': 'Sale price', 'Prix de revient API': 'API cost basis', 'Période': 'Period',
    'Période affichée :': 'Displayed period:', 'Période couverte': 'Covered period', 'Période des graphiques :': 'Chart period:',
    'Quota observé': 'Observed quota', 'Rapprochement API / historique local': 'API / local history reconciliation',
    'Rechercher un ticker ou une société…': 'Search for a ticker or company…', 'Rendement (%)': 'Return (%)',
    'Rendement réalisé estimé': 'Estimated realised return', 'Rendement sur coût': 'Yield on cost',
    'Restant': 'Remaining', 'Retenue': 'Withholding', 'Retenues': 'Withholding', 'Retenues étrangères': 'Foreign withholding',
    'Retraits et paiements carte': 'Withdrawals and card payments', 'Retraits observés': 'Observed withdrawals',
    'Revenu ou obligation': 'Income or liability', 'Revenus': 'Income', 'Revenus (€)': 'Income (€)',
    'Réalisé API': 'API realised', 'Réalisé documenté': 'Documented realised', 'Réinitialisation': 'Reset',
    'Répartition actuelle': 'Current allocation', 'Répartition enrichie': 'Enriched allocation', 'Réservé': 'Reserved',
    'Résultat (€)': 'Result (€)', 'Résultat combiné': 'Combined result', 'Résultat moyen observé': 'Average observed result',
    'Résultat réalisé': 'Realised result', 'Résultat ÷ coût des titres vendus': 'Result ÷ cost of securities sold',
    'Résultats fournis par Trading 212 et montants convertibles dans la devise de base': 'Results supplied by Trading 212 and amounts convertible into the base currency',
    'Résultats réalisés et revenus': 'Realised results and income',
    'Sans ID — notamment pour les dividendes — comparaison de l’action, date, instrument, quantité, prix, résultat, total, devises, frais et taxes.': 'Without an ID — particularly for dividends — action, date, instrument, quantity, price, result, total, currencies, fees and taxes are compared.',
    'Scénario central après fiscalité': 'Central scenario after tax', 'Selon les instruments négociés': 'Based on instruments traded',
    'Sens': 'Direction',
    'Si un document fiscal ou des montants préremplis sont disponibles, comparez-les aux opérations détectées. Ne recopiez pas automatiquement une estimation divergente.': 'If a tax document or pre-filled amounts are available, compare them with detected transactions. Do not automatically copy a differing estimate.',
    'Si un même fichier contient plusieurs lignes strictement identiques, leur nombre d’occurrences est conservé. Un autre export contenant les mêmes occurrences sera dédoublonné.': 'If one file contains several strictly identical rows, their occurrence count is preserved. Another export containing the same occurrences will be deduplicated.',
    'Simulation indicative uniquement. Le taux est modifiable ; le calcul réel dépend du compte utilisé, de votre résidence fiscale, des conventions internationales, des crédits d’impôt et de l’option fiscale retenue.': 'Indicative simulation only. The rate can be changed; the actual calculation depends on the account used, your tax residence, international agreements, tax credits and the chosen tax option.',
    'Société': 'Company', 'Somme des résultats négatifs': 'Sum of negative results',
    'Somme des résultats positifs': 'Sum of positive results', 'Somme des versements importés': 'Sum of imported contributions',
    'Spread': 'Spread', 'Statut': 'Status', 'Stop': 'Stop', 'Tableau annuel': 'Annual table',
    'Taux fiscal simulé': 'Simulated tax rate', 'Taux moyen': 'Average rate', 'Temps réel différé': 'Delayed real time',
    'Trésorerie disponible': 'Available cash',
    'Une différence n’est jamais corrigée automatiquement : elle peut provenir de la couverture historique, des devises ou de la définition Trading 212.': 'A difference is never corrected automatically: it may come from historical coverage, currencies or the Trading 212 definition.',
    'Uniquement en mode complet': 'Full mode only', 'Utiliser ce point de départ': 'Use this starting point', 'Utilisé': 'Used',
    'Valeur actuelle': 'Current value', 'Valeur actuelle du compte': 'Current account value',
    'Valeur actuelle rapprochée des dépôts et retraits': 'Current value reconciled with deposits and withdrawals',
    'Valeur des positions': 'Holdings value', 'Valeur du compte à cette date': 'Account value on this date',
    'Valeur déclarée par Trading 212': 'Value reported by Trading 212', 'Valeur réelle': 'Real value',
    'Valeur totale': 'Total value', 'Valeurs du portefeuille': 'Portfolio values',
    'Valeurs officielles actuelles, quotas et périmètre réellement disponible': 'Current official values, quotas and actual available scope',
    'Validité': 'Validity', 'Ventes clôturées': 'Closed sales', 'Ventes gagnantes': 'Winning sales',
    'Volatilité réalisée annualisée': 'Annualised realised volatility', 'État': 'Status',
    'État de la source Trading 212': 'Trading 212 source status',
    '→ revenus 2023': '→ 2023 income', '→ revenus 2024': '→ 2024 income', '→ revenus 2025': '→ 2025 income',
    '↶ Retour': '↶ Back', '● Central': '● Central', '● Dynamique': '● Dynamic', '● Prudent': '● Cautious'
  });

  const REVERSE = Object.fromEntries(Object.entries(EN).map(([fr, en]) => [en, fr]));
  const RULES = [
    [/^(\d+) opération\(s\)$/u, '$1 operation(s)', /^(\d+) operation\(s\)$/u, '$1 opération(s)'],
    [/^(\d+) position\(s\) ouverte\(s\)$/u, '$1 open position(s)', /^(\d+) open position\(s\)$/u, '$1 position(s) ouverte(s)'],
    [/^(\d+) fichier\(s\)$/u, '$1 file(s)', /^(\d+) file\(s\)$/u, '$1 fichier(s)'],
    [/^(\d+) mois$/u, '$1 months', /^(\d+) months$/u, '$1 mois'],
    [/^Déclaration (\d{4}) [·—] revenus (\d{4})$/u, 'Tax return $1 · income $2', /^Tax return (\d{4}) [·—] income (\d{4})$/u, 'Déclaration $1 · revenus $2'],
    [/^Actualisé le (.+)$/u, 'Updated on $1', /^Updated on (.+)$/u, 'Actualisé le $1'],
    [/^Du (.+) à aujourd’hui$/u, 'From $1 to today', /^From (.+) to today$/u, 'Du $1 à aujourd’hui']
  ];

  function storedLocale() {
    try { return localStorage.getItem(STORAGE_KEY); }
    catch (_) { return null; }
  }

  const savedLocale = storedLocale();
  let locale = SUPPORTED.has(savedLocale) ? savedLocale : 'fr';
  let translating = false;

  function translate(value, requestedLocale = locale) {
    if (typeof value !== 'string' || !value.trim()) return value;
    const leading = value.match(/^\s*/u)[0];
    const trailing = value.match(/\s*$/u)[0];
    const source = value.trim();
    const exact = requestedLocale === 'en-GB' ? EN[source] : REVERSE[source];
    if (exact) return `${leading}${exact}${trailing}`;
    for (const [frPattern, enReplacement, enPattern, frReplacement] of RULES) {
      const pattern = requestedLocale === 'en-GB' ? frPattern : enPattern;
      if (pattern.test(source)) {
        return `${leading}${source.replace(pattern, requestedLocale === 'en-GB' ? enReplacement : frReplacement)}${trailing}`;
      }
    }
    return value;
  }

  function translateElement(element) {
    if (!(element instanceof Element) || element.matches('script, style')) return;
    ['title', 'placeholder', 'aria-label'].forEach(attribute => {
      if (element.hasAttribute(attribute)) {
        const current = element.getAttribute(attribute);
        const translated = translate(current);
        if (translated !== current) element.setAttribute(attribute, translated);
      }
    });
    element.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        const translated = translate(node.nodeValue);
        if (translated !== node.nodeValue) node.nodeValue = translated;
      }
      else if (node.nodeType === Node.ELEMENT_NODE) translateElement(node);
    });
  }

  function refresh(root = document.body) {
    if (!root || translating) return;
    translating = true;
    try {
      if (root.nodeType === Node.TEXT_NODE) {
        const translated = translate(root.nodeValue);
        if (translated !== root.nodeValue) root.nodeValue = translated;
      }
      else if (root.nodeType === Node.ELEMENT_NODE) translateElement(root);
      const title = document.querySelector('title');
      if (title) {
        const translated = translate(title.textContent);
        if (translated !== title.textContent) title.textContent = translated;
      }
    } finally {
      translating = false;
      // Les mutations provoquées par nos propres traductions ne doivent jamais
      // programmer un nouveau cycle d'observation.
      observer.takeRecords();
    }
  }

  function setLocale(nextLocale) {
    locale = SUPPORTED.has(nextLocale) ? nextLocale : 'fr';
    try { localStorage.setItem(STORAGE_KEY, locale); }
    catch (_) { /* Le mode fichier privé peut interdire le stockage local. */ }
    document.documentElement.lang = locale;
    const selector = document.querySelector('#languageSelect');
    if (selector) selector.value = locale;
    refresh();
    document.dispatchEvent(new CustomEvent('portfolio:languagechange', { detail: { locale } }));
  }

  const observer = new MutationObserver(mutations => {
    if (translating) return;
    mutations.forEach(mutation => {
      if (mutation.type === 'characterData') refresh(mutation.target);
      mutation.addedNodes.forEach(refresh);
    });
  });

  window.PortfolioI18n = {
    get locale() { return locale; },
    refresh,
    setLocale,
    translate
  };

  const start = () => {
    const selector = document.querySelector('#languageSelect');
    if (selector) {
      selector.value = locale;
      selector.addEventListener('change', event => setLocale(event.target.value));
    }
    document.documentElement.lang = locale;
    refresh();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
