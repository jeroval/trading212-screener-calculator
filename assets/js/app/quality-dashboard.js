'use strict';

let qualityDetailPage = 0;
const QUALITY_PAGE_SIZE = 40;

function qualityText(value) {
    return window.PortfolioI18n?.translate(value) || value
}

function qualityNumber(value) {
    return Number(value || 0).toLocaleString(uiLocale())
}

function qualityDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short' })
}

function qualityActiveImports() {
    return S.imports.filter(item => S.activeSource === 'api'
        ? item.source === 'api'
        : item.source === 'csv' || item.source === 'demo')
}

function qualityApiWarnings() {
    if (S.activeSource !== 'api') return [];
    const warnings = [
        ...(Array.isArray(S.live?.warnings) ? S.live.warnings : []),
        ...(Array.isArray(S.apiActivity?.warnings) ? S.apiActivity.warnings : [])
    ];
    return [...new Set(warnings.map(value => String(value).trim()).filter(Boolean))]
}

function qualityIssueFromCheck(check) {
    return {
        id: `check:${check.id}`,
        kind: 'check',
        checkId: check.id,
        level: check.level,
        title: check.title,
        detail: qualityText(check.detail),
        affectedCount: check.affectedCount,
        impact: qualityText(check.impact),
        method: qualityText(check.method),
        action: qualityText(check.action)
    }
}

function qualityMetricRow({ id, name, level, state, detail, method, impact, action, description = '', checkId = '' }) {
    const button = `<button type="button" class="quality-metric-details" data-quality-metric="${e(id)}" data-quality-impact="${e(qualityText(impact || ''))}" data-quality-method="${e(qualityText(method || ''))}" data-quality-description="${e(qualityText(description || detail || ''))}" data-quality-action="${e(qualityText(action || ''))}" aria-label="${e(`${qualityText('Détails')} · ${qualityText(name)}`)}">${e(qualityText('Détails'))} ›</button>`;
    const actionButton = checkId ? `<button type="button" class="quality-metric-details" data-quality-open="check:${e(checkId)}">${e(qualityText('Voir les lignes'))} ›</button>` : button;
    return `<tr><td>${e(qualityText(name))}</td><td><span class="quality-metric-state" data-level="${e(level)}">${e(qualityText(state))}</span></td><td><span>${e(qualityText(detail))}</span><br>${actionButton}</td></tr>`
}

