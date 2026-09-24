'use strict';

const QUALITY_LEVELS = {
    ok: { icon: '✔', label: 'Conforme' },
    warn: { icon: '⚠', label: 'À vérifier' },
    error: { icon: '✖', label: 'Bloquant' },
    info: { icon: 'ℹ', label: 'Information' }
};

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
        activeImports = S.imports.filter(item => S.activeSource === 'api' ? item.source === 'api' : item.source === 'csv' || item.source === 'demo');
    document.querySelector('#importFileCount').textContent = activeImports.length.toLocaleString(uiLocale());
    document.querySelector('#uniqueRowCount').textContent = S.data.length.toLocaleString(uiLocale());
    document.querySelector('#duplicateRowCount').textContent = S.duplicateCount.toLocaleString(uiLocale());
    document.querySelector('#coveragePeriod').textContent = dates.length ? `${dates[0].slice(0,4)} → ${dates.at(-1).slice(0,4)}` : '—';
    document.querySelector('#coverageDetail').textContent = dates.length ? `${new Date(dates[0]).toLocaleDateString(uiLocale())} au ${new Date(dates.at(-1)).toLocaleDateString(uiLocale())}` : 'Aucune donnée';
    document.querySelector('#importRows').innerHTML = activeImports.length ? activeImports.map(item => `<tr><td><b>${e(item.name)}</b></td><td>${item.start?new Date(item.start).toLocaleDateString(uiLocale())+' → '+new Date(item.end).toLocaleDateString(uiLocale()):'—'}</td><td>${item.total.toLocaleString(uiLocale())}</td><td class="positive">${item.added.toLocaleString(uiLocale())}</td><td class="${item.duplicates?'negative':''}">${item.duplicates.toLocaleString(uiLocale())}</td><td><span class="badge">${e(item.status)}</span></td></tr>`).join('') : '<tr><td colspan="6" class="empty">Aucun import pour la source active.</td></tr>';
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
        summary.textContent = 'ℹ En attente de données';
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
    summary.textContent = quality.warnings ? `⚠ ${quality.warnings} point(s) à vérifier` : '✔ Contrôles automatiques réussis';
    summary.className = `quality-status ${quality.warnings ? 'warn' : 'ok'}`;
    container.innerHTML = quality.checks.map(check => {
        const presentation = QUALITY_LEVELS[check.level] || QUALITY_LEVELS.info;
        return `<div class="quality-check ${check.level}" role="listitem"><span class="quality-icon" aria-hidden="true">${presentation.icon}</span><div class="quality-content"><div class="quality-heading"><b>${e(check.title)}</b><span class="quality-level">${presentation.label}</span></div><span class="quality-detail">${e(check.detail)}</span></div></div>`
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
