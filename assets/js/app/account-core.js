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
    const coverage = coverageDiagnostics(), timeline = document.querySelector('#coverageTimeline');
    document.querySelector('#coverageFirst').textContent = formatDay(coverage.first);
    document.querySelector('#coverageLast').textContent = formatDay(coverage.last);
    document.querySelector('#coverageSnapshot').textContent = formatDay(coverage.firstSnapshot);
    document.querySelector('.coverage-known').textContent = coverage.first ? `${formatDay(coverage.first)} → ${formatDay(coverage.last)}` : 'Aucune donnée importée';
    timeline.classList.toggle('complete', coverage.mode === 'complete');
    document.querySelector('.coverage-unknown').hidden = coverage.mode === 'complete';
    const settings = {
        complete: ['Historique confirmé', 'ok', 'Depuis l’ouverture', 'Les gains globaux peuvent être rapprochés avec la valeur actuelle. La confirmation reste sous votre responsabilité.'],
        baseline: S.openingBalanceMode === 'automatic'
            ? ['Point de départ estimé', 'warn', `Depuis le ${formatDay(S.openingBalance?.date)}`, 'Valeur initiale fixée automatiquement à 0 € à la date de la première opération importée. Modifiez-la si le compte existait déjà auparavant.']
            : ['Période calculable', 'ok', `Depuis le ${formatDay(S.openingBalance?.date)}`, 'La performance est calculée depuis la valeur initiale saisie. Les années antérieures restent hors périmètre.'],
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
        flows = externalFlowSummary(rows), components = observedComponents(rows, '', currency),
        realized = historicalRealizedBreakdown(rows, currency),
        documentedResult = realized.gains + realized.losses + components.distributions - components.costs,
        unavailable = flows.unavailable + components.unavailable,
        portfolio = profilePortfolioState(), lifetime = profilePerformance(portfolio),
        lifetimeCalculable = lifetime.qualified && lifetime.gain !== null && lifetime.simpleReturn !== null,
        interestBreakdown = [
            `Liquidités ${apiCurrency(components.cashInterest, currency)}`,
            `prêt de titres ${apiCurrency(components.lendingInterest, currency)}`,
            ...(components.otherInterest ? [`autres ${apiCurrency(components.otherInterest, currency)}`] : [])
        ].join(' + ');
    document.querySelector('#accountLifetimeValue').textContent = apiCurrencyOrDash(portfolio.totalValue, currency);
    document.querySelector('#accountLifetimeFunding').textContent = lifetime.qualified && !lifetime.flows.unavailable
        ? apiCurrency(lifetime.fundingBase, currency) : 'Non calculable';
    const lifetimePerformance = document.querySelector('#accountLifetimePerformance');
    lifetimePerformance.textContent = lifetimeCalculable ? apiCurrency(lifetime.gain, currency) : 'Non calculable';
    lifetimePerformance.className = lifetimeCalculable ? lifetime.gain >= 0 ? 'positive' : 'negative' : '';
    document.querySelector('#accountLifetimePerformancePct').textContent = lifetimeCalculable
        ? `${P.format(lifetime.simpleReturn)} des apports nets · période MAX`
        : lifetime.qualified ? 'Valeur actuelle et flux convertibles requis' : 'Historique depuis l’ouverture non confirmé';
    document.querySelector('#accountDeposits').textContent = apiCurrency(flows.deposits, currency);
    document.querySelector('#accountWithdrawals').textContent = apiCurrency(flows.withdrawals, currency);
    document.querySelector('#accountNetFunding').textContent = apiCurrency(flows.net, currency);
    document.querySelector('#accountGainLabel').textContent = 'Résultat net réalisé';
    document.querySelector('#accountTotalGain').textContent = apiCurrency(documentedResult, currency);
    document.querySelector('#accountTotalGain').className = documentedResult >= 0 ? 'positive' : 'negative';
    document.querySelector('#accountTotalGainPct').textContent = 'Gains + pertes + distributions − frais';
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
    const status = document.querySelector('#reconciliationStatus');
    status.textContent = !rows.length ? 'Aucune opération' : unavailable ? 'Données partielles' : 'Période appliquée';
    status.className = `quality-status ${!rows.length || unavailable ? 'warn' : 'ok'}`;
    document.querySelector('#reconciliationNotice').textContent = unavailable
        ? `${unavailable} montant(s) sans conversion fiable sont exclus : le résultat net réalisé affiché est donc un sous-total documenté.`
        : 'Cliquez sur Distributions ou Frais pour afficher leur décomposition. Le résultat exclut la variation encore latente des positions ouvertes.'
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
