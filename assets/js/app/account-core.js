'use strict';

async function connectorRequest(path, options = {}) {
    const started = performance.now();
    const response = await fetch(`/api/trading212/${path}`, {
        ...options,
        cache: 'no-store',
        headers: {
            'X-Portfolio-Request': '1',
            ...(S.connectorToken ? { 'X-Portfolio-Token': S.connectorToken } : {}),
            ...(options.body ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers || {})
        }
    });
    let payload;
    try { payload = await response.json() } catch (_) { payload = {}; }
    const durationMs = Math.round(performance.now() - started);
    if (!response.ok) {
        const message = payload.error || `Erreur du connecteur (${response.status})`;
        clientLog('warning', 'connector_request_failed', { message, source: path, status: response.status, durationMs });
        throw new Error(message)
    }
    clientLog('debug', 'connector_request_succeeded', { source: path, status: response.status, durationMs });
    return payload
}

function apiCurrency(value, currency = 'EUR') {
    try {
        return new Intl.NumberFormat(uiLocale(), { style: 'currency', currency }).format(n(value))
    } catch (_) {
        return `${n(value).toLocaleString(uiLocale())} ${currency}`
    }
}

function finiteApiNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null
}

function apiCurrencyOrDash(value, currency = 'EUR') {
    const parsed = finiteApiNumber(value);
    return parsed === null ? '—' : apiCurrency(parsed, currency)
}

function setApiMessage(message, error = false) {
    const target = document.querySelector('#apiMessage');
    if (!target) return;
    target.textContent = message;
    target.classList.toggle('negative', error);
    target.hidden = !error
}

function setHistoryMessage(message, error = false) {
    const target = document.querySelector('#apiHistoryMessage');
    if (!target) return;
    target.textContent = message;
    target.classList.toggle('negative', error);
    target.hidden = !error;
}

function signedExternalFlow(row) {
    const action = row.Action || '', total = baseAmount(row, 'Total');
    if (action === 'Deposit') {
        const chargeRaw = String(row['Charge amount'] || '').trim();
        return chargeRaw ? baseAmount(row, 'Charge amount') : total
    }
    if (action === 'Withdrawal' || action === 'Card debit') return total > 0 ? -total : total;
    return 0
}

function externalFlowSummary(rows, from = '') {
    return rows.reduce((summary, row) => {
        const day = String(row['Time (UTC)'] || '').slice(0, 10);
        if (from && day < from) return summary;
        const flow = signedExternalFlow(row);
        if (flow === null) {
            summary.unavailable++;
            return summary
        }
        if (flow > 0) summary.deposits += flow;
        if (flow < 0) {
            summary.withdrawals += Math.abs(flow);
            if ((row.Action || '') === 'Card debit') summary.cardPayments += Math.abs(flow);
            else summary.cashWithdrawals += Math.abs(flow)
        }
        summary.net += flow;
        if (flow) summary.flows.push({ date: day, value: flow });
        return summary
    }, { deposits: 0, withdrawals: 0, cashWithdrawals: 0, cardPayments: 0, net: 0, flows: [], unavailable: 0 })
}

