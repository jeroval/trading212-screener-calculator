'use strict';
const money = new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'EUR'
    }),
    P = new Intl.NumberFormat('fr-FR', {
        style: 'percent',
        minimumFractionDigits: 1,
        maximumFractionDigits: 2
    }),
    D = new Intl.DateTimeFormat('fr-FR', {
        month: 'short',
        year: '2-digit'
    }),
    C = ['#6ea2ff', '#35d39e', '#a88bff', '#f5b955', '#ff7892', '#55c9e8', '#a5d568', '#ee8e55'];
const S = {
        data: [],
        datasets: { csv: [], api: [] },
        a: null,
        activeSource: 'none',
        range: 12,
        unit: 'pct',
        sort: 'pnl',
        dir: -1,
        filter: 'all',
        search: '',
        interval: 'month',
        customRange: null,
        rangeHistory: [],
        privacy: false,
        live: null,
        apiActivity: null,
        capitalSourceAuto: true,
        rebalanceTargets: {},
        connectorAvailable: false,
        connectorVersion: 0,
        apiSession: false,
        baseCurrency: 'EUR',
        historyTimer: null,
        historyConfirmed: false,
        openingBalance: null,
        imports: [],
        duplicateCount: 0,
        duplicateCounts: { csv: 0, api: 0 },
        coverageSettings: {
            csv: { historyConfirmed: false, openingBalance: null },
            api: { historyConfirmed: false, openingBalance: null }
        },
        demoLoaded: false
    },
    n = x => parseFloat(String(x || '').replace(',', '.')) || 0,
    e = s => String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    } [c])),
    mn = m => D.format(new Date(m + '-15T12:00:00Z'));

const currencyColumns = {
    'Total': 'Currency (Total)',
    'Result': 'Currency (Result)',
    'Charge amount': 'Currency (Charge amount)',
    'Deposit fee': 'Currency (Deposit fee)',
    'Withholding tax': 'Currency (Withholding tax)',
    'Stamp duty reserve tax': 'Currency (Stamp duty reserve tax)',
    'Currency conversion fee': 'Currency (Currency conversion fee)',
    'French transaction tax': 'Currency (French transaction tax)'
};

function datasetBaseCurrency(rows) {
    const counts = new Map();
    rows.filter(row => row.Action === 'Deposit').forEach(row => {
        const currency = String(row['Currency (Total)'] || row['Currency (Charge amount)'] || '').trim().toUpperCase();
        if (currency) counts.set(currency, (counts.get(currency) || 0) + 1)
    });
    if (!counts.size) rows.forEach(row => {
        const currency = String(row['Currency (Total)'] || '').trim().toUpperCase();
        if (currency) counts.set(currency, (counts.get(currency) || 0) + 1)
    });
    return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] || 'EUR'
}

function baseAmount(row, field, baseCurrency = S.baseCurrency) {
    const raw = String(row[field] || '').trim();
    if (!raw) return 0;
    const value = Number(raw.replace(',', '.')),
        currency = String(row[currencyColumns[field]] || '').trim().toUpperCase();
    if (!Number.isFinite(value)) return null;
    if (!value) return 0;
    if (!currency) return null;
    if (currency === baseCurrency) return value;
    const rate = n(row['Exchange rate']);
    return rate > 0 && Math.abs(rate - 1) > 1e-8 ? value / rate : null
}

const currencyPattern = /[+\-−]?\s*(?:\d{1,3}(?:[ \u00a0\u202f]\d{3})*|\d+)(?:[,.]\d+)?\s*(?:[kM]\s*)?(?:€|£|¥|\$US|\$|EUR|USD|GBP|CHF)/gi;

function maskPrivateValues() {
    const roots = [document.querySelector('#viewHost'), document.querySelector('#chartTooltip')].filter(Boolean);
    if (!S.privacy) {
        document.querySelectorAll('.privacy-value').forEach(node => {
            if (node.namespaceURI === 'http://www.w3.org/2000/svg') node.classList.remove('privacy-value');
            else node.replaceWith(document.createTextNode(node.textContent))
        });
        document.querySelectorAll('[data-privacy-title]').forEach(node => {
            node.title = node.dataset.privacyTitle;
            delete node.dataset.privacyTitle
        });
        return
    }
    roots.forEach(root => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.parentElement.closest('.privacy-value,script,style,option') && currencyPattern.test(node.data)) nodes.push(node);
            currencyPattern.lastIndex = 0
        }
        nodes.forEach(node => {
            if (node.parentElement.namespaceURI === 'http://www.w3.org/2000/svg') {
                node.parentElement.classList.add('privacy-value');
                return
            }
            const fragment = document.createDocumentFragment();
            let start = 0;
            node.data.replace(currencyPattern, (match, offset) => {
                fragment.append(node.data.slice(start, offset));
                const span = document.createElement('span');
                span.className = 'privacy-value';
                span.textContent = match;
                fragment.append(span);
                start = offset + match.length;
                return match
            });
            fragment.append(node.data.slice(start));
            node.replaceWith(fragment);
            currencyPattern.lastIndex = 0
        })
    });
    document.querySelectorAll('[title]').forEach(node => {
        if (!currencyPattern.test(node.title)) {
            currencyPattern.lastIndex = 0;
            return
        }
        node.dataset.privacyTitle = node.title;
        node.title = node.title.replace(currencyPattern, '••••');
        currencyPattern.lastIndex = 0
    })
}

function setPrivacy(enabled) {
    S.privacy = enabled;
    document.body.classList.toggle('privacy-mode', enabled);
    const button = document.querySelector('#privacyToggle');
    button.classList.toggle('active', enabled);
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? 'Afficher les montants' : 'Masquer les montants');
    button.title = enabled ? 'Afficher les montants en euros' : 'Masquer les montants en euros';
    try { localStorage.setItem('portfolioPrivacy', enabled ? '1' : '0') } catch (_) { /* Stockage local indisponible. */ }
    maskPrivateValues()
}

function csv(t) {
    t = String(t).replace(/^\uFEFF/, '');
    let out = [],
        r = [],
        v = '',
        q = false;
    for (let i = 0; i < t.length; i++) {
        let c = t[i];
        if (c === '"') {
            if (q && t[i + 1] === '"') {
                v += '"';
                i++
            } else q = !q
        } else if (c === ',' && !q) {
            r.push(v);
            v = ''
        } else if (/\r|\n/.test(c) && !q) {
            if (c === '\r' && t[i + 1] === '\n') i++;
            r.push(v);
            if (r.some(Boolean)) out.push(r);
            r = [];
            v = ''
        } else v += c
    }
    if (v || r.length) {
        r.push(v);
        out.push(r)
    }
    let h = out.shift() || [];
    return out.map(r => Object.fromEntries(h.map((x, i) => [x, r[i] || ''])))
}

const fingerprintFields = [
    'Action', 'Time (UTC)', 'ISIN', 'Ticker', 'Name', 'Notes', 'Merchant',
    'Merchant name', 'Merchant Name', 'Description', 'Reference', 'No. of shares',
    'Price / share', 'Currency (Price / share)', 'Exchange rate', 'Result',
    'Currency (Result)', 'Total', 'Currency (Total)', 'Withholding tax',
    'Currency (Withholding tax)', 'Stamp duty reserve tax',
    'Currency (Stamp duty reserve tax)', 'Currency conversion fee',
    'Currency (Currency conversion fee)', 'French transaction tax',
    'Currency (French transaction tax)'
];

function transactionKey(row) {
    const id = String(row.ID || '').trim();
    if (id) return `id:${id}`;
    return `row:${JSON.stringify(fingerprintFields.map(field => String(row[field] || '').trim()))}`
}

function occurrenceAwareKeys(rows) {
    const occurrences = new Map();
    return rows.map(row => {
        const base = transactionKey(row);
        if (base.startsWith('id:')) return base;
        const occurrence = (occurrences.get(base) || 0) + 1;
        occurrences.set(base, occurrence);
        return `${base}#occurrence:${occurrence}`
    })
}

function readCsvFile(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error(`Lecture impossible : ${file.name}`));
        reader.readAsText(file)
    })
}

function clientLog(level, event, details = {}) {
    if (location.protocol === 'file:') return;
    const payload = {
        level,
        event,
        route: location.hash || '#summary',
        protocol: location.protocol,
        ...details
    };
    fetch('/api/debug/client-log', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', 'X-Portfolio-Request': '1' },
        body: JSON.stringify(payload)
    }).catch(() => {})
}

const loggedDashboardIssues = new Set();

function dashboardLog(level, event, message, source = '', error = null) {
    const key = `${event}|${source}|${message}`;
    if (loggedDashboardIssues.has(key)) return;
    loggedDashboardIssues.add(key);
    clientLog(level, event, {
        message,
        source,
        stack: error?.stack || ''
    })
}

function runPanelRender(panel, callback) {
    try {
        callback();
        document.querySelector(`#${panel} > .dashboard-render-error`)?.remove()
    } catch (error) {
        dashboardLog('error', 'panel_render_error', error?.message || String(error), panel, error);
        const view = document.querySelector(`#${panel}`);
        if (view && !view.querySelector(':scope > .dashboard-render-error')) {
            const notice = document.createElement('aside');
            notice.className = 'dashboard-render-error';
            notice.textContent = `Affichage partiellement indisponible (${panel}). Le diagnostic a été enregistré dans logs/dashboard.log.`;
            view.prepend(notice)
        }
    }
}

function validateDashboardRender() {
    const host = document.querySelector('#viewHost');
    if (!host) return;
    const invalidText = host.textContent.match(/\b(?:NaN|undefined|null)\b/i);
    if (invalidText) dashboardLog('error', 'dashboard_invalid_text', `Valeur invalide affichée : ${invalidText[0]}`, document.querySelector('.view.active')?.id || 'unknown');
    const ids = new Set();
    host.querySelectorAll('[id]').forEach(node => {
        if (ids.has(node.id)) dashboardLog('error', 'dashboard_duplicate_id', `Identifiant HTML dupliqué : ${node.id}`, document.querySelector('.view.active')?.id || 'unknown');
        ids.add(node.id)
    });
    if (S.a) host.querySelectorAll('svg').forEach(svg => {
        if (!svg.childNodes.length && svg.closest('.view')?.classList.contains('active')) dashboardLog('warning', 'chart_empty_render', `Graphique vide : ${svg.id || 'sans identifiant'}`, svg.closest('.view')?.id || 'unknown')
    })
}

window.addEventListener('error', event => clientLog('error', 'dashboard_javascript_error', {
    message: event.message || 'Erreur JavaScript',
    source: event.filename || '',
    line: event.lineno || 0,
    column: event.colno || 0,
    stack: event.error?.stack || ''
}));

window.addEventListener('unhandledrejection', event => clientLog('error', 'dashboard_unhandled_rejection', {
    message: event.reason?.message || String(event.reason || 'Promesse rejetée'),
    stack: event.reason?.stack || ''
}));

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
        if (historicalViews.has(currentView) && typeof activateTool === 'function') activateTool('summary')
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

function renderApiConnection() {
    const status = document.querySelector('#apiStatus');
    if (!status) return;
    const connected = Boolean(S.live?.connected || S.apiSession),
        environment = S.live?.environment || document.querySelector('#apiEnvironment')?.value || 'live';
    status.textContent = connected ? `Connecté · ${environment === 'demo' ? 'démo' : 'réel'}` : S.connectorAvailable ? 'Connecteur prêt' : 'Mode CSV autonome';
    status.className = `api-status ${connected ? 'online' : S.connectorAvailable ? 'ready' : 'offline'}`;
    document.querySelector('#apiConnect').hidden = connected;
    document.querySelector('#apiRefresh').hidden = !connected;
    document.querySelector('#apiDisconnect').hidden = !connected;
    document.querySelector('#apiKey').disabled = connected;
    document.querySelector('#apiSecret').disabled = connected;
    document.querySelector('#apiEnvironment').disabled = connected;
    document.querySelector('#apiHistorySync').disabled = !connected || S.connectorVersion < 2;
    setHistoryDateDefaults()
}

function renderLivePortfolio() {
    const panel = document.querySelector('#livePortfolio');
    if (!panel) return;
    if (S.activeSource !== 'api' || !S.live?.connected) {
        panel.hidden = true;
        return
    }
    panel.hidden = false;
    const account = S.live.account || {},
        investments = account.investments || {},
        cash = account.cash || {},
        currency = account.currency || 'EUR',
        positions = Array.isArray(S.live.positions) ? S.live.positions : [],
        totalCost = n(investments.totalCost),
        unrealized = n(investments.unrealizedProfitLoss);
    document.querySelector('#liveSyncDate').textContent = `Actualisé le ${new Date(S.live.syncedAt).toLocaleString('fr-FR')}`;
    document.querySelector('#liveTotalValue').textContent = apiCurrency(accountTotalValue(), currency);
    document.querySelector('#liveCurrentValue').textContent = apiCurrency(investments.currentValue, currency);
    document.querySelector('#livePositionCount').textContent = `${positions.length} position(s) ouverte(s)`;
    document.querySelector('#liveTotalCost').textContent = apiCurrency(totalCost, currency);
    val('#liveUnrealized', unrealized);
    document.querySelector('#liveUnrealized').textContent = apiCurrency(unrealized, currency);
    const latentPct = totalCost ? unrealized / totalCost : 0;
    document.querySelector('#liveUnrealizedPct').textContent = P.format(latentPct);
    document.querySelector('#liveUnrealizedPct').className = latentPct >= 0 ? 'positive' : 'negative';
    document.querySelector('#liveCash').textContent = apiCurrency(cash.availableToTrade, currency);
    document.querySelector('#liveCurrency').textContent = `Devise principale : ${currency}`;
    document.querySelector('#livePositionRows').innerHTML = [...positions].sort((a, b) => n(b.walletImpact?.currentValue) - n(a.walletImpact?.currentValue)).map(position => {
        const instrument = position.instrument || {},
            wallet = position.walletImpact || {},
            instrumentCurrency = instrument.currency || currency,
            cost = n(wallet.totalCost),
            pnl = n(wallet.unrealizedProfitLoss),
            pct = cost ? pnl / cost : 0,
            historical = S.a?.lines?.find(line => String(line.ticker).toUpperCase() === String(instrument.ticker || '').toUpperCase()),
            documented = historical?.reliable ? historical : null,
            combined = documented ? pnl + documented.realized + documented.income : null;
        return `<tr><td><b>${e(instrument.ticker || '—')}</b><br><small>${e(instrument.name || instrument.isin || '')}</small></td><td>${n(position.quantity).toLocaleString('fr-FR',{maximumFractionDigits:8})}</td><td>${apiCurrency(position.averagePricePaid,instrumentCurrency)}</td><td>${apiCurrency(position.currentPrice,instrumentCurrency)}</td><td>${apiCurrency(cost,currency)}</td><td>${apiCurrency(wallet.currentValue,currency)}</td><td class="${pnl>=0?'positive':'negative'}">${apiCurrency(pnl,currency)}</td><td class="${pct>=0?'positive':'negative'}">${P.format(pct)}</td><td class="${documented ? documented.realized >= 0 ? 'positive' : 'negative' : ''}">${documented ? apiCurrency(documented.realized,currency) : '—'}</td><td class="${documented ? documented.income >= 0 ? 'positive' : 'negative' : ''}">${documented ? apiCurrency(documented.income,currency) : '—'}</td><td class="${combined === null ? '' : combined >= 0 ? 'positive' : 'negative'}">${combined === null ? '—' : apiCurrency(combined,currency)}</td></tr>`
    }).join('') || '<tr><td colspan="11" class="empty">Aucune position ouverte renvoyée par l’API.</td></tr>';
    maskPrivateValues()
}

