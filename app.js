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
const PRIORITY_PORTFOLIO = [
    { targetWeight: 15, currency: 'EUR', isin: 'IE00BYVQ9F29', yahooTicker: 'NQSE.DE', name: 'iShares Nasdaq 100 UCITS ETF EUR Hedged Acc', category: 'Actions · croissance cyclique', sourceTickers: ['NQSE'] },
    { targetWeight: 20, currency: 'EUR', isin: 'NL0011683594', yahooTicker: 'TDIV.AS', name: 'VanEck Morningstar Developed Markets Dividend Leaders UCITS ETF', category: 'Actions · défensif, value et qualité', sourceTickers: ['TDIV'] },
    { targetWeight: 5, currency: 'USD', isin: 'IE00BM67HM91', yahooTicker: 'XDW0.L', name: 'Xtrackers MSCI World Energy UCITS ETF 1C', category: 'Actions · énergie', sourceTickers: ['XDW0'] },
    { targetWeight: 5, currency: 'USD', isin: 'IE00BDFBTQ78', yahooTicker: 'GDIG.L', name: 'VanEck S&P Global Mining UCITS ETF A', category: 'Actions · métaux industriels', sourceTickers: ['GDIG', 'GIGB'] },
    { targetWeight: 20, currency: 'USD', isin: 'IE00BGYWFS63', yahooTicker: 'VDTA.L', name: 'Vanguard USD Treasury Bond UCITS ETF Acc', category: 'Obligations · souveraines USA', sourceTickers: ['VDTA'] },
    { targetWeight: 5, currency: 'EUR', isin: 'LU0290357176', yahooTicker: 'X57E.DE', name: 'Xtrackers Eurozone Government Bond 5-7 UCITS ETF 1C', category: 'Obligations · souveraines zone euro', sourceTickers: ['X57E'] },
    { targetWeight: 9, currency: 'USD', isin: 'IE000JXFRNI0', yahooTicker: 'TI5A.AS', name: 'iShares USD TIPS 0-5 UCITS ETF USD Acc', category: 'Obligations · inflation USA', sourceTickers: ['TI5A'] },
    { targetWeight: 6, currency: 'EUR', isin: 'LU1645380442', yahooTicker: 'CHSN.DE', name: 'UBS Core BBG Euro Inflation Linked Bond 1-10 UCITS ETF EUR Acc', category: 'Obligations · inflation zone euro', sourceTickers: ['CHSN'] },
    { targetWeight: 10, currency: 'USD', isin: 'IE00B4ND3602', yahooTicker: 'IGLN.L', name: 'iShares Physical Gold ETC', category: 'Actifs réels · or', sourceTickers: ['EGLN', 'SGLN'] },
    { targetWeight: 5, currency: 'USD', isin: 'IE00BZ1NCS44', yahooTicker: 'ROLL.L', name: 'iShares Bloomberg Roll Select Commodity Swap UCITS ETF USD', category: 'Actifs réels · matières premières', sourceTickers: ['ROLL'] }
];
const S = {
        data: [],
        a: null,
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
        connectorAvailable: false,
        connectorVersion: 0,
        apiSession: false,
        tiingoSession: false,
        tiingoRateLimit: null,
        tiingoQuotaTimer: null,
        tiingoPlan: [],
        historyTimer: null,
        imports: [],
        duplicateCount: 0,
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
    'Action', 'Time (UTC)', 'ISIN', 'Ticker', 'Name', 'Notes', 'No. of shares',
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

window.addEventListener('error', event => clientLog('error', 'javascript_error', {
    message: event.message || 'Erreur JavaScript',
    source: event.filename || '',
    line: event.lineno || 0,
    column: event.colno || 0,
    stack: event.error?.stack || ''
}));

window.addEventListener('unhandledrejection', event => clientLog('error', 'unhandled_rejection', {
    message: event.reason?.message || String(event.reason || 'Promesse rejetée'),
    stack: event.reason?.stack || ''
}));

async function providerRequest(provider, path, options = {}) {
    const started = performance.now();
    const response = await fetch(`/api/${provider}/${path}`, {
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
        clientLog('warning', 'connector_request_failed', { message, source: `${provider}/${path}`, status: response.status, durationMs });
        throw new Error(message)
    }
    clientLog('debug', 'connector_request_succeeded', { source: `${provider}/${path}`, status: response.status, durationMs });
    return payload
}

const connectorRequest = (path, options = {}) => providerRequest('trading212', path, options);
const tiingoRequest = (path, options = {}) => providerRequest('tiingo', path, options);

function apiCurrency(value, currency = 'EUR') {
    try {
        return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).format(n(value))
    } catch (_) {
        return `${n(value).toLocaleString('fr-FR')} ${currency}`
    }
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

function setTiingoMessage(message, error = false, price = false) {
    const target = document.querySelector(price ? '#tiingoPriceMessage' : '#tiingoMessage');
    if (!target) return;
    target.textContent = message;
    target.classList.toggle('negative', error)
}

function renderTiingoQuota() {
    const quota = document.querySelector('#tiingoQuota'), rate = S.tiingoRateLimit;
    if (!quota || !rate) return;
    const budget = Math.max(1, Number(rate.budgetPerHour) || 45),
        used = Math.max(0, Number(rate.usedLastHour) || 0),
        remaining = Math.max(0, Number(rate.remaining) || 0),
        progress = document.querySelector('#tiingoQuotaProgress'),
        reset = rate.nextResetAt ? new Date(rate.nextResetAt) : null,
        resetMs = reset && Number.isFinite(reset.getTime()) ? reset.getTime() - Date.now() : 0;
    document.querySelector('#tiingoQuotaUsed').textContent = `${used} / ${budget}`;
    progress.max = budget;
    progress.value = used;
    progress.setAttribute('aria-valuetext', `${used} appels utilisés sur ${budget}`);
    document.querySelector('#tiingoQuotaRemaining').textContent = `${remaining} appel${remaining > 1 ? 's' : ''} disponible${remaining > 1 ? 's' : ''}`;
    document.querySelector('#tiingoQuotaReset').textContent = resetMs > 0
        ? `Prochain crédit dans ${resetMs < 3_600_000 ? `${Math.max(1, Math.ceil(resetMs / 60_000))} min` : `${Math.floor(resetMs / 3_600_000)} h ${Math.ceil((resetMs % 3_600_000) / 60_000)} min`}`
        : used ? 'Actualisation du compteur en cours…' : 'Aucun appel récent';
    quota.classList.toggle('warning', remaining <= 10 && remaining > 3);
    quota.classList.toggle('critical', remaining <= 3);
    clearTimeout(S.tiingoQuotaTimer);
    if (resetMs > 0) S.tiingoQuotaTimer = setTimeout(refreshTiingoQuota, Math.min(resetMs + 1000, 60_000))
}

function updateTiingoQuota(rateLimit) {
    if (!rateLimit) return;
    S.tiingoRateLimit = rateLimit;
    renderTiingoQuota()
}

async function refreshTiingoQuota() {
    if (location.protocol === 'file:') return;
    try {
        const status = await tiingoRequest('status');
        updateTiingoQuota(status.rateLimit)
    } catch (_) { /* Le prochain état de connexion réessaiera. */ }
}

function setTiingoDateDefaults() {
    const from = document.querySelector('#tiingoFrom'),
        to = document.querySelector('#tiingoTo');
    if (!from || !to) return;
    const now = new Date(), today = now.toISOString().slice(0, 10);
    now.setUTCMonth(now.getUTCMonth() - 3);
    if (!from.value) from.value = now.toISOString().slice(0, 10);
    if (!to.value) to.value = today;
    from.max = today;
    to.max = today
}

function renderTiingoConnection() {
    const status = document.querySelector('#tiingoStatus');
    if (!status) return;
    const connected = Boolean(S.tiingoSession);
    status.textContent = connected ? 'Tiingo connecté' : S.connectorAvailable ? 'Prêt à connecter' : 'Mode hors ligne';
    status.className = `api-status ${connected ? 'online' : S.connectorAvailable ? 'ready' : 'offline'}`;
    document.querySelector('#tiingoConnect').hidden = connected;
    document.querySelector('#tiingoDisconnect').hidden = !connected;
    document.querySelector('#tiingoToken').disabled = connected;
    document.querySelector('#tiingoTest').hidden = !connected;
    renderTiingoPlan();
    setTiingoDateDefaults()
}

function tiingoPlanDefaults() {
    const start = new Date();
    start.setUTCFullYear(start.getUTCFullYear() - 3);
    const input = document.querySelector('#tiingoPlanFrom');
    if (input && !input.value) input.value = start.toISOString().slice(0, 10)
}

function saveTiingoPlan() {
    try {
        localStorage.setItem('portfolioTiingoPlan', JSON.stringify(S.tiingoPlan.map(item => ({
            name: item.name,
            ticker: item.ticker,
            provider: item.provider || 'tiingo',
            from: item.from,
            enabled: item.enabled,
            isin: item.isin || '',
            currency: item.currency || '',
            targetWeight: item.targetWeight || 0,
            category: item.category || '',
            sourceTickers: item.sourceTickers || [],
            brokerTicker: item.brokerTicker || ''
        }))))
    } catch (_) { /* Le plan reste utilisable pour la session courante. */ }
}

function renderTiingoPlan() {
    const body = document.querySelector('#tiingoPlanRows');
    if (!body) return;
    body.innerHTML = S.tiingoPlan.map((item, index) => `<tr>
        <td><input type="checkbox" data-plan-index="${index}" data-plan-field="enabled" ${item.enabled ? 'checked' : ''} ${item.ticker ? '' : 'disabled'} aria-label="Suivre ${e(item.ticker || item.name)}"></td>
        <td><input type="text" data-plan-index="${index}" data-plan-field="name" maxlength="80" value="${e(item.name || '')}" placeholder="Nom facultatif">${item.isin ? `<small>${e(item.category)} · cible ${e(item.targetWeight)} % · ${e(item.currency)}<br>ISIN ${e(item.isin)} · Trading 212 ${e((item.brokerTicker || item.sourceTickers?.join(' / ') || '—'))}</small>` : ''}${item.materiality ? `<small>Actuel ${P.format(item.materiality.currentWeight)} · historique ${P.format(item.materiality.historicalWeight)} · impact ${P.format(item.materiality.impactWeight)}</small>` : ''}</td>
        <td><select data-plan-index="${index}" data-plan-field="provider"><option value="yahoo" ${item.provider === 'yahoo' ? 'selected' : ''}>Yahoo</option><option value="tiingo" ${item.provider !== 'yahoo' ? 'selected' : ''}>Tiingo</option></select></td>
        <td><input type="text" data-plan-index="${index}" data-plan-field="ticker" maxlength="64" value="${e(item.ticker || '')}" placeholder="À valider" spellcheck="false"></td>
        <td><input type="date" data-plan-index="${index}" data-plan-field="from" value="${e(item.from)}"></td>
        <td class="plan-state ${item.error ? 'negative' : ''}">${e(item.state || (item.enabled ? 'À estimer' : 'Non suivi'))}</td>
        <td><button type="button" data-plan-remove="${index}" title="Retirer du plan">×</button></td>
    </tr>`).join('') || '<tr><td colspan="7" class="empty">Aucun titre dans le plan.</td></tr>';
    const active = S.tiingoPlan.filter(item => item.enabled).length;
    const needsTiingo = S.tiingoPlan.some(item => item.enabled && item.provider === 'tiingo');
    document.querySelector('#tiingoPlanSync').disabled = !active || (needsTiingo && !S.tiingoSession);
    document.querySelector('#tiingoPlanEstimate').disabled = !active;
    tiingoPlanDefaults()
}

function addTiingoPlanItem(name, ticker, from, provider = 'yahoo', enabled = true, state = 'À estimer') {
    ticker = ticker.trim().toUpperCase();
    const validTicker = provider === 'yahoo' ? /^[A-Z0-9][A-Z0-9.\-^=:]{0,63}$/.test(ticker) : /^[A-Z0-9][A-Z0-9.\-^:]{0,31}$/.test(ticker);
    if (!validTicker || !/^\d{4}-\d{2}-\d{2}$/.test(from)) {
        setTiingoMessage('Le symbole fournisseur ou la date de début est invalide.', true, false);
        return false
    }
    if (S.tiingoPlan.some(item => item.ticker === ticker && item.provider === provider)) {
        setTiingoMessage(`${ticker} figure déjà dans le plan ${provider}.`, true, false);
        return false
    }
    S.tiingoPlan.push({ name: name.trim(), ticker, from, provider, enabled, state });
    saveTiingoPlan();
    renderTiingoPlan();
    return true
}

function loadPriorityPortfolio() {
    let added = 0, updated = 0;
    PRIORITY_PORTFOLIO.forEach(preset => {
        const rows = S.data.filter(row => String(row.ISIN || '').toUpperCase() === preset.isin),
            dates = rows.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean).sort(),
            brokerTickers = [...new Set(rows.map(row => String(row.Ticker || '').toUpperCase()).filter(Boolean))],
            existing = S.tiingoPlan.find(item => item.isin === preset.isin);
        if (existing) {
            existing.from = dates[0] || existing.from;
            existing.brokerTicker = brokerTickers.join(' / ') || existing.brokerTicker;
            existing.targetWeight = preset.targetWeight;
            existing.category = preset.category;
            existing.provider = 'yahoo';
            existing.ticker = preset.yahooTicker;
            existing.enabled = true;
            existing.state = 'Yahoo vérifié par ISIN';
            updated++;
            return
        }
        S.tiingoPlan.push({
            ...preset,
            sourceTickers: [...preset.sourceTickers],
            brokerTicker: brokerTickers.join(' / '),
            provider: 'yahoo',
            ticker: preset.yahooTicker,
            from: dates[0] || '2023-06-14',
            enabled: true,
            state: 'Yahoo vérifié par ISIN',
        });
        added++
    });
    saveTiingoPlan();
    renderTiingoPlan();
    evaluateTiingoMateriality(false);
    setTiingoMessage(`Allocation prioritaire chargée : ${added} ajout(s), ${updated} mise(s) à jour. Les 10 symboles Yahoo ont été vérifiés par ISIN et sont sélectionnés.`)
}

function refreshPriorityPortfolioMatches() {
    let changed = false;
    S.tiingoPlan.filter(item => item.isin).forEach(item => {
        const rows = S.data.filter(row => String(row.ISIN || '').toUpperCase() === item.isin),
            dates = rows.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean).sort(),
            tickers = [...new Set(rows.map(row => String(row.Ticker || '').toUpperCase()).filter(Boolean))];
        if (dates[0] && dates[0] !== item.from) {
            item.from = dates[0];
            changed = true
        }
        if (tickers.length && tickers.join(' / ') !== item.brokerTicker) {
            item.brokerTicker = tickers.join(' / ');
            changed = true
        }
    });
    if (changed) {
        saveTiingoPlan();
        renderTiingoPlan()
    }
}