function observedComponents(rows, from = '', baseCurrency = S.baseCurrency) {
    return rows.reduce((totals, row) => {
        const day = String(row['Time (UTC)'] || '').slice(0, 10), action = row.Action || '';
        if (from && day < from) return totals;
        const withholding = baseAmount(row, 'Withholding tax', baseCurrency),
            conversionFee = baseAmount(row, 'Currency conversion fee', baseCurrency),
            frenchTax = baseAmount(row, 'French transaction tax', baseCurrency),
            stampDuty = baseAmount(row, 'Stamp duty reserve tax', baseCurrency),
            depositFee = baseAmount(row, 'Deposit fee', baseCurrency);
        [withholding, conversionFee, frenchTax, stampDuty, depositFee].forEach(value => {
            if (value === null) totals.unavailable++
        });
        if (withholding !== null) totals.foreignWithholding += Math.abs(withholding);
        if (conversionFee !== null) totals.conversionFees += Math.abs(conversionFee);
        if (frenchTax !== null) totals.transactionTaxes += Math.abs(frenchTax);
        if (stampDuty !== null) totals.transactionTaxes += Math.abs(stampDuty);
        if (depositFee !== null) totals.cardAndDepositFees += Math.abs(depositFee);
        if (action === 'New card cost') {
            const cardFee = baseAmount(row, 'Total', baseCurrency);
            if (cardFee === null) totals.unavailable++;
            else totals.cardAndDepositFees += Math.abs(cardFee)
        }
        if (action === 'Market sell') {
            const result = baseAmount(row, 'Result', baseCurrency);
            if (result === null) totals.unavailable++;
            else totals.realized += result
        } else if (/cashback/i.test(action)) {
            const cashback = baseAmount(row, 'Total', baseCurrency);
            if (cashback === null) totals.unavailable++;
            else totals.cashback += cashback
        } else if (/Dividend/i.test(action)) {
            const dividend = baseAmount(row, 'Total', baseCurrency);
            if (dividend === null) totals.unavailable++;
            else if (withholding !== null) totals.dividends += dividend + Math.abs(withholding)
        } else if (/Interest/i.test(action)) {
            const interest = baseAmount(row, 'Total', baseCurrency);
            if (interest === null) totals.unavailable++;
            else if (withholding !== null) {
                const grossInterest = interest + Math.abs(withholding);
                totals.interest += grossInterest;
                if (/^Interest on cash$/i.test(action)) totals.cashInterest += grossInterest;
                else if (/^Lending interest$/i.test(action)) totals.lendingInterest += grossInterest;
                else totals.otherInterest += grossInterest
            }
        }
        totals.distributions = totals.dividends + totals.interest + totals.cashback;
        totals.costs = totals.conversionFees + totals.foreignWithholding + totals.transactionTaxes + totals.cardAndDepositFees;
        totals.income = totals.distributions;
        totals.dividendsAndInterest = totals.dividends + totals.interest;
        return totals
    }, {
        realized: 0, income: 0, dividends: 0, interest: 0, cashInterest: 0, lendingInterest: 0,
        otherInterest: 0, dividendsAndInterest: 0, cashback: 0,
        distributions: 0, conversionFees: 0, foreignWithholding: 0, transactionTaxes: 0,
        cardAndDepositFees: 0, costs: 0, unavailable: 0
    })
}

function historicalRealizedBreakdown(rows, baseCurrency = S.baseCurrency) {
    return rows.reduce((summary, row) => {
        if (row.Action !== 'Market sell') return summary;
        const result = baseAmount(row, 'Result', baseCurrency);
        if (result === null) {
            summary.unavailable++;
            return summary
        }
        if (result < 0) {
            summary.losses += result;
            summary.lossCount++
        } else if (result > 0) {
            summary.gains += result;
            summary.gainCount++
        }
        return summary
    }, { gains: 0, losses: 0, gainCount: 0, lossCount: 0, unavailable: 0 })
}

function documentedNetResultBreakdown(rows, baseCurrency = S.baseCurrency) {
    const components = observedComponents(rows, '', baseCurrency),
        realized = historicalRealizedBreakdown(rows, baseCurrency);
    return {
        components,
        realized,
        result: realized.gains + realized.losses + components.distributions - components.costs
    }
}

function accountTotalValue() {
    const account = S.live?.account || {}, investments = account.investments || {}, cash = account.cash || {};
    const explicit = account.totalValue === null || account.totalValue === undefined ? NaN : Number(account.totalValue);
    if (Number.isFinite(explicit)) return explicit;
    return n(investments.currentValue) + n(cash.total ?? cash.availableToTrade)
}

let coverageDiagnosticsCache = null;

