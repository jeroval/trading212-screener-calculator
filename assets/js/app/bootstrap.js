'use strict';

let firstUseReviewComplete = false;

function updateFirstUseGuide() {
    const hasData = Boolean(S.datasets.csv.length || S.datasets.api.length || S.live?.connected || S.apiSession),
        welcome = document.querySelector('#firstUseWelcome'),
        nextStep = document.querySelector('#firstUseNextStep'),
        activeView = document.querySelector('.view.active')?.id;
    if (hasData && ['data', 'api-report'].includes(activeView)) firstUseReviewComplete = true;
    welcome.hidden = hasData;
    nextStep.hidden = !hasData || firstUseReviewComplete
}

function renderSummaryMetrics() {
    const a = S.a,
        periodMonths = visible(),
        periodComplete = periodMonths.length && periodMonths.every(month => !month.unknownAmounts && Number.isFinite(month.returnPct)),
        periodResult = periodMonths.reduce((sum, month) => sum + month.pnl, 0),
        periodRealized = periodMonths.reduce((sum, month) => sum + month.realized, 0),
        periodIncome = periodMonths.reduce((sum, month) => sum + month.income, 0),
        periodExcluded = periodMonths.reduce((sum, month) => sum + month.unknownAmounts, 0),
        periodReturn = periodComplete ? periodMonths.reduce((factor, month) => factor * (1 + month.returnPct), 1) - 1 : null,
        periodEnd = periodMonths.at(-1),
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
        document.querySelector('#capitalMetricDetail').textContent = !a ? 'Historique ou instantané API requis' : periodEnd?.capital === null ? `${periodExcluded} montant(s) sans conversion fiable` : 'Valeur reconstituée en fin de période';
        if (!a || !periodEnd || periodEnd.capital === null) document.querySelector('#capital').textContent = 'Non calculable';
        else val('#capital', periodEnd.capital)
    }
    document.querySelector('#returnMetricLabel').textContent = 'Rendement réalisé estimé';
    if (!a || periodReturn === null) document.querySelector('#return').textContent = 'Non calculable';
    else val('#return', periodReturn, true);
    if (apiRealized !== null) {
        document.querySelector('#realizedMetricLabel').textContent = 'Résultat réalisé API';
        document.querySelector('#realized').textContent = apiCurrency(apiRealized, currency);
        document.querySelector('#realized').classList.toggle('positive', apiRealized > 0);
        document.querySelector('#realized').classList.toggle('negative', apiRealized < 0);
        document.querySelector('#realizedMetricDetail').textContent = 'Valeur officielle actuelle Trading 212'
    } else {
        document.querySelector('#realizedMetricLabel').textContent = periodExcluded ? 'Résultat réalisé documenté' : 'Résultat réalisé';
        if (a) val('#realized', periodRealized);
        else document.querySelector('#realized').textContent = 'Non calculable';
        document.querySelector('#realizedMetricDetail').textContent = periodExcluded ? `${periodExcluded} montant(s) exclu(s), sous-total affiché` : a ? 'Ventes clôturées sur la période' : 'Historique des ventes requis'
    }
    if (a) val('#income', periodIncome);
    else document.querySelector('#income').textContent = 'Non calculable';
    document.querySelector('#incomeMetricDetail').textContent = periodExcluded ? `${periodExcluded} montant(s) exclu(s), sous-total affiché` : a ? 'Dividendes et intérêts sur la période' : 'Historique des revenus requis';
    document.querySelector('#returnEur').textContent = !a ? 'Historique des opérations requis' : periodExcluded ? `${money.format(periodResult)} documentés · ${periodExcluded} montant(s) exclu(s)` : `${money.format(periodResult)} sur la période`;
}