function tiingoMaterialitySettings() {
    return {
        minWeight: Math.max(0, n(document.querySelector('#tiingoMinWeight')?.value)) / 100,
        minImpact: Math.max(0, n(document.querySelector('#tiingoMinImpact')?.value)) / 100,
        maxBatch: Math.max(1, Math.min(45, Math.round(n(document.querySelector('#tiingoMaxBatch')?.value) || 12))),
        keepPriority: Boolean(document.querySelector('#tiingoKeepPriority')?.checked)
    }
}

function tiingoPlanSourceTickers(item) {
    const values = [
        ...(item.sourceTickers || []),
        ...String(item.brokerTicker || '').split('/'),
    ].map(value => String(value).trim().toUpperCase()).filter(Boolean);
    if (item.isin) {
        S.data.filter(row => String(row.ISIN || '').toUpperCase() === item.isin)
            .forEach(row => values.push(String(row.Ticker || '').trim().toUpperCase()))
    }
    return new Set(values.filter(Boolean))
}

function tiingoMateriality(item, settings) {
    const lines = S.a?.lines || [],
        peak = line => Math.max(line.cost || 0, ...Object.values(line.months || {}).flatMap(month => [month.startCost || 0, month.endCost || 0])),
        totalPeak = lines.reduce((sum, line) => sum + peak(line), 0),
        totalImpact = lines.reduce((sum, line) => sum + Math.abs(line.pnl || 0), 0),
        sourceTickers = tiingoPlanSourceTickers(item),
        matchingLines = lines.filter(line => sourceTickers.has(String(line.ticker || '').toUpperCase())),
        historicalCapital = matchingLines.reduce((sum, line) => sum + peak(line), 0),
        historicalWeight = totalPeak ? historicalCapital / totalPeak : 0,
        impactWeight = totalImpact ? matchingLines.reduce((sum, line) => sum + Math.abs(line.pnl || 0), 0) / totalImpact : 0,
        positions = Array.isArray(S.live?.positions) ? S.live.positions : [],
        totalCurrent = positions.reduce((sum, position) => sum + Math.max(0, n(position.walletImpact?.currentValue)), 0),
        currentValue = positions.filter(position => {
            const instrument = position.instrument || {};
            return (item.isin && String(instrument.isin || '').toUpperCase() === item.isin) || sourceTickers.has(String(instrument.ticker || '').toUpperCase())
        }).reduce((sum, position) => sum + Math.max(0, n(position.walletImpact?.currentValue)), 0),
        currentWeight = totalCurrent ? currentValue / totalCurrent : 0,
        targetWeight = Math.max(0, n(item.targetWeight)) / 100,
        priority = Boolean(item.isin && PRIORITY_PORTFOLIO.some(preset => preset.isin === item.isin)),
        recommended = (settings.keepPriority && priority) || Math.max(targetWeight, currentWeight, historicalWeight) >= settings.minWeight || impactWeight >= settings.minImpact;
    let suggestedFrom = item.from;
    if (!priority && S.a?.months?.length && matchingLines.length) {
        const bookByMonth = new Map(S.a.months.map(month => [month.month, Math.max(0, month.endBook || 0)])),
            qualifying = [];
        matchingLines.forEach(line => Object.entries(line.months || {}).forEach(([month, values]) => {
            const book = bookByMonth.get(month) || 0,
                weight = book ? Math.max(0, values.endCost || values.startCost || 0) / book : 0;
            if (weight >= settings.minWeight || Math.abs(values.pnl || 0) >= settings.minImpact * Math.max(1, totalImpact)) qualifying.push(month)
        }));
        if (qualifying.length) suggestedFrom = `${qualifying.sort()[0]}-01`
    }
    return { currentWeight, historicalWeight, impactWeight, targetWeight, historicalCapital, priority, recommended, suggestedFrom }
}