function qualityMetricRows(report, coverage) {
    const hasData = S.data.length > 0,
        sales = report?.salesCount || 0,
        incomeCount = report?.incomeCount || 0,
        currencyCheck = report?.checks.find(check => check.id === 'unreliable-currency'),
        quantityCheck = report?.checks.find(check => check.id === 'insufficient-history'),
        basisCheck = report?.checks.find(check => check.id === 'zero-basis-sales'),
        amountCheck = report?.checks.find(check => check.id === 'missing-amounts'),
        invalidNumberCheck = report?.checks.find(check => check.id === 'invalid-numbers'),
        unsupportedCheck = report?.checks.find(check => check.id === 'unsupported-actions'),
        coverageLevel = !hasData ? 'info' : coverage.mode === 'complete' ? 'ok' : coverage.mode === 'baseline' || coverage.mode === 'partial' ? 'warn' : 'info',
        coverageState = !hasData ? 'Données requises' : coverage.mode === 'complete' ? 'Confirmée par vous' : coverage.mode === 'baseline' ? 'Point de départ estimé' : 'Partielle / à confirmer',
        coverageDetail = !hasData ? 'Importez un historique pour lancer les contrôles.' : coverage.mode === 'complete' ? 'La date d’ouverture n’est pas vérifiée automatiquement.' : `Calculs limités à la période importée depuis le ${coverage.first ? new Date(`${coverage.first}T12:00:00Z`).toLocaleDateString(uiLocale()) : 'début disponible'}.`,
        realizedIssues = (report?.insufficientHistory || 0) + (report?.zeroBasisSales || 0) + (report?.unknownRealized || 0),
        realizedLevel = !sales ? 'info' : realizedIssues ? 'warn' : coverage.mode === 'complete' ? 'ok' : 'warn',
        realizedState = !sales ? 'Aucune vente' : realizedIssues ? 'Partiel · contrôle requis' : coverage.mode === 'complete' ? 'Calculable sur l’historique confirmé' : 'Calculable sur lignes importées',
        realizedDetail = !sales ? 'Aucune cession détectée.' : `${qualityNumber(sales)} vente(s) · ${qualityNumber(realizedIssues)} élément(s) limitent le résultat.`,
        incomeIssues = report?.incomeIssueCount || 0,
        incomeLevel = !incomeCount ? 'info' : incomeIssues ? 'warn' : 'info',
        incomeState = !incomeCount ? 'Aucun revenu détecté' : incomeIssues ? 'Sous-total à vérifier' : 'Montants lisibles · brut à justifier',
        incomeDetail = !incomeCount ? 'Aucun dividende ou intérêt trouvé.' : `${qualityNumber(incomeCount)} ligne(s) de revenu · les retenues ne prouvent pas le brut fiscal.`,
        currencyLevel = currencyCheck?.affectedCount ? 'warn' : hasData ? 'ok' : 'info',
        currencyState = !hasData ? 'Données requises' : currencyCheck?.affectedCount ? `${qualityNumber(currencyCheck.affectedCount)} ligne(s) exclue(s)` : `Montants convertibles en ${S.baseCurrency}`,
        apiStatus = document.querySelector('#apiReconciliationStatus'),
        apiRelevant = S.activeSource === 'api',
        apiWarn = apiStatus?.classList.contains('warn'),
        apiLevel = !apiRelevant || !S.live?.connected ? 'info' : apiWarn ? 'warn' : 'ok',
        apiState = !apiRelevant ? 'Non évalué · source active différente' : !S.live?.connected ? 'Non évalué · API non connectée' : apiWarn ? 'Écart à examiner' : apiStatus?.textContent || 'Rapprochement évalué',
        snapshotCount = typeof rawSnapshotPoints === 'function' ? rawSnapshotPoints().length : 0,
        riskState = snapshotCount > 1 ? `${qualityNumber(snapshotCount)} instantanés API` : 'Non calculable avec les seules opérations',
        rows = [];

    rows.push(qualityMetricRow({
        id: 'coverage', name: 'Couverture historique', level: coverageLevel, state: coverageState, detail: coverageDetail,
        method: 'Comparaison des dates réellement présentes dans l’historique, du point de départ enregistré et de la confirmation utilisateur. Cette confirmation n’est pas vérifiable par l’application.',
        impact: 'Les apports antérieurs à la première opération importée et toute activité manquante ne sont pas reconstitués.',
        action: 'Comparer le premier jour importé aux relevés Trading 212, puis confirmer ou définir un point de départ.'
    }));
    rows.push(qualityMetricRow({
        id: 'realized', name: 'Résultats des ventes', level: realizedLevel, state: realizedState, detail: realizedDetail,
        method: 'Somme des résultats exportés des ventes ; contrôle chronologique des quantités achetées, vendues et des opérations sur titres.',
        impact: 'Un achat manquant, un prix de revient nul inexpliqué ou un résultat illisible peut fausser la plus-value estimée.',
        action: 'Vérifier les ventes signalées et importer les achats / splits antérieurs manquants.',
        checkId: quantityCheck?.affectedCount ? 'insufficient-history' : basisCheck?.affectedCount ? 'zero-basis-sales' : invalidNumberCheck?.affectedCount ? 'invalid-numbers' : ''
    }));
    rows.push(qualityMetricRow({
        id: 'income', name: 'Dividendes et intérêts', level: incomeLevel, state: incomeState, detail: incomeDetail,
        method: 'Lecture des actions Dividend et Interest et des montants convertibles de l’export.',
        impact: 'Le fichier peut présenter un montant net ou une retenue distincte ; cette page ne certifie pas le montant brut fiscal.',
        action: 'Rapprocher chaque revenu et retenue du relevé annuel Trading 212 avant déclaration.',
        checkId: amountCheck?.affectedCount ? 'missing-amounts' : currencyCheck?.affectedCount ? 'unreliable-currency' : ''
    }));
    rows.push(qualityMetricRow({
        id: 'currency', name: 'Conversions de devises', level: currencyLevel, state: currencyState,
        detail: currencyCheck?.affectedCount ? currencyCheck.detail : hasData ? 'Aucun taux de change n’est supposé ou inventé.' : 'Aucune devise à contrôler.',
        method: `Un montant étranger est converti uniquement si l’export contient une valeur fiable en ${S.baseCurrency}.`,
        impact: 'Les montants sans conversion exploitable sont exclus des agrégats concernés.',
        action: 'Contrôler le taux et la devise sur le justificatif d’origine.',
        checkId: currencyCheck?.affectedCount ? 'unreliable-currency' : ''
    }));
    rows.push(qualityMetricRow({
        id: 'api', name: 'Rapprochement API / export', level: apiLevel, state: apiState,
        detail: !apiRelevant ? 'Ce contrôle est facultatif ; la source active n’est pas l’API Trading 212.' : apiWarn ? document.querySelector('#apiReconciliationNotice')?.textContent || 'Un écart API / historique est à vérifier.' : S.live?.connected ? 'Compare instantané actuel et données historiques compatibles.' : 'Ce contrôle est facultatif et ne bloque pas les calculs CSV.',
        method: 'Comparaison en lecture seule des valeurs API et des agrégats locaux lorsque devise et couverture permettent un rapprochement.',
        impact: 'Une divergence peut venir d’une période incomplète, de conversions, de frais ou de définitions différentes.',
        action: 'Ouvrir les détails Trading 212 ci-dessous pour examiner le rapprochement.'
    }));
    rows.push(qualityMetricRow({
        id: 'risk', name: 'Performance de marché et risque', level: 'info', state: riskState,
        detail: snapshotCount > 1 ? 'Les instantanés ponctuels ne garantissent pas une série quotidienne complète.' : 'Les transactions seules ne contiennent pas les valorisations continues nécessaires.',
        method: 'Volatilité et drawdown nécessitent une série datée de valeurs de portefeuille comparable sur toute la période.',
        impact: 'Aucun risque de marché fiable ne peut être déduit du seul historique de transactions.',
        action: 'Ne pas interpréter les résultats réalisés comme une mesure de volatilité ou de perte maximale.'
    }));
    if (unsupportedCheck?.affectedCount) rows.push(qualityMetricRow({
        id: 'actions', name: 'Types d’opération', level: 'warn', state: `${qualityNumber(unsupportedCheck.affectedCount)} type(s) non pris en charge`, detail: unsupportedCheck.detail,
        method: unsupportedCheck.method, impact: unsupportedCheck.impact, action: unsupportedCheck.action, checkId: 'unsupported-actions'
    }));
    if (invalidNumberCheck?.affectedCount) rows.push(qualityMetricRow({
        id: 'amounts', name: 'Intégrité des montants', level: 'warn', state: `${qualityNumber(invalidNumberCheck.affectedCount)} ligne(s) à vérifier`, detail: invalidNumberCheck.detail,
        method: invalidNumberCheck.method, impact: invalidNumberCheck.impact, action: invalidNumberCheck.action, checkId: 'invalid-numbers'
    }));
    return rows.join('')
}