function render() {
    updateFirstUseGuide();
    runPanelRender('data', () => renderDataManager());
    runPanelRender('summary', () => {
        renderSourceAwareInterface();
        renderSummaryMetrics();
        document.querySelector('#summaryPeriod').textContent = visiblePeriodLabel();
        syncRangeControls();
        renderCapitalChartForAvailableSource();
        allocation();
        renderLivePortfolio();
        renderCoverage();
        renderAccountReconciliation()
    });
    runPanelRender('performance', () => {
        renderPerformanceDashboard()
    });
    runPanelRender('profile', renderProfile);
    runPanelRender('card', renderCardDashboard);
    runPanelRender('positions', () => {
        positions();
        heat()
    });
    runPanelRender('activity', () => {
        renderTradingDashboard()
    });
    runPanelRender('costs', costsView);
    runPanelRender('dividends', dividendsView);
    runPanelRender('tax', taxView);
    runPanelRender('projections', projectionView);
    runPanelRender('rebalance', rebalanceView);
    runPanelRender('api-report', renderQualityDashboard);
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
    const firstImportedDate = rows.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean).sort()[0];
    if (firstImportedDate && ['uninitialized', 'automatic'].includes(S.openingBalanceMode)) {
        S.openingBalance = { date: firstImportedDate, value: 0 };
        S.openingBalanceMode = 'automatic';
        S.historyConfirmed = false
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
    let years = [...new Set(rows.map(x => String(x['Time (UTC)'] || '').slice(0, 4)).filter(year => /^\d{4}$/.test(year)))].sort().reverse(),
        yearSelect = document.querySelector('#taxYear'),
        old = yearSelect.value;
    yearSelect.innerHTML = years.map(y => `<option value="${y}">Déclaration ${Number(y)+1} — revenus ${y}</option>`).join('');
    const currentIncomeYear = String(new Date().getFullYear() - 1);
    if (years.includes(old)) yearSelect.value = old;
    else if (years.includes(currentIncomeYear)) yearSelect.value = currentIncomeYear;
    applyProjectionDefaults(false);
    document.querySelector('#subtitle').textContent = `${rows.length.toLocaleString(uiLocale())} opérations · ${max} mois · ${S.a.lines.length} instruments`;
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
document.querySelector('#incomePaymentType').onchange = () => S.a && dividendsView();
document.querySelector('#lineMetrics').onchange = event => {
    if (event.target.matches('[data-capital-series]')) refreshCapitalView()
};
document.querySelector('#costComponentRows').onchange = event => {
    if (event.target.matches('[data-cost-series]') && S.a) costsView()
};
document.querySelector('#performanceChartMode').onclick = event => {
    const button = event.target.closest('[data-performance-mode]');
    if (!button) return;
    document.querySelectorAll('[data-performance-mode]').forEach(item => {
        const active = item === button;
        item.classList.toggle('active', active);
        item.setAttribute('aria-pressed', String(active))
    });
    renderPerformanceDashboard();
    maskPrivateValues()
};
document.querySelector('#heatMetric').onchange = () => S.a && heat();
document.querySelector('#heatStatus').onchange = () => S.a && heat();
document.querySelector('#heatMinCapital').oninput = () => S.a && heat();
document.querySelector('#heatLimit').onchange = () => S.a && heat();
document.querySelector('#tradingChartMode').onclick = event => {
    const button = event.target.closest('[data-trading-chart-mode]');
    if (!button || !S.a) return;
    S.tradingChartMode = button.dataset.tradingChartMode;
    renderTradingChart(tradingActivityData());
    maskPrivateValues()
};
document.querySelector('#projections').oninput = event => {
    if (event.target.matches('input')) markProjectionInputManual(event.target)
};
window.addEventListener('resize', resizeProjectionChart);
document.addEventListener('portfolio:viewchange', event => {
    updateFirstUseGuide();
    if (event.detail?.id === 'projections') requestAnimationFrame(resizeProjectionChart)
});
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
document.querySelector('#search').oninput = e => {
    S.search = e.target.value.toLowerCase();
    S.positionPage = 1;
    if (S.a) positions()
};
document.querySelector('#positionPageSize').onchange = event => {
    S.positionPageSize = Number(event.target.value);
    S.positionPage = 1;
    if (S.a) positions()
};
document.querySelector('#positionFirstPage').onclick = () => {
    S.positionPage = 1;
    if (S.a) positions()
};
document.querySelector('#positionPreviousPage').onclick = () => {
    S.positionPage = Math.max(1, S.positionPage - 1);
    if (S.a) positions()
};
document.querySelector('#positionNextPage').onclick = () => {
    S.positionPage++;
    if (S.a) positions()
};
document.querySelector('#positionLastPage').onclick = () => {
    const pageSize = [30, 50, 100].includes(S.positionPageSize) ? S.positionPageSize : 30,
        matchingLines = S.a ? positionFilteredLines().length : 0;
    S.positionPage = Math.max(1, Math.ceil(matchingLines / pageSize));
    if (S.a) positions()
};
document.querySelector('#lines').onclick = event => {
    const row = event.target.closest('tr[data-position-key]');
    if (!row) return;
    const key = row.dataset.positionKey;
    if (S.expandedPositions.has(key)) S.expandedPositions.delete(key);
    else S.expandedPositions.add(key);
    positions()
};
document.querySelector('#taxYear').onchange = taxView;
document.querySelector('#exportTaxPdf').onclick = () => {
    const body = document.body, previousTitle = document.title,
        year = document.querySelector('#taxYear').value || 'revenus',
        reportDetails = [...document.querySelectorAll('#tax details')], previousDetails = reportDetails.map(item => item.open);
    let restored = false;
    const restorePrintState = () => {
        if (restored) return;
        restored = true;
        body.classList.remove('tax-pdf-print');
        document.title = previousTitle;
        reportDetails.forEach((item, index) => { item.open = previousDetails[index] });
    };
    body.classList.add('tax-pdf-print');
    reportDetails.forEach(item => { item.open = true });
    document.title = `synthese-fiscale-personnelle-revenus-${year}`;
    window.addEventListener('afterprint', restorePrintState, { once: true });
    requestAnimationFrame(() => window.print())
};
document.querySelector('#file').onchange = e => {
    importCsvFiles(e.target.files).finally(() => {
        e.target.value = ''
    })
};
document.querySelector('#addFiles').onclick = () => document.querySelector('#file').click();
document.querySelector('#firstUseImport').onclick = () => document.querySelector('#file').click();
document.querySelector('#firstUseApi').onclick = () => activateView('data');
document.querySelector('#firstUseCheck').onclick = () => activateView('data');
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
        S.openingBalanceMode = 'confirmed';
        document.querySelector('#openingValue').value = ''
    } else if (S.openingBalanceMode === 'confirmed') {
        S.openingBalanceMode = 'cleared'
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
    S.openingBalanceMode = 'manual';
    S.historyConfirmed = false;
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderProfile();
    maskPrivateValues()
};
if (clearOpeningBalanceControl) clearOpeningBalanceControl.onclick = () => {
    S.openingBalance = null;
    S.openingBalanceMode = 'cleared';
    document.querySelector('#openingValue').value = '';
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    renderProfile();
    maskPrivateValues()
};
initializeMetricInfo();
initializePanelExpansion();
initializeDataTableTools();
applyProjectionDefaults();
taxView();
renderDataManager();
renderProfile();
refreshCapitalView();
rebalanceView();
document.addEventListener('portfolio:languagechange', () => {
    if (S.a) render();
    else {
        renderDataManager();
        renderApiConnection();
        updateApiReconciliation();
        renderQualityDashboard();
        renderLivePortfolio();
        refreshCapitalView();
        renderProfile();
        projectionView();
        rebalanceView()
    }
});
const privacyObserver = new MutationObserver(() => {
    if (S.privacy) maskPrivateValues()
});
privacyObserver.observe(document.querySelector('#viewHost'), { childList: true, characterData: true, subtree: true });
let savedPrivacy = false;
try { savedPrivacy = localStorage.getItem('portfolioPrivacy') === '1' } catch (_) { /* Stockage local indisponible. */ }
setPrivacy(savedPrivacy);
updateFirstUseGuide();
renderApiConnection();
clientLog('info', 'application_loaded', {
    message: `Viewport ${window.innerWidth}x${window.innerHeight}`,
    userAgent: navigator.userAgent
});
checkConnector();