function evaluateTiingoMateriality(applySelection = false) {
    const settings = tiingoMaterialitySettings();
    let retained = 0, ignored = 0;
    S.tiingoPlan.forEach(item => {
        item.materiality = tiingoMateriality(item, settings);
        if (applySelection) {
            item.enabled = Boolean(item.ticker && item.materiality.recommended);
            if (item.enabled && item.materiality.suggestedFrom) item.from = item.materiality.suggestedFrom
        }
        if (!item.ticker) item.state = 'Symbole fournisseur à valider';
        else if (item.materiality.recommended) {
            retained++;
            if (applySelection) item.state = 'Retenu par le filtre économique'
        } else {
            ignored++;
            if (applySelection) item.state = 'Ignoré · impact insuffisant'
        }
    });
    if (applySelection) saveTiingoPlan();
    renderTiingoPlan();
    const target = document.querySelector('#tiingoMaterialityMessage');
    if (target) target.textContent = `${retained} ligne(s) significative(s), ${ignored} ignorée(s) · seuil de poids ${P.format(settings.minWeight)} · seuil d’impact ${P.format(settings.minImpact)} · plafond ${settings.maxBatch} appels par lot.`;
    try { localStorage.setItem('portfolioTiingoPolicy', JSON.stringify(settings)) } catch (_) { /* Préférences non persistées. */ }
}

function addManualTiingoPlanItem() {
    const name = document.querySelector('#tiingoPlanName'),
        provider = document.querySelector('#tiingoPlanProvider'),
        ticker = document.querySelector('#tiingoPlanTicker'),
        from = document.querySelector('#tiingoPlanFrom');
    if (addTiingoPlanItem(name.value, ticker.value, from.value, provider.value)) {
        name.value = '';
        ticker.value = '';
        setTiingoMessage('Titre ajouté au plan. Aucun appel Tiingo n’a été effectué.')
    }
}

function suggestedTiingoTicker(value) {
    return String(value || '').toUpperCase().replace(/_(US|UK|GB|DE|FR|NL|ES|IT|CH|CA|AU)_EQ$/, '').replace(/_EQ$/, '')
}

function suggestOpenPositionsForTiingo() {
    const positions = Array.isArray(S.live?.positions) ? S.live.positions : [];
    if (!positions.length) {
        setTiingoMessage('Connectez Trading 212 pour proposer les positions ouvertes, ou ajoutez les symboles manuellement.', true);
        return
    }
    let added = 0;
    const fallback = new Date();
    fallback.setUTCFullYear(fallback.getUTCFullYear() - 3);
    positions.forEach(position => {
        const instrument = position.instrument || {},
            sourceTicker = String(instrument.ticker || ''),
            ticker = suggestedTiingoTicker(sourceTicker),
            dates = S.data.filter(row => {
                const rowTicker = String(row.Ticker || '').toUpperCase();
                return /buy/i.test(String(row.Action || '')) && (rowTicker === sourceTicker.toUpperCase() || rowTicker === ticker)
            }).map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean).sort(),
            from = dates[0] || fallback.toISOString().slice(0, 10);
        const priority = S.tiingoPlan.find(item => item.isin && item.sourceTickers?.includes(sourceTicker.toUpperCase()));
        if (priority) {
            priority.brokerTicker = sourceTicker;
            priority.from = dates[0] || priority.from;
            return
        }
        if (ticker && !S.tiingoPlan.some(item => item.ticker === ticker)) {
            S.tiingoPlan.push({
                name: instrument.name || sourceTicker,
                ticker,
                provider: 'tiingo',
                from,
                enabled: false,
                state: 'Suggestion à confirmer',
            });
            added++
        }
    });
    saveTiingoPlan();
    renderTiingoPlan();
    evaluateTiingoMateriality(false);
    setTiingoMessage(`${added} proposition(s) ajoutée(s), désactivées par défaut. Vérifiez les symboles puis cochez ceux à suivre.`)
}

function activeTiingoPlanPayload() {
    const today = new Date().toISOString().slice(0, 10);
    return S.tiingoPlan.filter(item => item.enabled).map(item => ({ provider: item.provider || 'tiingo', ticker: item.ticker.trim().toUpperCase(), from: item.from, to: today }))
}

function applyTiingoPlanEstimate(result) {
    const byTicker = new Map((result.items || []).map(item => [`${item.provider}:${item.ticker}`, item]));
    S.tiingoPlan.forEach(item => {
        const estimate = byTicker.get(`${item.provider || 'tiingo'}:${item.ticker.trim().toUpperCase()}`);
        if (!estimate) return;
        item.error = false;
        item.state = estimate.cached ? 'À jour · 0 appel' : `${estimate.requiredRequests} appel(s) requis`
    });
    renderTiingoPlan()
}

async function estimateTiingoPlan() {
    const items = activeTiingoPlanPayload();
    if (!items.length) return;
    setTiingoMessage('Estimation locale du plan, sans appel à Tiingo…');
    try {
        const result = await providerRequest('market', 'plan/estimate', { method: 'POST', body: JSON.stringify({ items }) });
        updateTiingoQuota(result.tiingoRateLimit);
        applyTiingoPlanEstimate(result);
        const maxBatch = tiingoMaterialitySettings().maxBatch,
            canSync = result.canSync && result.requiredRequests <= maxBatch;
        setTiingoMessage(`${items.length} titre(s) · ${result.requestsByProvider?.yahoo || 0} appel(s) Yahoo + ${result.requestsByProvider?.tiingo || 0} Tiingo · plafond ${maxBatch} · ${result.tiingoRateLimit?.remaining ?? 0} crédits Tiingo disponibles. ${canSync ? 'Le lot peut être lancé.' : 'Réduisez la sélection ou attendez.'}`, !canSync)
    } catch (error) {
        setTiingoMessage(error.message, true)
    }
}

async function syncTiingoPlan() {
    const items = activeTiingoPlanPayload(), button = document.querySelector('#tiingoPlanSync');
    const needsTiingo = items.some(item => item.provider === 'tiingo');
    if (!items.length || (needsTiingo && !S.tiingoSession)) return;
    button.disabled = true;
    setTiingoMessage('Validation du budget puis synchronisation des seules plages manquantes…');
    try {
        const maxRequests = tiingoMaterialitySettings().maxBatch,
            result = await providerRequest('market', 'plan/sync', { method: 'POST', body: JSON.stringify({ items, maxRequests }) }),
            byTicker = new Map((result.items || []).map(item => [`${item.provider}:${item.ticker}`, item]));
        updateTiingoQuota(result.tiingoRateLimit);
        S.tiingoPlan.forEach(item => {
            const synced = byTicker.get(`${item.provider || 'tiingo'}:${item.ticker.trim().toUpperCase()}`);
            if (!synced) return;
            item.error = false;
            item.state = `${synced.priceCount} cours · ${synced.apiRequests ? `${synced.apiRequests} appel` : 'cache'}`
        });
        renderTiingoPlan();
        setTiingoMessage(`Plan synchronisé : ${result.requestsByProvider?.yahoo || 0} appel(s) Yahoo, ${result.requestsByProvider?.tiingo || 0} Tiingo · quota Tiingo ${result.tiingoRateLimit?.usedLastHour || 0}/45.`)
    } catch (error) {
        setTiingoMessage(error.message, true)
    } finally {
        renderTiingoPlan()
    }
}

async function checkTiingo() {
    if (location.protocol === 'file:') {
        S.tiingoSession = false;
        renderTiingoConnection();
        setTiingoMessage('L’API Tiingo nécessite le lancement connecté via Démarrer Portfolio Studio.desktop.');
        return
    }
    try {
        const status = await tiingoRequest('status');
        S.tiingoSession = Boolean(status.connected);
        updateTiingoQuota(status.rateLimit);
        renderTiingoConnection();
        setTiingoMessage(status.connected
            ? `Session Tiingo active · ${status.rateLimit?.usedLastHour || 0}/45 appels utilisés sur la dernière heure.`
            : `Saisissez votre jeton API Tiingo gratuit · ${status.rateLimit?.usedLastHour || 0}/45 appels utilisés sur la dernière heure.`)
    } catch (error) {
        S.tiingoSession = false;
        renderTiingoConnection();
        setTiingoMessage(`Connecteur Tiingo indisponible : ${error.message}`, true)
    }
}