function apiDate(value, withTime = false) {
    if (!value) return '—';
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return '—';
    return parsed.toLocaleString('fr-FR', withTime ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' })
}

function renderApiQuota(usage) {
    const rows = document.querySelector('#apiQuotaRows'), summary = document.querySelector('#apiQuotaSummary');
    if (!rows || !summary) return;
    const quotas = Array.isArray(usage) ? usage : [], known = quotas.filter(item => finiteApiNumber(item.remaining) !== null);
    summary.textContent = known.length ? `${Math.min(...known.map(item => Number(item.remaining)))} min. restant` : 'Non communiqué';
    rows.innerHTML = quotas.length ? quotas.map(item => {
        const reset = finiteApiNumber(item.reset), resetDate = reset === null ? '—' : apiDate(reset > 10_000_000_000 ? reset : reset * 1000, true);
        return `<tr><td><code>${e(item.endpoint || '—')}</code></td><td>${finiteApiNumber(item.used) ?? '—'}</td><td>${finiteApiNumber(item.remaining) ?? '—'}</td><td>${finiteApiNumber(item.limit) ?? '—'}</td><td>${resetDate}</td></tr>`
    }).join('') : '<tr><td colspan="5" class="empty">Trading 212 n’a fourni aucun compteur exploitable.</td></tr>'
}

function metadataByTicker() {
    return new Map((S.live?.metadata?.instruments || []).filter(item => item?.ticker).map(item => [String(item.ticker), item]))
}

function exchangesBySchedule() {
    const lookup = new Map();
    (S.live?.metadata?.exchanges || []).forEach(exchange => {
        (exchange?.workingSchedules || []).forEach(schedule => {
            if (schedule?.id !== null && schedule?.id !== undefined) lookup.set(String(schedule.id), exchange.name || '—')
        })
    });
    return lookup
}

function renderApiMetadata(positions, currency) {
    const target = document.querySelector('#apiMetadataBreakdown'), badge = document.querySelector('#apiMetadataCount');
    if (!target || !badge) return;
    const metadata = metadataByTicker(), exchanges = exchangesBySchedule(), totals = new Map(), currencies = new Map(), markets = new Map();
    positions.forEach(position => {
        const ticker = String(position.instrument?.ticker || ''), meta = metadata.get(ticker) || position.instrument || {}, value = finiteApiNumber(position.walletImpact?.currentValue) || 0;
        const type = String(meta.type || 'Type inconnu'), instrumentCurrency = String(meta.currencyCode || meta.currency || 'Devise inconnue');
        totals.set(type, (totals.get(type) || 0) + value);
        currencies.set(instrumentCurrency, (currencies.get(instrumentCurrency) || 0) + value);
        const market = exchanges.get(String(meta.workingScheduleId)) || 'Marché inconnu';
        markets.set(market, (markets.get(market) || 0) + value)
    });
    badge.textContent = `${metadata.size}/${positions.length} enrichie(s)`;
    const group = (title, values) => `<div class="quality-check"><b>${e(title)}</b><span>${[...values.entries()].sort((a, b) => b[1] - a[1]).map(([key, value]) => `${e(key)} : ${apiCurrency(value, currency)}`).join(' · ') || 'Indisponible'}</span></div>`;
    target.innerHTML = group('Par type', totals) + group('Par devise de cotation', currencies) + group('Par place de cotation', markets)
}

function renderApiReconciliation(account, currency) {
    const target = document.querySelector('#apiReconciliationRows'), status = document.querySelector('#apiReconciliationStatus'), notice = document.querySelector('#apiReconciliationNotice');
    if (!target || !status || !notice) return;
    const positions = Array.isArray(S.live?.positions) ? S.live.positions : [], investmentValue = finiteApiNumber(account.investments?.currentValue), accountLatent = finiteApiNumber(account.investments?.unrealizedProfitLoss),
        positionValues = positions.map(position => finiteApiNumber(position.walletImpact?.currentValue)), positionLatents = positions.map(position => finiteApiNumber(position.walletImpact?.unrealizedProfitLoss)),
        positionsComplete = positionValues.every(value => value !== null) && positionLatents.every(value => value !== null),
        positionValue = positionsComplete ? positionValues.reduce((sum, value) => sum + value, 0) : null,
        positionLatent = positionsComplete ? positionLatents.reduce((sum, value) => sum + value, 0) : null,
        valueDifference = positionValue !== null && investmentValue !== null ? investmentValue - positionValue : null,
        latentDifference = positionLatent !== null && accountLatent !== null ? accountLatent - positionLatent : null,
        snapshotTolerance = Math.max(1, Math.abs(investmentValue || 0) * .001), snapshotCoherent = valueDifference !== null && latentDifference !== null && Math.abs(valueDifference) <= snapshotTolerance && Math.abs(latentDifference) <= snapshotTolerance,
        apiRealized = finiteApiNumber(account.investments?.realizedProfitLoss), localRealized = S.a && !S.a.unknownRealized ? finiteApiNumber(S.a.realized) : null,
        comparable = apiRealized !== null && localRealized !== null && S.historyConfirmed && currency === S.baseCurrency,
        difference = comparable ? apiRealized - localRealized : null,
        tolerance = Math.max(1, Math.abs(apiRealized || 0) * .001), coherent = difference !== null && Math.abs(difference) <= tolerance,
        historyLabel = S.activeSource === 'api' ? 'Réalisé calculé depuis l’historique API' : 'Réalisé calculé depuis les CSV';
    target.innerHTML = [
        ['Réalisé déclaré par l’API', apiCurrencyOrDash(apiRealized, currency)],
        [historyLabel, apiCurrencyOrDash(localRealized, S.baseCurrency)],
        ['Écart comparable', difference === null ? 'Non calculable' : apiCurrency(difference, currency)],
        ['Couverture locale', S.historyConfirmed ? 'Confirmée depuis l’ouverture' : 'Partielle ou non confirmée'],
        ['Valeur des positions / investissements API', `${apiCurrencyOrDash(positionValue, currency)} / ${apiCurrencyOrDash(investmentValue, currency)}`],
        ['Écart de valorisation interne', valueDifference === null ? 'Non calculable' : apiCurrency(valueDifference, currency)],
        ['Écart de latent interne', latentDifference === null ? 'Non calculable' : apiCurrency(latentDifference, currency)]
    ].map(([label, value]) => `<div class="quality-check"><b>${e(label)}</b><span>${e(value)}</span></div>`).join('');
    status.textContent = !snapshotCoherent ? 'Instantané à contrôler' : !comparable ? 'Instantané cohérent · historique non comparable' : coherent ? 'Rapprochement cohérent' : 'Réalisé à contrôler';
    status.className = `quality-status ${!snapshotCoherent || comparable && !coherent ? 'warn' : comparable ? 'ok' : 'info'}`;
    notice.textContent = !snapshotCoherent ? 'La somme des positions ne correspond pas exactement aux totaux du compte. Vérifiez les champs absents et la fraîcheur de la réponse.' : currency !== S.baseCurrency ? `Instantané cohérent. Comparaison du réalisé bloquée : compte en ${currency}, historique local en ${S.baseCurrency}.` : !S.historyConfirmed ? 'Instantané cohérent. Comparaison du réalisé bloquée tant que l’historique depuis l’ouverture n’est pas confirmé.' : difference === null ? 'Instantané cohérent, mais au moins une valeur historique nécessaire est absente.' : coherent ? 'Instantané et réalisé sont dans une tolérance de 0,1 %, avec un minimum de 1 unité monétaire.' : 'L’instantané est cohérent, mais l’écart de réalisé reste affiché tel quel. Contrôlez la couverture, les conversions, les frais et la définition du réalisé API.'
}

function renderApiReport() {
    const status = document.querySelector('#apiReportStatus');
    if (!status) return;
    const connected = Boolean(S.live?.connected), button = document.querySelector('#apiActivityLoad');
    const compatible = S.connectorVersion >= 5;
    status.textContent = connected ? compatible ? 'Connecté · lecture seule' : 'Connecteur à redémarrer' : 'Non connecté';
    status.className = `api-status ${connected && compatible ? 'online' : 'offline'}`;
    button.disabled = !connected || !compatible;
    if (!connected) {
        ['#apiReportTotal','#apiCashAvailable','#apiCashReserved','#apiCashPies','#apiRealized','#apiUnrealized'].forEach(selector => document.querySelector(selector).textContent = '—');
        document.querySelector('#apiReportFreshness').textContent = 'Connectez l’API depuis Données & imports.';
        document.querySelector('#apiPendingCount').textContent = '0';
        document.querySelector('#apiPositionCoverage').textContent = '—';
        document.querySelector('#apiEnrichedPositionRows').innerHTML = '<tr><td colspan="12" class="empty">Connexion API requise.</td></tr>';
        document.querySelector('#apiPendingRows').innerHTML = '<tr><td colspan="10" class="empty">Connexion API requise.</td></tr>';
        return
    }
    if (!compatible) document.querySelector('#apiReportNotice').textContent = 'Cette page nécessite le connecteur version 5. Relancez ./start-connected.sh --restart.';
    const account = S.live.account || {}, investments = account.investments || {}, cash = account.cash || {}, currency = account.currency || 'EUR',
        positions = Array.isArray(S.live.positions) ? S.live.positions : [], pending = Array.isArray(S.live.pendingOrders) ? S.live.pendingOrders : [],
        metadata = metadataByTicker(), exchanges = exchangesBySchedule(), invested = finiteApiNumber(investments.currentValue) || 0,
        grossLatent = positions.reduce((sum, position) => sum + Math.abs(finiteApiNumber(position.walletImpact?.unrealizedProfitLoss) || 0), 0);
    document.querySelector('#apiReportFreshness').textContent = `Instantané du ${apiDate(S.live.syncedAt, true)} · ${S.live.environment === 'demo' ? 'compte démo' : 'compte réel'}`;
    document.querySelector('#apiReportTotal').textContent = apiCurrencyOrDash(account.totalValue, currency);
    document.querySelector('#apiCashAvailable').textContent = apiCurrencyOrDash(cash.availableToTrade, currency);
    document.querySelector('#apiCashReserved').textContent = apiCurrencyOrDash(cash.reservedForOrders, currency);
    document.querySelector('#apiCashPies').textContent = apiCurrencyOrDash(cash.inPies, currency);
    document.querySelector('#apiRealized').textContent = apiCurrencyOrDash(investments.realizedProfitLoss, currency);
    document.querySelector('#apiUnrealized').textContent = apiCurrencyOrDash(investments.unrealizedProfitLoss, currency);
    const warnings = Array.isArray(S.live.warnings) ? S.live.warnings : [];
    if (compatible) document.querySelector('#apiReportNotice').textContent = warnings.length ? `Données principales disponibles, mais ${warnings.length} enrichissement(s) indisponible(s) : ${warnings.join(' · ')}` : `Toutes les sources demandées ont répondu. Les événements récents restent séparés des agrégats de la source active (${sourceTitle()}) tant qu’ils ne sont pas rapprochés.`;
    renderApiQuota(S.live.apiUsage);
    renderApiMetadata(positions, currency);
    renderApiReconciliation(account, currency);
    document.querySelector('#apiPositionCoverage').textContent = `${positions.length} position(s)`;
    document.querySelector('#apiEnrichedPositionRows').innerHTML = [...positions].sort((a, b) => (finiteApiNumber(b.walletImpact?.currentValue) || 0) - (finiteApiNumber(a.walletImpact?.currentValue) || 0)).map(position => {
        const instrument = position.instrument || {}, meta = metadata.get(String(instrument.ticker || '')) || {}, wallet = position.walletImpact || {}, value = finiteApiNumber(wallet.currentValue), pnl = finiteApiNumber(wallet.unrealizedProfitLoss),
            opened = position.createdAt ? new Date(position.createdAt) : null, age = opened && !Number.isNaN(opened.getTime()) ? Math.max(0, Math.floor((Date.now() - opened.getTime()) / 86_400_000)) : null,
            weight = value !== null && invested ? value / invested : null, contribution = pnl !== null && grossLatent ? pnl / grossLatent : null;
        const market = exchanges.get(String(meta.workingScheduleId)) || '—', extended = meta.extendedHours === true ? ' · étendus' : '';
        return `<tr><td><b>${e(instrument.ticker || '—')}</b><br><small>${e(meta.name || instrument.name || instrument.isin || '')}</small></td><td>${e(meta.type || '—')}</td><td>${e(market + extended)}</td><td>${apiDate(position.createdAt)}</td><td>${age === null ? '—' : `${age} j`}</td><td>${weight === null ? '—' : P.format(weight)}</td><td>${finiteApiNumber(position.quantity)?.toLocaleString('fr-FR',{maximumFractionDigits:8}) ?? '—'}</td><td>${finiteApiNumber(position.quantityAvailableForTrading)?.toLocaleString('fr-FR',{maximumFractionDigits:8}) ?? '—'}</td><td>${finiteApiNumber(position.quantityInPies)?.toLocaleString('fr-FR',{maximumFractionDigits:8}) ?? '—'}</td><td>${apiCurrencyOrDash(value,currency)}</td><td class="${pnl === null ? '' : pnl >= 0 ? 'positive' : 'negative'}">${apiCurrencyOrDash(pnl,currency)}</td><td class="${contribution === null ? '' : contribution >= 0 ? 'positive' : 'negative'}">${contribution === null ? '—' : P.format(contribution)}</td></tr>`
    }).join('') || '<tr><td colspan="12" class="empty">Aucune position ouverte.</td></tr>';
    document.querySelector('#apiPendingCount').textContent = String(pending.length);
    document.querySelector('#apiPendingRows').innerHTML = pending.map(order => `<tr><td><b>${e(order.instrument?.ticker || order.ticker || '—')}</b></td><td>${e(order.side || '—')}</td><td>${e(order.type || '—')}</td><td>${apiDate(order.createdAt,true)}</td><td>${finiteApiNumber(order.quantity)?.toLocaleString('fr-FR',{maximumFractionDigits:8}) ?? '—'}</td><td>${finiteApiNumber(order.filledQuantity)?.toLocaleString('fr-FR',{maximumFractionDigits:8}) ?? '—'}</td><td>${apiCurrencyOrDash(order.limitPrice,order.currency || currency)}</td><td>${apiCurrencyOrDash(order.stopPrice,order.currency || currency)}</td><td>${e(order.timeInForce || '—')}</td><td>${order.extendedHours === true ? 'Oui' : order.extendedHours === false ? 'Non' : '—'}</td></tr>`).join('') || '<tr><td colspan="10" class="empty">Aucun ordre en attente.</td></tr>';
    if (S.apiActivity) renderApiActivity();
    maskPrivateValues()
}

function eventValue(item) {
    const value = ['amount', 'value', 'total', 'paidAmount', 'filledValue'].map(key => finiteApiNumber(item?.[key])).find(value => value !== null), currency = item?.currency || item?.instrument?.currency;
    return value === undefined ? '—' : currency ? apiCurrency(value, currency) : value.toLocaleString('fr-FR')
}

function renderApiEventList(category, targetId, badgeId) {
    const payload = S.apiActivity?.[category] || {}, items = Array.isArray(payload.items) ? payload.items : [], target = document.querySelector(targetId), badge = document.querySelector(badgeId);
    badge.textContent = `${items.length}${payload.hasMore ? '+' : ''}`;
    target.innerHTML = items.map(item => {
        const ticker = item.instrument?.ticker || item.ticker || item.reference || item.type || 'Événement', label = item.side || item.action || item.type || item.status || '', date = item.paidOn || item.createdAt || item.time || item.date;
        return `<div class="api-event"><b>${e(ticker)}</b><strong>${e(eventValue(item))}</strong><small>${e(label)}</small><small>${apiDate(date,true)}</small><em>${payload.hasMore ? 'Page récente — historique supplémentaire disponible' : 'Page récente complète pour cette réponse'}</em></div>`
    }).join('') || '<div class="empty">Aucun élément renvoyé.</div>'
}

function renderApiActivity() {
    if (!S.apiActivity) return;
    renderApiEventList('orders', '#apiHistoryOrders', '#apiHistoryOrderCount');
    renderApiEventList('dividends', '#apiHistoryDividends', '#apiHistoryDividendCount');
    renderApiEventList('transactions', '#apiHistoryTransactions', '#apiHistoryTransactionCount');
    renderApiQuota(S.apiActivity.apiUsage || S.live?.apiUsage);
    const warnings = Array.isArray(S.apiActivity.warnings) ? S.apiActivity.warnings : [];
    if (warnings.length) document.querySelector('#apiReportNotice').textContent = `Activité partiellement disponible : ${warnings.join(' · ')}`;
    document.querySelector('#apiActivityLoad').textContent = S.apiActivity.cached ? 'Activité récente en cache' : 'Actualiser l’activité récente'
}

async function loadApiActivity() {
    const button = document.querySelector('#apiActivityLoad');
    button.disabled = true;
    button.textContent = 'Chargement de 3 sources…';
    try {
        S.apiActivity = await connectorRequest('activity');
        renderApiActivity();
        setApiMessage('Activité API récente chargée en trois requêtes maximum.')
    } catch (error) {
        document.querySelector('#apiReportNotice').textContent = `Activité récente indisponible : ${error.message}`
    } finally {
        button.disabled = !S.live?.connected || S.connectorVersion < 5;
        if (!S.apiActivity) button.textContent = 'Réessayer le chargement'
    }
}

function applyApiSnapshot(snapshot) {
    S.apiSession = true;
    S.live = snapshot;
    activateDataSource('api');
    runPanelRender('data', renderApiConnection);
    runPanelRender('summary', () => {
        renderLivePortfolio();
        renderCoverage();
        renderAccountReconciliation();
        renderSummaryMetrics();
        refreshCapitalView();
    });
    runPanelRender('api-report', renderApiReport);
    runPanelRender('profile', renderProfile);
    runPanelRender('rebalance', rebalanceView);
    setApiMessage(`Synchronisation réussie : ${snapshot.positions?.length || 0} position(s) ouverte(s).`);
    clientLog('info', 'snapshot_applied', { message: `${snapshot.positions?.length || 0} position(s)` });
    requestAnimationFrame(validateDashboardRender)
}

function mergeApiHistory(rows) {
    rows = validateTrading212Rows(rows);
    const merged = [...S.datasets.api],
        known = new Set(occurrenceAwareKeys(merged)),
        keys = occurrenceAwareKeys(rows);
    let added = 0,
        duplicates = 0;
    rows.forEach((row, index) => {
        if (known.has(keys[index])) duplicates++;
        else {
            known.add(keys[index]);
            merged.push(row);
            added++
        }
    });
    merged.sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)']));
    const dates = rows.map(row => row['Time (UTC)']).filter(Boolean).sort();
    S.imports.push({
        name: 'API Trading 212 · historique',
        source: 'api',
        total: rows.length,
        added,
        duplicates,
        start: dates[0] || '',
        end: dates.at(-1) || '',
        status: 'Synchronisé'
    });
    S.datasets.api = merged;
    S.duplicateCounts.api += duplicates;
    activateDataSource('api', false);
    if (merged.length) rebuildDataset(merged, 'API Trading 212');
    else renderDataManager();
    return { added, duplicates }
}

async function pollHistorySync() {
    clearTimeout(S.historyTimer);
    const button = document.querySelector('#apiHistorySync'),
        progress = document.querySelector('#apiHistoryProgress');
    try {
        const status = await connectorRequest('history/status');
        progress.hidden = status.status === 'idle';
        progress.value = status.progress || 0;
        setHistoryMessage(status.message || 'Synchronisation historique en cours…', status.status === 'error');
        if (status.status === 'running') {
            button.disabled = true;
            S.historyTimer = setTimeout(pollHistorySync, 5000);
            return
        }
        if (status.status === 'complete') {
            const result = await connectorRequest('history/result'),
                merged = mergeApiHistory(Array.isArray(result.rows) ? result.rows : []);
            progress.value = 100;
            const coverage = coverageDiagnostics(), needsConfirmation = coverage.startsWithDeposit && !coverage.historyGaps && !S.historyConfirmed;
            if (needsConfirmation) {
                const settings = document.querySelector('.coverage-settings');
                if (settings) settings.open = true
            }
            setHistoryMessage(`${result.rowCount || 0} opération(s) reçue(s) · ${merged.added} ajoutée(s) · ${merged.duplicates} doublon(s) ignoré(s).${needsConfirmation ? ' Confirmez ensuite que le premier dépôt correspond bien à l’ouverture du compte.' : ''}`)
        }
        button.disabled = !S.apiSession
    } catch (error) {
        button.disabled = !S.apiSession;
        clientLog('error', 'dashboard_history_sync_render_failed', {
            message: error.message,
            stack: error.stack || ''
        });
        setHistoryMessage(error.message, true)
    }
}

async function syncTrading212History() {
    const from = document.querySelector('#apiHistoryFrom').value,
        to = document.querySelector('#apiHistoryTo').value,
        button = document.querySelector('#apiHistorySync'),
        progress = document.querySelector('#apiHistoryProgress');
    if (!from || !to || from > to) {
        setHistoryMessage('Choisissez une période historique valide.', true);
        return
    }
    button.disabled = true;
    progress.hidden = false;
    progress.value = 0;
    setHistoryMessage('Démarrage de la synchronisation historique…');
    clientLog('info', 'history_sync_requested', { message: `Période ${from} à ${to}` });
    try {
        await connectorRequest('history/sync', { method: 'POST', body: JSON.stringify({ from, to }) });
        pollHistorySync()
    } catch (error) {
        button.disabled = false;
        setHistoryMessage(error.message, true)
    }
}

async function checkConnector() {
    if (location.protocol === 'file:') {
        S.connectorAvailable = false;
        renderApiConnection();
        setApiMessage('Pour utiliser l’API, lancez : python3 scripts/trading212_connector.py');
        return
    }
    try {
        const status = await connectorRequest('status');
        S.connectorAvailable = Boolean(status.available);
        S.connectorVersion = Number(status.version || 1);
        S.apiSession = Boolean(status.connected);
        renderApiConnection();
        if (status.connected) {
            try {
                applyApiSnapshot(await connectorRequest('snapshot'))
            } catch (error) {
                dashboardLog('error', 'dashboard_api_snapshot_failed', error.message, 'connector.snapshot', error);
                setApiMessage(`Connecteur actif, mais actualisation momentanément impossible : ${error.message}`, true)
            }
            if (S.connectorVersion >= 2) pollHistorySync();
            else setHistoryMessage('Le connecteur actif est une ancienne version. Déconnectez-le puis relancez Portfolio Studio.', true)
        }
        else setApiMessage('Connecteur local prêt. Saisissez une nouvelle clé API en lecture seule.')
    } catch (_) {
        S.connectorAvailable = false;
        renderApiConnection();
        setApiMessage('Ce serveur ne fournit pas le connecteur sécurisé. Lancez scripts/trading212_connector.py.', true)
    }
}

async function connectTrading212() {
    if (!S.connectorAvailable) {
        setApiMessage('Connecteur indisponible. Lancez python3 scripts/trading212_connector.py puis ouvrez l’adresse indiquée.', true);
        return
    }
    const apiKey = document.querySelector('#apiKey').value.trim(),
        secretInput = document.querySelector('#apiSecret'),
        secret = secretInput.value.trim(),
        environment = document.querySelector('#apiEnvironment').value,
        button = document.querySelector('#apiConnect');
    if (!apiKey || !secret) {
        setApiMessage('Saisissez la clé API et le secret.', true);
        return
    }
    button.disabled = true;
    setApiMessage('Connexion et récupération des positions…');
    try {
        applyApiSnapshot(await connectorRequest('connect', { method: 'POST', body: JSON.stringify({ apiKey, secret, environment }) }));
        document.querySelector('#apiKey').value = '';
        pollHistorySync()
    } catch (error) {
        dashboardLog('error', 'dashboard_api_connection_failed', error.message, 'connector.connect', error);
        setApiMessage(error.message, true)
    } finally {
        secretInput.value = '';
        button.disabled = false
    }
}

async function refreshTrading212() {
    setApiMessage('Actualisation en cours…');
    try { applyApiSnapshot(await connectorRequest('snapshot')) }
    catch (error) {
        dashboardLog('error', 'dashboard_api_refresh_failed', error.message, 'connector.snapshot', error);
        setApiMessage(error.message, true)
    }
}

async function disconnectTrading212() {
    clearTimeout(S.historyTimer);
    try { await connectorRequest('session', { method: 'DELETE' }) } catch (_) { /* Session locale déjà arrêtée. */ }
    S.apiSession = false;
    S.live = null;
    S.apiActivity = null;
    renderApiConnection();
    renderLivePortfolio();
    renderCoverage();
    renderAccountReconciliation();
    renderApiReport();
    refreshCapitalView();
    rebalanceView();
    setApiMessage('Session API déconnectée et identifiants effacés de la mémoire.');
    setHistoryMessage('Synchronisation historique arrêtée.')
}

function validateTrading212Rows(rows) {
    if (!rows.length || !('Action' in rows[0]) || !('Time (UTC)' in rows[0])) {
        throw new Error('Format Trading 212 non reconnu')
    }
    const invalidDates = rows.filter(row => {
        const value = String(row['Time (UTC)'] || '').trim();
        return !/^\d{4}-\d{2}-\d{2}/.test(value) || Number.isNaN(Date.parse(value))
    }).length;
    if (invalidDates) throw new Error(`${invalidDates} date(s) invalide(s) : import ignoré`);
    return rows
}

async function importCsvFiles(fileList) {
    const files = [...fileList].filter(file => file.name.toLowerCase().endsWith('.csv'));
    if (!files.length) return;
    if (S.demoLoaded) {
        S.datasets.csv = [];
        S.imports = S.imports.filter(item => item.source !== 'demo');
        S.duplicateCounts.csv = 0;
        S.demoLoaded = false
    }
    const merged = [...S.datasets.csv];
    const known = new Set(occurrenceAwareKeys(merged));
    for (const file of files) {
        try {
            const rows = validateTrading212Rows(csv(await readCsvFile(file)));
            let added = 0,
                duplicates = 0;
            const keys = occurrenceAwareKeys(rows);
            for (let index = 0; index < rows.length; index++) {
                const row = rows[index];
                const key = keys[index];
                if (known.has(key)) duplicates++;
                else {
                    known.add(key);
                    merged.push(row);
                    added++
                }
            }
            const dates = rows.map(row => row['Time (UTC)']).filter(Boolean).sort();
            S.imports.push({
                name: file.name,
                source: 'csv',
                total: rows.length,
                added,
                duplicates,
                start: dates[0] || '',
                end: dates.at(-1) || '',
                status: 'Importé'
            });
            S.duplicateCounts.csv += duplicates
        } catch (error) {
            dashboardLog('error', 'calculation_csv_import_failed', error.message, file.name, error);
            S.imports.push({
                name: file.name,
                source: 'csv',
                total: 0,
                added: 0,
                duplicates: 0,
                start: '',
                end: '',
                status: error.message
            })
        }
    }
    merged.sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)']));
    S.datasets.csv = merged;
    activateDataSource('csv', false);
    if (merged.length) rebuildDataset(merged, `${S.imports.filter(item => item.source === 'csv').length} fichier(s) CSV fusionné(s)`);
    else renderDataManager()
}

function renderDataManager() {
    if (!document.querySelector('#importFileCount')) return;
    const dates = S.data.map(row => row['Time (UTC)']).filter(Boolean).sort(),
        activeImports = S.imports.filter(item => S.activeSource === 'api' ? item.source === 'api' : item.source === 'csv' || item.source === 'demo');
    document.querySelector('#importFileCount').textContent = activeImports.length.toLocaleString('fr-FR');
    document.querySelector('#uniqueRowCount').textContent = S.data.length.toLocaleString('fr-FR');
    document.querySelector('#duplicateRowCount').textContent = S.duplicateCount.toLocaleString('fr-FR');
    document.querySelector('#coveragePeriod').textContent = dates.length ? `${dates[0].slice(0,4)} → ${dates.at(-1).slice(0,4)}` : '—';
    document.querySelector('#coverageDetail').textContent = dates.length ? `${new Date(dates[0]).toLocaleDateString('fr-FR')} au ${new Date(dates.at(-1)).toLocaleDateString('fr-FR')}` : 'Aucune donnée';
    document.querySelector('#importRows').innerHTML = activeImports.length ? activeImports.map(item => `<tr><td><b>${e(item.name)}</b></td><td>${item.start?new Date(item.start).toLocaleDateString('fr-FR')+' → '+new Date(item.end).toLocaleDateString('fr-FR'):'—'}</td><td>${item.total.toLocaleString('fr-FR')}</td><td class="positive">${item.added.toLocaleString('fr-FR')}</td><td class="${item.duplicates?'negative':''}">${item.duplicates.toLocaleString('fr-FR')}</td><td><span class="badge">${e(item.status)}</span></td></tr>`).join('') : '<tr><td colspan="6" class="empty">Aucun import pour la source active.</td></tr>';
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderApiReport();
    setHistoryDateDefaults()
}

