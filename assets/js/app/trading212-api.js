'use strict';

function renderApiConnection() {
    const status = document.querySelector('#apiStatus');
    if (!status) return;
    const connected = Boolean(S.live?.connected || S.apiSession),
        environment = S.live?.environment || document.querySelector('#apiEnvironment')?.value || 'live';
    status.textContent = connected ? `Connecté · ${environment === 'demo' ? 'démo' : 'réel'}` : S.connectorAvailable ? 'Connecteur prêt' : 'Mode CSV autonome';
    status.className = `api-status ${connected ? 'online' : S.connectorAvailable ? 'ready' : 'offline'}`;
    status.hidden = true;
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
    document.querySelector('#liveSyncDate').textContent = `Actualisé le ${new Date(S.live.syncedAt).toLocaleString(uiLocale())}`;
    document.querySelector('#liveCurrentValue').textContent = apiCurrency(investments.currentValue, currency);
    document.querySelector('#livePositionCount').textContent = `${positions.length} position(s) ouverte(s)`;
    document.querySelector('#liveTotalCost').textContent = apiCurrency(totalCost, currency);
    val('#liveUnrealized', unrealized);
    const signedUnrealized = `${unrealized > 0 ? '+' : ''}${apiCurrency(unrealized, currency)}`;
    document.querySelector('#liveUnrealized').textContent = signedUnrealized;
    const latentPct = totalCost ? unrealized / totalCost : 0;
    const signedLatentPct = `${latentPct > 0 ? '+' : ''}${P.format(latentPct)}`,
        latentLabel = unrealized < 0 ? 'Perte latente' : 'Gain latent',
        latentClass = unrealized < 0 ? 'negative' : 'positive';
    document.querySelector('#liveUnrealizedLabelText').textContent = latentLabel;
    document.querySelector('#liveUnrealizedPct').textContent = signedLatentPct;
    document.querySelector('#liveUnrealizedPct').className = latentPct >= 0 ? 'positive' : 'negative';
    document.querySelector('#liveUnrealizedSummary').textContent = `${latentLabel} ${signedUnrealized} · ${signedLatentPct}`;
    document.querySelector('#liveUnrealizedSummary').className = latentClass;
    document.querySelector('#liveCash').textContent = apiCurrency(cash.availableToTrade, currency);
    document.querySelector('#liveCurrency').textContent = `Devise principale : ${currency}`;
    maskPrivateValues()
}

function metadataByTicker() {
    return new Map((S.live?.metadata?.instruments || []).filter(item => item?.ticker).map(item => [String(item.ticker), item]))
}

function updateApiReconciliation() {
    if (!S.live?.connected) {
        S.apiReconciliation = null;
        return
    }
    const account = S.live.account || {}, currency = account.currency || 'EUR',
        positions = Array.isArray(S.live.positions) ? S.live.positions : [], investmentValue = finiteApiNumber(account.investments?.currentValue), accountLatent = finiteApiNumber(account.investments?.unrealizedProfitLoss),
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
        tolerance = Math.max(1, Math.abs(apiRealized || 0) * .001), coherent = difference !== null && Math.abs(difference) <= tolerance;
    const status = !snapshotCoherent ? 'Instantan\u00e9 \u00e0 contr\u00f4ler' : !comparable ? 'Instantan\u00e9 coh\u00e9rent \u00b7 historique non comparable' : coherent ? 'Rapprochement coh\u00e9rent' : 'R\u00e9alis\u00e9 \u00e0 contr\u00f4ler',
        level = !snapshotCoherent || comparable && !coherent ? 'warn' : comparable ? 'ok' : 'info',
        notice = !snapshotCoherent ? 'La somme des positions ne correspond pas exactement aux totaux du compte. V\u00e9rifiez les champs absents et la fra\u00eecheur de la r\u00e9ponse.' : currency !== S.baseCurrency ? `Instantan\u00e9 coh\u00e9rent. Comparaison du r\u00e9alis\u00e9 bloqu\u00e9e : compte en ${currency}, historique local en ${S.baseCurrency}.` : !S.historyConfirmed ? 'Instantan\u00e9 coh\u00e9rent. Comparaison du r\u00e9alis\u00e9 bloqu\u00e9e tant que l\u2019historique depuis l\u2019ouverture n\u2019est pas confirm\u00e9.' : difference === null ? 'Instantan\u00e9 coh\u00e9rent, mais au moins une valeur historique n\u00e9cessaire est absente.' : coherent ? 'Instantan\u00e9 et r\u00e9alis\u00e9 sont dans une tol\u00e9rance de 0,1 %, avec un minimum de 1 unit\u00e9 mon\u00e9taire.' : 'L\u2019instantan\u00e9 est coh\u00e9rent, mais l\u2019\u00e9cart de r\u00e9alis\u00e9 reste affich\u00e9 tel quel. Contr\u00f4lez la couverture, les conversions, les frais et la d\u00e9finition du r\u00e9alis\u00e9 API.';
    S.apiReconciliation = { status, level, notice }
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
    runPanelRender('data', () => {
        renderApiConnection();
        updateApiReconciliation()
    });
    runPanelRender('api-report', renderQualityDashboard);
    runPanelRender('profile', renderProfile);
    runPanelRender('rebalance', rebalanceView);
    setApiMessage(`Synchronisation réussie : ${snapshot.positions?.length || 0} position(s) ouverte(s).`);
    clientLog('info', 'snapshot_applied', { message: `${snapshot.positions?.length || 0} position(s)` });
    requestAnimationFrame(validateDashboardRender)
}

function mergeApiHistory(rows) {
    rows = validateTrading212Rows(rows);
    rows.forEach((row, index) => S.rowReferences.set(row, {
        source: 'API Trading 212', record: index + 1, id: String(row.ID || '')
    }));
    if (rows.length > IMPORT_LIMITS.rows || S.datasets.api.length + rows.length > IMPORT_LIMITS.rows) {
        throw new Error(`Historique API trop volumineux (${IMPORT_LIMITS.rows.toLocaleString(uiLocale())} opérations maximum)`)
    }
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
            if (needsConfirmation) document.querySelector('#historyComplete')?.focus({ preventScroll: true });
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
        S.connectorToken = String(status.requestToken || '');
        if (!S.connectorToken) throw new Error('Jeton de session locale absent. Relancez le connecteur.');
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
        S.connectorToken = '';
        renderApiConnection();
        setApiMessage('Ce serveur ne fournit pas le connecteur sécurisé. Utilisez le lanceur correspondant à votre système.')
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
    renderApiConnection();
    renderLivePortfolio();
    renderCoverage();
    renderAccountReconciliation();
    updateApiReconciliation();
    renderQualityDashboard();
    refreshCapitalView();
    rebalanceView();
    setApiMessage('Session API déconnectée et identifiants effacés de la mémoire.');
    setHistoryMessage('Synchronisation historique arrêtée.')
}
