'use strict';

async function connectorRequest(path, options = {}) {
    const started = performance.now();
    const response = await fetch(`/api/trading212/${path}`, {
        ...options,
        cache: 'no-store',
        headers: {
            'X-Portfolio-Request': '1',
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
        return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(n(value))
    } catch (_) {
        return `${n(value).toLocaleString('fr-FR')} ${currency}`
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
    target.classList.toggle('negative', error)
}

function setHistoryMessage(message, error = false) {
    const target = document.querySelector('#apiHistoryMessage');
    if (!target) return;
    target.textContent = message;
    target.classList.toggle('negative', error)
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
        if (flow < 0) summary.withdrawals += Math.abs(flow);
        summary.net += flow;
        if (flow) summary.flows.push({ date: day, value: flow });
        return summary
    }, { deposits: 0, withdrawals: 0, net: 0, flows: [], unavailable: 0 })
}

function observedComponents(rows, from = '', baseCurrency = S.baseCurrency) {
    return rows.reduce((totals, row) => {
        const day = String(row['Time (UTC)'] || '').slice(0, 10), action = row.Action || '';
        if (from && day < from) return totals;
        const relevant = action === 'Market sell' || /Dividend|Interest|cashback/i.test(action) ||
            action === 'Deposit' || action === 'New card cost' || action === 'Currency conversion';
        if (!relevant) return totals;
        let value;
        if (action === 'Market sell') value = baseAmount(row, 'Result', baseCurrency);
        else if (/Dividend|Interest|cashback/i.test(action)) value = baseAmount(row, 'Total', baseCurrency);
        else if (action === 'Deposit') value = baseAmount(row, 'Deposit fee', baseCurrency);
        else value = baseAmount(row, 'Total', baseCurrency);
        if (value === null) totals.unavailable++;
        else if (action === 'Market sell') totals.realized += value;
        else if (/Dividend|Interest|cashback/i.test(action)) totals.income += value;
        else if (action === 'Deposit' || action === 'New card cost' || action === 'Currency conversion') totals.costs += value;
        return totals
    }, { realized: 0, income: 0, costs: 0, unavailable: 0 })
}

function accountTotalValue() {
    const account = S.live?.account || {}, investments = account.investments || {}, cash = account.cash || {};
    const explicit = account.totalValue === null || account.totalValue === undefined ? NaN : Number(account.totalValue);
    if (Number.isFinite(explicit)) return explicit;
    return n(investments.currentValue) + n(cash.total ?? cash.availableToTrade)
}

function coverageDiagnostics() {
    const ordered = [...S.data].filter(row => row['Time (UTC)']).sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])),
        first = ordered[0], last = ordered.at(-1),
        snapshots = S.activeSource === 'api' && Array.isArray(S.live?.snapshots) ? S.live.snapshots : [],
        firstSnapshot = snapshots.map(item => item.date).filter(Boolean).sort()[0] || '',
        historyGaps = ordered.length ? dataQuality(ordered).insufficientHistory : 0,
        mode = S.openingBalance && ordered.length ? 'baseline' : S.historyConfirmed && ordered.length && !historyGaps ? 'complete' : ordered.length ? 'partial' : 'none';
    return {
        mode,
        first: String(first?.['Time (UTC)'] || '').slice(0, 10),
        last: String(last?.['Time (UTC)'] || '').slice(0, 10),
        firstAction: first?.Action || '',
        firstSnapshot,
        historyGaps,
        startsWithDeposit: first?.Action === 'Deposit'
    }
}