function dataQuality(rows) {
    const positions = {},
        baseCurrency = datasetBaseCurrency(rows),
        schemas = new Set(rows.map(row => Object.keys(row).sort().join('|'))),
        missingIds = rows.filter(row => !String(row.ID || '').trim()),
        unreliableCurrencies = rows.filter(row => Object.keys(currencyColumns).some(field => {
            const raw = String(row[field] || '').trim();
            return raw && n(raw) && baseAmount(row, field, baseCurrency) === null
        })),
        invalidNumbers = rows.filter(row => ['Total', 'Result', 'No. of shares'].some(field => {
            const value = String(row[field] || '').trim();
            return value && !Number.isFinite(Number(value.replace(',', '.')))
        })),
        supported = action => action === 'Market buy' || action === 'Market sell' ||
            action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit' ||
            action === 'New card cost' || action === 'Currency conversion' ||
            action === 'Stock distribution' || action === 'Stock split open' ||
            action === 'Stock split close' || /Dividend|Interest|cashback/i.test(action),
        unsupported = rows.filter(row => !supported(row.Action || '')),
        unreliableCurrencyLabels = unreliableCurrencies.slice(0, 8).map(row => {
            const day = String(row['Time (UTC)'] || '').slice(0, 10), ticker = row.Ticker || row.ISIN || row.Action || 'opération';
            return `${formatDay(day)} · ${ticker}`
        });
    let insufficientHistory = 0,
        zeroBasisSales = 0,
        zeroCostDisposals = 0,
        implicitAdjustments = 0;
    [...rows].sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])).forEach(row => {
        const action = row.Action || '',
            ticker = row.Ticker || row.ISIN;
        if (!ticker || !/Market buy|Market sell|Stock distribution|Stock split open|Stock split close/.test(action)) return;
        const position = positions[ticker] ??= { qty: 0, cost: 0, costKnown: true },
            qty = n(row['No. of shares']);
        if (action === 'Market buy') {
            position.qty += qty;
            const total = baseAmount(row, 'Total', baseCurrency);
            if (total === null) position.costKnown = false;
            else position.cost += total
        } else if (action === 'Market sell') {
            const total = baseAmount(row, 'Total', baseCurrency), result = baseAmount(row, 'Result', baseCurrency),
                exportedBasis = total === null || result === null ? null : Math.max(0, total - result),
                tolerance = Math.max(.05, position.cost * .01),
                implicitFullClose = qty > position.qty + 1e-7 && position.costKnown && exportedBasis !== null && Math.abs(position.cost - exportedBasis) <= tolerance;
            if (implicitFullClose) {
                position.qty = qty;
                implicitAdjustments++
            } else if (qty > position.qty + 1e-7) insufficientHistory++;
            const average = position.qty ? position.cost / position.qty : 0,
                removed = implicitFullClose ? position.cost : exportedBasis === null ? Math.min(position.cost, average * qty) : Math.min(position.cost, exportedBasis);
            if (exportedBasis !== null && exportedBasis <= .000001) {
                if (qty <= position.qty + 1e-7) zeroCostDisposals++;
                else zeroBasisSales++
            }
            position.qty = Math.max(0, position.qty - qty);
            position.cost = Math.max(0, position.cost - removed);
            if (position.qty < 1e-8) {
                position.qty = 0;
                position.cost = 0;
                position.costKnown = true
            }
        } else if (action === 'Stock distribution' || action === 'Stock split open') position.qty += qty;
        else if (action === 'Stock split close') position.qty = Math.max(0, position.qty - qty)
    });
    const checks = [
        { level: invalidNumbers.length ? 'warn' : 'ok', title: 'Valeurs numériques', detail: invalidNumbers.length ? `${invalidNumbers.length} ligne(s) contiennent une valeur illisible.` : 'Aucune valeur numérique invalide détectée.' },
        { level: unsupported.length ? 'warn' : 'ok', title: 'Types d’opérations', detail: unsupported.length ? `${unsupported.length} opération(s) ne sont pas encore prises en charge.` : 'Tous les types d’opérations sont pris en charge.' },
        { level: insufficientHistory ? 'warn' : 'ok', title: 'Historique des positions', detail: insufficientHistory ? `${insufficientHistory} vente(s) dépassent la quantité connue, même après prise en compte des splits et distributions. L’historique peut être incomplet.` : 'Les quantités vendues sont couvertes par l’historique importé.' },
        { level: implicitAdjustments ? 'warn' : 'ok', title: 'Splits implicites', detail: implicitAdjustments ? `${implicitAdjustments} clôture(s) ont un prix de revient cohérent mais une quantité supérieure à l’historique. Elles sont traitées comme des ajustements de quantité implicites et restent signalées.` : 'Aucun ajustement implicite de quantité détecté.' },
        { level: zeroBasisSales ? 'warn' : 'ok', title: 'Prix de revient fiscal', detail: zeroBasisSales ? `${zeroBasisSales} vente(s) n’ont aucun prix de revient reconstituable. Vérification fiscale nécessaire.` : 'Un prix de revient a pu être reconstitué pour chaque vente.' },
        { level: zeroCostDisposals ? 'info' : 'ok', title: 'Titres reçus sans coût', detail: zeroCostDisposals ? `${zeroCostDisposals} cession(s) concernent une quantité reçue sans coût exporté ; elles ne sont pas assimilées à un historique manquant.` : 'Aucune cession à coût nul détectée.' },
        { level: unreliableCurrencies.length ? 'warn' : 'ok', title: `Conversion vers ${baseCurrency}`, detail: unreliableCurrencies.length ? `${unreliableCurrencies.length} ligne(s) en devise étrangère n’ont pas de taux exploitable. Elles sont exclues des agrégats ${baseCurrency}, jamais additionnées avec un taux artificiel. ${unreliableCurrencyLabels.join(' · ')}${unreliableCurrencies.length > unreliableCurrencyLabels.length ? ' · …' : ''}` : `Tous les montants utilisés sont exprimés ou convertibles en ${baseCurrency}.` },
        { level: 'info', title: 'Identifiants manquants', detail: `${missingIds.length} ligne(s) sans ID, dont ${missingIds.filter(row => /Dividend/i.test(row.Action || '')).length} dividende(s) ; leur empreinte complète sert au dédoublonnage.` },
        { level: 'info', title: 'Schémas CSV', detail: `${schemas.size} variante(s) de colonnes détectée(s) et fusionnée(s).` }
    ];
    return { checks, warnings: checks.filter(check => check.level === 'warn').length, insufficientHistory, zeroBasisSales, zeroCostDisposals, implicitAdjustments, unreliableCurrencies: unreliableCurrencies.length }
}

function renderDataQuality() {
    const container = document.querySelector('#qualityChecks'),
        summary = document.querySelector('#qualitySummary');
    if (!container || !summary) return;
    if (!S.data.length) {
        summary.textContent = 'En attente de données';
        summary.className = 'quality-status info';
        container.innerHTML = '<div class="empty">Importez un ou plusieurs CSV pour lancer les contrôles.</div>';
        return
    }
    const quality = dataQuality(S.data), coverage = coverageDiagnostics();
    quality.checks.unshift({
        level: coverage.mode === 'partial' ? 'warn' : 'ok',
        title: 'Couverture du compte',
        detail: coverage.mode === 'complete' ? 'Historique déclaré complet depuis l’ouverture.'
            : coverage.mode === 'baseline' ? `Valeur initiale fournie au ${formatDay(S.openingBalance.date)} ; la période suivante est calculable.`
            : coverage.startsWithDeposit ? 'Le fichier commence par un dépôt, mais l’historique complet n’est pas confirmé.'
            : 'La valeur initiale et le début du compte sont inconnus ; les performances globales sont masquées.'
    });
    quality.warnings = quality.checks.filter(check => check.level === 'warn').length;
    quality.checks.filter(check => check.level === 'warn').forEach(check => dashboardLog('warning', 'calculation_quality_warning', `${check.title} : ${check.detail}`, `data.${S.activeSource}`));
    summary.textContent = quality.warnings ? `${quality.warnings} avertissement(s) à contrôler` : 'Contrôles automatiques réussis';
    summary.className = `quality-status ${quality.warnings ? 'warn' : 'ok'}`;
    container.innerHTML = quality.checks.map(check => `<div class="quality-check ${check.level}"><i aria-hidden="true"></i><div><b>${e(check.title)}</b><span>${e(check.detail)}</span></div></div>`).join('')
}

function monthRange(a, b) {
    let r = [],
        d = new Date(a + '-01T12:00:00Z'),
        z = new Date(b + '-01T12:00:00Z');
    while (d <= z) {
        r.push(d.toISOString().slice(0, 7));
        d.setUTCMonth(d.getUTCMonth() + 1)
    }
    return r
}

function analyse(rows) {
    let pos = {},
        months = {},
        book = 0,
        contrib = 0,
        otherPnl = 0,
        unknownRealized = 0,
        unknownIncome = 0,
        unknownCosts = 0;
    const get = (t, x) => pos[t] ??= {
        ticker: t,
        name: x.Name || t,
        qty: 0,
        cost: 0,
        bought: 0,
        sold: 0,
        realized: 0,
        income: 0,
        unavailableAmounts: 0,
        inferredAdjustments: 0,
        quantityUncertain: false,
        months: {}
    };
    [...rows].sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])).forEach(x => {
        let action = x.Action || '',
            m = (x['Time (UTC)'] || '').slice(0, 7);
        if (!m) return;
        let totalValue = baseAmount(x, 'Total'),
            resultValue = baseAmount(x, 'Result'),
            total = totalValue ?? 0,
            result = resultValue ?? 0,
            qty = n(x['No. of shares']),
            ticker = x.Ticker || x.ISIN || 'Autres',
            tracksInstrument = action === 'Market buy' || action === 'Market sell' ||
                /Dividend|Interest|cashback/i.test(action) ||
                /Stock distribution|Stock split open|Stock split close/.test(action),
            p = tracksInstrument ? get(ticker, x) : null,
            o = months[m] ??= {
                month: m,
                realized: 0,
                income: 0,
                pnl: 0,
                expenses: 0,
                flow: 0,
                unknownAmounts: 0,
                startBook: book,
                endBook: book
            };
        if (p) {
            p.months[m] ??= {
                pnl: 0,
                startCost: p.cost,
                endCost: p.cost,
                boughtCost: 0,
                soldCost: 0,
                unknownAmounts: 0
            }
        }
        if (action === 'Market buy') {
            p.qty += qty;
            if (totalValue === null) {
                p.unavailableAmounts++;
                p.quantityUncertain = true;
                p.months[m].unknownAmounts++;
                o.unknownAmounts++
            } else {
                p.cost += total;
                p.bought += total;
                p.months[m].boughtCost += total;
                book += total
            }
        } else if (action === 'Market sell') {
            let avg = p.qty ? p.cost / p.qty : 0,
                exportedBasis = totalValue === null || resultValue === null ? null : Math.max(0, total - result),
                tolerance = Math.max(.05, p.cost * .01),
                implicitFullClose = qty > p.qty + 1e-7 && exportedBasis !== null && Math.abs(p.cost - exportedBasis) <= tolerance,
                removed = implicitFullClose ? p.cost : exportedBasis === null ? Math.min(p.cost, avg * qty) : Math.min(p.cost, exportedBasis);
            if (implicitFullClose) {
                p.qty = qty;
                p.inferredAdjustments++
            } else if (qty > p.qty + 1e-7) p.quantityUncertain = true;
            p.qty = Math.max(0, p.qty - qty);
            p.cost = Math.max(0, p.cost - removed);
            if (p.qty < 1e-8) p.qty = 0;
            if (p.cost < 1e-8) p.cost = 0;
            if (totalValue === null || resultValue === null) {
                unknownRealized++;
                p.unavailableAmounts++;
                p.months[m].unknownAmounts++;
                o.unknownAmounts++
            } else {
                p.sold += total;
                p.realized += result;
                o.realized += result;
                o.pnl += result;
                p.months[m].pnl += result;
                p.months[m].soldCost += exportedBasis
            }
            book -= removed;
            if (book < 1e-8) book = 0
        } else if (/Dividend|Interest|cashback/i.test(action)) {
            if (totalValue === null) {
                unknownIncome++;
                p.unavailableAmounts++;
                p.months[m].unknownAmounts++;
                o.unknownAmounts++
            } else {
                p.income += total;
                o.income += total;
                o.pnl += total;
                p.months[m].pnl += total
            }
        } else if (action === 'Stock distribution' || action === 'Stock split open') {
            p.qty += qty
        } else if (action === 'Stock split close') {
            p.qty = Math.max(0, p.qty - qty)
        } else if (action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit') {
            const charged = signedExternalFlow(x);
            if (charged === null) o.unknownAmounts++;
            else o.flow += charged;
            if (action === 'Deposit') {
                const fee = baseAmount(x, 'Deposit fee');
                if (fee === null) {
                    unknownCosts++;
                    o.unknownAmounts++
                }
                else {
                    o.expenses += fee;
                    o.pnl += fee;
                    otherPnl += fee
                }
            }
        } else if (action === 'New card cost' || action === 'Currency conversion') {
            if (totalValue === null) {
                unknownCosts++;
                o.unknownAmounts++
            }
            else {
                o.expenses += total;
                o.pnl += total;
                otherPnl += total
            }
        }
        if (p) p.months[m].endCost = p.cost;
        o.endBook = book;
        months[m] = o
    });
    let keys = Object.keys(months).sort();
    if (!keys.length) return null;
    let list = monthRange(keys[0], keys.at(-1)),
        lastBook = 0,
        cum = 0,
        cumulativeReliable = true,
        peak = 0,
        dd = 0;
    list = list.map(m => {
        let o = months[m] || {
            month: m,
            realized: 0,
            income: 0,
            pnl: 0,
            expenses: 0,
            flow: 0,
            unknownAmounts: 0,
            startBook: lastBook,
            endBook: lastBook
        };
        lastBook = o.endBook;
        contrib += o.flow;
        cum += o.pnl;
        if (o.unknownAmounts) cumulativeReliable = false;
        peak = Math.max(peak, cum);
        dd = Math.min(dd, cum - peak);
        let base = Math.max(0, (o.startBook + o.endBook) / 2);
        return {
            ...o,
            returnPct: o.unknownAmounts ? null : base ? o.pnl / base : 0,
            contrib,
            cumulativeReliable,
            pnlDocumentedCum: cum,
            capitalDocumented: contrib + cum,
            pnlCum: cumulativeReliable ? cum : null,
            capital: cumulativeReliable ? contrib + cum : null
        }
    });
    let lines = Object.values(pos).map(x => {
            let pnl = x.realized + x.income,
                used = Math.max(0, x.sold - x.realized) + x.cost;
            return {
                ...x,
                pnl,
                invested: used,
                avg: x.qty ? x.cost / x.qty : 0,
                returnPct: x.unavailableAmounts || x.quantityUncertain ? null : used ? pnl / used : 0,
                realizedPct: x.unavailableAmounts || x.quantityUncertain ? null : (x.sold - x.realized) ? x.realized / (x.sold - x.realized) : 0,
                reliable: !x.unavailableAmounts && !x.quantityUncertain,
                status: x.qty > 1e-7 ? 'open' : 'closed'
            }
        }),
        returns = list.map(x => x.returnPct).filter(Number.isFinite),
        monetaryComplete = list.every(x => !x.unknownAmounts),
        mean = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0,
        vol = monetaryComplete && returns.length > 1 ? Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1)) * Math.sqrt(12) : null,
        pnl = lines.reduce((s, x) => s + x.pnl, 0) + otherPnl,
        base = Math.max(contrib, lines.reduce((s, x) => s + x.cost, 0));
    return {
        months: list,
        lines,
        pnl,
        capital: monetaryComplete ? contrib + pnl : null,
        ret: monetaryComplete && base ? pnl / base : null,
        realized: lines.reduce((s, x) => s + x.realized, 0),
        income: lines.reduce((s, x) => s + x.income, 0),
        otherPnl,
        unknownRealized,
        unknownIncome,
        unknownCosts,
        monetaryComplete,
        excludedAmounts: list.reduce((sum, month) => sum + month.unknownAmounts, 0),
        vol,
        dd
    }
}

function visible() {
    let a = S.a?.months || [];
    if (S.customRange) return a.filter(item => item.month >= S.customRange.start && item.month <= S.customRange.end);
    let
        k = S.range === 'max' ? a.length : S.range === 'ytd' ? ytdMonthCount() : +S.range;
    k = Math.min(k, +document.querySelector('#zoom').value);
    return a.slice(-k)
}

function intervalKey(month) {
    if (S.interval === 'year') return month.slice(0, 4);
    if (S.interval === 'quarter') return `${month.slice(0,4)}-Q${Math.floor((+month.slice(5,7)-1)/3)+1}`;
    return month
}

function intervalLabel(item) {
    if (item.label) return item.label;
    return mn(item.month)
}

function aggregateTimeSeries(items, sumKeys) {
    if (S.interval === 'month') return items.map(item => ({ ...item, label: mn(item.month), rangeStart: item.month, rangeEnd: item.month }));
    const groups = [];
    items.forEach(item => {
        const key = intervalKey(item.month);
        let group = groups.at(-1);
        if (!group || group.key !== key) {
            group = { ...item, key, rangeStart: item.month, rangeEnd: item.month };
            sumKeys.forEach(field => group[field] = 0);
            groups.push(group)
        }
        sumKeys.forEach(field => group[field] += item[field] || 0);
        group.rangeEnd = item.month;
        ['endBook', 'contrib', 'pnlCum', 'pnlDocumentedCum', 'capital', 'capitalDocumented', 'cumulativeReliable'].forEach(field => {
            if (field in item) group[field] = item[field]
        })
    });
    groups.forEach(group => {
        group.month = group.rangeStart;
        group.label = S.interval === 'year' ? group.key : `T${group.key.at(-1)} ${group.key.slice(0,4)}`;
        if ('returnPct' in group) {
            const base = Math.max(0, ((group.startBook || 0) + (group.endBook || 0)) / 2);
            group.returnPct = group.unknownAmounts ? null : base ? group.pnl / base : 0
        }
    });
    return groups
}

function chartMonths() {
    return aggregateTimeSeries(visible(), ['realized', 'income', 'pnl', 'expenses', 'flow', 'unknownAmounts'])
}

function applyChartRange(start, end) {
    const snapshotMode = document.querySelector('#lineMetric')?.value === 'snapshot', current = snapshotMode ? snapshotChartPoints() : visible();
    if (!start || !end || !current.length || start === current[0].month && end === current.at(-1).month) return;
    S.rangeHistory.push({ range: S.range, customRange: S.customRange ? { ...S.customRange } : null, zoom: +document.querySelector('#zoom').value });
    S.customRange = { start, end };
    S.range = 'custom';
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    document.querySelector('#zoom').value = current.length;
    if (S.a) render();
    else refreshCapitalView()
}

function syncRangeControls() {
    const label = document.querySelector('#rangeLabel'),
        back = document.querySelector('#rangeBack');
    if (label) label.textContent = `${visiblePeriodLabel()} · ${S.interval === 'month' ? 'mensuel' : S.interval === 'quarter' ? 'trimestriel' : 'annuel'}`;
    if (back) back.hidden = !S.rangeHistory.length
}

function visiblePeriodLabel() {
    const months = S.a?.months?.length ? visible() : snapshotChartPoints();
    return months.length ? `${mn(months[0].month)} → ${mn(months.at(-1).month)}` : 'Aucune période'
}

function ytdMonthCount() {
    if (!S.a?.months.length) {
        const points = rawSnapshotPoints();
        if (!points.length) return 0;
        const latestYear = points.at(-1).date.slice(0, 4);
        return new Set(points.filter(point => point.date.startsWith(latestYear)).map(point => point.month)).size
    }
    const latestYear = S.a.months.at(-1).month.slice(0, 4);
    return S.a.months.filter(month => month.month.startsWith(latestYear)).length
}

function val(id, x, p = false) {
    let z = document.querySelector(id);
    if (x === null || !Number.isFinite(x)) {
        z.textContent = '—';
        z.classList.remove('positive', 'negative');
        return
    }
    z.textContent = p ? P.format(x) : money.format(x);
    z.classList.toggle('positive', x > 0);
    z.classList.toggle('negative', x < 0)
}

function moneyOrDash(value) {
    return Number.isFinite(value) ? money.format(value) : '—'
}

function percentOrDash(value) {
    return Number.isFinite(value) ? P.format(value) : '—'
}

function axes(W, H, p, min, max, fmt) {
    let s = '';
    for (let i = 0; i < 5; i++) {
        let y = p.t + (H - p.t - p.b) * i / 4,
            v = max - (max - min) * i / 4;
        s += `<line x1="${p.l}" y1="${y}" x2="${W-p.r}" y2="${y}" stroke="#273650"/><text x="${p.l-7}" y="${y+4}" text-anchor="end" fill="#7e8caa" font-size="10">${fmt(v)}</text>`
    }
    return s
}

function disableChartHover(svg) {
    if (svg?._chartHoverCleanup) svg._chartHoverCleanup();
    const tooltip = document.querySelector('#chartTooltip');
    if (tooltip) tooltip.classList.remove('visible')
}