function renderQualityIssueList(issues, hasData) {
    const list = document.querySelector('#qualityIssueList'), empty = document.querySelector('#qualityNoIssues'), total = document.querySelector('#qualityIssueTotal');
    if (!list || !empty || !total) return;
    const filter = S.qualityFilter || 'all', visible = issues.filter(issue => filter === 'all'
        || filter === 'runtime' && issue.kind === 'runtime'
        || filter === 'error' && issue.level === 'error' && issue.kind !== 'runtime'
        || filter === 'warn' && issue.level === 'warn');
    total.textContent = qualityNumber(visible.length);
    const resetControl = document.querySelector('#qualityFilterReset');
    if (resetControl) resetControl.hidden = filter === 'all';
    list.innerHTML = visible.length ? visible.map(issue => {
        const count = issue.affectedCount ? `${qualityNumber(issue.affectedCount)} ${qualityText('opération(s)')}` : issue.kind === 'import' ? qualityText('Import à corriger') : qualityText('Détail');
        return `<button type="button" class="quality-issue-row" data-quality-open="${e(issue.id)}"><span class="quality-issue-severity" data-level="${e(issue.kind === 'runtime' ? 'runtime' : issue.level)}">${e(qualityText(issue.kind === 'runtime' ? 'Technique' : issue.level === 'error' ? 'Bloquant' : 'À vérifier'))}</span><span class="quality-issue-copy"><strong>${e(qualityText(issue.title))}</strong><small>${e(qualityText(issue.detail || ''))}</small></span><span class="quality-issue-count">${e(count)}</span><span class="quality-issue-arrow" aria-hidden="true">›</span></button>`
    }).join('') : hasData && issues.length === 0 ? '' : `<p class="empty">${e(hasData ? qualityText('Aucune anomalie dans ce filtre.') : qualityText('Importez un historique pour lancer les contrôles.'))}</p>`;
    empty.hidden = !hasData || issues.length > 0;
    document.querySelectorAll('[data-quality-filter]').forEach(button => {
        const active = button.dataset.qualityFilter === filter;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
        const count = button.dataset.qualityFilter === 'error' ? issues.filter(issue => issue.level === 'error' && issue.kind !== 'runtime').length
            : button.dataset.qualityFilter === 'warn' ? issues.filter(issue => issue.level === 'warn').length
                : button.dataset.qualityFilter === 'runtime' ? issues.filter(issue => issue.kind === 'runtime').length : issues.length;
        const strong = button.querySelector('strong');
        if (strong) strong.textContent = qualityNumber(count)
    })
}