function formatDay(value) {
    if (!value) return '—';
    const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? '—' : parsed.toLocaleDateString('fr-FR')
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
        S.coverageSettings[previous] = { historyConfirmed: S.historyConfirmed, openingBalance: S.openingBalance }
    }
    S.activeSource = source;
    S.data = [...S.datasets[source]];
    S.duplicateCount = S.duplicateCounts[source] || 0;
    S.historyConfirmed = S.coverageSettings[source].historyConfirmed;
    S.openingBalance = S.coverageSettings[source].openingBalance;
    document.body.classList.toggle('source-without-history', source === 'api' && !S.data.length);
    if (source === 'api' && !S.data.length) {
        const historicalViews = new Set(['performance', 'activity', 'card', 'costs', 'dividends', 'tax', 'heatmap', 'positions']),
            currentView = document.querySelector('.view.active')?.id;
        if (historicalViews.has(currentView) && typeof activateView === 'function') activateView('summary')
    }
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
    const profile = sourceProfile(), summaryCards = document.querySelector('#historicalSummaryCards'),
        capitalOption = document.querySelector('#capitalHistoryOption'), performanceDescription = document.querySelector('#performanceSourceDescription');
    if (summaryCards) summaryCards.hidden = profile.apiOnly;
    if (capitalOption) capitalOption.textContent = (profile.apiOnly ? 'Capital reconstitué (historique API)' : 'Capital reconstitué (CSV)') + (S.a?.excludedAmounts ? ' · partiel' : '');
    if (performanceDescription) performanceDescription.textContent = profile.apiOnly
        ? 'Activité documentée par l’historique API, sans cours historiques de fin de mois'
        : 'Activité documentée par les CSV, sans cours historiques de fin de mois'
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
    const coverage = coverageDiagnostics(), timeline = document.querySelector('#coverageTimeline');
    document.querySelector('#coverageFirst').textContent = formatDay(coverage.first);
    document.querySelector('#coverageLast').textContent = formatDay(coverage.last);
    document.querySelector('#coverageSnapshot').textContent = formatDay(coverage.firstSnapshot);
    document.querySelector('.coverage-known').textContent = coverage.first ? `${formatDay(coverage.first)} → ${formatDay(coverage.last)}` : 'Aucune donnée importée';
    timeline.classList.toggle('complete', coverage.mode === 'complete');
    document.querySelector('.coverage-unknown').hidden = coverage.mode === 'complete';
    const settings = {
        complete: ['Historique confirmé', 'ok', 'Depuis l’ouverture', 'Les gains globaux peuvent être rapprochés avec la valeur actuelle. La confirmation reste sous votre responsabilité.'],
        baseline: ['Période calculable', 'ok', `Depuis le ${formatDay(S.openingBalance?.date)}`, 'La performance est calculée depuis la valeur initiale saisie. Les années antérieures restent hors périmètre.'],
        partial: ['Historique partiel', 'warn', 'Activité uniquement', coverage.historyGaps ? `${coverage.historyGaps} vente(s) utilisent des quantités absentes de l’historique : la confirmation de complétude ne peut pas être retenue.` : coverage.startsWithDeposit ? 'Le premier événement est un dépôt, mais confirmez que cet export commence bien à l’ouverture du compte avant d’utiliser un gain global.' : 'Le début du compte ou sa valeur initiale manque. Les gains globaux et annualisés sont volontairement masqués.'],
        none: ['Aucune donnée', 'info', 'Activité uniquement', 'Importez les opérations depuis l’ouverture, ou fournissez une valeur initiale datée.']
    }[coverage.mode];
    status.textContent = settings[0];
    status.className = `quality-status ${settings[1]}`;
    document.querySelector('#coverageMode').textContent = settings[2];
    document.querySelector('#coverageMessage').textContent = settings[3];
    const performanceWarning = document.querySelector('#performanceCoverage');
    if (performanceWarning) performanceWarning.textContent = (coverage.mode === 'complete'
        ? 'Historique confirmé complet. Les barres restent une mesure des résultats réalisés et revenus, pas une TWR de marché.'
        : coverage.mode === 'baseline'
            ? `Période calculable depuis le ${formatDay(S.openingBalance.date)}, mais les barres mensuelles restent limitées aux résultats documentés.`
            : 'Historique partiel : les mois sans opération ne signifient pas une performance de marché de 0 %. Les gains globaux restent masqués.')
        + (S.a?.excludedAmounts ? ` ${S.a.excludedAmounts} montant(s) non convertible(s) sont exclus et affichés comme inconnus, jamais comme 0.` : '');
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
    const max = Math.max(1, ...values.map(item => Math.abs(item.value)));
    return values.map(item => `<div class="bridge-row"><span>${e(item.label)}</span><div class="bridge-track"><div class="bridge-fill" style="width:${Math.max(1, Math.abs(item.value) / max * 100)}%;background:${item.color}"></div></div><strong class="${item.value < 0 ? 'negative' : item.value > 0 ? 'positive' : ''}">${apiCurrency(item.value, currency)}</strong></div>`).join('')
}