function enableChartHover(svg, points, bounds) {
    if (!svg || !points.length) return;
    if (svg._chartHoverCleanup) svg._chartHoverCleanup();
    let tooltip = document.querySelector('#chartTooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'chartTooltip';
        tooltip.className = 'chart-tooltip';
        tooltip.setAttribute('role', 'status');
        document.body.appendChild(tooltip);
        document.addEventListener('pointerdown', event => {
            if (event.target.closest('svg')) return;
            tooltip.classList.remove('visible');
            document.querySelectorAll('.chart-crosshair').forEach(crosshair => crosshair.style.display = 'none')
        })
    }
    const ns = 'http://www.w3.org/2000/svg',
        overlay = document.createElementNS(ns, 'g'),
        vertical = document.createElementNS(ns, 'line'),
        horizontal = document.createElementNS(ns, 'line'),
        marker = document.createElementNS(ns, 'circle'),
        selection = document.createElementNS(ns, 'rect');
    overlay.classList.add('chart-crosshair');
    overlay.style.display = 'none';
    vertical.setAttribute('y1', bounds.top);
    vertical.setAttribute('y2', bounds.bottom);
    horizontal.setAttribute('x1', bounds.left);
    horizontal.setAttribute('x2', bounds.right);
    marker.setAttribute('r', '5');
    overlay.append(vertical, horizontal, marker);
    selection.classList.add('chart-selection');
    selection.setAttribute('y', bounds.top);
    selection.setAttribute('height', bounds.bottom - bounds.top);
    selection.style.display = 'none';
    svg.appendChild(selection);
    svg.appendChild(overlay);
    let drag = null;
    const svgPosition = event => {
        const rect = svg.getBoundingClientRect(),
            box = svg.viewBox.baseVal;
        return box.x + (event.clientX - rect.left) * box.width / rect.width
    }, show = event => {
        const svgX = svgPosition(event),
            point = points.reduce((best, item) => Math.abs(item.x - svgX) < Math.abs(best.x - svgX) ? item : best);
        vertical.setAttribute('x1', point.x);
        vertical.setAttribute('x2', point.x);
        horizontal.setAttribute('y1', point.y);
        horizontal.setAttribute('y2', point.y);
        marker.setAttribute('cx', point.x);
        marker.setAttribute('cy', point.y);
        marker.setAttribute('stroke', point.color || '#6ea2ff');
        overlay.style.display = '';
        tooltip.innerHTML = `<b>${e(point.title)}</b>${point.rows.map(row => `<span><i style="background:${row.color || point.color || '#6ea2ff'}"></i>${e(row.label)}<strong>${e(row.value)}</strong></span>`).join('')}`;
        tooltip.classList.add('visible');
        if (S.privacy) maskPrivateValues();
        const tip = tooltip.getBoundingClientRect(),
            left = Math.min(innerWidth - tip.width - 10, Math.max(10, event.clientX + 16)),
            top = Math.min(innerHeight - tip.height - 10, Math.max(10, event.clientY - tip.height / 2));
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`
        if (drag && drag.pointerId === event.pointerId) {
            const current = Math.max(bounds.left, Math.min(bounds.right, svgX)),
                start = Math.max(bounds.left, Math.min(bounds.right, drag.svgX));
            if (Math.abs(event.clientX - drag.clientX) > 6) {
                selection.style.display = '';
                selection.setAttribute('x', Math.min(start, current));
                selection.setAttribute('width', Math.abs(current - start))
            }
        }
    }, startSelection = event => {
        show(event);
        if (!points.some(point => point.rangeStart)) return;
        drag = { pointerId: event.pointerId, clientX: event.clientX, svgX: svgPosition(event) };
        if (svg.setPointerCapture) {
            try { svg.setPointerCapture(event.pointerId) } catch (_) { /* Événement tactile simulé sans pointeur natif actif. */ }
        }
    }, finishSelection = event => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        const startX = drag.svgX,
            endX = svgPosition(event),
            moved = Math.abs(event.clientX - drag.clientX),
            nearest = value => points.reduce((best, item) => Math.abs(item.x - value) < Math.abs(best.x - value) ? item : best),
            left = nearest(Math.min(startX, endX)),
            right = nearest(Math.max(startX, endX));
        drag = null;
        selection.style.display = 'none';
        if (moved > 12 && left.rangeStart && right.rangeEnd) applyChartRange(left.rangeStart, right.rangeEnd)
    }, hide = event => {
        if (event.pointerType === 'touch' || drag) return;
        overlay.style.display = 'none';
        tooltip.classList.remove('visible')
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', startSelection);
    svg.addEventListener('pointerup', finishSelection);
    svg.addEventListener('pointercancel', finishSelection);
    svg.addEventListener('pointerleave', hide);
    svg._chartHoverCleanup = () => {
        svg.removeEventListener('pointermove', show);
        svg.removeEventListener('pointerdown', startSelection);
        svg.removeEventListener('pointerup', finishSelection);
        svg.removeEventListener('pointercancel', finishSelection);
        svg.removeEventListener('pointerleave', hide)
    }
}

function bars(id, metric) {
    let svg = document.querySelector(id),
        a = chartMonths(),
        W = 760,
        H = id === '#performanceChart' ? 400 : 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        get = x => x.unknownAmounts ? null : metric === 'pct' ? x.returnPct : metric === 'income' ? x.income : metric === 'realized' ? x.realized : x.pnl,
        v = a.map(get).filter(Number.isFinite),
        max = Math.max(0, ...v),
        min = Math.min(0, ...v),
        span = max - min || 1,
        ph = H - p.t - p.b,
        zero = p.t + max / span * ph,
        fmt = metric === 'pct' ? x => (x * 100).toFixed(1) + '%' : x => Math.round(x) + '€',
        bw = (W - p.l - p.r) / a.length,
        hover = [],
        patternId = id.slice(1) + '-unknown',
        s = `<defs><pattern id="${patternId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#7183a5" stroke-width="2"/></pattern></defs>` + axes(W, H, p, min, max, fmt) + `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    a.forEach((x, i) => {
        let z = get(x),
            X = p.l + i * bw + bw * .16,
            known = Number.isFinite(z),
            h = known ? Math.abs(z) / span * ph : ph,
            Y = known ? z >= 0 ? zero - h : zero : p.t,
            label = known ? metric === 'pct' ? P.format(z) : money.format(z) : 'Donnée non convertible';
        if (!known) {
            s += `<rect x="${X}" y="${p.t}" width="${Math.max(3,bw*.68)}" height="${ph}" rx="3" fill="url(#${patternId})" opacity=".28"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
            hover.push({ x: X + bw * .34, y: p.t + ph / 2, color: '#8e9dbb', title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [{ label: 'Performance', value: '— donnée non convertible', color: '#8e9dbb' }] });
            return
        }
        const color = z >= 0 ? '#35d39e' : '#ff697e',
            metricLabel = metric === 'pct' ? 'Performance' : metric === 'income' ? 'Revenus' : metric === 'realized' ? 'Plus-values' : 'Résultat';
        s += `<rect x="${X}" y="${Y}" width="${Math.max(3,bw*.68)}" height="${Math.max(1,h)}" rx="3" fill="${color}"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
        hover.push({ x: X + bw * .34, y: p.t + (max - z) / span * ph, color, title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [
            { label: metricLabel, value: label, color },
            { label: 'Résultat', value: money.format(x.pnl) },
            { label: 'Revenus', value: money.format(x.income) },
            { label: 'Plus-values', value: money.format(x.realized) }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function rawSnapshotPoints() {
    if (S.activeSource !== 'api') return [];
    const snapshots = Array.isArray(S.live?.snapshots) ? [...S.live.snapshots] : [], byDay = new Map();
    snapshots.sort((a, b) => String(a.syncedAt || a.date).localeCompare(String(b.syncedAt || b.date))).forEach(item => {
        const day = String(item.date || item.syncedAt || '').slice(0, 10), value = finiteApiNumber(item.totalValue);
        if (day && value !== null) byDay.set(day, { ...item, date: day, month: day.slice(0, 7) })
    });
    return [...byDay.values()]
}

function snapshotChartPoints() {
    let points = rawSnapshotPoints();
    if (S.customRange) points = points.filter(item => item.month >= S.customRange.start && item.month <= S.customRange.end);
    else if (S.range === 'ytd' && points.length) {
        const year = points.at(-1).date.slice(0, 4);
        points = points.filter(item => item.date.startsWith(year))
    } else if (S.range !== 'max' && Number(S.range) > 0 && points.length) {
        const months = [...new Set(points.map(item => item.month))], retained = new Set(months.slice(-Number(S.range)));
        points = points.filter(item => retained.has(item.month))
    }
    const grouped = new Map();
    points.forEach(item => {
        const key = S.interval === 'year' ? item.month.slice(0, 4) : S.interval === 'quarter' ? `${item.month.slice(0,4)}-Q${Math.floor((+item.month.slice(5,7)-1)/3)+1}` : item.month;
        const previous = grouped.get(key), rangeStart = previous?.rangeStart || item.month;
        grouped.set(key, {
            ...item,
            key,
            rangeStart,
            rangeEnd: item.month,
            label: S.interval === 'year' ? key : S.interval === 'quarter' ? `T${key.at(-1)} ${key.slice(0,4)}` : mn(item.month)
        })
    });
    return [...grouped.values()]
}

function renderCapitalChartForAvailableSource() {
    const selector = document.querySelector('#lineMetric'), svg = document.querySelector('#capitalChart');
    if (!selector || !svg) return;
    renderSourceAwareInterface();
    const hasCsv = Boolean(S.a?.months?.length), hasApi = rawSnapshotPoints().length > 0;
    [...selector.options].forEach(option => {
        const csvOption = option.value !== 'snapshot';
        option.disabled = csvOption ? !hasCsv : !hasApi
    });
    const selectedAvailable = selector.value === 'snapshot' ? hasApi : hasCsv;
    if (S.capitalSourceAuto || !selectedAvailable) selector.value = hasCsv ? 'capital' : hasApi ? 'snapshot' : 'capital';
    if (!hasCsv && hasApi) {
        const months = new Set(rawSnapshotPoints().map(item => item.month)).size, zoom = document.querySelector('#zoom');
        zoom.max = Math.max(3, months);
        zoom.value = Math.min(Number(S.range) || months, Math.max(3, months))
    }
    line()
}

function refreshCapitalView() {
    renderCapitalChartForAvailableSource();
    const label = visiblePeriodLabel(), summaryPeriod = document.querySelector('#summaryPeriod');
    if (summaryPeriod) summaryPeriod.textContent = label;
    syncRangeControls();
    maskPrivateValues()
}

function line() {
    let svg = document.querySelector('#capitalChart'), selector = document.querySelector('#lineMetric'),
        key = selector.value,
        a = key === 'snapshot' ? snapshotChartPoints() : S.a ? chartMonths() : [],
        W = 760,
        H = 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        get = x => key === 'pnl' ? x.pnlCum ?? x.pnlDocumentedCum : key === 'capital' ? x.capital ?? x.capitalDocumented : key === 'snapshot' ? finiteApiNumber(x.totalValue) : x[key],
        subtitle = document.querySelector('#capitalChartSubtitle'), profile = sourceProfile(), historySource = profile.apiOnly ? 'l’historique API' : 'la couverture CSV importée';
    if (subtitle) subtitle.textContent = key === 'snapshot' ? 'Valorisations exactes enregistrées par les instantanés API — aucun historique de cours n’est inventé' : `Apports et résultats documentés dans ${historySource}`;
    if (!a.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = `<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">${key === 'snapshot' ? 'Aucun instantané API dans la période affichée' : profile.apiOnly ? 'Aucune donnée historique API dans la période affichée' : 'Aucune donnée CSV dans la période affichée'}</text>`;
        disableChartHover(svg);
        return
    }
    let
        v = a.map(get).filter(Number.isFinite);
    if (!v.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">Cumul non calculable : conversion ou historique manquant</text>';
        disableChartHover(svg);
        return
    }
    let
        max = Math.max(1, ...v),
        min = Math.min(0, ...v),
        span = max - min,
        X = i => p.l + i * (W - p.l - p.r) / Math.max(1, a.length - 1),
        Y = z => p.t + (max - z) / span * (H - p.t - p.b),
        known = a.map((item, index) => ({ item, index, value: get(item) })).filter(point => Number.isFinite(point.value)),
        pts = known.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        allKnown = known.length === a.length,
        partialStart = ['capital', 'pnl'].includes(key) ? a.findIndex(item => item.cumulativeReliable === false) : -1,
        partial = partialStart >= 0,
        exactPoints = known.filter(point => !partial || point.index < partialStart),
        partialPoints = partial ? known.filter(point => point.index >= Math.max(0, partialStart - 1)) : [],
        exactPath = exactPoints.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        partialPath = partialPoints.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        s = axes(W, H, p, min, max, x => Math.round(x) + '€')
            + (!partial && allKnown ? `<polygon points="${p.l},${H-p.b} ${pts} ${X(a.length-1)},${H-p.b}" fill="#6ea2ff18"/>` : '')
            + (exactPath ? `<polyline points="${exactPath}" fill="none" stroke="#6ea2ff" stroke-width="3"/>` : '')
            + (partialPath ? `<polyline points="${partialPath}" fill="none" stroke="#f5b955" stroke-width="3" stroke-dasharray="7 5"/>` : '');
    if (partial) {
        if (subtitle) subtitle.textContent += ` · cumul documenté partiel (${S.a.excludedAmounts} montant(s) exclu(s))`;
        s += `<text x="${W-p.r}" y="${p.t+11}" text-anchor="end" fill="#f5b955" font-size="10">Courbe partielle : ${S.a.excludedAmounts} montant(s) exclu(s)</text>`;
        dashboardLog('warning', 'chart_partial_data', `${S.a.excludedAmounts} montant(s) non convertibles ; cumul documenté affiché en pointillés`, 'summary.capital')
    } else if (!allKnown) {
        s += `<text x="${W-p.r}" y="${p.t+11}" text-anchor="end" fill="#f5b955" font-size="10">Courbe interrompue : donnée non convertible</text>`;
        dashboardLog('warning', 'chart_incomplete_data', 'Au moins un point du graphique ne peut pas être calculé', 'summary.capital')
    }
    const labelStep = Math.max(1, Math.ceil(a.length / 12));
    a.forEach((x, i) => {
        const partialPoint = partial && i >= partialStart, color = partialPoint ? '#f5b955' : '#6ea2ff';
        if (Number.isFinite(get(x))) s += `<circle cx="${X(i)}" cy="${Y(get(x))}" r="4" fill="#121b2c" stroke="${color}" stroke-width="2"/>`;
        if (i % labelStep === 0 || i === a.length - 1) s += `<text x="${X(i)}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, known.map(({ item: x, index: i }) => ({ x: X(i), y: Y(get(x)), color: partial && i >= partialStart ? '#f5b955' : '#6ea2ff', title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: key === 'snapshot' ? [
        { label: 'Valeur totale', value: apiCurrencyOrDash(get(x), x.currency || 'EUR'), color: '#6ea2ff' },
        { label: 'Positions', value: apiCurrencyOrDash(x.investments?.currentValue, x.currency || 'EUR') },
        { label: 'Trésorerie', value: apiCurrencyOrDash(x.cashAvailable, x.currency || 'EUR') },
        { label: 'Latent', value: apiCurrencyOrDash(x.investments?.unrealizedProfitLoss, x.currency || 'EUR'), color: finiteApiNumber(x.investments?.unrealizedProfitLoss) >= 0 ? '#35d39e' : '#ff697e' }
    ] : [
        { label: key === 'capital' ? profile.apiOnly ? 'Capital reconstitué API' : 'Capital reconstitué CSV' : key === 'pnl' ? 'Gains cumulés' : 'Flux externes nets', value: money.format(get(x)), color: '#6ea2ff' },
        { label: profile.apiOnly ? 'Capital reconstitué API' : 'Capital reconstitué CSV', value: Number.isFinite(x.capital) ? money.format(x.capital) : `${money.format(x.capitalDocumented)} documentés` },
        { label: 'Gains cumulés', value: Number.isFinite(x.pnlCum) ? money.format(x.pnlCum) : `${money.format(x.pnlDocumentedCum)} documentés` },
        { label: 'Flux externes nets', value: money.format(x.contrib) },
        ...(x.cumulativeReliable === false ? [{ label: 'Fiabilité', value: 'Partiel · montant(s) exclu(s)', color: '#f5b955' }] : [])
    ] })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function allocation() {
    let a = S.a.lines.filter(x => x.reliable && x.status === 'open' && x.cost > .01).sort((a, b) => b.cost - a.cost),
        sum = a.reduce((s, x) => s + x.cost, 0),
        shown = a.slice(0, 8),
        cur = 0,
        seg = shown.map((x, i) => {
            let q = cur;
            cur += sum ? x.cost / sum * 100 : 0;
            return `${C[i%C.length]} ${q}% ${cur}%`
        });
    if (cur < 100) seg.push(`#33405a ${cur}% 100%`);
    let d = document.querySelector('#donut');
    d.style.background = `conic-gradient(${seg.join(',')})`;
    d.dataset.total = money.format(sum) + '\ncoût restant';
    document.querySelector('#alloc').innerHTML = shown.map((x, i) => `<div class="alloc-row"><div class="alloc-name"><span><i class="dot" style="background:${C[i%C.length]}"></i>${e(x.ticker)}</span><span>${sum?(x.cost/sum*100).toFixed(1):0}%</span></div><div class="track"><div class="fill" style="width:${sum?x.cost/sum*100:0}%;background:${C[i%C.length]}"></div></div></div>`).join('') || '<div class="empty">Aucune position ouverte</div>'
}

function renderTopLines() {
    let a = [...S.a.lines].filter(x => x.reliable && x.pnl).sort((a, b) => b.pnl - a.pnl).slice(0, 8),
        max = Math.max(1, ...a.map(x => Math.abs(x.pnl)));
    document.querySelector('#top').innerHTML = a.map(x => `<div class="alloc-row"><div class="alloc-name"><b>${e(x.ticker)}</b><span class="${x.pnl>=0?'positive':'negative'}">${money.format(x.pnl)}</span></div><div class="track"><div class="fill" style="width:${Math.abs(x.pnl)/max*100}%;background:${x.pnl>=0?'#35d39e':'#ff697e'}"></div></div></div>`).join('')
}

function stats() {
    let a = chartMonths(),
        knownReturns = a.filter(x => Number.isFinite(x.returnPct)),
        b = [...knownReturns].sort((x, y) => y.returnPct - x.returnPct),
        wins = a.filter(x => x.pnl > 0).length,
        g = a.reduce((s, x) => s + Math.max(0, x.pnl), 0),
        l = Math.abs(a.reduce((s, x) => s + Math.min(0, x.pnl), 0));
    document.querySelector('#best').innerHTML = b.length ? `${intervalLabel(b[0])} <span class="positive">${P.format(b[0].returnPct)}</span>` : '—';
    document.querySelector('#worst').innerHTML = b.length ? `${intervalLabel(b.at(-1))} <span class="negative">${P.format(b.at(-1).returnPct)}</span>` : '—';
    document.querySelector('#wins').textContent = a.length ? `${Math.round(wins/a.length*100)} % (${wins}/${a.length})` : 'Non calculable';
    const factor = document.querySelector('#factor'), factorDetail = document.querySelector('#factorDetail'), incomplete = a.some(month => month.unknownAmounts);
    if (!a.length || !g && !l) {
        factor.textContent = 'Non calculable';
        factorDetail.textContent = 'Aucun gain ni perte documenté'
    } else if (incomplete) {
        factor.textContent = 'Non fiable';
        factorDetail.textContent = 'Au moins un montant est exclu'
    } else if (!l) {
        factor.textContent = 'Non borné';
        factorDetail.textContent = 'Aucune perte documentée sur la période'
    } else {
        factor.textContent = (g / l).toFixed(2);
        factorDetail.textContent = 'Gains documentés ÷ pertes documentées'
    }
}

function heat() {
    let ms = visible(),
        metric = document.querySelector('#heatMetric').value,
        status = document.querySelector('#heatStatus').value,
        minimum = Math.max(0, n(document.querySelector('#heatMinCapital').value)),
        limitValue = document.querySelector('#heatLimit').value,
        capital = line => line.status === 'open' ? line.cost : line.invested,
        activeDuringPeriod = line => ms.some(month => {
            const data = line.months[month.month];
            return data && (data.pnl || data.boughtCost || data.soldCost)
        }),
        matchesStatus = line => status === 'all' ||
            status === 'open' && line.status === 'open' ||
            status === 'closed' && line.status === 'closed' && activeDuringPeriod(line) ||
            status === 'period' && activeDuringPeriod(line),
        matching = [...S.a.lines].filter(line => line.reliable && matchesStatus(line) && capital(line) >= minimum)
            .sort((left, right) => capital(right) - capital(left) || Math.abs(right.pnl) - Math.abs(left.pnl)),
        ls = limitValue === 'all' ? matching : matching.slice(0, +limitValue),
        calc = z => {
            if (z.unknownAmounts) return null;
            if (metric !== 'pct') return z.pnl;
            if (!z.pnl) return 0;
            const saleBase = z.soldCost || 0;
            const holdingBase = Math.max(z.startCost || 0, z.endCost || 0, z.boughtCost || 0);
            const base = saleBase > .01 ? saleBase : holdingBase;
            return base > .01 ? z.pnl / base : null
        },
        values = [];
    ls.forEach(x => ms.forEach(m => values.push(calc(x.months[m.month] || {
        pnl: 0,
        startCost: 0,
        endCost: 0
    }))));
    let finiteValues = values.filter(Number.isFinite),
        max = Math.max(.0001, ...finiteValues.map(Math.abs)),
        color = v => !Number.isFinite(v) || !v ? '#19243a' : v > 0 ? `rgba(53,211,158,${.18+.72*Math.min(1,v/max)})` : `rgba(255,105,126,${.18+.72*Math.min(1,-v/max)})`;
    const header = ms.map(x => `<th>${mn(x.month)}</th>`).join('');
    const body = ls.map(line => {
        const cells = ms.map(month => {
            const value = calc(line.months[month.month] || {
                pnl: 0,
                startCost: 0,
                endCost: 0
            });
            const label = value === null ? '—' : metric === 'pct' ? P.format(value) : money.format(value);
            return `<td style="background:${color(value)}" title="${label}">${label}</td>`
        }).join('');
        return `<tr data-capital="${capital(line)}"><td><b>${e(line.ticker)}</b><br><small>${e(line.name)}</small><small class="heat-capital">${line.status==='open'?'Capital actuel':'Capital historique'} : ${money.format(capital(line))}</small></td>${cells}</tr>`
    }).join('');
    document.querySelector('#heatSummary').textContent = `${ls.length.toLocaleString('fr-FR')} ligne(s) affichée(s) sur ${matching.length.toLocaleString('fr-FR')} · triées par capital décroissant`;
    document.querySelector('#heatTable').innerHTML = `<thead><tr><th>Instrument / capital investi</th>${header}</tr></thead><tbody>${body || `<tr><td colspan="${ms.length+1}" class="empty">Aucune position ne correspond aux filtres.</td></tr>`}</tbody>`
}

function positions() {
    let lines = S.a.lines.filter(line =>
        (S.filter === 'all' || line.status === S.filter) &&
        (!S.search || `${line.ticker} ${line.name}`.toLowerCase().includes(S.search))
    );
    lines.sort((left, right) => {
        const value = typeof left[S.sort] === 'string'
            ? left[S.sort].localeCompare(right[S.sort])
            : left[S.sort] - right[S.sort];
        return value * S.dir
    });
    document.querySelector('#lines').innerHTML = lines.map(line => `
        <tr>
            <td><div class="ticker">${e(line.ticker)}</div><div class="name">${e(line.name)}</div></td>
            <td><span class="badge">${line.status === 'open' ? 'Ouverte' : 'Clôturée'}</span></td>
            <td>${line.qty.toLocaleString('fr-FR', { maximumFractionDigits: 6 })}</td>
            <td>${line.reliable && line.avg ? money.format(line.avg) : '—'}</td>
            <td>${line.reliable ? money.format(line.cost) : '—'}</td>
            <td>${line.reliable ? money.format(line.bought) : '—'}</td>
            <td>${line.reliable ? money.format(line.sold) : '—'}</td>
            <td>${line.reliable ? money.format(line.income) : '—'}</td>
            <td class="${line.reliable ? line.pnl >= 0 ? 'positive' : 'negative' : ''}">${line.reliable ? money.format(line.pnl) : '—'}</td>
            <td class="${line.reliable ? line.realizedPct >= 0 ? 'positive' : 'negative' : ''}">${percentOrDash(line.realizedPct)}</td>
        </tr>
    `).join('') || '<tr><td class="empty" colspan="10">Aucune ligne</td></tr>'
}

function activityBars(months, key) {
    months = aggregateTimeSeries(months, ['external', 'trades', 'income', 'fees']);
    let svg = document.querySelector('#flowChart'),
        W = 760,
        H = 310,
        p = { l: 53, r: 15, t: 18, b: 38 },
        values = months.map(month => month[key]),
        max = Math.max(0, ...values),
        min = Math.min(0, ...values),
        span = max - min || 1,
        plotHeight = H - p.t - p.b,
        zero = p.t + max / span * plotHeight,
        barWidth = (W - p.l - p.r) / Math.max(1, months.length),
        hover = [],
        output = axes(W, H, p, min, max, value => Math.round(value) + '€') +
            `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    months.forEach((month, index) => {
        const value = month[key],
            height = Math.abs(value) / span * plotHeight,
            x = p.l + index * barWidth + barWidth * .16,
            y = value >= 0 ? zero - height : zero;
        const color = value >= 0 ? '#6ea2ff' : '#ff697e';
        output += `<rect x="${x}" y="${y}" width="${Math.max(3,barWidth*.68)}" height="${Math.max(1,height)}" rx="3" fill="${color}"/><text x="${x+barWidth*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(month)}</text>`;
        hover.push({ x: x + barWidth * .34, y: p.t + (max - value) / span * plotHeight, color, title: intervalLabel(month), rangeStart: month.rangeStart, rangeEnd: month.rangeEnd, rows: [
            { label: 'Flux externes', value: money.format(month.external), color: '#6ea2ff' },
            { label: 'Achats / ventes nets', value: money.format(month.trades), color: '#a88bff' },
            { label: 'Revenus', value: money.format(month.income), color: '#35d39e' },
            { label: 'Frais et taxes', value: money.format(month.fees), color: '#f5b955' }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = output;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function activity() {
    let wanted = new Set(visible().map(x => x.month)),
        months = Object.fromEntries(visible().map(x => [x.month, {
            month: x.month,
            external: 0,
            trades: 0,
            income: 0,
            fees: 0
        }])),
        actions = {},
        sources = {},
        curr = new Set,
        orders = 0,
        buys = 0,
        sells = 0,
        volume = 0,
        fx = 0,
        withholding = 0,
        stamp = 0,
        french = 0,
        ancillary = 0;
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        let a = r.Action || 'Autre',
            total = baseAmount(r, 'Total'),
            mo = months[m];
        actions[a] = (actions[a] || 0) + 1;
        if (r['Currency (Price / share)']) curr.add(r['Currency (Price / share)']);
        let f = Math.abs(baseAmount(r, 'Currency conversion fee') ?? 0),
            w = Math.abs(baseAmount(r, 'Withholding tax') ?? 0),
            st = Math.abs(baseAmount(r, 'Stamp duty reserve tax') ?? 0),
            fr = Math.abs(baseAmount(r, 'French transaction tax') ?? 0),
            other = (a === 'New card cost' ? Math.abs(total ?? 0) : 0) + Math.abs(baseAmount(r, 'Deposit fee') ?? 0);
        fx += f;
        withholding += w;
        stamp += st;
        french += fr;
        ancillary += other;
        mo.fees += f + w + st + fr + other;
        if (a === 'Market buy') {
            orders++;
            buys++;
            if (total !== null) {
                volume += total;
                mo.trades -= total
            }
        } else if (a === 'Market sell') {
            orders++;
            sells++;
            if (total !== null) {
                volume += total;
                mo.trades += total
            }
        } else if (a === 'Deposit' || a === 'Withdrawal' || a === 'Card debit') {
            const flow = signedExternalFlow(r);
            if (flow !== null) mo.external += flow
        }
        if (/Dividend|Interest|cashback/i.test(a)) {
            if (total === null) return;
            mo.income += total;
            let type = /Dividend/i.test(a) ? 'dividend' : 'interest',
                t = r.Ticker || (/cashback/i.test(a) ? 'Cashback' : 'Trésorerie'),
                x = sources[t] ??= {
                    ticker: t,
                    name: r.Name || t,
                    count: 0,
                    total: 0,
                    tax: 0,
                    type
                };
            x.count++;
            x.total += total;
            x.tax += w;
            sources[t] = x
        }
    });
    let fees = fx + withholding + stamp + french + ancillary;
    document.querySelector('#turnover').textContent = money.format(volume);
    document.querySelector('#fees').textContent = money.format(fees);
    document.querySelector('#feeRate').textContent = volume ? `${(fees/volume*100).toFixed(3)} % du volume` : '—';
    document.querySelector('#orders').textContent = orders.toLocaleString('fr-FR');
    document.querySelector('#buySellCount').textContent = `${buys} achats · ${sells} ventes`;
    document.querySelector('#currencies').textContent = curr.size;
    let grouped = {
        Achats: buys,
        Ventes: sells,
        Dividendes: 0,
        Intérêts: 0,
        Flux: 0,
        Autres: 0
    };
    Object.entries(actions).forEach(([a, c]) => {
        if (/Dividend/i.test(a)) grouped.Dividendes += c;
        else if (/Interest|cashback/i.test(a)) grouped['Intérêts'] += c;
        else if (/Deposit|Withdrawal|Card debit/i.test(a)) grouped.Flux += c;
        else if (a !== 'Market buy' && a !== 'Market sell') grouped.Autres += c
    });
    let mx = Math.max(...Object.values(grouped), 1);
    document.querySelector('#actionsBreakdown').innerHTML = Object.entries(grouped).map(([k, v], i) => `<div class="alloc-row"><div class="alloc-name"><span>${k}</span><span>${v}</span></div><div class="track"><div class="fill" style="width:${v/mx*100}%;background:${C[i%C.length]}"></div></div></div>`).join('');
    let filter = document.querySelector('#incomeFilter').value,
        src = Object.values(sources).filter(x => filter === 'all' || x.type === filter).sort((a, b) => b.total - a.total),
        sum = src.reduce((s, x) => s + x.total, 0);
    document.querySelector('#incomeRows').innerHTML = src.map(x => `<tr><td><b>${e(x.ticker)}</b></td><td>${e(x.name)}</td><td>${x.count}</td><td>${money.format(x.total)}</td><td>${money.format(x.tax)}</td><td>${sum?(x.total/sum*100).toFixed(1):0} %</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Aucun revenu</td></tr>';
    let costs = [
            ['Conversion de devises', fx],
            ['Retenues à la source', withholding],
            ['Stamp duty', stamp],
            ['Taxe française', french],
            ['Autres coûts explicites', ancillary]
        ],
        cm = Math.max(...costs.map(x => x[1]), 1);
    document.querySelector('#costBreakdown').innerHTML = costs.map(([k, v], i) => `<div class="alloc-row"><div class="alloc-name"><span>${k}</span><span>${money.format(v)}</span></div><div class="track"><div class="fill" style="width:${v/cm*100}%;background:${C[(i+3)%C.length]}"></div></div></div>`).join('');
    document.querySelector('#activityPeriod').textContent = visiblePeriodLabel();
    activityBars(Object.values(months), document.querySelector('#flowMetric').value)
}

function cardCategory(label) {
    const value = String(label || '').toLowerCase();
    const categories = [
        ['Alimentation', /carrefour|auchan|leclerc|intermarch|monoprix|lidl|aldi|casino|supermarch|grocery|market/],
        ['Restaurants', /restaurant|cafe|café|bar\b|uber eats|deliveroo|just eat|mcdonald|burger|pizza|bakery|boulanger/],
        ['Transport', /sncf|ratp|uber\b|bolt\b|taxi|parking|péage|peage|totalenergies|shell|esso|bp\b/],
        ['Abonnements', /netflix|spotify|amazon prime|disney|apple\.com|google|microsoft|adobe|subscription/],
        ['Shopping', /amazon|zalando|ikea|decathlon|fnac|darty|zara|h&m|uniqlo|shopping/],
        ['Voyages', /hotel|booking|airbnb|air france|easyjet|ryanair|transavia|expedia/],
        ['Santé', /pharmacie|pharmacy|doctolib|medical|optique|optical/]
    ];
    return categories.find(([, pattern]) => pattern.test(value))?.[0] || 'Autres'
}

function cardMerchant(row) {
    const candidates = [row.Merchant, row['Merchant name'], row['Merchant Name'], row.Name, row.Notes, row.Description, row.Reference];
    return candidates.map(value => String(value || '').trim()).find(Boolean) || 'Commerçant non renseigné'
}

function cardDescription(row, merchant) {
    const candidates = [row.Notes, row.Description, row.Reference, row.Name];
    return candidates.map(value => String(value || '').trim()).find(value => value && value !== merchant) || ''
}

function cardAmount(row) {
    if (!String(row.Total || '').trim()) return null;
    const value = baseAmount(row, 'Total');
    return value === null ? null : Math.abs(value)
}

function renderCardDashboard() {
    const root = document.querySelector('#card');
    if (!root) return;
    const months = new Set((S.a ? visible() : []).map(item => item.month)),
        inPeriod = row => !months.size || months.has(String(row['Time (UTC)'] || '').slice(0, 7)),
        relevant = S.data.filter(row => inPeriod(row) && (row.Action === 'Card debit' || row.Action === 'New card cost' || /cashback/i.test(row.Action || ''))),
        purchases = relevant.filter(row => row.Action === 'Card debit'),
        cashbacks = relevant.filter(row => /cashback/i.test(row.Action || '')),
        fees = relevant.filter(row => row.Action === 'New card cost'),
        knownPurchases = purchases.map(row => ({ row, amount: cardAmount(row), merchant: cardMerchant(row) })).filter(item => item.amount !== null),
        knownCashbacks = cashbacks.map(row => cardAmount(row)).filter(value => value !== null),
        knownFees = fees.map(row => cardAmount(row)).filter(value => value !== null),
        spend = knownPurchases.reduce((sum, item) => sum + item.amount, 0),
        cashback = knownCashbacks.reduce((sum, value) => sum + value, 0),
        feeTotal = knownFees.reduce((sum, value) => sum + value, 0),
        unknownAmounts = relevant.length - knownPurchases.length - knownCashbacks.length - knownFees.length,
        identifiedMerchants = knownPurchases.filter(item => item.merchant !== 'Commerçant non renseigné').length,
        activeDays = new Set(purchases.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean)).size;

    document.querySelector('#cardPeriod').textContent = S.a ? visiblePeriodLabel() : 'Aucune période';
    document.querySelector('#cardSpend').textContent = purchases.length ? money.format(spend) : '—';
    document.querySelector('#cardSpendCount').textContent = `${purchases.length} paiement(s)`;
    document.querySelector('#cardCashback').textContent = cashbacks.length ? money.format(cashback) : money.format(0);
    document.querySelector('#cardCashbackCount').textContent = `${cashbacks.length} versement(s)`;
    document.querySelector('#cardNetCost').textContent = relevant.length ? money.format(spend + feeTotal - cashback) : '—';
    document.querySelector('#cardCashbackRate').textContent = spend ? P.format(cashback / spend) : '—';
    document.querySelector('#cardAverageSpend').textContent = knownPurchases.length ? money.format(spend / knownPurchases.length) : '—';
    document.querySelector('#cardActiveDays').textContent = activeDays ? activeDays.toLocaleString('fr-FR') : '—';
    document.querySelector('#cardFrequency').textContent = activeDays ? `${(purchases.length / activeDays).toLocaleString('fr-FR',{maximumFractionDigits:1})} paiement(s) par jour actif` : 'Aucune utilisation';

    const status = document.querySelector('#cardDataStatus'), message = document.querySelector('#cardDataMessage');
    if (!relevant.length) {
        status.textContent = 'Aucune opération';
        status.className = 'quality-status info';
        message.textContent = 'Aucune opération carte ou cashback dans la période affichée.'
    } else if (unknownAmounts) {
        status.textContent = 'Données partielles';
        status.className = 'quality-status warn';
        message.textContent = `${unknownAmounts} montant(s) sont exclus faute de devise ou de conversion fiable. ${identifiedMerchants}/${purchases.length} commerçant(s) sont identifiables.`
    } else {
        status.textContent = 'Données disponibles';
        status.className = 'quality-status ok';
        message.textContent = `${relevant.length} opération(s) détectée(s), dont ${identifiedMerchants}/${purchases.length} paiement(s) avec un libellé identifiable.`
    }

    const byMonth = new Map();
    relevant.forEach(row => {
        const month = String(row['Time (UTC)'] || '').slice(0, 7);
        if (!month) return;
        const item = byMonth.get(month) || { month, spend: 0, cashback: 0, fees: 0 };
        const amount = cardAmount(row);
        if (amount === null) return;
        if (row.Action === 'Card debit') item.spend += amount;
        else if (row.Action === 'New card cost') item.fees += amount;
        else item.cashback += amount;
        byMonth.set(month, item)
    });
    const monthly = [...byMonth.values()].sort((left, right) => left.month.localeCompare(right.month)),
        monthlyMax = Math.max(1, ...monthly.map(item => item.spend));
    document.querySelector('#cardMonthlyChart').innerHTML = monthly.length ? monthly.map(item => {
        const net = item.spend + item.fees - item.cashback, height = Math.max(3, item.spend / monthlyMax * 100);
        return `<div class="card-month" title="${e(mn(item.month))} · ${e(money.format(item.spend))}"><div class="card-bar-space"><i style="height:${height}%"></i></div><b>${e(money.format(item.spend))}</b><span>${e(mn(item.month))}</span><small>Net ${e(money.format(net))}</small></div>`
    }).join('') : '<div class="empty">Aucune dépense carte sur la période.</div>';

    const categoryTotals = new Map(), merchantTotals = new Map();
    knownPurchases.forEach(item => {
        const category = cardCategory(`${item.merchant} ${item.row.Notes || ''} ${item.row.Description || ''}`);
        categoryTotals.set(category, (categoryTotals.get(category) || 0) + item.amount);
        merchantTotals.set(item.merchant, (merchantTotals.get(item.merchant) || 0) + item.amount)
    });
    const renderBreakdown = (selector, entries) => {
        const sorted = [...entries].sort((left, right) => right[1] - left[1]), maximum = Math.max(1, ...sorted.map(item => item[1]));
        document.querySelector(selector).innerHTML = sorted.length ? sorted.slice(0, 8).map(([label, value], index) => `<div class="alloc-row"><div class="alloc-name"><span><i class="dot" style="background:${C[index%C.length]}"></i>${e(label)}</span><span>${e(money.format(value))}</span></div><div class="track"><div class="fill" style="width:${value/maximum*100}%;background:${C[index%C.length]}"></div></div></div>`).join('') : '<div class="empty">Aucune information disponible.</div>'
    };
    renderBreakdown('#cardCategories', categoryTotals);
    renderBreakdown('#cardMerchants', merchantTotals);

    const transactions = relevant.map(row => {
        const amount = cardAmount(row), merchant = cardMerchant(row), purchase = row.Action === 'Card debit', reward = /cashback/i.test(row.Action || '');
        return { row, amount, merchant, description: cardDescription(row, merchant), category: purchase ? cardCategory(`${merchant} ${row.Notes || ''} ${row.Description || ''}`) : '—', type: purchase ? 'Paiement' : reward ? 'Cashback' : 'Frais de carte' }
    }).sort((left, right) => String(right.row['Time (UTC)'] || '').localeCompare(String(left.row['Time (UTC)'] || '')));
    document.querySelector('#cardTransactionCount').textContent = `${transactions.length} opération(s)`;
    document.querySelector('#cardTransactionRows').innerHTML = transactions.slice(0, 50).map(item => `<tr><td>${formatDay(item.row['Time (UTC)'])}</td><td><span class="card-kind ${item.type === 'Cashback' ? 'reward' : item.type === 'Paiement' ? 'payment' : 'fee'}">${e(item.type)}</span></td><td><b>${e(item.merchant)}</b>${item.description ? `<small>${e(item.description)}</small>` : ''}</td><td>${e(item.category)}</td><td class="${item.type === 'Cashback' ? 'positive' : 'negative'}">${item.amount === null ? 'Non calculable' : `${item.type === 'Cashback' ? '+' : '−'}${e(money.format(item.amount))}`}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune opération carte sur la période.</td></tr>';
    maskPrivateValues()
}

function seriesBars(selector, a, key, color = '#6ea2ff') {
    a = aggregateTimeSeries(a, [key]);
    let svg = document.querySelector(selector),
        W = 760,
        H = 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        v = a.map(x => x[key]),
        max = Math.max(1, ...v),
        min = Math.min(0, ...v),
        span = max - min || 1,
        ph = H - p.t - p.b,
        zero = p.t + max / span * ph,
        bw = (W - p.l - p.r) / Math.max(1, a.length),
        hover = [],
        s = axes(W, H, p, min, max, x => Math.round(x) + '€') + `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    a.forEach((x, i) => {
        let z = x[key],
            h = Math.abs(z) / span * ph,
            X = p.l + i * bw + bw * .16,
            Y = z >= 0 ? zero - h : zero;
        const itemColor = z < 0 ? '#ff697e' : color,
            labels = { all: 'Tous les coûts', fx: 'Conversion', withholding: 'Retenues', taxes: 'Taxes', other: 'Autres coûts', value: 'Dividendes' };
        s += `<rect x="${X}" y="${Y}" width="${Math.max(3,bw*.68)}" height="${Math.max(1,h)}" rx="3" fill="${itemColor}"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
        hover.push({ x: X + bw * .34, y: p.t + (max - z) / span * ph, color: itemColor, title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [
            { label: labels[key] || 'Valeur', value: money.format(z), color: itemColor }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function toEur(r, col) {
    return baseAmount(r, col)
}

function costsView() {
    let months = Object.fromEntries(visible().map(x => [x.month, {
            month: x.month,
            all: 0,
            fx: 0,
            withholding: 0,
            taxes: 0,
            other: 0
        }])),
        wanted = new Set(Object.keys(months)),
        curr = {},
        volume = 0,
        fx = 0,
        withholding = 0,
        taxes = 0,
        other = 0,
        fxOps = 0;
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        let f = Math.abs(baseAmount(r, 'Currency conversion fee') ?? 0),
            w = Math.abs(toEur(r, 'Withholding tax') ?? 0),
            t = Math.abs(toEur(r, 'Stamp duty reserve tax') ?? 0) + Math.abs(toEur(r, 'French transaction tax') ?? 0),
            extra = (r.Action === 'New card cost' ? Math.abs(baseAmount(r, 'Total') ?? 0) : 0) + Math.abs(baseAmount(r, 'Deposit fee') ?? 0);
        fx += f;
        withholding += w;
        taxes += t;
        other += extra;
        if (f) fxOps++;
        months[m].fx += f;
        months[m].withholding += w;
        months[m].taxes += t;
        months[m].other += extra;
        months[m].all += f + w + t + extra;
        if (/Market buy|Market sell/.test(r.Action)) {
            let total = baseAmount(r, 'Total'),
                code = r['Currency (Price / share)'] || 'EUR',
                rate = n(r['Exchange rate']),
                x = curr[code] ??= {
                    code,
                    count: 0,
                    buy: 0,
                    sell: 0,
                    rates: [],
                    fees: 0
                };
            x.count++;
            if (total !== null && r.Action === 'Market buy') x.buy += total;
            else if (total !== null) x.sell += total;
            if (rate) x.rates.push(rate);
            x.fees += f;
            curr[code] = x;
            if (total !== null) volume += total
        }
    });
    let all = fx + withholding + taxes + other;
    document.querySelector('#allCosts').textContent = money.format(all);
    document.querySelector('#fxCosts').textContent = money.format(fx);
    document.querySelector('#fxOperations').textContent = `${fxOps} opérations facturées`;
    document.querySelector('#withholdingCosts').textContent = money.format(withholding);
    document.querySelector('#transactionTaxes').textContent = money.format(taxes);
    document.querySelector('#totalCostRate').textContent = volume ? (all / volume * 100).toFixed(3) + ' %' : '—';
    document.querySelector('#costPeriod').textContent = visiblePeriodLabel();
    let types = [
            ['Conversion', fx],
            ['Retenues', withholding],
            ['Taxes de transaction', taxes],
            ['Carte et frais de dépôt', other]
        ],
        max = Math.max(1, ...types.map(x => x[1]));
    document.querySelector('#costTypes').innerHTML = types.map(([label, value], i) => `<div class="alloc-row"><div class="alloc-name"><span>${label}</span><span>${money.format(value)}</span></div><div class="track"><div class="fill" style="width:${value/max*100}%;background:${C[(i+2)%C.length]}"></div></div></div>`).join('');
    document.querySelector('#currencyRows').innerHTML = Object.values(curr).sort((a, b) => b.buy + b.sell - a.buy - a.sell).map(x => {
        let avg = x.rates.length ? x.rates.reduce((s, v) => s + v, 0) / x.rates.length : 0;
        return `<tr><td><b>${e(x.code)}</b></td><td>${x.count}</td><td>${money.format(x.buy)}</td><td>${money.format(x.sell)}</td><td>${avg.toFixed(4)}</td><td>${x.rates.length?Math.min(...x.rates).toFixed(4):'—'}</td><td>${x.rates.length?Math.max(...x.rates).toFixed(4):'—'}</td><td>${money.format(x.fees)}</td></tr>`
    }).join('');
    seriesBars('#costChart', Object.values(months), document.querySelector('#costMetric').value, '#f5b955')
}

function dividendsView() {
    let wanted = new Set(visible().map(x => x.month)),
        rate = Math.max(0, Math.min(100, n(document.querySelector('#taxRate').value))) / 100,
        mode = S.taxMode || 'net',
        events = [];
    S.data.forEach(r => {
        if (!/Dividend/i.test(r.Action) || !wanted.has((r['Time (UTC)'] || '').slice(0, 7))) return;
        let net = baseAmount(r, 'Total'),
            tax = toEur(r, 'Withholding tax');
        if (net === null || tax === null) return;
        let
            gross = net + tax;
        events.push({
            date: r['Time (UTC)'],
            month: r['Time (UTC)'].slice(0, 7),
            ticker: r.Ticker || r.ISIN || 'Autres',
            name: r.Name || '',
            net,
            tax,
            gross,
            flat: gross * (1 - rate)
        })
    });
    let key = mode === 'gross' ? 'gross' : mode === 'flat' ? 'flat' : 'net',
        months = Object.fromEntries(visible().map(x => [x.month, {
            month: x.month,
            value: 0
        }])),
        payers = {};
    events.forEach(x => {
        months[x.month].value += x[key];
        let p = payers[x.ticker] ??= {
            ticker: x.ticker,
            name: x.name,
            net: 0,
            gross: 0,
            flat: 0,
            count: 0
        };
        p.net += x.net;
        p.gross += x.gross;
        p.flat += x.flat;
        p.count++;
        payers[x.ticker] = p
    });
    let net = events.reduce((s, x) => s + x.net, 0),
        tax = events.reduce((s, x) => s + x.tax, 0),
        gross = net + tax,
        total = events.reduce((s, x) => s + x[key], 0),
        openCost = S.a.lines.filter(x => x.status === 'open').reduce((s, x) => s + x.cost, 0);
    document.querySelector('#dividendModeLabel').textContent = mode === 'gross' ? 'Dividendes bruts estimés' : mode === 'flat' ? 'Après fiscalité simulée' : 'Dividendes nets encaissés';
    document.querySelector('#dividendTotal').textContent = money.format(total);
    document.querySelector('#dividendCount').textContent = `${events.length} paiements · ${visiblePeriodLabel()}`;
    document.querySelector('#dividendGross').textContent = money.format(gross);
    document.querySelector('#dividendTax').textContent = money.format(tax);
    document.querySelector('#withholdingRate').textContent = gross ? `${(tax/gross*100).toFixed(1)} % du brut estimé` : '—';
    document.querySelector('#yieldOnCost').textContent = openCost ? P.format(net / openCost) : '—';
    document.querySelector('#monthlyDividendAvg').textContent = money.format(total / Math.max(1, visible().length));
    document.querySelector('#payerCount').textContent = Object.keys(payers).length;
    let ps = Object.values(payers).sort((a, b) => b[key] - a[key]),
        max = Math.max(1, ...ps.map(x => x[key]));
    document.querySelector('#dividendPayers').innerHTML = ps.slice(0, 12).map((x, i) => `<div class="alloc-row"><div class="alloc-name"><span><b>${e(x.ticker)}</b> · ${x.count} paiements</span><span>${money.format(x[key])}</span></div><div class="track"><div class="fill" style="width:${x[key]/max*100}%;background:${C[i%C.length]}"></div></div></div>`).join('');
    let select = document.querySelector('#dividendTicker'),
        selected = select.value,
        opts = ['<option value="all">Tous les instruments</option>', ...ps.map(x => `<option value="${e(x.ticker)}">${e(x.ticker)}</option>`)];
    select.innerHTML = opts.join('');
    if (ps.some(x => x.ticker === selected)) select.value = selected;
    let filter = select.value;
    document.querySelector('#dividendRows').innerHTML = [...events].filter(x => filter === 'all' || x.ticker === filter).sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${new Date(x.date).toLocaleDateString('fr-FR')}</td><td><b>${e(x.ticker)}</b></td><td>${e(x.name)}</td><td>${money.format(x.gross)}</td><td>${money.format(x.tax)}</td><td>${money.format(x.net)}</td><td>${money.format(x.flat)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Aucun dividende</td></tr>';
    seriesBars('#dividendChart', Object.values(months), 'value', '#35d39e')
}

function taxData() {
    let year = document.querySelector('#taxYear').value,
        sales = [],
        divNet = 0,
        divTax = 0,
        interest = 0,
        excluded = 0;
    S.data.forEach(r => {
        if (!(r['Time (UTC)'] || '').startsWith(year)) return;
        if (r.Action === 'Market sell') {
            let result = baseAmount(r, 'Result'),
                proceeds = baseAmount(r, 'Total');
            if (result === null || proceeds === null) {
                excluded++;
                return
            }
            sales.push({
                date: r['Time (UTC)'],
                ticker: r.Ticker || r.ISIN || 'Autres',
                proceeds,
                cost: Math.max(0, proceeds - result),
                result
            })
        } else if (/Dividend/i.test(r.Action)) {
            const net = baseAmount(r, 'Total'), tax = toEur(r, 'Withholding tax');
            if (net === null || tax === null) excluded++;
            else {
                divNet += net;
                divTax += tax
            }
        } else if (/Interest/i.test(r.Action)) {
            const value = baseAmount(r, 'Total');
            if (value === null) excluded++;
            else interest += value
        }
    });
    let gains = sales.reduce((s, x) => s + Math.max(0, x.result), 0),
        losses = Math.abs(sales.reduce((s, x) => s + Math.min(0, x.result), 0));
    return {
        year,
        sales,
        divNet,
        divTax,
        divGross: divNet + divTax,
        interest,
        gains,
        losses,
        net: gains - losses,
        excluded
    }
}

function csvDownload(name, rows) {
    let text = rows.map(row => row.map(x => `"${String(x??'').replaceAll('"','""')}"`).join(';')).join('\n'),
        blob = new Blob(['\ufeff' + text], {
            type: 'text/csv;charset=utf-8'
        }),
        url = URL.createObjectURL(blob),
        a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url)
}

function taxView() {
    let d = taxData(),
        declarationYear = d.year ? Number(d.year) + 1 : null,
        campaign = document.querySelector('#taxCampaignLabel');
    campaign.textContent = declarationYear ? `Déclaration ${declarationYear} · revenus ${d.year}` : 'Importez des opérations pour choisir une déclaration';
    val('#taxDivGross', d.divGross);
    val('#taxInterest', d.interest);
    val('#taxGains', d.gains);
    val('#taxLosses', -d.losses);
    val('#taxNetCapital', d.net);
    let warning = document.querySelector('#taxWarning');
    warning.innerHTML = declarationYear
        ? `Vous préparez la <b>déclaration ${declarationYear}</b> portant sur les <b>revenus et cessions de ${d.year}</b>. Vérifiez d’abord les montants déjà préremplis et tout récapitulatif fourni par le courtier.${d.excluded ? ` <b>Calcul incomplet :</b> ${d.excluded} opération(s) sans conversion fiable sont exclues ; aucun montant concerné ne doit être recopié avant correction.` : ''} Les opérations proches du 1er janvier sont classées selon « Time (UTC) ».`
        : 'Importez un historique pour préparer une année de déclaration.';
    let rows = [];
    if (d.divGross) rows.push([
        `Dividendes nets encaissés (${S.activeSource === 'api' ? 'API' : 'CSV'})`, '2047 si revenu étranger ; report 2DC si applicable', d.divNet,
        'Comparer au préremplissage et au relevé annuel. Ne pas confondre ce net encaissé avec le brut fiscal à déclarer.', 'À contrôler'
    ]);
    if (d.interest) rows.push([
        'Intérêts', '2047 si revenu étranger ; report 2TR si applicable', d.interest,
        'Comparer au préremplissage. Vérifier notamment les intérêts sur espèces et le prêt de titres.', 'À contrôler'
    ]);
    if (d.divTax) rows.push([
        'Retenue payée à l’étranger', '2047 puis 8VL si un crédit conventionnel est applicable', d.divTax,
        'Ne pas recopier automatiquement : contrôler le pays, la convention et le plafond du crédit d’impôt.', 'À confirmer'
    ]);
    if (d.sales.length) rows.push([
        d.net >= 0 ? 'Plus-value nette de cessions' : 'Moins-value nette de cessions',
        d.net >= 0 ? '2042-C · case 3VG' : '2042-C · case 3VH', Math.abs(d.net),
        `${d.sales.length} cession(s) détectée(s). Contrôler le prix de revient et les opérations sur titres avant saisie.`, 'À contrôler'
    ]);
    rows.push([
        'Compte détenu à l’étranger', '3916 / 3916-bis', null,
        'Vérifier chaque année si le compte Trading 212 doit être déclaré, même sans revenu ni cession.', 'Selon situation'
    ]);
    if (!d.year) rows = [];
    S.taxRows = rows;
    document.querySelector('#taxMatrix').innerHTML = rows.map(x => `<tr><td><b>${e(x[0])}</b></td><td>${e(x[1])}</td><td>${x[2]===null?'Aucun montant':money.format(Math.round(x[2]))}</td><td>${e(x[3])}</td><td><span class="confidence ${x[4]==='À contrôler'?'medium':'low'}">${e(x[4])}</span></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune opération disponible pour cette année.</td></tr>';
    let checks = [
        [`Bonne année`, declarationYear ? `Je remplis la déclaration ${declarationYear} avec les opérations de ${d.year}.` : 'Je sélectionne une année de revenus importée.'],
        ['Préremplissage', 'Je compare les dividendes et intérêts déjà affichés par impots.gouv.fr avant toute modification.'],
        ['Document du courtier', 'Je compare le relevé fiscal ou annuel disponible, sans supposer qu’il s’agit d’un IFU français.'],
        ['Ventes de titres', 'Je contrôle le résultat net des cessions, qui n’est normalement pas prérempli.'],
        ['Compte étranger', 'Je vérifie l’obligation 3916 / 3916-bis selon le pays de l’entité qui tient mon compte.'],
        ['Anomalies', d.excluded ? `${d.excluded} opération(s) sont exclues : je ne valide pas les montants avant correction.` : 'Aucune opération non convertible n’est exclue pour cette année.']
    ];
    document.querySelector('#taxChecklist').innerHTML = checks.map(x => `<div class="check"><b>□ ${x[0]}</b><span>${x[1]}</span></div>`).join('');
    document.querySelector('#taxSales').innerHTML = [...d.sales].sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${new Date(x.date).toLocaleDateString('fr-FR')}</td><td><b>${e(x.ticker)}</b></td><td>${money.format(x.proceeds)}</td><td>${money.format(x.cost)}</td><td class="positive">${x.result>0?money.format(x.result):'—'}</td><td class="negative">${x.result<0?money.format(Math.abs(x.result)):'—'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Aucune cession détectée pour cette année.</td></tr>';
    S.taxDetail = d
}

function projectionInputs() {
    return {
        initial: Math.max(0, n(document.querySelector('#projectionInitial').value)),
        monthly: Math.max(0, n(document.querySelector('#projectionMonthly').value)),
        years: Math.max(1, n(document.querySelector('#projectionYears').value)),
        low: n(document.querySelector('#returnLow').value),
        base: n(document.querySelector('#returnBase').value),
        high: n(document.querySelector('#returnHigh').value),
        fees: Math.max(0, n(document.querySelector('#projectionFees').value)),
        inflation: Math.max(0, n(document.querySelector('#projectionInflation').value)),
        tax: Math.max(0, Math.min(100, n(document.querySelector('#projectionTax').value))) / 100,
        target: Math.max(0, n(document.querySelector('#projectionTarget').value)),
        withdrawal: Math.max(0, n(document.querySelector('#withdrawalRate').value)) / 100
    }
}

function simulateProjection(initial, monthly, years, annualReturn, fees, tax, inflation) {
    let balance = initial,
        contributions = initial,
        netAnnualRate = Math.max(-99, annualReturn - fees) / 100,
        monthlyRate = Math.pow(1 + netAnnualRate, 1 / 12) - 1,
        rows = [{
            year: 0,
            balance,
            contributions,
            gains: 0,
            afterTax: balance,
            real: balance
        }];
    for (let month = 1; month <= years * 12; month++) {
        balance = balance * (1 + monthlyRate) + monthly;
        contributions += monthly;
        if (month % 12 === 0) {
            let year = month / 12,
                gains = balance - contributions,
                afterTax = balance - Math.max(0, gains) * tax,
                real = afterTax / Math.pow(1 + inflation / 100, year);
            rows.push({
                year,
                balance,
                contributions,
                gains,
                afterTax,
                real
            })
        }
    }
    return rows
}

function projectionChart(series) {
    let svg = document.querySelector('#projectionChart'),
        W = 820,
        H = 400,
        p = { l: 65, r: 20, t: 24, b: 40 },
        all = Object.values(series).flat(),
        max = Math.max(1, ...all.map(x => x.afterTax)),
        years = series.base.length - 1,
        X = year => p.l + year / Math.max(1, years) * (W - p.l - p.r),
        Y = value => p.t + (max - value) / max * (H - p.t - p.b),
        out = axes(W, H, p, 0, max, value => value >= 1e6 ? (value / 1e6).toFixed(1) + 'M€' : Math.round(value / 1000) + 'k€'),
        settings = [['low', '#f5b955'], ['base', '#6ea2ff'], ['high', '#35d39e']];
    settings.forEach(([key, color]) => {
        let points = series[key].map(x => `${X(x.year)},${Y(x.afterTax)}`).join(' ');
        out += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${key==='base'?3:2}" stroke-linejoin="round"/>`;
        series[key].forEach(x => {
            if (x.year === 0 || x.year === years || x.year % Math.max(1, Math.ceil(years / 8)) === 0) {
                out += `<circle cx="${X(x.year)}" cy="${Y(x.afterTax)}" r="3" fill="${color}"/>`
            }
        })
    });
    let tick = Math.max(1, Math.ceil(years / 8));
    for (let year = 0; year <= years; year += tick) out += `<text x="${X(year)}" y="${H-13}" text-anchor="middle" fill="#7e8caa" font-size="10">${year} ans</text>`;
    if (years % tick) out += `<text x="${X(years)}" y="${H-13}" text-anchor="middle" fill="#7e8caa" font-size="10">${years} ans</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
    enableChartHover(svg, series.base.map((point, index) => ({
        x: X(point.year),
        y: Y(point.afterTax),
        color: '#6ea2ff',
        title: point.year ? `Année ${point.year}` : 'Aujourd’hui',
        rows: [
            { label: 'Prudent', value: money.format(series.low[index].afterTax), color: '#f5b955' },
            { label: 'Central', value: money.format(point.afterTax), color: '#6ea2ff' },
            { label: 'Dynamique', value: money.format(series.high[index].afterTax), color: '#35d39e' },
            { label: 'Versements', value: money.format(point.contributions), color: '#a88bff' }
        ]
    })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

const strategicTargets = {
    'IE00BYVQ9F29': 15,
    'NL0011683594': 20,
    'IE00BM67HM91': 5,
    'IE00BDFBTQ78': 5,
    'IE00BGYWFS63': 20,
    'LU0290357176': 5,
    'IE000JXFRNI0': 9,
    'LU1645380442': 6,
    'IE00B4ND3602': 10,
    'IE00BZ1NCS44': 5
};

function rebalancePositions() {
    const currency = S.live?.account?.currency || S.baseCurrency || 'EUR';
    if (S.activeSource === 'api' && S.live?.connected && Array.isArray(S.live.positions)) {
        let excluded = 0;
        const lines = S.live.positions.map(position => {
            const instrument = position.instrument || {}, value = finiteApiNumber(position.walletImpact?.currentValue), price = finiteApiNumber(position.currentPrice);
            if (value === null || value < 0) {
                excluded++;
                return null
            }
            return {
                key: String(instrument.isin || instrument.ticker || ''),
                ticker: String(instrument.ticker || instrument.isin || '—'),
                isin: String(instrument.isin || ''),
                name: String(instrument.name || ''),
                value,
                price,
                quantity: finiteApiNumber(position.quantity),
                instrumentCurrency: instrument.currency || currency
            }
        }).filter(line => line?.key);
        return { source: 'api', currency, cash: Math.max(0, finiteApiNumber(S.live.account?.cash?.availableToTrade) || 0), lines, excluded }
    }
    const sourceRows = new Map();
    S.data.forEach(row => {
        const ticker = String(row.Ticker || row.ISIN || '');
        if (ticker) sourceRows.set(ticker, row)
    });
    const lines = (S.a?.lines || []).filter(line => line.reliable && line.status === 'open' && finiteApiNumber(line.cost) !== null && line.cost >= 0).map(line => {
        const row = sourceRows.get(String(line.ticker)) || {};
        return {
            key: String(row.ISIN || line.ticker),
            ticker: String(line.ticker),
            isin: String(row.ISIN || ''),
            name: String(line.name || row.Name || ''),
            value: Number(line.cost),
            price: null,
            quantity: finiteApiNumber(line.qty),
            instrumentCurrency: S.baseCurrency
        }
    });
    return { source: 'csv', currency: S.baseCurrency || 'EUR', cash: 0, lines, excluded: 0 }
}

function calculateRebalancePlan(lines, targets, budget, mode, minimum) {
    const currentTotal = lines.reduce((sum, line) => sum + line.value, 0), targetTotal = lines.reduce((sum, line) => sum + targets[line.key], 0),
        valid = lines.length > 0 && currentTotal > 0 && lines.every(line => Number.isFinite(targets[line.key]) && targets[line.key] >= 0) && Math.abs(targetTotal - 100) <= .01,
        finalBase = currentTotal + budget;
    let trades = new Map(lines.map(line => [line.key, 0]));
    if (valid && mode === 'full') {
        lines.forEach(line => trades.set(line.key, targets[line.key] / 100 * finalBase - line.value))
    } else if (valid && mode === 'buy' && budget > 0) {
        const deficits = lines.map(line => ({ key: line.key, value: Math.max(0, targets[line.key] / 100 * finalBase - line.value) })), totalDeficit = deficits.reduce((sum, item) => sum + item.value, 0), scale = totalDeficit ? Math.min(1, budget / totalDeficit) : 0;
        deficits.forEach(item => trades.set(item.key, item.value * scale))
    }
    trades.forEach((value, key) => {
        if (Math.abs(value) < minimum) trades.set(key, 0)
    });
    if (valid && mode === 'full') {
        const buys = [...trades.values()].reduce((sum, value) => sum + Math.max(0, value), 0), sells = [...trades.values()].reduce((sum, value) => sum + Math.max(0, -value), 0), funds = budget + sells;
        if (buys > funds && buys > 0) trades.forEach((value, key) => trades.set(key, value > 0 ? value * funds / buys : value))
    }
    const rows = lines.map(line => ({ ...line, target: targets[line.key], trade: trades.get(line.key) || 0 })), investedAfter = rows.reduce((sum, line) => sum + line.value + line.trade, 0);
    rows.forEach(line => {
        line.currentWeight = currentTotal ? line.value / currentTotal : null;
        line.projectedValue = line.value + line.trade;
        line.projectedWeight = investedAfter ? line.projectedValue / investedAfter : null;
        line.drift = line.currentWeight === null ? null : line.target / 100 - line.currentWeight
    });
    const buys = rows.reduce((sum, line) => sum + Math.max(0, line.trade), 0), sells = rows.reduce((sum, line) => sum + Math.max(0, -line.trade), 0),
        driftBefore = valid ? rows.reduce((sum, line) => sum + Math.abs(line.currentWeight - line.target / 100), 0) / 2 : null,
        driftAfter = valid ? rows.reduce((sum, line) => sum + Math.abs(line.projectedWeight - line.target / 100), 0) / 2 : null;
    return { valid, targetTotal, currentTotal, finalBase, buys, sells, residualCash: budget + sells - buys, driftBefore, driftAfter, rows }
}

function setRebalanceTargets(values) {
    const portfolio = rebalancePositions();
    const proposed = portfolio.lines.map((line, index) => Math.max(0, Number(values(line, index, portfolio.lines)) || 0)), total = proposed.reduce((sum, value) => sum + value, 0);
    let assigned = 0;
    portfolio.lines.forEach((line, index) => {
        let value = Math.round(proposed[index] * 100) / 100;
        if (index === portfolio.lines.length - 1 && Math.abs(total - 100) <= .01) value = Math.max(0, Math.round((100 - assigned) * 100) / 100);
        S.rebalanceTargets[line.key] = value;
        assigned += value
    });
    rebalanceView()
}

function rebalanceView() {
    const body = document.querySelector('#rebalanceRows');
    if (!body) return;
    const portfolio = rebalancePositions(), total = portfolio.lines.reduce((sum, line) => sum + line.value, 0), useCash = document.querySelector('#rebalanceUseCash'),
        contribution = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceContribution').value) || 0), minimum = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceMinimum').value) || 0),
        mode = document.querySelector('#rebalanceMode').value;
    useCash.disabled = portfolio.source !== 'api' || portfolio.cash <= 0;
    if (useCash.disabled) useCash.checked = false;
    const allTargetsMissing = portfolio.lines.length > 0 && portfolio.lines.every(line => !Number.isFinite(S.rebalanceTargets[line.key]));
    let assignedDefault = 0;
    portfolio.lines.forEach((line, index) => {
        if (!Number.isFinite(S.rebalanceTargets[line.key])) {
            const raw = total ? line.value / total * 100 : 0;
            S.rebalanceTargets[line.key] = allTargetsMissing && index === portfolio.lines.length - 1 ? Math.max(0, Math.round((100 - assignedDefault) * 100) / 100) : Math.round(raw * 100) / 100
        }
        assignedDefault += S.rebalanceTargets[line.key]
    });
    const budget = contribution + (useCash.checked ? portfolio.cash : 0), plan = calculateRebalancePlan(portfolio.lines, S.rebalanceTargets, budget, mode, minimum), currency = portfolio.currency;
    const source = document.querySelector('#rebalanceSource'), status = document.querySelector('#rebalanceStatus'), notice = document.querySelector('#rebalanceNotice');
    source.textContent = portfolio.source === 'api' ? `Source : valeurs de marché API · ${portfolio.lines.length} position(s) ouverte(s) · liquidités disponibles ${apiCurrency(portfolio.cash, currency)}` : `Source : coûts restants CSV · ${portfolio.lines.length} position(s) ouverte(s) · pondérations de marché indisponibles`;
    status.textContent = !portfolio.lines.length ? 'Aucune position ouverte' : plan.valid ? portfolio.source === 'api' ? 'Calcul de marché disponible' : 'Approximation au coût' : `Cibles à corriger : ${plan.targetTotal.toLocaleString('fr-FR',{maximumFractionDigits:2})} %`;
    status.className = `quality-status ${!portfolio.lines.length ? 'info' : plan.valid && portfolio.source === 'api' ? 'ok' : 'warn'}`;
    notice.textContent = portfolio.excluded ? `${portfolio.excluded} position(s) API sans valeur exploitable sont exclues et signalées ; aucun montant nul n’a été substitué.` : portfolio.source === 'api' ? 'Les recommandations utilisent les valeurs actuelles de Trading 212. Elles restent indicatives et aucun ordre n’est envoyé.' : 'Sans API, les coûts restants servent uniquement d’approximation. Connectez Trading 212 pour obtenir les poids de marché actuels.';
    document.querySelector('#rebalanceCurrentValue').textContent = portfolio.lines.length ? apiCurrency(plan.currentTotal, currency) : '—';
    document.querySelector('#rebalanceBudget').textContent = portfolio.lines.length ? apiCurrency(budget, currency) : '—';
    document.querySelector('#rebalanceBuys').textContent = plan.valid ? apiCurrency(plan.buys, currency) : '—';
    document.querySelector('#rebalanceSells').textContent = plan.valid ? apiCurrency(plan.sells, currency) : '—';
    document.querySelector('#rebalanceDriftBefore').textContent = plan.driftBefore === null ? '—' : P.format(plan.driftBefore);
    document.querySelector('#rebalanceDriftAfter').textContent = plan.driftAfter === null ? '—' : P.format(plan.driftAfter);
    document.querySelector('#rebalanceTargetTotal').textContent = `Cibles : ${plan.targetTotal.toLocaleString('fr-FR',{maximumFractionDigits:2})} %`;
    document.querySelector('#rebalancePlanDetail').textContent = !plan.valid ? 'La somme des pondérations doit être égale à 100 %.' : `${mode === 'buy' ? 'Achats uniquement' : 'Achats et ventes'} · trésorerie non utilisée projetée : ${apiCurrency(plan.residualCash, currency)}`;
    body.innerHTML = plan.rows.map(line => {
        const action = !plan.valid || Math.abs(line.trade) < .005 ? 'hold' : line.trade > 0 ? 'buy' : 'sell', label = action === 'buy' ? 'Acheter' : action === 'sell' ? 'Vendre' : 'Conserver',
            impliedUnitValue = portfolio.source === 'api' && line.quantity && line.quantity > 0 && line.value > 0 ? line.value / line.quantity : null,
            units = plan.valid && impliedUnitValue ? line.trade / impliedUnitValue : null;
        return `<tr><td><b>${e(line.ticker)}</b><br><small>${e(line.name || line.isin)}</small></td><td>${apiCurrency(line.value,currency)}</td><td>${line.currentWeight === null ? '—' : P.format(line.currentWeight)}</td><td><span class="input-suffix"><input class="rebalance-target" data-rebalance-key="${e(line.key)}" type="number" min="0" max="100" step="0.1" value="${Number(line.target).toFixed(2)}"><i>%</i></span></td><td class="${line.drift === null ? '' : line.drift >= 0 ? 'positive' : 'negative'}">${line.drift === null ? '—' : P.format(line.drift)}</td><td><span class="rebalance-action ${action}">${label}</span></td><td class="${line.trade > 0 ? 'positive' : line.trade < 0 ? 'negative' : ''}">${plan.valid ? apiCurrency(Math.abs(line.trade),currency) : '—'}</td><td>${units === null ? '—' : `${units > 0 ? '+' : '−'}${Math.abs(units).toLocaleString('fr-FR',{maximumFractionDigits:6})}`}</td><td>${line.projectedWeight === null ? '—' : P.format(line.projectedWeight)}</td></tr>`
    }).join('') || '<tr><td colspan="9" class="empty">Aucune position ouverte disponible.</td></tr>';
    maskPrivateValues()
}

function projectionView() {
    let q = projectionInputs(),
        series = {
            low: simulateProjection(q.initial, q.monthly, q.years, q.low, q.fees, q.tax, q.inflation),
            base: simulateProjection(q.initial, q.monthly, q.years, q.base, q.fees, q.tax, q.inflation),
            high: simulateProjection(q.initial, q.monthly, q.years, q.high, q.fees, q.tax, q.inflation)
        },
        last = series.base.at(-1);
    document.querySelector('#projectionYearsLabel').textContent = q.years;
    val('#projectionFinal', last.afterTax);
    val('#projectionReal', last.real);
    val('#projectionContrib', last.contributions);
    val('#projectionGains', last.gains);
    val('#projectionIncome', last.afterTax * q.withdrawal / 12);
    document.querySelector('#withdrawalLabel').textContent = `Avec un retrait annuel de ${(q.withdrawal*100).toFixed(1)} %`;
    let goalSeries = simulateProjection(q.initial, q.monthly, 100, q.base, q.fees, q.tax, q.inflation),
        goal = goalSeries.find(x => x.afterTax >= q.target);
    document.querySelector('#projectionGoal').textContent = goal ? `${goal.year} ans` : '> 100 ans';
    document.querySelector('#projectionGoalDetail').textContent = `Objectif ${money.format(q.target)}`;
    projectionChart(series);
    document.querySelector('#projectionRows').innerHTML = series.base.slice(1).map(x => `<tr><td><b>${x.year}</b></td><td>${money.format(x.balance)}</td><td>${money.format(x.contributions)}</td><td class="${x.gains>=0?'positive':'negative'}">${money.format(x.gains)}</td><td>${money.format(x.afterTax)}</td><td>${money.format(x.real)}</td></tr>`).join('');
    let horizons = [5, 10, 15, 20, 30, 40],
        returns = [2, 4, 6, 8, 10],
        cells = returns.flatMap(rate => horizons.map(years => simulateProjection(q.initial, q.monthly, years, rate, q.fees, q.tax, q.inflation).at(-1).afterTax)),
        max = Math.max(1, ...cells),
        index = 0;
    document.querySelector('#sensitivityTable').innerHTML = `<thead><tr><th>Rendement</th>${horizons.map(x=>`<th>${x} ans</th>`).join('')}</tr></thead><tbody>${returns.map(rate=>`<tr><td><b>${rate} %</b></td>${horizons.map(()=>{let value=cells[index++],alpha=.12+.68*value/max;return`<td style="background:rgba(110,162,255,${alpha})">${value>=1e6?(value/1e6).toFixed(2)+' M€':Math.round(value/1000)+' k€'}</td>`}).join('')}</tr>`).join('')}</tbody>`
}

function resetProjection() {
    let months = Math.max(1, S.a?.months.length || 1),
        flows = externalFlowSummary(S.data);
    if (Number.isFinite(S.a?.capital)) document.querySelector('#projectionInitial').value = Math.max(0, S.a.capital).toFixed(2);
    if (!flows.unavailable) document.querySelector('#projectionMonthly').value = Math.max(0, flows.deposits / months).toFixed(2);
    projectionView()
}

function realizedInsights() {
    let wanted = new Set(visible().map(x => x.month)),
        trades = [],
        byLine = {};
    S.data.forEach(r => {
        if (r.Action !== 'Market sell' || !wanted.has((r['Time (UTC)'] || '').slice(0, 7))) return;
        let result = baseAmount(r, 'Result'),
            proceeds = baseAmount(r, 'Total');
        if (result === null || proceeds === null) return;
        let
            cost = Math.max(0, proceeds - result),
            ticker = r.Ticker || r.ISIN || 'Autres',
            trade = {
                ticker,
                name: r.Name || ticker,
                result,
                cost,
                pct: cost ? result / cost : 0,
                date: r['Time (UTC)']
            };
        trades.push(trade);
        let x = byLine[ticker] ??= {
            ticker,
            name: trade.name,
            result: 0,
            cost: 0,
            count: 0,
            wins: 0
        };
        x.result += result;
        x.cost += cost;
        x.count++;
        if (result > 0) x.wins++;
        byLine[ticker] = x
    });
    let cost = trades.reduce((s, x) => s + x.cost, 0),
        result = trades.reduce((s, x) => s + x.result, 0),
        wins = trades.filter(x => x.result > 0),
        losses = trades.filter(x => x.result < 0),
        avgWin = wins.length ? wins.reduce((s, x) => s + x.result, 0) / wins.length : 0,
        avgLoss = losses.length ? losses.reduce((s, x) => s + x.result, 0) / losses.length : 0,
        winRate = trades.length ? wins.length / trades.length : 0,
        payoff = avgLoss ? avgWin / Math.abs(avgLoss) : 0,
        expectancy = trades.length ? result / trades.length : 0,
        ordered = [...trades].sort((a, b) => b.result - a.result);
    val('#realizedPct', cost ? result / cost : 0, true);
    val('#tradeWinRate', winRate, true);
    val('#avgWin', avgWin);
    val('#avgLoss', avgLoss);
    document.querySelector('#payoff').textContent = payoff ? payoff.toFixed(2) : '—';
    val('#expectancy', expectancy);
    document.querySelector('#tradeCount').textContent = `${wins.length} gagnantes sur ${trades.length} ventes`;
    let tradeLabel = x => x ? `${e(x.ticker)} <span class="${x.result>=0?'positive':'negative'}">${money.format(x.result)} · ${P.format(x.pct)}</span>` : '—';
    document.querySelector('#bestTrade').innerHTML = tradeLabel(ordered[0]);
    document.querySelector('#worstTrade').innerHTML = tradeLabel(ordered.at(-1));
    let lines = Object.values(byLine).sort((a, b) => b.result - a.result),
        max = Math.max(1, ...lines.map(x => Math.abs(x.result)));
    document.querySelector('#realizedAttribution').innerHTML = lines.map(x => {
        let rp = x.cost ? x.result / x.cost : 0;
        return `<div class="alloc-row"><div class="alloc-name"><span><b>${e(x.ticker)}</b> · ${x.wins}/${x.count} ventes positives</span><span class="${x.result>=0?'positive':'negative'}">${money.format(x.result)} · ${P.format(rp)}</span></div><div class="track"><div class="fill" style="width:${Math.abs(x.result)/max*100}%;background:${x.result>=0?'#35d39e':'#ff697e'}"></div></div></div>`
    }).join('') || '<div class="empty">Aucune vente sur cette période</div>'
}

function median(values) {
    const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
    if (!ordered.length) return null;
    const middle = Math.floor(ordered.length / 2);
    return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}

function profileInstrumentKey(item) {
    return String(item?.ISIN || item?.isin || item?.instrument?.isin || item?.Ticker || item?.ticker || item?.instrument?.ticker || '').trim().toUpperCase()
}

function profilePortfolioState() {
    if (S.activeSource !== 'api') return { positions: [], totalValue: null, currency: S.baseCurrency, date: '' };
    const hasLivePositions = Array.isArray(S.live?.positions), livePositions = hasLivePositions ? S.live.positions : [];
    if (hasLivePositions && S.live?.connected) {
        const positions = livePositions.map(position => ({
            key: profileInstrumentKey(position),
            ticker: String(position.instrument?.ticker || position.instrument?.isin || '—'),
            value: finiteApiNumber(position.walletImpact?.currentValue),
            type: String(metadataByTicker().get(String(position.instrument?.ticker || ''))?.type || position.instrument?.type || '')
        })).filter(position => position.value !== null && position.value >= 0);
        return {
            positions,
            totalValue: finiteApiNumber(accountTotalValue()),
            currency: S.live?.account?.currency || S.baseCurrency,
            date: String(S.live?.syncedAt || '').slice(0, 10)
        }
    }
    const latest = rawSnapshotPoints().at(-1);
    if (!latest) return { positions: [], totalValue: null, currency: S.baseCurrency, date: '' };
    return {
        positions: (latest.positions || []).map(position => ({
            key: profileInstrumentKey(position),
            ticker: String(position.ticker || position.isin || '—'),
            value: finiteApiNumber(position.currentValue),
            type: ''
        })).filter(position => position.value !== null && position.value >= 0),
        totalValue: finiteApiNumber(latest.totalValue),
        currency: latest.currency || S.baseCurrency,
        date: String(latest.date || latest.syncedAt || '').slice(0, 10)
    }
}

function profileXirr(cashflows) {
    const valid = cashflows.filter(flow => flow.date instanceof Date && !Number.isNaN(flow.date.getTime()) && Number.isFinite(flow.value));
    if (valid.length < 2 || !valid.some(flow => flow.value < 0) || !valid.some(flow => flow.value > 0)) return null;
    const origin = valid.reduce((first, flow) => flow.date < first ? flow.date : first, valid[0].date),
        npv = rate => valid.reduce((sum, flow) => sum + flow.value / (1 + rate) ** ((flow.date - origin) / 31_536_000_000), 0);
    let low = -.9999, high = 1, lowValue = npv(low), highValue = npv(high);
    while (lowValue * highValue > 0 && high < 1_000_000) {
        high = high * 2 + 1;
        highValue = npv(high)
    }
    if (!Number.isFinite(lowValue) || !Number.isFinite(highValue) || lowValue * highValue > 0) return null;
    for (let iteration = 0; iteration < 200; iteration++) {
        const middle = (low + high) / 2,
            middleValue = npv(middle);
        if (!Number.isFinite(middleValue)) return null;
        if (Math.abs(middleValue) < .000001) return middle;
        if (lowValue * middleValue > 0) {
            low = middle;
            lowValue = middleValue
        } else high = middle
    }
    return (low + high) / 2
}

function profilePerformance(portfolio) {
    const coverage = coverageDiagnostics(), from = coverage.mode === 'baseline' ? S.openingBalance.date : '',
        rows = S.data.filter(row => !from || String(row['Time (UTC)'] || '').slice(0, 10) >= from),
        flows = externalFlowSummary(rows), opening = coverage.mode === 'baseline' ? n(S.openingBalance.value) : 0,
        fundingBase = opening + flows.net,
        gain = portfolio.totalValue !== null && !flows.unavailable && flows.flows.length ? portfolio.totalValue - fundingBase : null,
        simpleReturn = gain !== null && fundingBase > 0 ? gain / fundingBase : null,
        cashflows = [];
    if (opening > 0) cashflows.push({ date: new Date(`${from}T12:00:00Z`), value: -opening });
    rows.forEach(row => {
        const flow = signedExternalFlow(row), day = String(row['Time (UTC)'] || '').slice(0, 10);
        if (flow && flow !== null && day) cashflows.push({ date: new Date(`${day}T12:00:00Z`), value: -flow })
    });
    if (portfolio.totalValue !== null && portfolio.date) cashflows.push({ date: new Date(`${portfolio.date}T12:00:00Z`), value: portfolio.totalValue });
    return {
        coverage,
        flows,
        fundingBase,
        gain,
        simpleReturn,
        xirr: flows.unavailable ? null : profileXirr(cashflows),
        cashflowCount: cashflows.length,
        qualified: coverage.mode === 'complete' || coverage.mode === 'baseline'
    }
}

function profileTradingMetrics() {
    const trades = S.data.filter(row => ['Market buy', 'Market sell'].includes(row.Action) && row['Time (UTC)'])
            .sort((left, right) => new Date(left['Time (UTC)']) - new Date(right['Time (UTC)'])),
        first = trades.length ? new Date(trades[0]['Time (UTC)']) : null,
        last = trades.length ? new Date(trades.at(-1)['Time (UTC)']) : null,
        elapsedMonths = first && last ? Math.max(1, (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth() + 1) : 0,
        activeMonths = new Set(), activeDays = new Set(), activeWeeks = new Set(), sales = [];
    trades.forEach(row => {
        const date = new Date(row['Time (UTC)']), day = String(row['Time (UTC)']).slice(0, 10);
        activeMonths.add(day.slice(0, 7));
        activeDays.add(day);
        const week = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
        week.setUTCDate(week.getUTCDate() - (week.getUTCDay() + 6) % 7);
        activeWeeks.add(week.toISOString().slice(0, 10));
        if (row.Action !== 'Market sell') return;
        const result = baseAmount(row, 'Result'), proceeds = baseAmount(row, 'Total');
        if (result === null || proceeds === null) return;
        const cost = Math.max(0, proceeds - result);
        sales.push({ result, returnPct: cost > 0 ? result / cost : null })
    });
    const elapsedWeeks = first && last ? Math.max(1, Math.floor((last - first) / 604_800_000) + 1) : 0,
        returns = sales.map(sale => sale.returnPct).filter(Number.isFinite),
        wins = sales.filter(sale => sale.result > 0).length,
        knownMonths = (S.a?.months || []).filter(month => !month.unknownAmounts),
        positiveMonths = knownMonths.filter(month => month.pnl > 0).length;
    return {
        count: trades.length,
        first,
        last,
        elapsedMonths,
        activeMonths: activeMonths.size,
        activeDays: activeDays.size,
        activeWeeks: activeWeeks.size,
        elapsedWeeks,
        tradesPerMonth: elapsedMonths ? trades.length / elapsedMonths : null,
        activeDaysPerMonth: elapsedMonths ? activeDays.size / elapsedMonths : null,
        saleCount: sales.length,
        wins,
        winRate: sales.length ? wins / sales.length : null,
        meanReturn: returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : null,
        medianReturn: median(returns),
        knownMonths: knownMonths.length,
        positiveMonths,
        positiveMonthRate: knownMonths.length ? positiveMonths / knownMonths.length : null
    }
}

function profileHoldingMetrics(portfolio) {
    const corporateActions = new Set(['Stock distribution', 'Stock split open', 'Stock split close']),
        excluded = new Set(S.data.filter(row => corporateActions.has(row.Action)).map(profileInstrumentKey)), lots = new Map();
    let closedQuantity = 0, closedQuantityDays = 0, matchedSales = 0, eligibleSales = 0, unmatchedQuantity = 0;
    [...S.data].sort((left, right) => new Date(left['Time (UTC)']) - new Date(right['Time (UTC)'])).forEach(row => {
        const key = profileInstrumentKey(row), quantity = n(row['No. of shares']), date = new Date(row['Time (UTC)']);
        if (!key || excluded.has(key) || !Number.isFinite(date.getTime()) || quantity <= 0) return;
        if (row.Action === 'Market buy') {
            if (!lots.has(key)) lots.set(key, []);
            lots.get(key).push({ quantity, date })
        } else if (row.Action === 'Market sell') {
            eligibleSales++;
            let remaining = quantity, matched = 0;
            const queue = lots.get(key) || [];
            while (remaining > 1e-10 && queue.length) {
                const lot = queue[0], used = Math.min(lot.quantity, remaining), days = Math.max(0, (date - lot.date) / 86_400_000);
                closedQuantity += used;
                closedQuantityDays += used * days;
                matched += used;
                lot.quantity -= used;
                remaining -= used;
                if (lot.quantity <= 1e-10) queue.shift()
            }
            if (matched > 0) matchedSales++;
            unmatchedQuantity += Math.max(0, remaining)
        }
    });
    const asOf = portfolio.date ? new Date(`${portfolio.date}T12:00:00Z`) : null;
    let openValue = 0, openValueDays = 0, openPositionsCovered = 0;
    if (asOf) portfolio.positions.forEach(position => {
        const queue = lots.get(position.key) || [], quantity = queue.reduce((sum, lot) => sum + lot.quantity, 0);
        if (!quantity || excluded.has(position.key)) return;
        const averageDays = queue.reduce((sum, lot) => sum + lot.quantity * Math.max(0, (asOf - lot.date) / 86_400_000), 0) / quantity;
        openValue += position.value;
        openValueDays += position.value * averageDays;
        openPositionsCovered++
    });
    const totalPositionValue = portfolio.positions.reduce((sum, position) => sum + position.value, 0);
    return {
        closedDays: closedQuantity ? closedQuantityDays / closedQuantity : null,
        matchedSales,
        eligibleSales,
        unmatchedQuantity,
        excludedInstruments: excluded.size,
        openDays: openValue ? openValueDays / openValue : null,
        openPositionsCovered,
        openPositionCount: portfolio.positions.length,
        openValueCoverage: totalPositionValue ? openValue / totalPositionValue : null
    }
}

function profileConcentration(portfolio) {
    const total = portfolio.positions.reduce((sum, position) => sum + position.value, 0),
        weights = total ? portfolio.positions.map(position => position.value / total).sort((a, b) => b - a) : [],
        hhi = weights.reduce((sum, weight) => sum + weight ** 2, 0);
    return {
        count: weights.length,
        mean: weights.length ? 1 / weights.length : null,
        median: median(weights),
        largest: weights[0] ?? null,
        topThree: weights.slice(0, 3).reduce((sum, weight) => sum + weight, 0),
        effective: hhi ? 1 / hhi : null
    }
}

function profileAssetClass(type) {
    const value = String(type || '').toUpperCase();
    if (/CRYPTO/.test(value)) return 'Crypto-actifs';
    if (/ETF|FUND/.test(value)) return 'ETF et fonds';
    if (/ETC|COMMOD|METAL/.test(value)) return 'Matières premières et ETC';
    if (/BOND|DEBT/.test(value)) return 'Obligations';
    if (/REIT|REAL_ESTATE/.test(value)) return 'Immobilier coté';
    if (/STOCK|EQUITY|SHARE/.test(value)) return 'Actions';
    return value ? 'Autres instruments' : 'Type indisponible'
}

function profileAllocation(portfolio) {
    const totals = new Map(), total = portfolio.positions.reduce((sum, position) => sum + position.value, 0);
    portfolio.positions.forEach(position => {
        const category = profileAssetClass(position.type);
        totals.set(category, (totals.get(category) || 0) + position.value)
    });
    return [...totals.entries()].map(([name, value]) => ({ name, value, weight: total ? value / total : 0 }))
        .sort((left, right) => right.value - left.value)
}

function profileDurationLabel(days) {
    if (!Number.isFinite(days)) return '—';
    return `${Math.round(days).toLocaleString('fr-FR')} j (~${(days / 30.4375).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mois)`
}

function renderProfile() {
    const portfolio = profilePortfolioState(), performance = profilePerformance(portfolio), trading = profileTradingMetrics(),
        holding = profileHoldingMetrics(portfolio), concentration = profileConcentration(portfolio), allocationData = profileAllocation(portfolio),
        period = trading.first && trading.last ? `${formatDay(trading.first.toISOString())} → ${formatDay(trading.last.toISOString())}` : 'Aucun historique de transactions';
    document.querySelector('#profilePeriod').textContent = period;
    const dataStatus = document.querySelector('#profileDataStatus');
    dataStatus.textContent = S.data.length && portfolio.positions.length ? 'Historique et portefeuille disponibles' : S.data.length ? 'Portefeuille actuel indisponible' : portfolio.positions.length ? 'Historique indisponible' : 'Données requises';
    dataStatus.className = `quality-status ${S.data.length && portfolio.positions.length ? 'ok' : 'warn'}`;

    document.querySelector('#profileSimpleReturn').textContent = performance.simpleReturn === null ? 'Non calculable' : P.format(performance.simpleReturn);
    document.querySelector('#profileSimpleReturnDetail').textContent = performance.gain === null ? 'Valeur actuelle et flux externes requis' : `${performance.qualified ? 'Gain' : 'Gain observé'} ${money.format(performance.gain)} · apports nets ${money.format(performance.fundingBase)}`;
    document.querySelector('#profileXirr').textContent = performance.xirr === null ? 'Non calculable' : `${P.format(performance.xirr)} / an`;
    document.querySelector('#profileXirrDetail').textContent = performance.xirr === null ? 'Flux datés et valeur actuelle requis' : `${Math.max(0, performance.cashflowCount - 1)} flux externe(s) + valeur finale${performance.qualified ? '' : ' · historique non confirmé'}`;
    document.querySelector('#profileWinRate').textContent = trading.winRate === null ? '—' : P.format(trading.winRate);
    document.querySelector('#profileWinRateDetail').textContent = trading.saleCount ? `${trading.wins} vente(s) positive(s) sur ${trading.saleCount} convertible(s)` : 'Historique des ventes requis';
    document.querySelector('#profilePositiveMonths').textContent = trading.positiveMonthRate === null ? '—' : P.format(trading.positiveMonthRate);
    document.querySelector('#profilePositiveMonthsDetail').textContent = trading.knownMonths ? `${trading.positiveMonths} mois positif(s) sur ${trading.knownMonths} calculable(s) · sans latent historique` : 'Historique mensuel requis';
    document.querySelector('#profileAverageTradeReturn').textContent = trading.meanReturn === null ? '—' : P.format(trading.meanReturn);
    document.querySelector('#profileMedianTradeReturn').textContent = trading.medianReturn === null ? '—' : P.format(trading.medianReturn);

    document.querySelector('#profileTradesPerMonth').textContent = trading.tradesPerMonth === null ? '—' : trading.tradesPerMonth.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    document.querySelector('#profileTradeCount').textContent = trading.count ? `${trading.count.toLocaleString('fr-FR')} achat(s) et vente(s) sur ${trading.elapsedMonths} mois` : 'Historique requis';
    document.querySelector('#profileActiveDays').textContent = trading.activeDaysPerMonth === null ? '—' : trading.activeDaysPerMonth.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    document.querySelector('#profileActiveWeeks').textContent = trading.activeWeeks ? trading.activeWeeks.toLocaleString('fr-FR') : '—';
    document.querySelector('#profileActiveWeeksDetail').textContent = trading.elapsedWeeks ? `${P.format(trading.activeWeeks / trading.elapsedWeeks)} des ${trading.elapsedWeeks} semaines couvertes` : 'Historique requis';
    document.querySelector('#profileClosedHolding').textContent = profileDurationLabel(holding.closedDays);
    document.querySelector('#profileOpenHolding').textContent = profileDurationLabel(holding.openDays);
    document.querySelector('#profileOpenHoldingDetail').textContent = holding.openDays === null ? 'Portefeuille actuel et historique compatibles requis' : `${holding.openPositionsCovered}/${holding.openPositionCount} position(s) rapprochée(s) · ${P.format(holding.openValueCoverage)}`;

    document.querySelector('#profilePositionCount').textContent = concentration.count || '—';
    document.querySelector('#profileMeanPosition').textContent = concentration.mean === null ? '—' : P.format(concentration.mean);
    document.querySelector('#profileMedianPosition').textContent = concentration.median === null ? '—' : P.format(concentration.median);
    document.querySelector('#profileLargestPosition').textContent = concentration.largest === null ? '—' : P.format(concentration.largest);
    document.querySelector('#profileTopThree').textContent = concentration.count ? P.format(concentration.topThree) : '—';
    document.querySelector('#profileEffectivePositions').textContent = concentration.effective === null ? '—' : concentration.effective.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

    const activityTrait = trading.tradesPerMonth === null ? 'Activité inconnue' : trading.tradesPerMonth >= 50 ? 'Très actif' : trading.tradesPerMonth >= 15 ? 'Actif' : trading.tradesPerMonth >= 4 ? 'Régulier' : 'Occasionnel',
        horizonTrait = holding.closedDays === null ? 'Horizon inconnu' : holding.closedDays < 30 ? 'Horizon court' : holding.closedDays < 180 ? 'Horizon court à moyen' : holding.closedDays < 365 ? 'Horizon moyen' : 'Horizon long',
        diversificationTrait = concentration.effective === null ? 'Diversification inconnue' : concentration.topThree > .75 || concentration.effective < 4 ? 'Portefeuille concentré' : concentration.topThree > .5 || concentration.effective < 8 ? 'Diversification intermédiaire' : 'Portefeuille diversifié',
        consistencyTrait = trading.winRate === null ? 'Régularité inconnue' : trading.winRate >= .7 ? 'Ventes souvent positives' : trading.winRate >= .5 ? 'Ventes partagées' : 'Ventes souvent négatives';
    document.querySelector('#profileTraits').innerHTML = [activityTrait, horizonTrait, diversificationTrait, consistencyTrait].map(label => `<span>${e(label)}</span>`).join('');

    const allocationStatus = document.querySelector('#profileAllocationStatus'), typedPositions = portfolio.positions.filter(position => position.type).length;
    allocationStatus.textContent = !portfolio.positions.length ? 'Portefeuille requis' : typedPositions === portfolio.positions.length ? `${typedPositions} position(s) classée(s)` : `${typedPositions}/${portfolio.positions.length} position(s) classée(s)`;
    allocationStatus.className = `quality-status ${typedPositions === portfolio.positions.length && typedPositions ? 'ok' : 'warn'}`;
    document.querySelector('#profileAllocation').innerHTML = typedPositions ? allocationData.filter(item => item.name !== 'Type indisponible').map((item, index) => `<div class="alloc-row"><div class="alloc-name"><span><i class="dot" style="background:${C[index%C.length]}"></i>${e(item.name)}</span><span>${P.format(item.weight)}</span></div><div class="track"><div class="fill" style="width:${item.weight*100}%;background:${C[index%C.length]}"></div></div></div>`).join('') : '<div class="empty">Connectez l’API pour obtenir les types d’instruments.</div>';

    const snapshotPoints = rawSnapshotPoints(), valuationReady = snapshotPoints.length >= 30 && new Set(snapshotPoints.map(point => point.date)).size >= 30,
        concentrationReady = concentration.count > 0, allocationReady = typedPositions === portfolio.positions.length && typedPositions > 0,
        riskChecks = [
            ['Concentration du portefeuille', concentrationReady, concentrationReady ? `${concentration.effective.toLocaleString('fr-FR',{maximumFractionDigits:1})} positions effectives · top 3 ${P.format(concentration.topThree)}` : 'Valorisation actuelle requise'],
            ['Allocation par classe d’actifs', allocationReady, allocationReady ? `${allocationData.filter(item => item.name !== 'Type indisponible').length} classe(s) identifiée(s)` : 'Métadonnées API requises'],
            ['Volatilité et drawdown de marché', valuationReady, valuationReady ? `${snapshotPoints.length} instantanés quotidiens disponibles` : `${snapshotPoints.length} instantané(s) sur 30 minimum`],
            ['Tolérance et capacité de perte', false, 'Questionnaire personnel non renseigné']
        ], completed = riskChecks.filter(check => check[1]).length;
    document.querySelector('#profileRiskChecks').innerHTML = riskChecks.map(([label, ready, detail]) => `<div class="quality-check ${ready?'ok':'warn'}"><i></i><div><b>${e(label)}</b><span>${e(detail)}</span></div></div>`).join('');
    document.querySelector('#profileRiskStatus').textContent = `${completed}/4 dimensions disponibles`;
    document.querySelector('#profileRiskStatus').className = `quality-status ${completed === 4 ? 'ok' : 'warn'}`;
    document.querySelector('#profileRiskNotice').textContent = completed < 4 ? 'Évaluation partielle : aucun score global n’est produit tant que la volatilité de marché et la situation personnelle manquent.' : 'Les quatre dimensions sont disponibles ; une méthode de score explicite reste nécessaire avant de produire une note globale.';
    maskPrivateValues()
}

function renderSummaryMetrics() {
    const a = S.a,
        account = S.activeSource === 'api' && S.live?.connected ? S.live.account || {} : {}, currency = account.currency || S.baseCurrency,
        apiTotal = finiteApiNumber(account.totalValue), apiRealized = finiteApiNumber(account.investments?.realizedProfitLoss);
    if (apiTotal !== null) {
        document.querySelector('#capitalMetricLabel').textContent = 'Valeur totale API';
        document.querySelector('#capital').textContent = apiCurrency(apiTotal, currency);
        document.querySelector('#capital').classList.toggle('positive', apiTotal > 0);
        document.querySelector('#capital').classList.toggle('negative', apiTotal < 0);
        document.querySelector('#capitalMetricDetail').textContent = 'Positions + trésorerie · instantané actuel'
    } else {
        document.querySelector('#capitalMetricLabel').textContent = 'Capital reconstitué CSV';
        document.querySelector('#capitalMetricDetail').textContent = !a ? 'Historique ou instantané API requis' : a.capital === null ? `${a.excludedAmounts} montant(s) sans conversion fiable` : 'Apports observés + résultats documentés';
        if (!a || a.capital === null) document.querySelector('#capital').textContent = 'Non calculable';
        else val('#capital', a.capital)
    }
    document.querySelector('#returnMetricLabel').textContent = 'Rendement réalisé estimé';
    if (!a || a.ret === null) document.querySelector('#return').textContent = 'Non calculable';
    else val('#return', a.ret, true);
    if (apiRealized !== null) {
        document.querySelector('#realizedMetricLabel').textContent = 'Résultat réalisé API';
        document.querySelector('#realized').textContent = apiCurrency(apiRealized, currency);
        document.querySelector('#realized').classList.toggle('positive', apiRealized > 0);
        document.querySelector('#realized').classList.toggle('negative', apiRealized < 0);
        document.querySelector('#realizedMetricDetail').textContent = 'Valeur officielle actuelle Trading 212'
    } else {
        document.querySelector('#realizedMetricLabel').textContent = a?.unknownRealized ? 'Résultat réalisé documenté' : 'Résultat réalisé';
        if (a) val('#realized', a.realized);
        else document.querySelector('#realized').textContent = 'Non calculable';
        document.querySelector('#realizedMetricDetail').textContent = a?.unknownRealized ? `${a.unknownRealized} vente(s) exclue(s), subtotal affiché` : a ? 'Ventes clôturées' : 'Historique des ventes requis'
    }
    if (a) val('#income', a.income);
    else document.querySelector('#income').textContent = 'Non calculable';
    document.querySelector('#incomeMetricDetail').textContent = a?.unknownIncome ? `${a.unknownIncome} revenu(s) exclu(s), subtotal affiché` : a ? 'Dividendes et intérêts' : 'Historique des revenus requis';
    if (!a || a.vol === null) document.querySelector('#volatility').textContent = 'Non calculable';
    else val('#volatility', a.vol, true);
    document.querySelector('#returnEur').textContent = !a ? 'Historique des opérations requis' : a.excludedAmounts ? `${money.format(a.pnl)} documentés · ${a.excludedAmounts} montant(s) exclu(s)` : money.format(a.pnl) + ' au total';
    document.querySelector('#drawdown').textContent = !a ? 'Drawdown non calculable · historique de valorisation absent' : a.monetaryComplete ? 'Drawdown réalisé : ' + money.format(a.dd) : `Drawdown non calculable · ${a.excludedAmounts} montant(s) exclu(s)`
}

function render() {
    runPanelRender('data', () => renderDataManager());
    runPanelRender('summary', () => {
        renderSourceAwareInterface();
        renderSummaryMetrics();
        document.querySelector('#summaryPeriod').textContent = visiblePeriodLabel();
        syncRangeControls();
        renderCapitalChartForAvailableSource();
        bars('#monthChart', S.unit);
        allocation();
        renderTopLines();
        renderLivePortfolio();
        renderCoverage();
        renderAccountReconciliation()
    });
    runPanelRender('performance', () => {
        document.querySelector('#performancePeriod').textContent = visiblePeriodLabel();
        bars('#performanceChart', document.querySelector('#perfMetric').value);
        stats();
        realizedInsights()
    });
    runPanelRender('profile', renderProfile);
    runPanelRender('card', renderCardDashboard);
    runPanelRender('heatmap', heat);
    runPanelRender('positions', positions);
    runPanelRender('activity', activity);
    runPanelRender('costs', costsView);
    runPanelRender('dividends', dividendsView);
    runPanelRender('tax', taxView);
    runPanelRender('projections', projectionView);
    runPanelRender('rebalance', rebalanceView);
    runPanelRender('api-report', renderApiReport);
    runPanelRender('privacy', maskPrivateValues);
    requestAnimationFrame(validateDashboardRender)
}

function rebuildDataset(rows, name) {
    S.data = rows;
    S.baseCurrency = datasetBaseCurrency(rows);
    S.a = analyse(rows);
    if (!S.a) {
        dashboardLog('error', 'calculation_dataset_empty', 'Aucun mois exploitable après analyse', `dataset.${S.activeSource}`);
        return
    }
    if (S.a.excludedAmounts) dashboardLog('warning', 'calculation_amounts_excluded', `${S.a.excludedAmounts} montant(s) sans conversion fiable ; les cumuls concernés sont partiels`, `dataset.${S.activeSource}`);
    clientLog('info', 'dataset_rebuilt', {
        message: `${rows.length} opération(s), ${S.a?.months?.length || 0} mois, ${S.a?.lines?.length || 0} instrument(s)`,
        source: name
    });
    S.customRange = null;
    S.rangeHistory = [];
    let max = S.a.months.length,
        z = document.querySelector('#zoom');
    z.max = Math.max(3, max);
    z.value = Math.min(12, max);
    S.range = Math.min(12, max);
    let years = [...new Set(rows.map(x => (x['Time (UTC)'] || '').slice(0, 4)).filter(Boolean))].sort().reverse(),
        yearSelect = document.querySelector('#taxYear'),
        old = yearSelect.value;
    yearSelect.innerHTML = years.map(y => `<option value="${y}">Déclaration ${Number(y)+1} — revenus ${y}</option>`).join('');
    const currentIncomeYear = String(new Date().getFullYear() - 1);
    if (years.includes(old)) yearSelect.value = old;
    else if (years.includes(currentIncomeYear)) yearSelect.value = currentIncomeYear;
    let flows = externalFlowSummary(rows);
    if (Number.isFinite(S.a.capital)) document.querySelector('#projectionInitial').value = Math.max(0, S.a.capital).toFixed(2);
    if (!flows.unavailable) document.querySelector('#projectionMonthly').value = Math.max(0, flows.deposits / Math.max(1, max)).toFixed(2);
    document.querySelector('#subtitle').textContent = `${rows.length.toLocaleString('fr-FR')} opérations · ${max} mois · ${S.a.lines.length} instruments`;
    document.title = 'Portfolio Studio · ' + name;
    render()
}

function load(text, name) {
    let rows;
    try {
        rows = validateTrading212Rows(csv(text))
    } catch (error) {
        dashboardLog('error', 'calculation_csv_parse_failed', error.message, name, error);
        alert(error.message);
        return
    }
    const dates = rows.map(row => row['Time (UTC)']).filter(Boolean).sort();
    S.imports = [{
        name,
        source: 'demo',
        total: rows.length,
        added: rows.length,
        duplicates: 0,
        start: dates[0] || '',
        end: dates.at(-1) || '',
        status: 'Démonstration'
    }];
    S.duplicateCount = 0;
    S.duplicateCounts.csv = 0;
    S.datasets.csv = rows;
    S.activeSource = 'csv';
    S.demoLoaded = true;
    rebuildDataset(rows, name)
}
document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === b.dataset.view))
});
document.querySelectorAll('#periods button').forEach(b => b.onclick = () => {
    if (!S.a && !rawSnapshotPoints().length) return;
    S.customRange = null;
    S.rangeHistory = [];
    document.querySelectorAll('#periods button').forEach(x => x.classList.toggle('active', x === b));
    S.range = b.dataset.range === 'max' || b.dataset.range === 'ytd' ? b.dataset.range : +b.dataset.range;
    const availableMonths = S.a?.months?.length || new Set(rawSnapshotPoints().map(point => point.month)).size;
    document.querySelector('#zoom').value = S.range === 'max' ? availableMonths : S.range === 'ytd' ? ytdMonthCount() : S.range;
    if (S.a) render();
    else refreshCapitalView()
});
document.querySelector('#zoom').oninput = event => {
    if (!S.a && !rawSnapshotPoints().length) return;
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +event.target.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    if (S.a) render();
    else refreshCapitalView()
};
document.querySelector('#zin').onclick = () => {
    if (!S.a && !rawSnapshotPoints().length) return;
    let z = document.querySelector('#zoom');
    z.value = Math.max(+z.min, +z.value - 1);
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +z.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    if (S.a) render();
    else refreshCapitalView()
};
document.querySelector('#zout').onclick = () => {
    if (!S.a && !rawSnapshotPoints().length) return;
    let z = document.querySelector('#zoom');
    z.value = Math.min(+z.max, +z.value + 1);
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +z.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    if (S.a) render();
    else refreshCapitalView()
};
document.querySelector('#chartInterval').onchange = event => {
    S.interval = event.target.value;
    if (S.a) render();
    else if (rawSnapshotPoints().length) refreshCapitalView()
};
document.querySelector('#rangeBack').onclick = () => {
    if ((!S.a && !rawSnapshotPoints().length) || !S.rangeHistory.length) return;
    const previous = S.rangeHistory.pop();
    S.range = previous.range;
    S.customRange = previous.customRange;
    document.querySelector('#zoom').value = previous.zoom;
    document.querySelectorAll('#periods button').forEach(button => button.classList.toggle('active', String(button.dataset.range) === String(S.range)));
    if (S.a) render();
    else refreshCapitalView()
};
document.querySelectorAll('#summary .switch button').forEach(b => b.onclick = () => {
    if (!S.a) return;
    S.unit = b.dataset.unit;
    document.querySelectorAll('#summary .switch button').forEach(x => x.classList.toggle('active', x === b));
    bars('#monthChart', S.unit)
});
document.querySelectorAll('#taxMode button').forEach(b => b.onclick = () => {
    if (!S.a) return;
    S.taxMode = b.dataset.tax;
    document.querySelectorAll('#taxMode button').forEach(x => x.classList.toggle('active', x === b));
    dividendsView()
});
document.querySelector('#taxRate').oninput = () => S.a && dividendsView();
document.querySelector('#dividendTicker').onchange = () => S.a && dividendsView();
document.querySelector('#costMetric').onchange = () => S.a && costsView();
document.querySelector('#lineMetric').onchange = () => {
    S.capitalSourceAuto = false;
    refreshCapitalView()
};
document.querySelector('#perfMetric').onchange = event => S.a && bars('#performanceChart', event.target.value);
document.querySelector('#heatMetric').onchange = () => S.a && heat();
document.querySelector('#heatStatus').onchange = () => S.a && heat();
document.querySelector('#heatMinCapital').oninput = () => S.a && heat();
document.querySelector('#heatLimit').onchange = () => S.a && heat();
document.querySelector('#flowMetric').onchange = () => S.a && activity();
document.querySelector('#incomeFilter').onchange = () => S.a && activity();
document.querySelectorAll('#projections input').forEach(input => input.oninput = projectionView);
document.querySelector('#projectionReset').onclick = resetProjection;
['#rebalanceMode','#rebalanceUseCash'].forEach(selector => document.querySelector(selector).onchange = rebalanceView);
['#rebalanceContribution','#rebalanceMinimum'].forEach(selector => document.querySelector(selector).oninput = rebalanceView);
document.querySelector('#rebalanceRows').onchange = event => {
    const input = event.target.closest('[data-rebalance-key]');
    if (!input) return;
    const value = Number(input.value);
    S.rebalanceTargets[input.dataset.rebalanceKey] = Number.isFinite(value) && value >= 0 ? value : 0;
    rebalanceView()
};
document.querySelector('#rebalanceCurrent').onclick = () => setRebalanceTargets((line, _index, lines) => {
    const total = lines.reduce((sum, item) => sum + item.value, 0);
    return total ? line.value / total * 100 : 0
});
document.querySelector('#rebalanceEqual').onclick = () => setRebalanceTargets((_line, _index, lines) => lines.length ? 100 / lines.length : 0);
document.querySelector('#rebalanceStrategic').onclick = () => setRebalanceTargets(line => strategicTargets[line.isin] ?? 0);
document.querySelector('#search').oninput = e => {
    S.search = e.target.value.toLowerCase();
    if (S.a) positions()
};
document.querySelector('#status').onchange = e => {
    S.filter = e.target.value;
    if (S.a) positions()
};
document.querySelectorAll('.data th[data-sort]').forEach(x => x.onclick = () => {
    if (!S.a) return;
    if (S.sort === x.dataset.sort) S.dir *= -1;
    else {
        S.sort = x.dataset.sort;
        S.dir = -1
    }
    positions()
});
document.querySelector('#taxYear').onchange = taxView;
document.querySelector('#exportTax').onclick = () => csvDownload(`matrice-fiscale-${S.taxDetail.year}.csv`, [
    ['Revenu ou obligation', 'Rubrique ou case à rechercher', 'Montant détecté', 'Action à effectuer', 'Fiabilité'], ...S.taxRows
]);
document.querySelector('#exportSales').onclick = () => csvDownload(`cessions-${S.taxDetail.year}.csv`, [
    ['Date', 'Instrument', 'Prix de cession', 'Coût estimé', 'Résultat'], ...S.taxDetail.sales.map(x => [x.date, x.ticker, x.proceeds, x.cost, x.result])
]);
document.querySelector('#file').onchange = e => {
    importCsvFiles(e.target.files).finally(() => {
        e.target.value = ''
    })
};
document.querySelector('#addFiles').onclick = () => document.querySelector('#file').click();
document.querySelector('#clearImports').onclick = () => {
    if (confirm('Vider toutes les données importées de cette session ?')) location.reload()
};
const dropzone = document.querySelector('#importDropzone');
['dragenter', 'dragover'].forEach(eventName => dropzone.addEventListener(eventName, event => {
    event.preventDefault();
    dropzone.classList.add('dragging')
}));
['dragleave', 'drop'].forEach(eventName => dropzone.addEventListener(eventName, event => {
    event.preventDefault();
    dropzone.classList.remove('dragging')
}));
dropzone.addEventListener('drop', event => importCsvFiles(event.dataTransfer.files));
document.querySelector('#print').onclick = () => print();
document.querySelector('#privacyToggle').onclick = () => setPrivacy(!S.privacy);
document.querySelector('#activeDataSource').onchange = event => activateDataSource(event.target.value);
document.querySelector('#apiConnect').onclick = connectTrading212;
document.querySelector('#apiRefresh').onclick = refreshTrading212;
document.querySelector('#apiDisconnect').onclick = disconnectTrading212;
document.querySelector('#apiHistorySync').onclick = syncTrading212History;
document.querySelector('#apiActivityLoad').onclick = loadApiActivity;
const historyCompleteControl = document.querySelector('#historyComplete'),
    applyOpeningBalanceControl = document.querySelector('#applyOpeningBalance'),
    clearOpeningBalanceControl = document.querySelector('#clearOpeningBalance');
if (historyCompleteControl) historyCompleteControl.onchange = event => {
    if (!S.data.length) {
        event.target.checked = false;
        alert('Importez d’abord l’historique du compte.');
        return
    }
    S.historyConfirmed = event.target.checked;
    if (S.historyConfirmed) {
        S.openingBalance = null;
        document.querySelector('#openingValue').value = ''
    }
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderProfile();
    maskPrivateValues()
};
if (applyOpeningBalanceControl) applyOpeningBalanceControl.onclick = () => {
    const date = document.querySelector('#openingDate').value,
        value = Number(document.querySelector('#openingValue').value),
        first = coverageDiagnostics().first,
        today = new Date().toISOString().slice(0, 10);
    if (!S.data.length) {
        alert('Importez d’abord les opérations couvrant la période qui suit la valeur initiale.');
        return
    }
    if (!date || date > today || !Number.isFinite(value) || value < 0) {
        alert('Saisissez une date passée et une valeur initiale positive ou nulle.');
        return
    }
    if (first && date < first) {
        alert(`La date initiale doit être égale ou postérieure au début des données importées (${formatDay(first)}), sinon les flux intermédiaires resteraient inconnus.`);
        return
    }
    S.openingBalance = { date, value };
    S.historyConfirmed = false;
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderProfile();
    maskPrivateValues()
};
if (clearOpeningBalanceControl) clearOpeningBalanceControl.onclick = () => {
    S.openingBalance = null;
    document.querySelector('#openingValue').value = '';
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderProfile();
    maskPrivateValues()
};
projectionView();
taxView();
renderDataManager();
renderProfile();
refreshCapitalView();
rebalanceView();
const privacyObserver = new MutationObserver(() => {
    if (S.privacy) maskPrivateValues()
});
privacyObserver.observe(document.querySelector('#viewHost'), { childList: true, characterData: true, subtree: true });
let savedPrivacy = false;
try { savedPrivacy = localStorage.getItem('portfolioPrivacy') === '1' } catch (_) { /* Stockage local indisponible. */ }
setPrivacy(savedPrivacy);
renderApiConnection();
clientLog('info', 'application_loaded', {
    message: `Viewport ${window.innerWidth}x${window.innerHeight}`,
    userAgent: navigator.userAgent
});
checkConnector();