function coverageDiagnostics() {
    const opening = S.openingBalance || {},
        snapshots = S.activeSource === 'api' ? S.live?.snapshots : null,
        cached = coverageDiagnosticsCache;
    if (cached?.rows === S.data && cached.source === S.activeSource && cached.currency === S.baseCurrency
        && cached.confirmed === S.historyConfirmed && cached.openingDate === opening.date
        && cached.openingValue === opening.value && cached.snapshots === snapshots) return cached.result;
    const ordered = [...S.data].filter(row => row['Time (UTC)']).sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])),
        first = ordered[0], last = ordered.at(-1),
        snapshotRows = Array.isArray(snapshots) ? snapshots : [],
        firstSnapshot = snapshotRows.map(item => item.date).filter(Boolean).sort()[0] || '',
        historyGaps = ordered.length ? dataQuality(S.data, { includeRows: false }).insufficientHistory : 0,
        mode = S.openingBalance && ordered.length ? 'baseline' : S.historyConfirmed && ordered.length && !historyGaps ? 'complete' : ordered.length ? 'partial' : 'none';
    const result = {
        mode,
        first: String(first?.['Time (UTC)'] || '').slice(0, 10),
        last: String(last?.['Time (UTC)'] || '').slice(0, 10),
        firstAction: first?.Action || '',
        firstSnapshot,
        historyGaps,
        startsWithDeposit: first?.Action === 'Deposit'
    };
    coverageDiagnosticsCache = {
        rows: S.data, source: S.activeSource, currency: S.baseCurrency,
        confirmed: S.historyConfirmed, openingDate: opening.date, openingValue: opening.value,
        snapshots, result
    };
    return result
}

function formatDay(value) {
    if (!value) return '—';
    const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString(uiLocale())
}

function sourceProfile() {
    const hasApi = Boolean(S.live?.connected),
        hasApiHistory = Boolean(S.datasets.api.length), hasCsv = Boolean(S.datasets.csv.length);
    return { hasApi, hasApiHistory, hasCsv, apiOnly: S.activeSource === 'api', csvOnly: S.activeSource === 'csv' }
}

function sourceTitle(source = S.activeSource) {
    return source === 'api' ? 'API Trading 212' : source === 'csv' ? 'fichiers CSV' : 'aucune source'
}

function activateDataSource(source, renderDataset = true) {
    if (!['api', 'csv'].includes(source)) return;
    const previous = S.activeSource;
    if (['api', 'csv'].includes(previous)) {
        S.coverageSettings[previous] = {
            historyConfirmed: S.historyConfirmed,
            openingBalance: S.openingBalance,
            openingBalanceMode: S.openingBalanceMode
        }
    }
    S.activeSource = source;
    S.data = [...S.datasets[source]];
    S.duplicateCount = S.duplicateCounts[source] || 0;
    S.historyConfirmed = S.coverageSettings[source].historyConfirmed;
    S.openingBalance = S.coverageSettings[source].openingBalance;
    S.openingBalanceMode = S.coverageSettings[source].openingBalanceMode || 'uninitialized';
    document.body.classList.toggle('source-without-history', source === 'api' && !S.data.length);
    renderSourceAwareInterface();
    if (renderDataset && S.data.length) rebuildDataset(S.data, sourceTitle(source));
    else if (renderDataset) {
        S.a = null;
        document.querySelector('#subtitle').textContent = `${sourceTitle(source)} · historique non chargé`;
        renderDataManager();
        refreshCapitalView();
        rebalanceView()
    }
}

function renderSourceAwareInterface() {
    const profile = sourceProfile(), summaryCards = document.querySelector('#historicalSummaryCards');
    if (summaryCards) summaryCards.hidden = profile.apiOnly;
    const picker = document.querySelector('#sourcePicker'), selector = document.querySelector('#activeDataSource');
    if (picker && selector) {
        const available = Number(profile.hasApi || profile.hasApiHistory) + Number(profile.hasCsv);
        picker.hidden = available < 2;
        selector.value = S.activeSource === 'csv' ? 'csv' : 'api';
        selector.querySelector('[value="api"]').disabled = !(profile.hasApi || profile.hasApiHistory);
        selector.querySelector('[value="csv"]').disabled = !profile.hasCsv
    }
}