function renderQualityDashboard() {
    if (!document.querySelector('#qualitySourceLabel')) return;
    initializeQualityDashboardEvents();
    const hasData = S.data.length > 0,
        activeImports = qualityActiveImports(),
        latestImports = new Map(activeImports.map(item => [`${item.source}|${item.name}`, item])),
        failedImports = [...latestImports.values()].filter(item => !['Importé', 'Synchronisé', 'Démonstration'].includes(item.status)),
        report = hasData ? dataQuality(S.data, { includeRows: false }) : null,
        coverage = hasData ? coverageDiagnostics() : { mode: 'none', first: '', last: '', historyGaps: 0 },
        apiWarnings = qualityApiWarnings(),
        reconciliationStatus = document.querySelector('#apiReconciliationStatus'),
        reconciliationWarning = Boolean(S.activeSource === 'api' && S.live?.connected && reconciliationStatus?.classList.contains('warn')),
        runtimeEvents = (S.runtimeDiagnostics || []).filter(item => item.event !== 'calculation_csv_import_failed' && item.event !== 'calculation_quality_warning'),
        issues = [];

    if (report) report.issues.forEach(check => issues.push(qualityIssueFromCheck(check)));
    if (hasData && coverage.mode !== 'complete' && coverage.mode !== 'none' && !coverage.historyGaps) issues.push({
        id: 'coverage:confirmation', kind: 'coverage', level: 'warn', title: 'Historique à confirmer',
        detail: coverage.mode === 'baseline'
            ? 'Le calcul démarre au point initial enregistré ; vérifiez que la période commence bien à l’ouverture du compte.'
            : 'Le calcul commence à la première opération importée ; les mouvements antérieurs ne sont pas connus.',
        method: 'Contrôle des dates couvertes et du statut de confirmation de l’historique.',
        impact: 'Les résultats ne décrivent que la période importée et ne comprennent pas les apports ni performances antérieurs.',
        action: 'Vérifier les relevés depuis l’ouverture puis confirmer l’historique ou renseigner un point de départ.', affectedCount: 0
    });
    failedImports.forEach((item, index) => issues.push({
        id: `import:${index}:${item.name}`, kind: 'import', level: 'error', title: item.name,
        detail: item.status, impact: 'Le fichier n’a pas été intégré aux calculs.',
        method: 'Validation locale du format et des limites d’import.',
        action: 'Corriger ou réexporter le fichier, puis l’importer à nouveau.', affectedCount: 0
    }));
    if (apiWarnings.length) issues.push({
        id: 'api:partial', kind: 'api', level: 'warn', title: 'Réponse API partielle',
        detail: `${qualityNumber(apiWarnings.length)} enrichissement(s) ou endpoint(s) indisponible(s).`,
        description: apiWarnings.join(' · '), method: 'État des réponses API du compte connecté et de l’activité récente.',
        impact: 'Certaines métadonnées ou listes API peuvent manquer ; les valeurs disponibles ne sont pas complétées artificiellement.',
        action: 'Réessayer la synchronisation ou consulter les détails techniques Trading 212.', affectedCount: 0
    });
    if (reconciliationWarning) issues.push({
        id: 'api:reconciliation', kind: 'api', level: 'warn', title: 'Rapprochement API à examiner',
        detail: reconciliationStatus.textContent || 'Les totaux comparés présentent un écart.',
        description: document.querySelector('#apiReconciliationNotice')?.textContent || '',
        method: 'Rapprochement local/API : seuil min. 1 unité monétaire ou 0,1 % lorsque la comparaison est autorisée.',
        impact: 'La valeur reste affichée telle quelle ; aucun écart n’est corrigé automatiquement.',
        action: 'Vérifier la couverture, les devises, les montants exclus et les définitions des champs API.', affectedCount: 0
    });
    runtimeEvents.slice(-100).reverse().forEach((item, index) => issues.push({
        id: `runtime:${index}:${item.event}:${item.timestamp}`, kind: 'runtime', level: 'error',
        title: item.title || item.event || 'Erreur technique', detail: item.message || item.source || 'Erreur détectée pendant cette session.',
        description: `Événement ${item.event || 'technique'}${item.source ? ` · ${item.source}` : ''}`,
        method: 'Événements d’erreur front-end capturés dans la session courante ; aucune pile d’exécution ni donnée secrète n’est affichée.',
        impact: 'Une erreur d’interface peut empêcher l’actualisation d’un panneau sans invalider automatiquement tout l’historique.',
        action: 'Recharger la page. Si l’erreur revient, transmettre le nom de l’événement au support.', affectedCount: 0
    }));

    const errorCount = issues.filter(issue => issue.level === 'error' && issue.kind !== 'runtime').length,
        warningCount = issues.filter(issue => issue.level === 'warn').length,
        runtimeCount = issues.filter(issue => issue.kind === 'runtime').length,
        affectedCount = report?.affectedRowCount || 0,
        overview = document.querySelector('.quality-overview'),
        title = document.querySelector('#qualityOverviewTitle'),
        detail = document.querySelector('#qualityOverviewDetail'),
        mark = document.querySelector('#qualityHealthMark'),
        source = document.querySelector('#qualitySourceLabel'),
        scope = document.querySelector('#qualityDatasetScope'),
        checksCount = document.querySelector('#qualityChecksCount');

    S.qualityIssues = issues;
    source.textContent = S.activeSource === 'api' ? qualityText('API Trading 212') : S.activeSource === 'csv' ? qualityText('Import CSV') : qualityText('Aucune source active');
    document.querySelector('#qualityErrorCount').textContent = qualityNumber(errorCount);
    document.querySelector('#qualityWarningCount').textContent = qualityNumber(warningCount);
    document.querySelector('#qualityRuntimeCount').textContent = qualityNumber(runtimeCount);
    document.querySelector('#qualityAffectedCount').textContent = qualityNumber(affectedCount);
    document.querySelector('#qualityDuplicateCount').textContent = qualityNumber(S.duplicateCount);
    scope.textContent = hasData
        ? `${qualityNumber(S.data.length)} ${qualityText('opération(s) analysée(s)')} · ${coverage.first ? `${new Date(`${coverage.first}T12:00:00Z`).toLocaleDateString(uiLocale())} → ${new Date(`${coverage.last}T12:00:00Z`).toLocaleDateString(uiLocale())}` : qualityText('dates indisponibles')}`
        : qualityText('Aucune opération analysée');
    checksCount.textContent = qualityNumber((report?.checks.length || 0) + Number(Boolean(hasData && coverage.mode !== 'complete' && coverage.mode !== 'none')) + activeImports.length + Number(Boolean(S.activeSource === 'api' && S.live?.connected)));
    const level = errorCount ? 'error' : warningCount || runtimeCount ? 'warn' : hasData ? 'ok' : 'info';
    overview.dataset.level = level;
    mark.textContent = level === 'error' ? '!' : level === 'warn' ? '!' : level === 'ok' ? '✓' : '·';
    title.textContent = qualityText(errorCount ? failedImports.length ? 'Import refusé · action nécessaire' : 'Donnée bloquante · action nécessaire' : warningCount || runtimeCount ? 'Vérifications nécessaires' : hasData ? 'Aucune anomalie détectée' : 'En attente de données');
    detail.textContent = qualityText(errorCount
        ? failedImports.length ? 'Au moins un fichier n’a pas été accepté. Les opérations valides déjà importées restent séparées.' : 'Une date ou une donnée critique est illisible ; ouvrez le détail pour voir les lignes concernées.'
        : warningCount || runtimeCount
            ? 'Les alertes listées précisent les lignes ou contrôles à examiner avant d’utiliser les résultats.'
            : hasData ? 'Les contrôles disponibles sont passés ; cela ne garantit pas que l’export couvre toute la vie du compte.'
                : 'Importez un export Trading 212 ou synchronisez l’historique API pour lancer les contrôles.');
    const checkedAt = S.qualityCheckedRows !== S.data || S.qualityCheckedCurrency !== S.baseCurrency || !S.qualityCheckedAt
        ? new Date() : new Date(S.qualityCheckedAt);
    if (S.qualityCheckedRows !== S.data || S.qualityCheckedCurrency !== S.baseCurrency || !S.qualityCheckedAt) {
        S.qualityCheckedRows = S.data;
        S.qualityCheckedCurrency = S.baseCurrency;
        S.qualityCheckedAt = checkedAt.toISOString()
    }
    document.querySelector('#qualityCheckedAt').textContent = hasData ? `${qualityText('Contrôle local')} · ${qualityDate(checkedAt)}` : qualityText('En attente de données');
    document.querySelector('#qualityMetricRows').innerHTML = qualityMetricRows(report, coverage);
    renderQualityIssueList(issues, hasData);
    document.querySelector('#qualityChecksCount').closest('.quality-overview-foot')?.classList.toggle('has-failures', Boolean(errorCount || warningCount || runtimeCount));
    if (location.hash === '#api-report') window.PortfolioI18n?.refresh(document.querySelector('#api-report'))
}

