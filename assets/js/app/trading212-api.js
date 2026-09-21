'use strict';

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
    if (!compatible) document.querySelector('#apiReportNotice').textContent = 'Cette page nécessite une version récente du connecteur. Fermez-le puis utilisez le lanceur correspondant à votre système.';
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
        setApiMessage('Pour utiliser l’API, ouvrez le lanceur Windows ou Linux situé à la racine du projet.');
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
        setApiMessage('Ce serveur ne fournit pas le connecteur sécurisé. Utilisez le lanceur correspondant à votre système.', true)
    }
}

async function connectTrading212() {
    if (!S.connectorAvailable) {
        setApiMessage('Connecteur indisponible. Utilisez le lanceur Windows ou Linux situé à la racine du projet.', true);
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