function renderCoverage() {
    const status = document.querySelector('#coverageStatus');
    if (!status) return;
    const coverage = coverageDiagnostics(), timeline = document.querySelector('#coverageTimeline'),
        panel = document.querySelector('#coveragePanel');
    if (panel) panel.hidden = coverage.mode === 'none';
    document.querySelector('#coverageFirst').textContent = formatDay(coverage.first);
    document.querySelector('#coverageLast').textContent = formatDay(coverage.last);
    document.querySelector('#coverageSnapshot').textContent = formatDay(coverage.firstSnapshot);
    document.querySelector('.coverage-known').textContent = coverage.first ? `${formatDay(coverage.first)} → ${formatDay(coverage.last)}` : 'Aucune donnée importée';
    timeline.classList.toggle('complete', coverage.mode === 'complete');
    document.querySelector('.coverage-unknown').hidden = coverage.mode === 'complete';
    const settings = {
        complete: ['Historique confirmé', 'ok', 'Depuis l’ouverture', 'Les gains globaux peuvent être rapprochés avec la valeur actuelle. La confirmation reste sous votre responsabilité.'],
        baseline: S.openingBalanceMode === 'automatic'
            ? ['Confirmer l’import complet', 'warn', `Depuis le ${formatDay(S.openingBalance?.date)}`, 'L’export commence à la première opération détectée ; cette date peut être postérieure à l’ouverture du compte. Cochez « Historique complet depuis l’ouverture » uniquement si vous avez bien importé toute l’activité depuis l’ouverture. Sans confirmation, le calcul démarre à la première date détectée avec un capital initial de 0 € ; les apports, retraits et performances antérieurs ne sont pas comptés.']
            : ['Période limitée', 'warn', `Depuis le ${formatDay(S.openingBalance?.date)}`, 'Le calcul utilise le point de départ saisi, mais ne confirme pas que l’historique couvre toute la période depuis l’ouverture. Confirmez l’historique si c’est bien le cas.'],
        partial: ['Confirmer l’import complet', 'warn', 'Activité uniquement', coverage.historyGaps
            ? 'Des ventes dépassent les quantités connues : des opérations manquent dans l’historique. Le point de départ reste la première date importée avec un capital initial de 0 €, et les résultats ne couvrent pas les opérations absentes.'
            : 'L’export ne prouve pas qu’il commence à l’ouverture du compte. Confirmez uniquement s’il contient toute l’activité depuis cette date. Sans confirmation, le calcul part de la première date importée avec un capital initial de 0 € ; les mouvements antérieurs sont ignorés.'],
        none: ['Aucune donnée', 'info', 'Activité uniquement', 'Importez les opérations depuis l’ouverture, ou fournissez une valeur initiale datée.']
    }[coverage.mode];
    status.textContent = settings[0];
    status.className = `quality-status ${settings[1]}`;
    status.hidden = settings[1] !== 'warn';
    document.querySelector('#coverageMode').textContent = settings[2];
    const coverageMessage = document.querySelector('#coverageMessage');
    coverageMessage.textContent = settings[3];
    coverageMessage.hidden = settings[1] !== 'warn';
    const performanceWarning = document.querySelector('#performanceCoverage'),
        performanceStatus = document.querySelector('#performanceCoverageStatus'),
        performanceDetail = document.querySelector('#performanceCoverageDetail');
    if (performanceWarning && performanceStatus && performanceDetail) {
        const performanceMessages = {
            complete: 'Depuis l’ouverture du compte.',
            baseline: `Depuis le ${formatDay(S.openingBalance?.date)} · valeur initiale connue.`,
            partial: 'Certaines performances globales restent indisponibles.',
            none: 'Importez un historique pour calculer la performance et le risque.'
        };
        performanceWarning.className = `performance-quality-bar ${settings[1]}`;
        performanceStatus.textContent = settings[0];
        performanceDetail.textContent = performanceMessages[coverage.mode]
            + (S.a?.excludedAmounts ? ` · ${S.a.excludedAmounts} montant(s) sans conversion fiable.` : '')
    }
    if (coverage.historyGaps) S.historyConfirmed = false;
    document.querySelector('#historyComplete').checked = S.historyConfirmed;
    document.querySelector('#historyComplete').disabled = !S.data.length;
    const openingDate = document.querySelector('#openingDate'), openingValue = document.querySelector('#openingValue');
    if (S.openingBalance) {
        openingDate.value = S.openingBalance.date;
        openingValue.value = S.openingBalance.value
    } else if (!openingDate.value && coverage.first) openingDate.value = coverage.first;
    document.querySelector('#clearOpeningBalance').hidden = !S.openingBalance
}