function openQualityDetail(issue) {
    const dialog = document.querySelector('#qualityDetailDialog');
    if (!dialog || !issue) return;
    qualityDetailPage = 0;
    showQualityDetail(issue, true)
}

function showQualityDetail(issue, openDialog = false) {
    const dialog = document.querySelector('#qualityDetailDialog'), title = document.querySelector('#qualityDetailTitle'), severity = document.querySelector('#qualityDetailSeverity'), content = document.querySelector('#qualityDetailContent');
    if (!dialog || !issue) return;
    title.textContent = qualityText(issue.title);
    severity.textContent = qualityText(issue.kind === 'runtime' ? 'Technique' : issue.level === 'error' ? 'Bloquant' : issue.level === 'info' ? 'Information' : 'À vérifier');
    severity.dataset.level = issue.kind === 'runtime' ? 'runtime' : issue.level;
    let rows = [], rowCount = 0;
    if (issue.kind === 'check' && S.data.length) {
        const firstRow = qualityDetailPage * QUALITY_PAGE_SIZE,
            check = dataQuality(S.data, { includeRows: true, force: true, detailCheckId: issue.checkId, detailOffset: firstRow, detailLimit: QUALITY_PAGE_SIZE }).checks.find(item => item.id === issue.checkId);
        rows = check?.affectedRows || [];
        rowCount = check?.affectedCount || 0;
        issue = { ...issue, detail: check?.detail || issue.detail, method: check?.method || issue.method, impact: check?.impact || issue.impact, action: check?.action || issue.action, affectedCount: check?.affectedCount || 0 }
    }
    const first = qualityDetailPage * QUALITY_PAGE_SIZE, pageRows = rows, pageCount = Math.max(1, Math.ceil(rowCount / QUALITY_PAGE_SIZE));
    const dataTable = rowCount ? `<h3>${e(qualityText('Opérations concernées'))} · ${qualityNumber(rowCount)}</h3><div class="quality-detail-table-wrap"><table class="quality-detail-table"><thead><tr><th>${e(qualityText('Date'))}</th><th>${e(qualityText('Instrument'))}</th><th>${e(qualityText('Action'))}</th><th>${e(qualityText('Source · référence'))}</th><th>${e(qualityText('Champs'))}</th><th>${e(qualityText('Pourquoi'))}</th></tr></thead><tbody>${pageRows.map(row => {
        const reference = row.file ? `${row.file} · ${qualityText('enregistrement CSV')} ${row.record}` : row.id ? `ID ${row.id}` : row.source === 'API Trading 212' ? `${qualityText('opération')} ${row.record}` : `${qualityText('ligne')} ${row.record}`;
        return `<tr><td>${e(row.date || '—')}</td><td>${e(row.ticker || '—')}</td><td>${e(row.action || '—')}</td><td>${e(row.source || '—')}<br><small>${e(reference)}</small></td><td>${e(row.fields.join(', ') || '—')}<br><small>${row.fields.map(field => `${e(field)}: ${e(row.values[field] || '—')}`).join('<br>')}</small></td><td>${e(qualityText(row.reason || '—'))}</td></tr>`
    }).join('')}</tbody></table></div><div class="quality-detail-pagination"><button type="button" data-quality-page="prev" ${qualityDetailPage <= 0 ? 'disabled' : ''}>‹ ${e(qualityText('Précédent'))}</button><span>${qualityNumber(first + 1)}–${qualityNumber(Math.min(first + pageRows.length, rowCount))} / ${qualityNumber(rowCount)} · ${e(qualityText('page'))} ${qualityNumber(qualityDetailPage + 1)} / ${qualityNumber(pageCount)}</span><button type="button" data-quality-page="next" ${qualityDetailPage + 1 >= pageCount ? 'disabled' : ''}>${e(qualityText('Suivant'))} ›</button></div>` : '';
    content.innerHTML = `<p class="quality-detail-summary">${e(qualityText(issue.detail || issue.description || ''))}</p><div class="quality-detail-grid"><div><small>${e(qualityText('Impact'))}</small><span>${e(qualityText(issue.impact || 'Aucun impact financier n’est estimé automatiquement.'))}</span></div><div><small>${e(qualityText('Méthode de contrôle'))}</small><span>${e(qualityText(issue.method || 'Vérification locale des données importées.'))}</span></div><div><small>${e(qualityText('Action conseillée'))}</small><span>${e(qualityText(issue.action || 'Consulter le justificatif Trading 212 d’origine.'))}</span></div></div>${issue.description ? `<h3>${e(qualityText('Contexte'))}</h3><p>${e(qualityText(issue.description))}</p>` : ''}${dataTable}`;
    content.querySelectorAll('[data-quality-page]').forEach(button => button.addEventListener('click', () => {
        qualityDetailPage += button.dataset.qualityPage === 'next' ? 1 : -1;
        showQualityDetail(issue)
    }));
    if (openDialog && !dialog.open) dialog.showModal();
    window.PortfolioI18n?.refresh(dialog)
}

