'use strict';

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

function validOperationDate(value) {
    const text = String(value || '').trim(),
        match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(text);
    if (!match || Number.isNaN(Date.parse(text))) return false;
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]), check = new Date(0);
    check.setUTCHours(0, 0, 0, 0);
    check.setUTCFullYear(year, month - 1, day);
    return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day
}

async function importCsvFiles(fileList) {
    const files = [...fileList].filter(file => file.name.toLowerCase().endsWith('.csv'));
    if (!files.length) return;
    if (files.length > IMPORT_LIMITS.files) {
        const message = `Import refusé : ${IMPORT_LIMITS.files} fichiers maximum par sélection.`;
        dashboardLog('warning', 'calculation_csv_import_limited', message, 'csv-import');
        alert(message);
        return
    }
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
            const rows = validateTrading212Rows(await parseCsvFile(file));
            if (merged.length + rows.length > IMPORT_LIMITS.rows) {
                throw new Error(`Historique trop volumineux (${IMPORT_LIMITS.rows.toLocaleString(uiLocale())} opérations maximum)`)
            }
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
        activeImports = S.imports.filter(item => S.activeSource === 'api' ? item.source === 'api' : item.source === 'csv' || item.source === 'demo'),
        overview = document.querySelector('#importOverview'),
        sourceDetails = document.querySelector('#sourceDetails'),
        importHistory = document.querySelector('#importHistoryPanel');
    if (overview) overview.hidden = !S.data.length;
    if (sourceDetails) sourceDetails.hidden = !S.data.length;
    if (importHistory) importHistory.hidden = !activeImports.length;
    document.querySelector('#importFileCount').textContent = activeImports.length.toLocaleString(uiLocale());
    document.querySelector('#uniqueRowCount').textContent = S.data.length.toLocaleString(uiLocale());
    document.querySelector('#duplicateRowCount').textContent = S.duplicateCount.toLocaleString(uiLocale());
    document.querySelector('#coveragePeriod').textContent = dates.length ? `${dates[0].slice(0,4)} → ${dates.at(-1).slice(0,4)}` : '—';
    document.querySelector('#coverageDetail').textContent = dates.length ? `${new Date(dates[0]).toLocaleDateString(uiLocale())} au ${new Date(dates.at(-1)).toLocaleDateString(uiLocale())}` : 'Aucune donnée';
    const importHistoryCount = document.querySelector('#importHistoryCount');
    if (importHistoryCount) importHistoryCount.textContent = activeImports.length.toLocaleString(uiLocale());
    document.querySelector('#importRows').innerHTML = activeImports.length ? activeImports.map(item => `<tr><td><b>${e(item.name)}</b></td><td>${item.start?new Date(item.start).toLocaleDateString(uiLocale())+' → '+new Date(item.end).toLocaleDateString(uiLocale()):'—'}</td><td>${item.total.toLocaleString(uiLocale())}</td><td class="positive">${item.added.toLocaleString(uiLocale())}</td><td class="${item.duplicates?'negative':''}">${item.duplicates.toLocaleString(uiLocale())}</td></tr>`).join('') : '<tr><td colspan="5" class="empty">Aucun import pour la source active.</td></tr>';
    renderDataQuality();
    renderCoverage();
    renderAccountReconciliation();
    updateApiReconciliation();
    if (typeof renderQualityDashboard === 'function') renderQualityDashboard();
    setHistoryDateDefaults()
}