function reconciliationRows(values, currency) {
    return values.map(item => {
        const direction = item.value < 0 ? 'negative' : item.value > 0 ? 'positive' : '',
            rowClass = [item.secondary ? 'secondary' : '', item.total ? 'total' : ''].filter(Boolean).join(' ');
        const label = `<span class="metric-label">${e(item.label)}${item.help ? ` ${metricInfoButton(item.label, item.help)}` : ''}</span>${item.note ? `<small>${e(item.note)}</small>` : ''}`,
            value = `<strong class="${direction}">${apiCurrency(item.value, currency)}</strong>`;
        if (item.children?.length) {
            return `<details class="reconciliation-group"><summary><span>${label}</span>${value}</summary><div class="reconciliation-group-rows">${reconciliationRows(item.children, currency)}</div></details>`
        }
        return `<div class="reconciliation-row${rowClass ? ` ${rowClass}` : ''}"><span>${label}</span>${value}</div>`
    }).join('')
}

function renderAccountReconciliation() {
    const panel = document.querySelector('#accountReconciliation');
    if (!panel) return;
    if (S.activeSource !== 'api' || !S.live?.connected) {
        panel.hidden = true;
        return
    }
    panel.hidden = false;
    const account = S.live.account || {}, currency = account.currency || 'EUR', rows = visibleHistoryRows(),
        flows = externalFlowSummary(rows), documented = documentedNetResultBreakdown(rows, currency),
        components = documented.components, realized = documented.realized,
        documentedResult = documented.result,
        unavailable = flows.unavailable + components.unavailable,
        portfolio = profilePortfolioState(), lifetime = profilePerformance(portfolio),
        lifetimeCalculable = lifetime.qualified && lifetime.gain !== null && lifetime.simpleReturn !== null,
        interestBreakdown = [
            `Liquidités ${apiCurrency(components.cashInterest, currency)}`,
            `prêt de titres ${apiCurrency(components.lendingInterest, currency)}`,
            ...(components.otherInterest ? [`autres ${apiCurrency(components.otherInterest, currency)}`] : [])
        ].join(' + ');
    const historicalStart = S.openingBalance?.date || lifetime.coverage.first;
    document.querySelector('#historicalSince').textContent = historicalStart ? `Depuis le ${formatDay(historicalStart)}` : 'Début non déterminé';
    document.querySelector('#accountLifetimeValue').textContent = apiCurrencyOrDash(portfolio.totalValue, currency);
    document.querySelector('#accountLifetimeFunding').textContent = lifetime.qualified && !lifetime.flows.unavailable
        ? apiCurrency(lifetime.fundingBase, currency) : 'Non calculable';
    const lifetimeOpening = lifetime.fundingBase - lifetime.flows.net;
    document.querySelector('#accountLifetimeOpening').textContent = apiCurrency(lifetimeOpening, currency);
    document.querySelector('#accountLifetimeOpeningRow').hidden = Math.abs(lifetimeOpening) < .005;
    document.querySelector('#accountLifetimeDeposits').textContent = apiCurrency(lifetime.flows.deposits, currency);
    document.querySelector('#accountLifetimeWithdrawals').textContent = apiCurrency(-lifetime.flows.cashWithdrawals, currency);
    document.querySelector('#accountLifetimeCardPayments').textContent = apiCurrency(-lifetime.flows.cardPayments, currency);
    const lifetimePerformance = document.querySelector('#accountLifetimePerformance');
    lifetimePerformance.textContent = lifetimeCalculable ? apiCurrency(lifetime.gain, currency) : 'Non calculable';
    lifetimePerformance.className = lifetimeCalculable ? lifetime.gain >= 0 ? 'positive' : 'negative' : '';
    const lifetimePerformancePct = document.querySelector('#accountLifetimePerformancePct');
    lifetimePerformancePct.textContent = lifetimeCalculable
        ? `${P.format(lifetime.simpleReturn)} des apports nets · calcul observé, période MAX`
        : lifetime.qualified ? 'Valeur actuelle et flux convertibles requis' : 'Historique depuis l’ouverture non confirmé';
    lifetimePerformancePct.className = lifetimeCalculable ? lifetime.gain >= 0 ? 'positive' : 'negative' : '';
    document.querySelector('#accountDeposits').textContent = apiCurrency(flows.deposits, currency);
    document.querySelector('#accountWithdrawals').textContent = apiCurrency(-flows.cashWithdrawals, currency);
    document.querySelector('#accountCardPayments').textContent = apiCurrency(-flows.cardPayments, currency);
    document.querySelector('#accountNetFunding').textContent = apiCurrency(flows.net, currency);
    document.querySelector('#reconciliationPeriod').textContent = visiblePeriodLabel();
    document.querySelector('#reconciliationBridge').innerHTML = reconciliationRows([
        { label: 'Plus-values réalisées', value: realized.gains, note: `${realized.gainCount} vente(s) gagnante(s)` },
        { label: 'Moins-values réalisées', value: realized.losses, note: `${realized.lossCount} vente(s) perdante(s)${realized.unavailable ? ` · ${realized.unavailable} résultat(s) indisponible(s)` : ''}` },
        { label: 'Distributions', value: components.distributions, note: 'Cliquer pour afficher le détail', children: [
            { label: 'Dividendes', value: components.dividends, secondary: true },
            { label: 'Intérêts', value: components.interest, note: interestBreakdown, secondary: true },
            { label: 'Cashback', value: components.cashback, secondary: true }
        ] },
        { label: 'Frais', value: -components.costs, note: 'Cliquer pour afficher le détail', children: [
            { label: 'Frais de conversion', value: -components.conversionFees, secondary: true },
            { label: 'Retenues étrangères', value: -components.foreignWithholding, secondary: true },
            { label: 'Taxes de transaction', value: -components.transactionTaxes, secondary: true },
            { label: 'Carte et frais de dépôt', value: -components.cardAndDepositFees, secondary: true }
        ] },
        { label: 'Résultat net réalisé', value: documentedResult, total: true, help: 'Plus-values et moins-values réalisées, augmentées des distributions brutes puis diminuées de tous les frais documentés. Les positions encore ouvertes sont exclues.', note: 'Gains + pertes + distributions − frais' }
    ], currency);
    const status = document.querySelector('#reconciliationStatus'),
        statusLabel = document.querySelector('#reconciliationStatusLabel'),
        statusInfo = document.querySelector('#reconciliationStatusInfo'),
        statusText = !rows.length ? 'Aucune opération' : unavailable ? 'Données partielles' : 'Données observées',
        syncLabel = S.live?.syncedAt ? new Date(S.live.syncedAt).toLocaleString(uiLocale()) : 'date indisponible',
        exclusionDetail = unavailable
            ? `${unavailable} montant(s) sans conversion fiable sont exclus : le résultat net réalisé affiché est donc un sous-total documenté.`
            : 'Aucun montant n’est exclu faute de conversion.',
        qualityExplanation = `${rows.length} opération(s) analysée(s) pour la période sélectionnée. Historique synchronisé via l’API Trading 212. Instantané actuel du ${syncLabel}. ${exclusionDetail} Aucune interpolation du capital ni méthode Modified Dietz n’est utilisée dans ce tableau.`;
    statusLabel.textContent = window.PortfolioI18n?.translate(statusText) || statusText;
    status.className = `quality-status ${!rows.length || unavailable ? 'warn' : 'ok'}`;
    status.classList.add('reconciliation-status');
    statusInfo.hidden = !rows.length;
    statusInfo.dataset.info = rows.length ? window.PortfolioI18n?.translate(qualityExplanation) || qualityExplanation : ''
}

function setHistoryDateDefaults() {
    const from = document.querySelector('#apiHistoryFrom'),
        to = document.querySelector('#apiHistoryTo');
    if (!from || !to) return;
    const today = new Date().toISOString().slice(0, 10),
        dates = S.data.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean).sort(),
        fallback = `${new Date().getUTCFullYear() - 3}-01-01`;
    if (!from.value) from.value = dates[0] || fallback;
    if (!to.value) to.value = today;
    to.max = today;
    from.max = today
}