function renderAccountReconciliation() {
    const panel = document.querySelector('#accountReconciliation');
    if (!panel) return;
    if (S.activeSource !== 'api' || !S.live?.connected) {
        panel.hidden = true;
        return
    }
    panel.hidden = false;
    const coverage = coverageDiagnostics(), account = S.live.account || {}, currency = account.currency || 'EUR',
        currentValue = accountTotalValue(), from = coverage.mode === 'baseline' ? S.openingBalance.date : '',
        flows = externalFlowSummary(S.data, from), components = observedComponents(S.data, from, currency),
        currencyMatch = currency === S.baseCurrency,
        hasFundingHistory = Boolean(S.data.length && flows.flows.length),
        unrealized = n(account.investments?.unrealizedProfitLoss), flowComputable = hasFundingHistory && currencyMatch && !flows.unavailable,
        coverageQualified = coverage.mode === 'complete' || coverage.mode === 'baseline',
        opening = coverage.mode === 'baseline' ? n(S.openingBalance.value) : 0,
        gain = flowComputable ? currentValue - opening - flows.net : null,
        fundingBase = opening + flows.net,
        simpleReturn = gain !== null && fundingBase > 0 ? gain / fundingBase : null;
    const known = components.realized + components.income + components.costs + unrealized,
        residual = coverage.mode === 'complete' && !components.unavailable && gain !== null ? gain - known : null;
    document.querySelector('#accountDeposits').textContent = apiCurrency(flows.deposits, currency);
    document.querySelector('#accountWithdrawals').textContent = apiCurrency(flows.withdrawals, currency);
    document.querySelector('#accountNetFunding').textContent = apiCurrency(flows.net, currency);
    document.querySelector('#accountCurrentValue').textContent = apiCurrency(currentValue, currency);
    document.querySelector('#accountGainLabel').textContent = coverageQualified ? 'Gain total du compte' : 'Gain sur flux observés';
    document.querySelector('#accountTotalGain').textContent = gain === null ? 'Non calculable' : apiCurrency(gain, currency);
    document.querySelector('#accountTotalGain').className = gain === null ? '' : gain >= 0 ? 'positive' : 'negative';
    document.querySelector('#accountTotalGainPct').textContent = simpleReturn === null
        ? !S.data.length ? 'Historique des dépôts et retraits requis'
        : !flows.flows.length ? 'Aucun flux externe détecté'
        : fundingBase <= 0 ? 'Apports nets positifs requis pour le pourcentage' : 'Conversion des flux indisponible'
        : `${P.format(simpleReturn)} des apports nets${coverageQualified ? '' : ' observés'}`;
    document.querySelector('#reconciliationPeriod').textContent = coverage.mode === 'baseline' ? `Du ${formatDay(from)} à aujourd’hui` : coverage.mode === 'complete' ? 'Depuis l’ouverture confirmée du compte' : 'Composantes visibles dans la période importée';
    document.querySelector('#reconciliationBridge').innerHTML = reconciliationRows([
        { label: 'Résultat réalisé', value: components.realized, color: '#6ea2ff' },
        { label: 'Dividendes et intérêts', value: components.income, color: '#35d39e' },
        { label: 'Frais documentés', value: components.costs, color: '#ff7892' },
        { label: 'Latent actuel API', value: unrealized, color: '#a88bff' },
        ...(residual === null ? [] : [{ label: 'Écart non expliqué', value: residual, color: '#f5b955' }])
    ], currency);
    const reliable = residual !== null && Math.abs(residual) <= Math.max(1, currentValue * .001), status = document.querySelector('#reconciliationStatus');
    status.textContent = !flowComputable ? 'Calcul bloqué' : !coverageQualified ? 'Calcul sur flux observés' : components.unavailable ? 'Conversion manquante' : coverage.mode === 'baseline' ? 'Période calculable' : reliable ? 'Rapprochement cohérent' : 'Écart à contrôler';
    status.className = `quality-status ${!flowComputable || !coverageQualified || components.unavailable || coverage.mode === 'complete' && !reliable ? 'warn' : 'ok'}`;
    document.querySelector('#reconciliationNotice').textContent = coverage.mode === 'complete'
        ? reliable ? 'La valeur actuelle, les apports et les composantes connues se rapprochent dans la tolérance de 0,1 %.' : 'Un écart subsiste : contrôlez les devises, opérations inconnues, frais et éventuels mouvements absents.'
        : !currencyMatch ? `Calcul bloqué : l’API utilise ${currency}, tandis que les flux importés sont en ${S.baseCurrency}.`
        : flows.unavailable ? 'Calcul bloqué : au moins un apport externe ne peut pas être converti dans la devise du compte.'
        : components.unavailable ? `${components.unavailable} composante(s) en devise étrangère sans taux fiable sont exclues. Le gain total reste calculable, mais pas son rapprochement détaillé.`
        : coverage.mode === 'baseline' ? 'Le gain de période est calculable, mais le rapprochement par composante exige aussi le latent à la date initiale.'
        : `Calcul provisoire sur la période importée : ${apiCurrency(currentValue, currency)} − ${apiCurrency(flows.net, currency)} d’apports nets = ${gain === null ? 'gain non calculable' : apiCurrency(gain, currency)}. Confirmez que l’historique commence à l’ouverture pour qualifier ce résultat de gain total.`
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