function dataQuality(rows, options = {}) {
    const includeRows = options.includeRows === true,
        force = options.force === true,
        detailCheckId = options.detailCheckId || '',
        baseCurrency = datasetBaseCurrency(rows);
    if (!force && rows === S.data && S.qualityCache?.rows === rows && S.qualityCache.baseCurrency === baseCurrency && (!includeRows || S.qualityCache.includeRows)) {
        return S.qualityCache.report
    }
    const positions = {},
        affectedIndexes = new Set(),
        detailOffset = Math.max(0, Number(options.detailOffset) || 0),
        detailLimit = Math.max(1, Math.min(200, Number(options.detailLimit) || 40)),
        indexed = rows.map((row, index) => ({ row, index })),
        schemas = new Set(rows.map(row => Object.keys(row).sort().join('|'))),
        missingIds = indexed.filter(({ row }) => !String(row.ID || '').trim()),
        supported = action => action === 'Market buy' || action === 'Market sell' ||
            action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit' ||
            action === 'New card cost' || action === 'Currency conversion' ||
            action === 'Stock distribution' || action === 'Stock split open' ||
            action === 'Stock split close' || /Dividend|Interest|cashback/i.test(action),
        checks = [],
        rowDetail = ({ row, index, fields = [], reason = '' }) => {
            const ref = S.rowReferences.get(row) || {
                source: S.activeSource === 'api' ? 'API Trading 212' : 'Jeu de données actif',
                file: '', record: index + 1
            };
            return {
                source: ref.source,
                file: ref.file || '',
                record: ref.record || index + 1,
                date: String(row['Time (UTC)'] || '').slice(0, 19).replace('T', ' '),
                ticker: String(row.Ticker || row.ISIN || '—'),
                action: String(row.Action || '—'),
                id: String(row.ID || ''),
                fields,
                reason,
                values: Object.fromEntries(fields.map(field => [field, String(row[field] ?? '')]))
            }
        },
        addCheck = (id, title, level, detail, entries = [], impact = '', method = '', action = '') => {
            if (level === 'warn' || level === 'error') entries.forEach(entry => affectedIndexes.add(entry.index));
            checks.push({
                id, title, level, detail, affectedCount: entries.length,
                affectedRows: includeRows && (!detailCheckId || detailCheckId === id)
                    ? entries.slice(detailOffset, detailOffset + detailLimit).map(rowDetail) : [], impact, method, action
            })
        },
        invalidNumbers = indexed.map(item => ({
            ...item,
            fields: ['Total', 'Result', 'No. of shares'].filter(field => {
                const value = String(item.row[field] || '').trim();
                return value && !Number.isFinite(Number(value.replace(',', '.')))
            })
        })).filter(item => item.fields.length),
        incomeRows = indexed.filter(({ row }) => /Dividend|Interest/i.test(row.Action || '')),
        incomeAmountIssues = incomeRows.filter(({ row }) => {
            const raw = String(row.Total || '').trim();
            return !raw || !Number.isFinite(Number(raw.replace(',', '.')))
        }),
        invalidDates = indexed.filter(({ row }) => {
            const value = String(row['Time (UTC)'] || '').trim();
            return !validOperationDate(value)
        }),
        unsupported = indexed.filter(({ row }) => !supported(row.Action || '')),
        unreliableCurrencies = indexed.map(item => ({
            ...item,
            fields: Object.keys(currencyColumns).filter(field => {
                const raw = String(item.row[field] || '').trim();
                return raw && n(raw) && baseAmount(item.row, field, baseCurrency) === null
            })
        })).filter(item => item.fields.length),
        missingAmounts = indexed.map(item => {
            const action = item.row.Action || '',
                fields = /Market buy|Market sell/.test(action) ? ['Total']
                    : /Dividend|Interest|cashback/i.test(action) ? ['Total'] : [],
                missing = fields.filter(field => !String(item.row[field] || '').trim());
            if (action === 'Market sell' && !String(item.row.Result || '').trim()) missing.push('Result');
            return { ...item, fields: missing }
        }).filter(item => item.fields.length),
        invalidQuantities = indexed.filter(({ row }) => /Market buy|Market sell/.test(row.Action || '') && !(n(row['No. of shares']) > 0));
    let insufficientHistory = 0,
        zeroBasisSales = 0,
        zeroCostDisposals = 0,
        implicitAdjustments = 0,
        insufficientRows = [],
        zeroBasisRows = [],
        zeroCostRows = [],
        implicitRows = [];
    [...indexed].sort((a, b) => new Date(a.row['Time (UTC)']) - new Date(b.row['Time (UTC)'])).forEach(({ row, index }) => {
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
                implicitAdjustments++;
                implicitRows.push({ row, index, fields: ['No. of shares', 'Total', 'Result'], reason: 'Quantité vendue supérieure à la quantité reconstituée ; prix de revient exporté compatible avec une clôture complète.' })
            } else if (qty > position.qty + 1e-7) {
                insufficientHistory++;
                insufficientRows.push({ row, index, fields: ['No. of shares'], reason: `Vente de ${qty} titre(s), quantité connue avant la vente : ${position.qty}.` })
            }
            const average = position.qty ? position.cost / position.qty : 0,
                removed = implicitFullClose ? position.cost : exportedBasis === null ? Math.min(position.cost, average * qty) : Math.min(position.cost, exportedBasis);
            if (exportedBasis !== null && exportedBasis <= .000001) {
                if (qty <= position.qty + 1e-7) {
                    zeroCostDisposals++;
                    zeroCostRows.push({ row, index, fields: ['Total', 'Result'], reason: 'Prix de revient nul observé ; cela peut être légitime pour certains titres reçus.' })
                } else {
                    zeroBasisSales++;
                    zeroBasisRows.push({ row, index, fields: ['Total', 'Result'], reason: 'Prix de revient de cession nul sans quantité antérieure reconstituable.' })
                }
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
    const unreliableDetails = unreliableCurrencies.map(item => ({ ...item, reason: `Conversion vers ${baseCurrency} impossible sans taux exploitable.` }));
    addCheck('invalid-dates', 'Dates invalides', invalidDates.length ? 'error' : 'ok', invalidDates.length ? `${invalidDates.length} opération(s) ont une date invalide.` : 'Toutes les dates peuvent être lues.', invalidDates, 'Toutes les mesures par période et la chronologie.', 'Date au format ISO interprétable par le navigateur.', 'Corriger la date dans la source puis réimporter le fichier.');
    addCheck('invalid-numbers', 'Valeurs numériques illisibles', invalidNumbers.length ? 'warn' : 'ok', invalidNumbers.length ? `${invalidNumbers.length} ligne(s) contiennent des montants ou quantités illisibles.` : 'Aucune valeur numérique invalide détectée.', invalidNumbers.map(item => ({ ...item, reason: `Valeur non numérique dans : ${item.fields.join(', ')}.` })), 'Calculs utilisant le montant, le résultat ou la quantité.', 'Les champs Total, Result et No. of shares doivent contenir des nombres lisibles.', 'Vérifier le séparateur décimal et les caractères du champ signalé.');
    addCheck('missing-amounts', 'Montants nécessaires absents', missingAmounts.length ? 'warn' : 'ok', missingAmounts.length ? `${missingAmounts.length} opération(s) n’ont pas tous les montants nécessaires.` : 'Les opérations contrôlées contiennent les montants attendus.', missingAmounts.map(item => ({ ...item, reason: `Champ(s) requis absent(s) : ${item.fields.join(', ')}.` })), 'Résultat réalisé, revenus et dépenses selon le type d’opération.', 'Vérification des champs financiers requis selon l’action exportée.', 'Comparer à l’export détaillé Trading 212 ; ne pas remplacer un montant manquant par zéro.');
    addCheck('invalid-quantities', 'Quantités de titres absentes ou nulles', invalidQuantities.length ? 'warn' : 'ok', invalidQuantities.length ? `${invalidQuantities.length} achat(s) ou vente(s) ont une quantité nulle ou absente.` : 'Les achats et ventes ont une quantité positive.', invalidQuantities.map(item => ({ ...item, fields: ['No. of shares'], reason: 'Aucune quantité positive exploitable.' })), 'Quantités détenues et prix de revient par titre.', 'Les achats et ventes doivent avoir une quantité strictement positive.', 'Vérifier la quantité dans l’export et le type d’opération.');
    addCheck('unsupported-actions', 'Types d’opérations non pris en charge', unsupported.length ? 'warn' : 'ok', unsupported.length ? `${unsupported.length} opération(s) ne sont pas prises en charge par les calculs.` : 'Tous les types d’opérations détectés sont pris en charge.', unsupported.map(item => ({ ...item, fields: ['Action'], reason: `Action non reconnue : ${item.row.Action || '(vide)'}.` })), 'Les indicateurs associés aux opérations concernées.', 'La liste des actions connues est comparée aux opérations importées.', 'Vérifier la catégorie dans l’export ; ne pas l’assimiler à un dépôt ou une vente sans preuve.');
    addCheck('insufficient-history', 'Historique de quantité insuffisant', insufficientHistory ? 'warn' : 'ok', insufficientHistory ? `${insufficientHistory} vente(s) dépassent la quantité connue, même après prise en compte des splits et distributions.` : 'Les ventes sont couvertes par les quantités connues.', insufficientRows, 'Prix de revient, plus-values et mesures de performance réalisées.', 'Suivi chronologique des quantités par titre ; alerte si la quantité vendue dépasse la quantité reconstituée (tolérance 0,0000001).', 'Importer les achats ou opérations sur titres manquants ; ne confirmer l’historique qu’après vérification.');
    addCheck('implicit-adjustments', 'Ajustements de quantité implicites', implicitAdjustments ? 'warn' : 'ok', implicitAdjustments ? `${implicitAdjustments} clôture(s) ont été rapprochées d’un ajustement implicite de quantité.` : 'Aucun ajustement implicite de quantité détecté.', implicitRows, 'Quantité historique et prix de revient par titre.', 'Une quantité excédentaire est rapprochée si le prix de revient exporté correspond au coût suivi, à 0,05 € ou 1 % près.', 'Vérifier un split, une consolidation ou un trou d’historique à la date concernée.');
    addCheck('zero-basis-sales', 'Prix de revient non reconstituable', zeroBasisSales ? 'warn' : 'ok', zeroBasisSales ? `${zeroBasisSales} vente(s) ont un prix de revient nul sans quantité antérieure suffisante.` : 'Aucune vente à prix de revient inexpliqué détectée.', zeroBasisRows, 'Plus ou moins-values et estimation fiscale des cessions.', 'Prix de revient estimé depuis Total moins Result ; un coût nul est signalé si la quantité préalable est insuffisante.', 'Retrouver l’achat initial ou l’opération de transfert correspondante.');
    addCheck('zero-cost-disposals', 'Cessions de titres reçus sans coût', zeroCostDisposals ? 'info' : 'ok', zeroCostDisposals ? `${zeroCostDisposals} cession(s) concernent des titres dont le coût exporté est nul ; cela peut être légitime.` : 'Aucune cession de titre reçu à coût nul.', zeroCostRows, 'Prix de revient par titre ; pas nécessairement une anomalie.', 'Un résultat égal au montant de cession peut correspondre à un titre reçu gratuitement.', 'Vérifier la nature de la distribution avant toute correction.');
    addCheck('unreliable-currency', `Conversions non calculables vers ${baseCurrency}`, unreliableCurrencies.length ? 'warn' : 'ok', unreliableCurrencies.length ? `${unreliableCurrencies.length} ligne(s) en devise étrangère sont exclues des agrégats ${baseCurrency}, sans taux artificiel.` : `Tous les montants utilisés sont exprimés ou convertibles en ${baseCurrency}.`, unreliableDetails, 'Capital, résultat, revenus et dépenses concernés.', 'La conversion exige un taux exploitable fourni par la source ; aucun taux supposé n’est utilisé.', 'Vérifier la devise et le taux dans le relevé original.');
    addCheck('missing-ids', 'Identifiants absents', 'info', `${missingIds.length} ligne(s) sans ID ; une empreinte des champs sert au dédoublonnage.`, [], 'Traçabilité et rapprochement de doublons.', 'Un ID stable est privilégié ; à défaut, une empreinte complète de la ligne est utilisée.', 'Aucune action requise si les opérations restent distinguables.');
    addCheck('csv-schemas', 'Variantes de colonnes', 'info', `${schemas.size} schéma(s) de colonnes détecté(s) et fusionné(s).`, [], 'Lecture des champs importés.', 'Les colonnes sont rapprochées par nom ; les variantes restent inspectables.', 'Contrôler les changements de format si une colonne disparaît.');
    const report = {
        checks,
        issues: checks.filter(check => check.level === 'warn' || check.level === 'error'),
        warnings: checks.filter(check => check.level === 'warn').length,
        affectedRowCount: affectedIndexes.size,
        salesCount: indexed.filter(({ row }) => row.Action === 'Market sell').length,
        incomeCount: incomeRows.length,
        incomeIssueCount: incomeAmountIssues.length + unreliableCurrencies.filter(({ row }) => /Dividend|Interest/i.test(row.Action || '')).length + (S.a?.unknownIncome || 0),
        insufficientHistory, zeroBasisSales, zeroCostDisposals,
        implicitAdjustments, unreliableCurrencies: unreliableCurrencies.length,
        invalidNumbers: invalidNumbers.length,
        invalidDates: invalidDates.length,
        unsupportedActions: unsupported.length,
        missingAmounts: missingAmounts.length,
        missingQuantities: invalidQuantities.length,
        unknownRealized: S.a?.unknownRealized || 0,
        unknownIncome: S.a?.unknownIncome || 0,
        unknownCosts: S.a?.unknownCosts || 0,
        excludedAmounts: S.a?.excludedAmounts || 0
    };
    if (!includeRows && !force && rows === S.data) S.qualityCache = { rows, baseCurrency, includeRows, report };
    return report
}

function renderDataQuality() {
    const panel = document.querySelector('#importErrorPanel'),
        container = document.querySelector('#importErrorList'),
        summary = document.querySelector('#importErrorSummary');
    if (!panel || !container || !summary) return;
    const activeImports = S.imports.filter(item => S.activeSource === 'api' ? item.source === 'api' : item.source === 'csv' || item.source === 'demo'),
        latestImports = new Map(activeImports.map(item => [`${item.source}|${item.name}`, item])),
        importFailures = [...latestImports.values()]
            .filter(item => !['Importé', 'Synchronisé', 'Démonstration'].includes(item.status))
            .map(item => ({ level: 'error', title: item.name, detail: item.status }));
    if (S.data.length) {
        dataQuality(S.data, { includeRows: false }).checks
            .filter(check => check.level === 'warn' || check.level === 'error')
            .forEach(check => dashboardLog('warning', 'calculation_quality_warning', `${check.title} : ${check.detail}`, `data.${S.activeSource}`));
    }
    panel.hidden = !importFailures.length;
    summary.textContent = importFailures.length === 1 ? 'Échec d’import' : 'Échecs d’import';
    container.innerHTML = importFailures.map(issue => {
        return `<div class="source-alert-item error" role="listitem"><span aria-hidden="true">✖</span><span><b>${e(issue.title)}</b> · ${e(issue.detail)}</span></div>`
    }).join('')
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
    const rowsByMonth = new Map();
    rows.forEach(row => {
        const month = String(row['Time (UTC)'] || '').slice(0, 7);
        if (!month) return;
        if (!rowsByMonth.has(month)) rowsByMonth.set(month, []);
        rowsByMonth.get(month).push(row)
    });
    const documentedByMonth = new Map([...rowsByMonth].map(([month, monthRows]) => [
        month,
        documentedNetResultBreakdown(monthRows, S.baseCurrency).result
    ]));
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
        o.pnl = documentedByMonth.get(m) || 0;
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
        pnl = list.at(-1)?.pnlDocumentedCum || 0,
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