function initializeQualityDashboardEvents() {
    if (document.body.dataset.qualityDashboardReady === '1') return;
    document.body.dataset.qualityDashboardReady = '1';
    document.addEventListener('click', event => {
        const filter = event.target.closest?.('[data-quality-filter]');
        if (filter) {
            const resetToAll = filter.dataset.qualityFilter === 'all';
            S.qualityFilter = filter.dataset.qualityFilter || 'all';
            renderQualityIssueList(S.qualityIssues || [], S.data.length > 0);
            if (filter.closest('.quality-overview-counts')) {
                const heading = document.querySelector('#qualityIssuesTitle');
                heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                heading?.focus({ preventScroll: true })
            } else if (resetToAll) document.querySelector('#qualityIssuesTitle')?.focus({ preventScroll: true });
            return
        }
        const openButton = event.target.closest?.('[data-quality-open]');
        if (openButton) {
            const issue = S.qualityIssues?.find(item => item.id === openButton.dataset.qualityOpen);
            if (issue) openQualityDetail(issue);
            return
        }
        const metric = event.target.closest?.('[data-quality-metric]');
        if (metric) {
            const row = [...document.querySelectorAll('#qualityMetricRows [data-quality-metric]')].find(button => button.dataset.qualityMetric === metric.dataset.qualityMetric)?.closest('tr');
            if (!row) return;
            const id = metric.dataset.qualityMetric, name = row.cells[0].textContent.trim(), state = row.cells[1].textContent.trim(), detail = row.cells[2].querySelector('span')?.textContent || '';
            openQualityDetail({
                id: `metric:${id}`, kind: 'metric', level: 'info', title: name, detail: `${state} · ${detail}`,
                impact: metric.dataset.qualityImpact, method: metric.dataset.qualityMethod,
                description: metric.dataset.qualityDescription, action: metric.dataset.qualityAction
            })
        }
    });
    document.querySelector('#qualityRecheck')?.addEventListener('click', () => {
        S.qualityCache = null;
        S.qualityCheckedRows = null;
        S.qualityCheckedAt = null;
        renderQualityDashboard()
    });
    document.querySelector('#qualityDetailClose')?.addEventListener('click', () => document.querySelector('#qualityDetailDialog')?.close());
    document.querySelector('#qualityDetailDialog')?.addEventListener('click', event => {
        if (event.target === event.currentTarget) event.currentTarget.close()
    });
    document.querySelector('.api-diagnostics-details')?.addEventListener('toggle', event => {
        if (event.currentTarget.open) renderApiReport()
    });
    document.addEventListener('portfolio:languagechange', () => {
        if (location.hash === '#api-report') renderQualityDashboard()
    });
    document.addEventListener('portfolio:viewchange', event => {
        if (event.detail?.id === 'api-report') renderQualityDashboard()
    })
}