async function connectTiingo() {
    if (!S.connectorAvailable) {
        setTiingoMessage('Connecteur indisponible. Utilisez Démarrer Portfolio Studio.desktop.', true);
        return
    }
    const input = document.querySelector('#tiingoToken'),
        token = input.value.trim(),
        button = document.querySelector('#tiingoConnect');
    if (!token) {
        setTiingoMessage('Saisissez votre jeton API Tiingo.', true);
        return
    }
    button.disabled = true;
    setTiingoMessage('Validation sécurisée du jeton auprès de Tiingo…');
    try {
        const result = await tiingoRequest('connect', { method: 'POST', body: JSON.stringify({ token }) });
        S.tiingoSession = true;
        updateTiingoQuota(result.rateLimit);
        input.value = '';
        renderTiingoConnection();
        setTiingoMessage(`Tiingo connecté · ${result.rateLimit?.usedLastHour || 1}/45 appels utilisés sur la dernière heure. Le jeton reste uniquement en mémoire.`)
    } catch (error) {
        setTiingoMessage(error.message, true)
    } finally {
        input.value = '';
        button.disabled = false
    }
}

async function disconnectTiingo() {
    try { await tiingoRequest('session', { method: 'DELETE' }) } catch (_) { /* Session locale déjà arrêtée. */ }
    S.tiingoSession = false;
    document.querySelector('#tiingoPricePreview').hidden = true;
    renderTiingoConnection();
    setTiingoMessage('Session Tiingo déconnectée et jeton effacé de la mémoire.')
}

async function fetchTiingoPreview() {
    const ticker = document.querySelector('#tiingoTicker').value.trim().toUpperCase(),
        from = document.querySelector('#tiingoFrom').value,
        to = document.querySelector('#tiingoTo').value,
        button = document.querySelector('#tiingoFetch'),
        preview = document.querySelector('#tiingoPricePreview');
    if (!ticker || !from || !to || from > to) {
        setTiingoMessage('Saisissez un symbole et une période valides.', true, true);
        return
    }
    button.disabled = true;
    preview.hidden = true;
    setTiingoMessage(`Recherche des cours de ${ticker}…`, false, true);
    try {
        const result = await tiingoRequest(`prices?ticker=${encodeURIComponent(ticker)}&from=${from}&to=${to}`),
            prices = Array.isArray(result.prices) ? result.prices : [],
            shown = prices.slice(-8).reverse();
        updateTiingoQuota(result.rateLimit);
        document.querySelector('#tiingoPriceRows').innerHTML = shown.map(row => `<tr><td>${e(String(row.date || '').slice(0, 10))}</td><td>${n(row.close).toLocaleString('fr-FR', {maximumFractionDigits:6})}</td><td>${n(row.adjClose).toLocaleString('fr-FR', {maximumFractionDigits:6})}</td><td>${n(row.divCash).toLocaleString('fr-FR', {maximumFractionDigits:6})}</td><td>${n(row.splitFactor || 1).toLocaleString('fr-FR', {maximumFractionDigits:6})}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucun cours sur cette période.</td></tr>';
        preview.hidden = false;
        const source = result.cacheHit ? 'cache local, aucun appel API' : `${result.apiRequests} appel API`;
        setTiingoMessage(`${result.count || 0} séance(s) pour ${result.ticker} · ${source} · ${result.rateLimit?.usedLastHour || 0}/45 appels utilisés sur la dernière heure.`, !prices.length, true)
    } catch (error) {
        setTiingoMessage(error.message, true, true)
    } finally {
        button.disabled = false
    }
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
    if (!S.live?.connected) {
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
    document.querySelector('#liveTotalValue').textContent = apiCurrency(account.totalValue, currency);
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
            pct = cost ? pnl / cost : 0;
        return `<tr><td><b>${e(instrument.ticker || '—')}</b><br><small>${e(instrument.name || instrument.isin || '')}</small></td><td>${n(position.quantity).toLocaleString('fr-FR',{maximumFractionDigits:8})}</td><td>${apiCurrency(position.averagePricePaid,instrumentCurrency)}</td><td>${apiCurrency(position.currentPrice,instrumentCurrency)}</td><td>${apiCurrency(cost,currency)}</td><td>${apiCurrency(wallet.currentValue,currency)}</td><td class="${pnl>=0?'positive':'negative'}">${apiCurrency(pnl,currency)}</td><td class="${pct>=0?'positive':'negative'}">${P.format(pct)}</td></tr>`
    }).join('') || '<tr><td colspan="8" class="empty">Aucune position ouverte renvoyée par l’API.</td></tr>';
    maskPrivateValues()
}

function applyApiSnapshot(snapshot) {
    S.apiSession = true;
    S.live = snapshot;
    renderApiConnection();
    renderLivePortfolio();
    evaluateTiingoMateriality(false);
    setApiMessage(`Synchronisation réussie : ${snapshot.positions?.length || 0} position(s) ouverte(s).`);
    clientLog('info', 'snapshot_applied', { message: `${snapshot.positions?.length || 0} position(s)` })
}

function mergeApiHistory(rows) {
    rows = validateTrading212Rows(rows);
    if (S.demoLoaded) {
        S.data = [];
        S.imports = [];
        S.duplicateCount = 0;
        S.demoLoaded = false
    }
    const merged = [...S.data],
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
        total: rows.length,
        added,
        duplicates,
        start: dates[0] || '',
        end: dates.at(-1) || '',
        status: 'Synchronisé'
    });
    S.duplicateCount += duplicates;
    if (merged.length) rebuildDataset(merged, 'CSV + historique API');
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
            setHistoryMessage(`${result.rowCount || 0} opération(s) reçue(s) · ${merged.added} ajoutée(s) · ${merged.duplicates} doublon(s) ignoré(s).`)
        }
        button.disabled = !S.apiSession
    } catch (error) {
        button.disabled = !S.apiSession;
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
        renderTiingoConnection();
        setApiMessage('Pour utiliser l’API, lancez : python3 scripts/trading212_connector.py');
        checkTiingo();
        return
    }
    try {
        const status = await connectorRequest('status');
        S.connectorAvailable = Boolean(status.available);
        S.connectorVersion = Number(status.version || 1);
        S.apiSession = Boolean(status.connected);
        renderApiConnection();
        renderTiingoConnection();
        if (status.connected) {
            try {
                applyApiSnapshot(await connectorRequest('snapshot'))
            } catch (error) {
                setApiMessage(`Connecteur actif, mais actualisation momentanément impossible : ${error.message}`, true)
            }
            if (S.connectorVersion >= 2) pollHistorySync();
            else setHistoryMessage('Le connecteur actif est une ancienne version. Déconnectez-le puis relancez Portfolio Studio.', true)
        }
        else setApiMessage('Connecteur local prêt. Saisissez une nouvelle clé API en lecture seule.')
        await checkTiingo()
    } catch (_) {
        S.connectorAvailable = false;
        renderApiConnection();
        renderTiingoConnection();
        setApiMessage('Ce serveur ne fournit pas le connecteur sécurisé. Lancez scripts/trading212_connector.py.', true)
        setTiingoMessage('Ce serveur ne fournit pas le connecteur Tiingo sécurisé.', true)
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
        setApiMessage(error.message, true)
    } finally {
        secretInput.value = '';
        button.disabled = false
    }
}

async function refreshTrading212() {
    setApiMessage('Actualisation en cours…');
    try { applyApiSnapshot(await connectorRequest('snapshot')) }
    catch (error) { setApiMessage(error.message, true) }
}

async function disconnectTrading212() {
    clearTimeout(S.historyTimer);
    try { await connectorRequest('session', { method: 'DELETE' }) } catch (_) { /* Session locale déjà arrêtée. */ }
    S.apiSession = false;
    S.live = null;
    renderApiConnection();
    renderLivePortfolio();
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
        S.data = [];
        S.imports = [];
        S.duplicateCount = 0;
        S.demoLoaded = false
    }
    const merged = [...S.data];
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
                total: rows.length,
                added,
                duplicates,
                start: dates[0] || '',
                end: dates.at(-1) || '',
                status: 'Importé'
            });
            S.duplicateCount += duplicates
        } catch (error) {
            S.imports.push({
                name: file.name,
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
    if (merged.length) rebuildDataset(merged, `${S.imports.length} fichier(s) fusionné(s)`);
    else renderDataManager()
}

function renderDataManager() {
    if (!document.querySelector('#importFileCount')) return;
    const dates = S.data.map(row => row['Time (UTC)']).filter(Boolean).sort();
    document.querySelector('#importFileCount').textContent = S.imports.length.toLocaleString('fr-FR');
    document.querySelector('#uniqueRowCount').textContent = S.data.length.toLocaleString('fr-FR');
    document.querySelector('#duplicateRowCount').textContent = S.duplicateCount.toLocaleString('fr-FR');
    document.querySelector('#coveragePeriod').textContent = dates.length ? `${dates[0].slice(0,4)} → ${dates.at(-1).slice(0,4)}` : '—';
    document.querySelector('#coverageDetail').textContent = dates.length ? `${new Date(dates[0]).toLocaleDateString('fr-FR')} au ${new Date(dates.at(-1)).toLocaleDateString('fr-FR')}` : 'Aucune donnée';
    document.querySelector('#importRows').innerHTML = S.imports.length ? S.imports.map(item => `<tr><td><b>${e(item.name)}</b></td><td>${item.start?new Date(item.start).toLocaleDateString('fr-FR')+' → '+new Date(item.end).toLocaleDateString('fr-FR'):'—'}</td><td>${item.total.toLocaleString('fr-FR')}</td><td class="positive">${item.added.toLocaleString('fr-FR')}</td><td class="${item.duplicates?'negative':''}">${item.duplicates.toLocaleString('fr-FR')}</td><td><span class="badge">${e(item.status)}</span></td></tr>`).join('') : '<tr><td colspan="6" class="empty">Aucun fichier importé.</td></tr>';
    renderDataQuality();
    setHistoryDateDefaults()
}

function dataQuality(rows) {
    const positions = {},
        schemas = new Set(rows.map(row => Object.keys(row).sort().join('|'))),
        missingIds = rows.filter(row => !String(row.ID || '').trim()),
        unreliableCurrencies = rows.filter(row => {
            const currency = row['Currency (Total)'];
            return currency && currency !== 'EUR' && n(row.Total) && n(row['Exchange rate']) <= 1
        }),
        invalidNumbers = rows.filter(row => ['Total', 'Result', 'No. of shares'].some(field => {
            const value = String(row[field] || '').trim();
            return value && !Number.isFinite(Number(value.replace(',', '.')))
        })),
        supported = action => action === 'Market buy' || action === 'Market sell' ||
            action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit' ||
            action === 'New card cost' || action === 'Currency conversion' ||
            action === 'Stock distribution' || action === 'Stock split open' ||
            action === 'Stock split close' || /Dividend|Interest|cashback/i.test(action),
        unsupported = rows.filter(row => !supported(row.Action || ''));
    let insufficientHistory = 0,
        zeroBasisSales = 0;
    [...rows].sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])).forEach(row => {
        const action = row.Action || '',
            ticker = row.Ticker || row.ISIN;
        if (!ticker || !/Market buy|Market sell|Stock distribution|Stock split open|Stock split close/.test(action)) return;
        const position = positions[ticker] ??= { qty: 0, cost: 0 },
            qty = n(row['No. of shares']);
        if (action === 'Market buy') {
            position.qty += qty;
            position.cost += n(row.Total)
        } else if (action === 'Market sell') {
            if (qty > position.qty + 1e-7) insufficientHistory++;
            const average = position.qty ? position.cost / position.qty : 0,
                removed = Math.min(position.cost, average * qty),
                exportedBasis = n(row.Total) - n(row.Result);
            if (removed <= .000001 || exportedBasis <= .000001) zeroBasisSales++;
            position.qty = Math.max(0, position.qty - qty);
            position.cost = Math.max(0, position.cost - removed)
        } else if (action === 'Stock distribution' || action === 'Stock split open') position.qty += qty;
        else if (action === 'Stock split close') position.qty = Math.max(0, position.qty - qty)
    });
    const checks = [
        { level: invalidNumbers.length ? 'warn' : 'ok', title: 'Valeurs numériques', detail: invalidNumbers.length ? `${invalidNumbers.length} ligne(s) contiennent une valeur illisible.` : 'Aucune valeur numérique invalide détectée.' },
        { level: unsupported.length ? 'warn' : 'ok', title: 'Types d’opérations', detail: unsupported.length ? `${unsupported.length} opération(s) ne sont pas encore prises en charge.` : 'Tous les types d’opérations sont pris en charge.' },
        { level: insufficientHistory ? 'warn' : 'ok', title: 'Historique des positions', detail: insufficientHistory ? `${insufficientHistory} vente(s) dépassent la quantité connue, même après prise en compte des splits et distributions. L’historique peut être incomplet.` : 'Les quantités vendues sont couvertes par l’historique importé.' },
        { level: zeroBasisSales ? 'warn' : 'ok', title: 'Prix de revient fiscal', detail: zeroBasisSales ? `${zeroBasisSales} vente(s) n’ont aucun prix de revient reconstituable. Vérification fiscale nécessaire.` : 'Un prix de revient a pu être reconstitué pour chaque vente.' },
        { level: unreliableCurrencies.length ? 'warn' : 'ok', title: 'Conversion en euros', detail: unreliableCurrencies.length ? `${unreliableCurrencies.length} montant(s) non-EUR ont un taux absent ou égal à 1. Les totaux concernés restent approximatifs.` : 'Aucun montant non-EUR sans taux exploitable.' },
        { level: 'info', title: 'Identifiants manquants', detail: `${missingIds.length} ligne(s) sans ID, dont ${missingIds.filter(row => /Dividend/i.test(row.Action || '')).length} dividende(s) ; leur empreinte complète sert au dédoublonnage.` },
        { level: 'info', title: 'Schémas CSV', detail: `${schemas.size} variante(s) de colonnes détectée(s) et fusionnée(s).` }
    ];
    return { checks, warnings: checks.filter(check => check.level === 'warn').length }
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
    const quality = dataQuality(S.data);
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
        otherPnl = 0;
    const get = (t, x) => pos[t] ??= {
        ticker: t,
        name: x.Name || t,
        qty: 0,
        cost: 0,
        bought: 0,
        sold: 0,
        realized: 0,
        income: 0,
        months: {}
    };
    [...rows].sort((a, b) => new Date(a['Time (UTC)']) - new Date(b['Time (UTC)'])).forEach(x => {
        let action = x.Action || '',
            m = (x['Time (UTC)'] || '').slice(0, 7);
        if (!m) return;
        let total = n(x.Total),
            result = n(x.Result),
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
                startBook: book,
                endBook: book
            };
        if (p) {
            p.months[m] ??= {
                pnl: 0,
                startCost: p.cost,
                endCost: p.cost,
                boughtCost: 0,
                soldCost: 0
            }
        }
        if (action === 'Market buy') {
            p.qty += qty;
            p.cost += total;
            p.bought += total;
            p.months[m].boughtCost += total;
            book += total
        } else if (action === 'Market sell') {
            let avg = p.qty ? p.cost / p.qty : 0,
                removed = Math.min(p.cost, avg * qty);
            p.qty = Math.max(0, p.qty - qty);
            p.cost = Math.max(0, p.cost - removed);
            if (p.qty < 1e-8) p.qty = 0;
            if (p.cost < 1e-8) p.cost = 0;
            p.sold += total;
            p.realized += result;
            o.realized += result;
            o.pnl += result;
            p.months[m].pnl += result;
            p.months[m].soldCost += Math.max(0, total - result);
            book -= removed;
            if (book < 1e-8) book = 0
        } else if (/Dividend|Interest|cashback/i.test(action)) {
            p.income += total;
            o.income += total;
            o.pnl += total;
            p.months[m].pnl += total
        } else if (action === 'Stock distribution' || action === 'Stock split open') {
            p.qty += qty
        } else if (action === 'Stock split close') {
            p.qty = Math.max(0, p.qty - qty)
        } else if (action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit') {
            const charged = action === 'Deposit' && n(x['Charge amount']) ? n(x['Charge amount']) : total;
            o.flow += charged;
            if (action === 'Deposit') {
                const fee = n(x['Deposit fee']);
                o.expenses += fee;
                o.pnl += fee;
                otherPnl += fee
            }
        } else if (action === 'New card cost' || action === 'Currency conversion') {
            o.expenses += total;
            o.pnl += total;
            otherPnl += total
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
            startBook: lastBook,
            endBook: lastBook
        };
        lastBook = o.endBook;
        contrib += o.flow;
        cum += o.pnl;
        peak = Math.max(peak, cum);
        dd = Math.min(dd, cum - peak);
        let base = Math.max(0, (o.startBook + o.endBook) / 2);
        return {
            ...o,
            returnPct: base ? o.pnl / base : 0,
            contrib,
            pnlCum: cum,
            capital: contrib + cum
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
                returnPct: used ? pnl / used : 0,
                realizedPct: (x.sold - x.realized) ? x.realized / (x.sold - x.realized) : 0,
                status: x.qty > 1e-7 ? 'open' : 'closed'
            }
        }),
        returns = list.map(x => x.returnPct),
        mean = returns.reduce((a, b) => a + b, 0) / returns.length,
        vol = Math.sqrt(returns.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, returns.length - 1)) * Math.sqrt(12),
        pnl = lines.reduce((s, x) => s + x.pnl, 0) + otherPnl,
        base = Math.max(contrib, lines.reduce((s, x) => s + x.cost, 0));
    return {
        months: list,
        lines,
        pnl,
        capital: contrib + pnl,
        ret: base ? pnl / base : 0,
        realized: lines.reduce((s, x) => s + x.realized, 0),
        income: lines.reduce((s, x) => s + x.income, 0),
        otherPnl,
        vol,
        dd
    }
}

function visible() {
    let a = S.a.months;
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
        ['endBook', 'contrib', 'pnlCum', 'capital'].forEach(field => {
            if (field in item) group[field] = item[field]
        })
    });
    groups.forEach(group => {
        group.month = group.rangeStart;
        group.label = S.interval === 'year' ? group.key : `T${group.key.at(-1)} ${group.key.slice(0,4)}`;
        if ('returnPct' in group) {
            const base = Math.max(0, ((group.startBook || 0) + (group.endBook || 0)) / 2);
            group.returnPct = base ? group.pnl / base : 0
        }
    });
    return groups
}

function chartMonths() {
    return aggregateTimeSeries(visible(), ['realized', 'income', 'pnl', 'expenses', 'flow'])
}

function applyChartRange(start, end) {
    const current = visible();
    if (!start || !end || !current.length || start === current[0].month && end === current.at(-1).month) return;
    S.rangeHistory.push({ range: S.range, customRange: S.customRange ? { ...S.customRange } : null, zoom: +document.querySelector('#zoom').value });
    S.customRange = { start, end };
    S.range = 'custom';
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    document.querySelector('#zoom').value = visible().length;
    render()
}

function syncRangeControls() {
    const label = document.querySelector('#rangeLabel'),
        back = document.querySelector('#rangeBack');
    if (label) label.textContent = `${visiblePeriodLabel()} · ${S.interval === 'month' ? 'mensuel' : S.interval === 'quarter' ? 'trimestriel' : 'annuel'}`;
    if (back) back.hidden = !S.rangeHistory.length
}

function visiblePeriodLabel() {
    const months = visible();
    return months.length ? `${mn(months[0].month)} → ${mn(months.at(-1).month)}` : 'Aucune période'
}

function ytdMonthCount() {
    if (!S.a?.months.length) return 0;
    const latestYear = S.a.months.at(-1).month.slice(0, 4);
    return S.a.months.filter(month => month.month.startsWith(latestYear)).length
}

function val(id, x, p = false) {
    let z = document.querySelector(id);
    z.textContent = p ? P.format(x) : money.format(x);
    z.classList.toggle('positive', x > 0);
    z.classList.toggle('negative', x < 0)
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
        get = x => metric === 'pct' ? x.returnPct : metric === 'income' ? x.income : metric === 'realized' ? x.realized : x.pnl,
        v = a.map(get),
        max = Math.max(0, ...v),
        min = Math.min(0, ...v),
        span = max - min || 1,
        ph = H - p.t - p.b,
        zero = p.t + max / span * ph,
        fmt = metric === 'pct' ? x => (x * 100).toFixed(1) + '%' : x => Math.round(x) + '€',
        bw = (W - p.l - p.r) / a.length,
        hover = [],
        s = axes(W, H, p, min, max, fmt) + `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    a.forEach((x, i) => {
        let z = get(x),
            h = Math.abs(z) / span * ph,
            X = p.l + i * bw + bw * .16,
            Y = z >= 0 ? zero - h : zero,
            label = metric === 'pct' ? P.format(z) : money.format(z);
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

function line() {
    let svg = document.querySelector('#capitalChart'),
        a = chartMonths(),
        key = document.querySelector('#lineMetric').value,
        W = 760,
        H = 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        get = x => key === 'pnl' ? x.pnlCum : x[key],
        v = a.map(get),
        max = Math.max(1, ...v),
        min = Math.min(0, ...v),
        span = max - min,
        X = i => p.l + i * (W - p.l - p.r) / Math.max(1, a.length - 1),
        Y = z => p.t + (max - z) / span * (H - p.t - p.b),
        pts = a.map((x, i) => `${X(i)},${Y(get(x))}`).join(' '),
        s = axes(W, H, p, min, max, x => Math.round(x) + '€') + `<polygon points="${p.l},${H-p.b} ${pts} ${X(a.length-1)},${H-p.b}" fill="#6ea2ff18"/><polyline points="${pts}" fill="none" stroke="#6ea2ff" stroke-width="3"/>`;
    a.forEach((x, i) => s += `<circle cx="${X(i)}" cy="${Y(get(x))}" r="4" fill="#121b2c" stroke="#6ea2ff" stroke-width="2"/><text x="${X(i)}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, a.map((x, i) => ({ x: X(i), y: Y(get(x)), color: '#6ea2ff', title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [
        { label: key === 'capital' ? 'Capital ajusté' : key === 'pnl' ? 'Gains cumulés' : 'Flux externes nets', value: money.format(get(x)), color: '#6ea2ff' },
        { label: 'Capital ajusté', value: money.format(x.capital) },
        { label: 'Gains cumulés', value: money.format(x.pnlCum) },
        { label: 'Flux externes nets', value: money.format(x.contrib) }
    ] })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function allocation() {
    let a = S.a.lines.filter(x => x.status === 'open' && x.cost > .01).sort((a, b) => b.cost - a.cost),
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
    let a = [...S.a.lines].filter(x => x.pnl).sort((a, b) => b.pnl - a.pnl).slice(0, 8),
        max = Math.max(1, ...a.map(x => Math.abs(x.pnl)));
    document.querySelector('#top').innerHTML = a.map(x => `<div class="alloc-row"><div class="alloc-name"><b>${e(x.ticker)}</b><span class="${x.pnl>=0?'positive':'negative'}">${money.format(x.pnl)}</span></div><div class="track"><div class="fill" style="width:${Math.abs(x.pnl)/max*100}%;background:${x.pnl>=0?'#35d39e':'#ff697e'}"></div></div></div>`).join('')
}

function stats() {
    let a = chartMonths(),
        b = [...a].sort((x, y) => y.returnPct - x.returnPct),
        wins = a.filter(x => x.pnl > 0).length,
        g = a.reduce((s, x) => s + Math.max(0, x.pnl), 0),
        l = Math.abs(a.reduce((s, x) => s + Math.min(0, x.pnl), 0));
    document.querySelector('#best').innerHTML = `${intervalLabel(b[0])} <span class="positive">${P.format(b[0].returnPct)}</span>`;
    document.querySelector('#worst').innerHTML = `${intervalLabel(b.at(-1))} <span class="negative">${P.format(b.at(-1).returnPct)}</span>`;
    document.querySelector('#wins').textContent = `${Math.round(wins/a.length*100)} % (${wins}/${a.length})`;
    document.querySelector('#factor').textContent = l ? (g / l).toFixed(2) : '∞'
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
        matching = [...S.a.lines].filter(line => matchesStatus(line) && capital(line) >= minimum)
            .sort((left, right) => capital(right) - capital(left) || Math.abs(right.pnl) - Math.abs(left.pnl)),
        ls = limitValue === 'all' ? matching : matching.slice(0, +limitValue),
        calc = z => {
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
            <td>${line.avg ? money.format(line.avg) : '—'}</td>
            <td>${money.format(line.cost)}</td>
            <td>${money.format(line.bought)}</td>
            <td>${money.format(line.sold)}</td>
            <td>${money.format(line.income)}</td>
            <td class="${line.pnl >= 0 ? 'positive' : 'negative'}">${money.format(line.pnl)}</td>
            <td class="${line.realizedPct >= 0 ? 'positive' : 'negative'}">${P.format(line.realizedPct)}</td>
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
    const base = (r, col, cc) => {
        let x = n(r[col]);
        return r[cc] && r[cc] !== 'EUR' ? x / (n(r['Exchange rate']) || 1) : x
    };
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        let a = r.Action || 'Autre',
            total = n(r.Total),
            mo = months[m];
        actions[a] = (actions[a] || 0) + 1;
        if (r['Currency (Price / share)']) curr.add(r['Currency (Price / share)']);
        let f = Math.abs(n(r['Currency conversion fee'])),
            w = Math.abs(base(r, 'Withholding tax', 'Currency (Withholding tax)')),
            st = Math.abs(base(r, 'Stamp duty reserve tax', 'Currency (Stamp duty reserve tax)')),
            fr = Math.abs(base(r, 'French transaction tax', 'Currency (French transaction tax)')),
            other = (a === 'New card cost' ? Math.abs(total) : 0) + Math.abs(n(r['Deposit fee']));
        fx += f;
        withholding += w;
        stamp += st;
        french += fr;
        ancillary += other;
        mo.fees += f + w + st + fr + other;
        if (a === 'Market buy') {
            orders++;
            buys++;
            volume += total;
            mo.trades -= total
        } else if (a === 'Market sell') {
            orders++;
            sells++;
            volume += total;
            mo.trades += total
        } else if (a === 'Deposit' || a === 'Withdrawal' || a === 'Card debit') {
            mo.external += a === 'Deposit' && n(r['Charge amount']) ? n(r['Charge amount']) : total
        }
        if (/Dividend|Interest|cashback/i.test(a)) {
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

function toEur(r, col, currencyCol) {
    let x = n(r[col]);
    return r[currencyCol] && r[currencyCol] !== 'EUR' ? x / (n(r['Exchange rate']) || 1) : x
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
        let f = Math.abs(n(r['Currency conversion fee'])),
            w = Math.abs(toEur(r, 'Withholding tax', 'Currency (Withholding tax)')),
            t = Math.abs(toEur(r, 'Stamp duty reserve tax', 'Currency (Stamp duty reserve tax)')) + Math.abs(toEur(r, 'French transaction tax', 'Currency (French transaction tax)')),
            extra = (r.Action === 'New card cost' ? Math.abs(n(r.Total)) : 0) + Math.abs(n(r['Deposit fee']));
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
            let total = n(r.Total),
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
            if (r.Action === 'Market buy') x.buy += total;
            else x.sell += total;
            if (rate) x.rates.push(rate);
            x.fees += f;
            curr[code] = x;
            volume += total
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
        let net = n(r.Total),
            tax = toEur(r, 'Withholding tax', 'Currency (Withholding tax)'),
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
        interest = 0;
    S.data.forEach(r => {
        if (!(r['Time (UTC)'] || '').startsWith(year)) return;
        if (r.Action === 'Market sell') {
            let result = n(r.Result),
                proceeds = n(r.Total);
            sales.push({
                date: r['Time (UTC)'],
                ticker: r.Ticker || r.ISIN || 'Autres',
                proceeds,
                cost: Math.max(0, proceeds - result),
                result
            })
        } else if (/Dividend/i.test(r.Action)) {
            divNet += n(r.Total);
            divTax += toEur(r, 'Withholding tax', 'Currency (Withholding tax)')
        } else if (/Interest/i.test(r.Action)) interest += n(r.Total)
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
        net: gains - losses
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
        prior = Math.max(0, n(document.querySelector('#priorLosses').value)),
        creditInput = document.querySelector('#eligibleCredit');
    if (!creditInput.dataset.touched) creditInput.value = d.divTax.toFixed(2);
    let credit = Math.max(0, n(creditInput.value)),
        after = Math.max(0, d.net - prior),
        account = document.querySelector('#accountType').value,
        regime = document.querySelector('#taxRegime').value;
    val('#taxDivGross', d.divGross);
    val('#taxInterest', d.interest);
    val('#taxGains', d.gains);
    val('#taxLosses', -d.losses);
    val('#taxNetCapital', d.net);
    val('#taxAfterLosses', after);
    let warning = document.querySelector('#taxWarning');
    const utcNote = ' Les années sont déterminées à partir de « Time (UTC) » ; contrôlez les opérations proches du 1er janvier.';
    warning.innerHTML = (account === 'pea' ? '<b>Attention :</b> le calcul standard CTO ci-dessous ne s’applique pas directement à un PEA. Vérifiez les retraits, la date d’ouverture et le régime propre à l’enveloppe.' : account === 'unknown' ? '<b>Type de compte à déterminer.</b> Les suggestions de cases restent masquées comme hypothèses tant que l’enveloppe fiscale n’est pas confirmée.' : `Préparation pour un <b>compte-titres ordinaire</b>, régime <b>${regime==='pfu'?'PFU':'barème progressif'}</b>. Les montants sont arrondis à l’euro dans la matrice, comme sur la déclaration.`) + utcNote;
    let rows = [
        ['2047', '203', 'Dividendes nets encaissés', d.divNet, 'Moyenne', 'Ventiler par pays'],
        ['2047', '206', 'Impôt supporté à l’étranger', d.divTax, 'Moyenne', 'Vérifier chaque retenue et convention'],
        ['2047', '207', 'Crédit d’impôt étranger retenu', credit, 'Faible', 'Plafond conventionnel par pays'],
        ['2047', '221', 'Dividendes imposables bruts estimés', d.divGross, 'Moyenne', 'Vérifier éligibilité et pays'],
        ['2042', '2DC', 'Revenus d’actions éligibles', d.divGross, 'Faible', 'Tous les titres ne sont pas nécessairement éligibles'],
        ['2047', '233', 'Intérêts nets encaissés', d.interest, 'Moyenne', 'Ventiler par pays ou établissement'],
        ['2042', '2TR', 'Produits de placement à revenu fixe', d.interest, 'Moyenne', 'Qualifier intérêts et prêt de titres'],
        ['2042 C', '8VL', 'Crédit d’impôt étranger', credit, 'Faible', 'Limité par convention et impôt français'],
        ['2042 C', '3VG', 'Plus-value nette après compensation', d.net > 0 ? after : 0, 'Moyenne', 'Valider prix de revient et reports'],
        ['2042 C', '3VH', 'Moins-value nette de l’année', d.net < 0 ? Math.abs(d.net) : 0, 'Moyenne', 'Report possible selon règles en vigueur'],
        ['2074', 'Détail', 'Cessions de valeurs mobilières', d.net, 'Moyenne', `${d.sales.length} cessions détectées`],
        ['3916 / 3916-bis', 'Compte étranger', 'Compte détenu hors de France', null, 'Faible', 'Vérifier pays et entité contractuelle Trading 212']
    ];
    if (account !== 'cto') rows = rows.map(x => [...x.slice(0, 4), 'Faible', x[5] + ' · type de compte à confirmer']);
    S.taxRows = rows;
    document.querySelector('#taxMatrix').innerHTML = rows.map(x => `<tr><td><b>${e(x[0])}</b></td><td>${e(x[1])}</td><td>${e(x[2])}</td><td>${x[3]===null?'Déclaration à vérifier':money.format(Math.round(x[3]))}</td><td><span class="confidence ${x[4]==='Moyenne'?'medium':x[4]==='Élevée'?'high':'low'}">${x[4]}</span></td><td>${e(x[5])}</td></tr>`).join('');
    let checks = [
        ['Résidence fiscale', 'Cette matrice suppose un contribuable résident fiscal de France.'],
        ['Entité Trading 212', 'Identifier le pays de l’entité qui tient le compte pour la déclaration 3916.'],
        ['Pays de chaque dividende', 'Le ticker et la devise ne suffisent pas toujours à déterminer le pays fiscal.'],
        ['Nature des distributions', 'Valider séparément les dividendes ordinaires, paiements compensatoires et ajustements.'],
        ['Crédit d’impôt', 'Comparer chaque retenue au taux prévu par la convention fiscale applicable.'],
        ['Prix de revient', 'Contrôler le PRU fiscal, les frais, splits et transferts de titres.'],
        ['Moins-values antérieures', 'Reporter uniquement les pertes encore disponibles et non expirées.'],
        ['Arrondis', 'Conserver le détail en centimes, puis appliquer les règles d’arrondi de la déclaration.']
    ];
    document.querySelector('#taxChecklist').innerHTML = checks.map(x => `<div class="check"><b>□ ${x[0]}</b><span>${x[1]}</span></div>`).join('');
    document.querySelector('#taxSales').innerHTML = [...d.sales].sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${new Date(x.date).toLocaleDateString('fr-FR')}</td><td><b>${e(x.ticker)}</b></td><td>${money.format(x.proceeds)}</td><td>${money.format(x.cost)}</td><td class="positive">${x.result>0?money.format(x.result):'—'}</td><td class="negative">${x.result<0?money.format(Math.abs(x.result)):'—'}</td></tr>`).join('');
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
        deposits = S.data.filter(x => x.Action === 'Deposit').reduce((sum, x) => sum + n(x.Total), 0);
    document.querySelector('#projectionInitial').value = Math.max(0, S.a?.capital || 0).toFixed(2);
    document.querySelector('#projectionMonthly').value = Math.max(0, deposits / months).toFixed(2);
    projectionView()
}

function realizedInsights() {
    let wanted = new Set(visible().map(x => x.month)),
        trades = [],
        byLine = {};
    S.data.forEach(r => {
        if (r.Action !== 'Market sell' || !wanted.has((r['Time (UTC)'] || '').slice(0, 7))) return;
        let result = n(r.Result),
            proceeds = n(r.Total),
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

function render() {
    let a = S.a;
    val('#capital', a.capital);
    val('#return', a.ret, true);
    val('#realized', a.realized);
    val('#income', a.income);
    val('#volatility', a.vol, true);
    document.querySelector('#returnEur').textContent = money.format(a.pnl) + ' au total';
    document.querySelector('#drawdown').textContent = 'Drawdown réalisé : ' + money.format(a.dd);
    document.querySelector('#summaryPeriod').textContent = visiblePeriodLabel();
    document.querySelector('#performancePeriod').textContent = visiblePeriodLabel();
    syncRangeControls();
    line();
    bars('#monthChart', S.unit);
    bars('#performanceChart', document.querySelector('#perfMetric').value);
    allocation();
    renderTopLines();
    stats();
    heat();
    positions();
    activity();
    realizedInsights();
    costsView();
    dividendsView();
    taxView();
    projectionView();
    renderDataManager();
    renderLivePortfolio();
    maskPrivateValues()
}

function rebuildDataset(rows, name) {
    S.data = rows;
    S.a = analyse(rows);
    refreshPriorityPortfolioMatches();
    evaluateTiingoMateriality(false);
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
    yearSelect.innerHTML = years.map(y => `<option value="${y}">${y}</option>`).join('');
    if (years.includes(old)) yearSelect.value = old;
    document.querySelector('#eligibleCredit').dataset.touched = '';
    let deposits = rows.filter(x => x.Action === 'Deposit').reduce((sum, x) => sum + n(x.Total), 0);
    document.querySelector('#projectionInitial').value = Math.max(0, S.a.capital).toFixed(2);
    document.querySelector('#projectionMonthly').value = Math.max(0, deposits / Math.max(1, max)).toFixed(2);
    document.querySelector('#subtitle').textContent = `${rows.length.toLocaleString('fr-FR')} opérations · ${max} mois · ${S.a.lines.length} instruments`;
    document.title = 'Portfolio Studio · ' + name;
    render()
}

function load(text, name) {
    let rows;
    try {
        rows = validateTrading212Rows(csv(text))
    } catch (error) {
        alert(error.message);
        return
    }
    const dates = rows.map(row => row['Time (UTC)']).filter(Boolean).sort();
    S.imports = [{
        name,
        total: rows.length,
        added: rows.length,
        duplicates: 0,
        start: dates[0] || '',
        end: dates.at(-1) || '',
        status: 'Démonstration'
    }];
    S.duplicateCount = 0;
    S.demoLoaded = true;
    rebuildDataset(rows, name)
}
document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.view').forEach(x => x.classList.toggle('active', x.id === b.dataset.view))
});
document.querySelectorAll('#periods button').forEach(b => b.onclick = () => {
    if (!S.a) return;
    S.customRange = null;
    S.rangeHistory = [];
    document.querySelectorAll('#periods button').forEach(x => x.classList.toggle('active', x === b));
    S.range = b.dataset.range === 'max' || b.dataset.range === 'ytd' ? b.dataset.range : +b.dataset.range;
    document.querySelector('#zoom').value = S.range === 'max' ? S.a.months.length : S.range === 'ytd' ? ytdMonthCount() : S.range;
    render()
});
document.querySelector('#zoom').oninput = event => {
    if (!S.a) return;
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +event.target.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    render()
};
document.querySelector('#zin').onclick = () => {
    if (!S.a) return;
    let z = document.querySelector('#zoom');
    z.value = Math.max(+z.min, +z.value - 1);
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +z.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    render()
};
document.querySelector('#zout').onclick = () => {
    if (!S.a) return;
    let z = document.querySelector('#zoom');
    z.value = Math.min(+z.max, +z.value + 1);
    S.customRange = null;
    S.rangeHistory = [];
    S.range = +z.value;
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    render()
};
document.querySelector('#chartInterval').onchange = event => {
    S.interval = event.target.value;
    if (S.a) render()
};
document.querySelector('#rangeBack').onclick = () => {
    if (!S.a || !S.rangeHistory.length) return;
    const previous = S.rangeHistory.pop();
    S.range = previous.range;
    S.customRange = previous.customRange;
    document.querySelector('#zoom').value = previous.zoom;
    document.querySelectorAll('#periods button').forEach(button => button.classList.toggle('active', String(button.dataset.range) === String(S.range)));
    render()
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
document.querySelector('#lineMetric').onchange = () => S.a && line();
document.querySelector('#perfMetric').onchange = event => S.a && bars('#performanceChart', event.target.value);
document.querySelector('#heatMetric').onchange = () => S.a && heat();
document.querySelector('#heatStatus').onchange = () => S.a && heat();
document.querySelector('#heatMinCapital').oninput = () => S.a && heat();
document.querySelector('#heatLimit').onchange = () => S.a && heat();
document.querySelector('#flowMetric').onchange = () => S.a && activity();
document.querySelector('#incomeFilter').onchange = () => S.a && activity();
document.querySelectorAll('#projections input').forEach(input => input.oninput = projectionView);
document.querySelector('#projectionReset').onclick = resetProjection;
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
['taxYear', 'accountType', 'taxRegime', 'priorLosses'].forEach(id => document.querySelector('#' + id).onchange = taxView);
document.querySelector('#eligibleCredit').oninput = e => {
    e.target.dataset.touched = '1';
    taxView()
};
document.querySelector('#exportTax').onclick = () => csvDownload(`matrice-fiscale-${S.taxDetail.year}.csv`, [
    ['Formulaire', 'Case ou ligne', 'Nature', 'Montant suggéré', 'Fiabilité', 'Contrôle requis'], ...S.taxRows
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
document.querySelector('#apiConnect').onclick = connectTrading212;
document.querySelector('#apiRefresh').onclick = refreshTrading212;
document.querySelector('#apiDisconnect').onclick = disconnectTrading212;
document.querySelector('#apiHistorySync').onclick = syncTrading212History;
document.querySelector('#tiingoConnect').onclick = connectTiingo;
document.querySelector('#tiingoDisconnect').onclick = disconnectTiingo;
document.querySelector('#tiingoFetch').onclick = fetchTiingoPreview;
document.querySelector('#tiingoPlanAdd').onclick = addManualTiingoPlanItem;
document.querySelector('#tiingoLoadPriority').onclick = loadPriorityPortfolio;
document.querySelector('#tiingoImportPositions').onclick = suggestOpenPositionsForTiingo;
document.querySelector('#tiingoPlanEstimate').onclick = estimateTiingoPlan;
document.querySelector('#tiingoPlanSync').onclick = syncTiingoPlan;
document.querySelector('#tiingoApplyMateriality').onclick = () => evaluateTiingoMateriality(true);
document.querySelector('#tiingoPlanRows').addEventListener('change', event => {
    const index = Number(event.target.dataset.planIndex), field = event.target.dataset.planField;
    if (!Number.isInteger(index) || !field || !S.tiingoPlan[index]) return;
    S.tiingoPlan[index][field] = field === 'enabled' ? event.target.checked : event.target.value;
    S.tiingoPlan[index].state = S.tiingoPlan[index].enabled ? 'À réestimer' : 'Non suivi';
    S.tiingoPlan[index].error = false;
    saveTiingoPlan();
    renderTiingoPlan()
});
document.querySelector('#tiingoPlanRows').addEventListener('click', event => {
    const index = Number(event.target.dataset.planRemove);
    if (!Number.isInteger(index) || !S.tiingoPlan[index]) return;
    S.tiingoPlan.splice(index, 1);
    saveTiingoPlan();
    renderTiingoPlan();
    setTiingoMessage('Titre retiré du plan. Le cache existant est conservé pour éviter un futur téléchargement.')
});
projectionView();
taxView();
renderDataManager();
const privacyObserver = new MutationObserver(() => {
    if (S.privacy) maskPrivateValues()
});
privacyObserver.observe(document.querySelector('#viewHost'), { childList: true, characterData: true, subtree: true });
let savedPrivacy = false;
try { savedPrivacy = localStorage.getItem('portfolioPrivacy') === '1' } catch (_) { /* Stockage local indisponible. */ }
try {
    const savedPlan = JSON.parse(localStorage.getItem('portfolioTiingoPlan') || '[]');
    if (Array.isArray(savedPlan)) S.tiingoPlan = savedPlan.filter(item => item && typeof item.ticker === 'string' && typeof item.from === 'string').slice(0, 100).map(item => ({
        name: String(item.name || '').slice(0, 80),
        ticker: String(item.ticker).toUpperCase().slice(0, 64),
        provider: item.provider === 'yahoo' || item.provider === 'tiingo' ? item.provider : '',
        from: String(item.from).slice(0, 10),
        enabled: Boolean(item.enabled && String(item.ticker || '').trim()),
        isin: String(item.isin || '').slice(0, 12),
        currency: String(item.currency || '').slice(0, 3),
        targetWeight: n(item.targetWeight),
        category: String(item.category || '').slice(0, 100),
        sourceTickers: Array.isArray(item.sourceTickers) ? item.sourceTickers.map(value => String(value).slice(0, 32)) : [],
        brokerTicker: String(item.brokerTicker || '').slice(0, 100),
        state: item.enabled ? 'À estimer' : item.isin && !String(item.ticker || '').trim() ? 'Symbole Tiingo à valider' : 'Non suivi'
    }))
} catch (_) { S.tiingoPlan = [] }
S.tiingoPlan.forEach(item => {
    const preset = PRIORITY_PORTFOLIO.find(candidate => candidate.isin === item.isin);
    if (preset && (!item.provider || !item.ticker)) {
        item.provider = 'yahoo';
        item.ticker = preset.yahooTicker;
        item.enabled = true;
        item.state = 'Yahoo vérifié par ISIN'
    } else if (!item.provider) item.provider = 'tiingo'
});
try {
    const policy = JSON.parse(localStorage.getItem('portfolioTiingoPolicy') || '{}');
    if (Number.isFinite(Number(policy.minWeight))) document.querySelector('#tiingoMinWeight').value = String(Number(policy.minWeight) * 100);
    if (Number.isFinite(Number(policy.minImpact))) document.querySelector('#tiingoMinImpact').value = String(Number(policy.minImpact) * 100);
    if (Number.isFinite(Number(policy.maxBatch))) document.querySelector('#tiingoMaxBatch').value = String(Math.max(1, Math.min(45, Number(policy.maxBatch))));
    if (typeof policy.keepPriority === 'boolean') document.querySelector('#tiingoKeepPriority').checked = policy.keepPriority
} catch (_) { /* Politique économique par défaut. */ }
if (!S.tiingoPlan.length) loadPriorityPortfolio();
setPrivacy(savedPrivacy);
renderApiConnection();
renderTiingoConnection();
clientLog('info', 'application_loaded', {
    message: `Viewport ${window.innerWidth}x${window.innerHeight}`,
    userAgent: navigator.userAgent
});
checkConnector();
