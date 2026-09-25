'use strict';

function renderCostTimeline(months) {
    const svg = document.querySelector('#costChart'),
        allSeries = [
            { key: 'fx', label: 'Conversion', color: '#6ea2ff' },
            { key: 'taxes', label: 'Taxes de transaction', color: '#f5b955' },
            { key: 'withholding', label: 'Retenues sur revenus', color: '#a88bff' },
            { key: 'other', label: 'Frais annexes', color: '#8fa1bb' }
        ],
        selectedKeys = new Set([...document.querySelectorAll('[data-cost-series]:checked')].map(input => input.value)),
        series = allSeries.filter(item => selectedKeys.has(item.key)),
        buckets = aggregateTimeSeries(months, allSeries.map(item => item.key)),
        totals = buckets.map(bucket => series.reduce((sum, item) => sum + Math.max(0, bucket[item.key] || 0), 0)),
        W = 760, H = 250, p = { l: 58, r: 16, t: 18, b: 38 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    document.querySelectorAll('[data-cost-series]').forEach(input => input.closest('tr')?.classList.toggle('selected', input.checked));
    if (!series.length) {
        disableChartHover(svg);
        svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="#8e9dbb">Cochez au moins un coût à afficher</text>`;
        return buckets
    }
    if (!buckets.length || !totals.some(Boolean)) {
        disableChartHover(svg);
        svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="#8e9dbb">Aucun coût documenté sur cette période</text>`;
        return buckets
    }
    const maximum = Math.max(1, ...totals), plotHeight = H - p.t - p.b,
        Y = value => p.t + (maximum - value) / maximum * plotHeight,
        band = (W - p.l - p.r) / buckets.length,
        barWidth = Math.max(4, Math.min(34, band * .64)),
        labelCount = Math.min(8, buckets.length),
        labelIndices = new Set(Array.from({ length: labelCount }, (_, index) =>
            Math.round(index * (buckets.length - 1) / Math.max(1, labelCount - 1)))),
        hover = [];
    let markup = axes(W, H, p, 0, maximum, incomeAxisMoney);
    buckets.forEach((bucket, index) => {
        const center = p.l + band * index + band / 2, x = center - barWidth / 2, total = totals[index];
        let stack = 0;
        series.forEach(item => {
            const value = Math.max(0, bucket[item.key] || 0);
            if (!value) return;
            const end = stack + value, y = Y(end), height = Math.max(1, Y(stack) - y);
            markup += `<rect class="cost-stack-segment" x="${x}" y="${y}" width="${barWidth}" height="${height}" rx="2" fill="${item.color}"></rect>`;
            stack = end
        });
        if (labelIndices.has(index)) {
            markup += `<text class="cost-axis-label" x="${center}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${e(intervalLabel(bucket))}</text>`
        }
        hover.push({
            x: center, y: Y(total), color: '#f5b955', title: intervalLabel(bucket),
            rangeStart: bucket.rangeStart, rangeEnd: bucket.rangeEnd,
            rows: [
                ...series.filter(item => bucket[item.key]).map(item => ({ label: item.label, value: money.format(bucket[item.key]), color: item.color })),
                { label: 'Total affiché', value: money.format(total), color: '#edf4ff' }
            ]
        })
    });
    svg.innerHTML = markup;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b });
    return buckets
}

function toEur(r, col) {
    return baseAmount(r, col)
}

function dividendCountryFromIsin(isin) {
    const normalized = String(isin || '').trim().toUpperCase(), code = /^[A-Z]{2}/.exec(normalized)?.[0];
    if (!code) return { key: 'unknown', label: 'Pays non identifié' };
    if (code === 'XS') return { key: code, label: 'International (ISIN XS)' };
    try {
        const label = new Intl.DisplayNames([uiLocale()], { type: 'region' }).of(code);
        return { key: code, label: label && label !== code ? `${label} (${code})` : code }
    } catch (_) {
        return { key: code, label: code }
    }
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
        fxOps = 0,
        withholdingOps = 0,
        transactionTaxOps = 0,
        otherCostOps = 0,
        excludedCosts = 0,
        excludedVolumes = 0,
        observedRows = 0;
    const costAmount = (row, field) => {
        const raw = String(row[field] || '').trim();
        if (!raw) return 0;
        const converted = baseAmount(row, field);
        if (converted === null) {
            excludedCosts++;
            return 0
        }
        return Math.abs(converted)
    };
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        observedRows++;
        let f = costAmount(r, 'Currency conversion fee'),
            w = costAmount(r, 'Withholding tax'),
            t = costAmount(r, 'Stamp duty reserve tax') + costAmount(r, 'French transaction tax'),
            extra = (r.Action === 'New card cost' ? costAmount(r, 'Total') : 0) + costAmount(r, 'Deposit fee');
        fx += f;
        withholding += w;
        taxes += t;
        other += extra;
        if (f) fxOps++;
        if (w) withholdingOps++;
        if (t) transactionTaxOps++;
        if (extra) otherCostOps++;
        months[m].fx += f;
        months[m].withholding += w;
        months[m].taxes += t;
        months[m].other += extra;
        months[m].all += f + w + t + extra;
        if (/Market buy|Market sell/.test(r.Action)) {
            let total = baseAmount(r, 'Total'),
                code = String(r['Currency (Price / share)'] || r['Currency (Total)'] || S.baseCurrency).toUpperCase(),
                rate = n(r['Exchange rate']),
                x = curr[code] ??= {
                    code,
                    count: 0,
                    buy: 0,
                    sell: 0,
                    rates: [],
                    rateWeight: 0,
                    weightedRate: 0,
                    fees: 0
                };
            x.count++;
            if (total === null) excludedVolumes++;
            else if (r.Action === 'Market buy') x.buy += Math.abs(total);
            else x.sell += Math.abs(total);
            if (rate) x.rates.push(rate);
            if (rate && total !== null) {
                x.rateWeight += Math.abs(total);
                x.weightedRate += rate * Math.abs(total)
            }
            x.fees += f;
            curr[code] = x;
            if (total !== null) volume += Math.abs(total)
        }
    });
    let all = fx + withholding + taxes + other,
        tradingCosts = fx + taxes,
        taxCosts = withholding + taxes,
        components = [fx, taxes, withholding, other].filter(value => value > 0).length,
        tradingCostRate = volume ? tradingCosts / volume : null;
    document.querySelector('#allCosts').textContent = money.format(all);
    document.querySelector('#allCostsDetail').textContent = `${components}/4 composante(s) · ${visiblePeriodLabel()}`;
    document.querySelector('#taxCosts').textContent = money.format(taxCosts);
    document.querySelector('#taxCostsDetail').textContent = `Retenues sur revenus ${money.format(withholding)} · Transactions ${money.format(taxes)}`;
    document.querySelector('#withholdingCosts').textContent = money.format(withholding);
    document.querySelector('#withholdingCostsDetail').textContent = `${all ? P.format(withholding / all) : '—'} des coûts · ${withholdingOps} prélèvement(s)`;
    document.querySelector('#transactionTaxCosts').textContent = money.format(taxes);
    document.querySelector('#transactionTaxCostsDetail').textContent = `${all ? P.format(taxes / all) : '—'} des coûts · ${transactionTaxOps} opération(s) taxée(s)`;
    document.querySelector('#fxCosts').textContent = money.format(fx);
    document.querySelector('#fxCostsDetail').textContent = fxOps
        ? `${all ? P.format(fx / all) : '—'} des coûts · ${fxOps} opération(s) facturée(s)`
        : 'Aucun frais de change documenté';
    document.querySelector('#otherCosts').textContent = money.format(other);
    document.querySelector('#otherCostsDetail').textContent = otherCostOps
        ? `${all ? P.format(other / all) : '—'} des coûts · ${otherCostOps} opération(s) facturée(s)`
        : 'Aucun frais annexe documenté';
    const componentRows = [
        { key: 'withholding', value: withholding },
        { key: 'taxes', value: taxes },
        { key: 'fx', value: fx },
        { key: 'other', value: other }
    ].sort((left, right) => right.value - left.value), componentRowsHost = document.querySelector('#costComponentRows');
    componentRows.forEach(component => componentRowsHost.append(document.querySelector(`[data-cost-component="${component.key}"]`)));
    document.querySelector('#totalCostRate').textContent = tradingCostRate === null ? '—' : P.format(tradingCostRate);
    const basisPoints = tradingCostRate === null ? null : new Intl.NumberFormat(uiLocale(), { maximumFractionDigits: 1 }).format(tradingCostRate * 10000);
    document.querySelector('#totalCostRateDetail').textContent = tradingCostRate === null
        ? 'Volume négocié non calculable'
        : `${money.format(tradingCosts)} ÷ ${money.format(volume)} · ${basisPoints} pb${excludedVolumes ? ` · ⚠ ${excludedVolumes} opération(s) exclue(s)` : ''}`;
    document.querySelector('#costPeriod').textContent = visiblePeriodLabel();
    const qualityStatus = document.querySelector('#costQualityStatus'),
        qualityIssues = excludedCosts + excludedVolumes;
    qualityStatus.textContent = !observedRows
        ? 'Données requises'
        : qualityIssues ? `⚠ ${excludedCosts} coût(s) et ${excludedVolumes} volume(s) exclus` : '✔ Montants convertibles';
    qualityStatus.className = `quality-status ${!observedRows ? 'info' : qualityIssues ? 'warn' : 'ok'}`;
    const buckets = renderCostTimeline(Object.values(months)),
        peak = buckets.reduce((best, bucket) => {
            const total = ['fx', 'taxes', 'withholding', 'other'].reduce((sum, key) => sum + (bucket[key] || 0), 0);
            return !best || total > best.total ? { bucket, total } : best
        }, null);
    document.querySelector('#peakCostPeriod').textContent = peak?.total ? intervalLabel(peak.bucket) : '—';
    document.querySelector('#peakCostDetail').textContent = peak?.total
        ? `${money.format(peak.total)} · ${P.format(peak.total / all)} du total`
        : 'Aucun coût documenté';
    const currencies = Object.values(curr).sort((left, right) => right.buy + right.sell - left.buy - left.sell),
        currencyCount = document.querySelector('#currencyCount');
    currencyCount.textContent = `${currencies.length} devise(s) négociée(s)`;
    currencyCount.className = `quality-status ${currencies.length ? 'ok' : 'info'}`;
    document.querySelector('#currencyRows').innerHTML = currencies.map(currency => {
        const currencyVolume = currency.buy + currency.sell,
            feeRate = currencyVolume ? currency.fees / currencyVolume : null,
            averageRate = currency.rateWeight
                ? currency.weightedRate / currency.rateWeight
                : currency.rates.length ? currency.rates.reduce((sum, value) => sum + value, 0) / currency.rates.length : null,
            rateRange = currency.rates.length ? `${Math.min(...currency.rates).toFixed(4)} → ${Math.max(...currency.rates).toFixed(4)}` : 'Aucun taux exporté';
        return `<tr>
            <td><b translate="no">${e(currency.code)}</b></td>
            <td><b>${e(money.format(currencyVolume))}</b><small>Achats ${e(money.format(currency.buy))} · Ventes ${e(money.format(currency.sell))}</small></td>
            <td>${currency.count}</td>
            <td>${e(money.format(currency.fees))}</td>
            <td>${feeRate === null ? '—' : e(P.format(feeRate))}</td>
            <td>${averageRate === null ? '—' : averageRate.toFixed(4)}<small>${e(rateRange)}</small></td>
        </tr>`
    }).join('') || '<tr><td colspan="6" class="empty">Aucune opération d’achat ou de vente sur cette période.</td></tr>'
}

function incomeAxisMoney(value) {
    return new Intl.NumberFormat(uiLocale(), {
        style: 'currency', currency: S.baseCurrency, notation: 'compact', maximumFractionDigits: 1
    }).format(value)
}

function renderIncomeTimeline(months) {
    const svg = document.querySelector('#incomeChart'), legend = document.querySelector('#incomeChartLegend'),
        series = [
            { key: 'dividends', legendClass: 'dividends', label: 'Dividendes', color: '#35d39e', fill: 'url(#income-dividends-fill)' },
            { key: 'cashInterest', legendClass: 'cash-interest', label: 'Intérêts sur liquidités', color: '#6ea2ff', fill: 'url(#income-cash-fill)' },
            { key: 'lendingInterest', legendClass: 'lending-interest', label: 'Prêt de titres', color: '#a88bff', fill: 'url(#income-lending-fill)' },
            { key: 'otherInterest', legendClass: 'other-interest', label: 'Autres intérêts', color: '#f5b955', fill: 'url(#income-other-fill)' }
        ],
        buckets = aggregateTimeSeries(months, series.map(item => item.key)),
        totalAbsolute = buckets.reduce((sum, bucket) => sum + series.reduce((part, item) => part + Math.abs(bucket[item.key] || 0), 0), 0),
        W = 760, H = 250, p = { l: 58, r: 16, t: 18, b: 38 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (!buckets.length || !totalAbsolute) {
        disableChartHover(svg);
        svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="#8e9dbb">Aucun dividende ou intérêt sur cette période</text>`;
        legend.innerHTML = '';
        return
    }
    const positiveMaximum = Math.max(1, ...buckets.map(bucket => series.reduce((sum, item) => sum + Math.max(0, bucket[item.key] || 0), 0))),
        negativeMinimum = Math.min(0, ...buckets.map(bucket => series.reduce((sum, item) => sum + Math.min(0, bucket[item.key] || 0), 0))),
        span = positiveMaximum - negativeMinimum || 1,
        plotHeight = H - p.t - p.b,
        Y = value => p.t + (positiveMaximum - value) / span * plotHeight,
        zero = Y(0), band = (W - p.l - p.r) / buckets.length,
        barWidth = Math.max(4, Math.min(30, band * .62)), hover = [];
    let markup = `<defs>
            <pattern id="income-dividends-fill" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#35d39e"/></pattern>
            <pattern id="income-cash-fill" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#497dca"/><path d="M-1 1L1-1M0 6L6 0M5 7L7 5" stroke="#9fc0ff" stroke-width="1"/></pattern>
            <pattern id="income-lending-fill" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#725ab4"/><circle cx="3" cy="3" r="1" fill="#d2c3ff"/></pattern>
            <pattern id="income-other-fill" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#ae7d2d"/><path d="M0 3H6" stroke="#ffe09b" stroke-width="1"/></pattern>
        </defs>` + axes(W, H, p, negativeMinimum, positiveMaximum, incomeAxisMoney)
        + `<line class="income-zero-line" x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}"></line>`;
    buckets.forEach((bucket, index) => {
        const center = p.l + band * index + band / 2, x = center - barWidth / 2;
        let positiveStack = 0, negativeStack = 0;
        series.forEach(item => {
            const value = bucket[item.key] || 0;
            if (!value) return;
            const start = value >= 0 ? positiveStack : negativeStack,
                end = start + value,
                y = Math.min(Y(start), Y(end)), height = Math.max(1, Math.abs(Y(start) - Y(end)));
            markup += `<rect class="income-bar" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${height.toFixed(1)}" rx="2" fill="${item.fill}"><title>${e(`${intervalLabel(bucket)} · ${item.label} ${money.format(value)}`)}</title></rect>`;
            if (value >= 0) positiveStack = end;
            else negativeStack = end
        });
        const labelEvery = Math.max(1, Math.ceil(buckets.length / 8));
        if (index % labelEvery === 0 || index === buckets.length - 1) markup += `<text x="${center}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${e(intervalLabel(bucket))}</text>`;
        const total = series.reduce((sum, item) => sum + (bucket[item.key] || 0), 0),
            rows = series.filter(item => bucket[item.key]).map(item => ({ label: item.label, value: money.format(bucket[item.key]), color: item.color }));
        rows.push({ label: 'Total', value: money.format(total), color: '#dbe7fa' });
        hover.push({ x: center, y: Y(Math.max(0, positiveStack)), color: '#35d39e', title: intervalLabel(bucket), rangeStart: bucket.rangeStart, rangeEnd: bucket.rangeEnd, rows })
    });
    svg.innerHTML = markup;
    const visibleSeries = series.filter(item => buckets.some(bucket => bucket[item.key]));
    legend.innerHTML = visibleSeries.map(item => `<span><i class="${item.legendClass}"></i>${e(item.label)}</span>`).join('');
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function incomePeriodBounds(periods, now = Date.now()) {
    if (!periods.length) return null;
    const first = periods[0].month, last = periods.at(-1).month,
        start = Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1),
        naturalEnd = Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 1),
        end = now > start && now < naturalEnd ? now : naturalEnd;
    return Number.isFinite(start) && end > start ? { start, end } : null
}

function incomeUtcTimestamp(value) {
    const raw = String(value || '').trim(), iso = raw.includes('T') ? raw : raw.replace(' ', 'T'),
        normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`;
    return Date.parse(normalized)
}

function reconcileInvestmentTrades(rows, bounds) {
    const supportedActions = new Set(['Market buy', 'Market sell', 'Stock distribution', 'Stock split open', 'Stock split close']),
        events = rows.filter(row => supportedActions.has(row.Action)).map((row, index) => ({
            row, index, timestamp: incomeUtcTimestamp(row['Time (UTC)'])
        })),
        invalidDates = events.filter(item => ['Market buy', 'Market sell'].includes(item.row.Action) && !Number.isFinite(item.timestamp)).length,
        ordered = events.filter(item => Number.isFinite(item.timestamp) && item.timestamp < bounds.end)
            .sort((left, right) => left.timestamp - right.timestamp || left.index - right.index),
        positions = new Map(), buyCosts = new Map(), saleCosts = new Map(), unresolvedAmounts = new Set();
    let uncoveredSales = 0, reconciledTrades = 0;
    const instrumentKey = row => String(row.ISIN || row.Ticker || '').trim().toUpperCase(),
        convertedAmount = (row, field) => String(row[field] || '').trim() ? baseAmount(row, field) : null,
        positionFor = key => {
            if (!positions.has(key)) positions.set(key, { quantity: 0, cost: 0, unknownBuys: [] });
            return positions.get(key)
        },
        clearPosition = position => {
            position.quantity = 0;
            position.cost = 0;
            position.unknownBuys = []
        };
    ordered.forEach(item => {
        const { row, index } = item, action = row.Action, key = instrumentKey(row),
            quantity = Math.abs(n(row['No. of shares']));
        if (!key) {
            if (action === 'Market buy' || action === 'Market sell') unresolvedAmounts.add(index);
            return
        }
        const position = positionFor(key);
        if (action === 'Stock distribution' || action === 'Stock split open') {
            position.quantity += quantity;
            return
        }
        if (action === 'Stock split close') {
            position.quantity = Math.max(0, position.quantity - quantity);
            return
        }
        if (action === 'Market buy') {
            const convertedTotal = convertedAmount(row, 'Total');
            position.quantity += quantity;
            if (convertedTotal === null) {
                if (quantity > 0) position.unknownBuys.push({ index, quantity });
                else unresolvedAmounts.add(index);
                return
            }
            const cost = Math.abs(convertedTotal);
            buyCosts.set(index, cost);
            position.cost += cost;
            return
        }
        const convertedTotal = convertedAmount(row, 'Total'), convertedResult = convertedAmount(row, 'Result'),
            exportedBasis = convertedTotal === null || convertedResult === null ? null : Math.max(0, Math.abs(convertedTotal) - convertedResult),
            quantityTolerance = Math.max(1e-8, position.quantity * 1e-6),
            fullClose = quantity > 0 && position.quantity > 0 && quantity >= position.quantity - quantityTolerance;
        if (!(position.quantity > 0)) {
            const costTolerance = Math.max(.05, position.cost * .01);
            if (position.cost > 0 && exportedBasis !== null && exportedBasis <= position.cost + costTolerance) {
                saleCosts.set(index, Math.min(position.cost, exportedBasis));
                position.cost = Math.max(0, position.cost - exportedBasis);
                return
            }
            uncoveredSales++;
            return
        }
        if (exportedBasis === null) {
            if (fullClose && !position.unknownBuys.length) {
                saleCosts.set(index, position.cost);
                reconciledTrades++;
                clearPosition(position)
            } else {
                unresolvedAmounts.add(index);
                const ratio = Math.min(1, quantity / position.quantity);
                position.quantity = Math.max(0, position.quantity - quantity);
                position.cost = Math.max(0, position.cost * (1 - ratio))
            }
            return
        }
        if (fullClose) {
            if (position.unknownBuys.length) {
                const missingCost = exportedBasis - position.cost,
                    tolerance = Math.max(.05, exportedBasis * .01),
                    unknownQuantity = position.unknownBuys.reduce((sum, buy) => sum + buy.quantity, 0);
                if (missingCost >= -tolerance && unknownQuantity > 0) {
                    const inferredCost = Math.max(0, missingCost);
                    position.unknownBuys.forEach(buy => buyCosts.set(buy.index, inferredCost * buy.quantity / unknownQuantity));
                    position.cost += inferredCost;
                    reconciledTrades += position.unknownBuys.length;
                    position.unknownBuys = []
                } else position.unknownBuys.forEach(buy => unresolvedAmounts.add(buy.index))
            }
            if (!position.unknownBuys.length) saleCosts.set(index, position.cost);
            else unresolvedAmounts.add(index);
            clearPosition(position);
            return
        }
        saleCosts.set(index, exportedBasis);
        if (position.unknownBuys.length) position.unknownBuys.forEach(buy => unresolvedAmounts.add(buy.index));
        position.quantity = Math.max(0, position.quantity - quantity);
        position.cost = Math.max(0, position.cost - exportedBasis)
    });
    positions.forEach(position => position.unknownBuys.forEach(buy => unresolvedAmounts.add(buy.index)));
    return { ordered, buyCosts, saleCosts, invalidDates, unresolvedAmounts, uncoveredSales, reconciledTrades }
}

function timeWeightedInvestedCapital(rows, bounds) {
    if (!bounds) return { average: null, reliable: false, excludedTrades: 0, uncoveredSales: 0 };
    const reconciliation = reconcileInvestmentTrades(rows, bounds),
        trades = reconciliation.ordered.filter(item => ['Market buy', 'Market sell'].includes(item.row.Action));
    let capital = 0, cursor = bounds.start, exposure = 0;
    const applyTrade = item => {
        const action = item.row.Action,
            amount = action === 'Market buy' ? reconciliation.buyCosts.get(item.index) : reconciliation.saleCosts.get(item.index);
        if (!Number.isFinite(amount)) return;
        capital = action === 'Market buy' ? capital + amount : Math.max(0, capital - amount)
    };
    trades.filter(item => item.timestamp < bounds.start).forEach(applyTrade);
    trades.filter(item => item.timestamp >= bounds.start).forEach(item => {
        exposure += capital * (item.timestamp - cursor);
        cursor = item.timestamp;
        applyTrade(item)
    });
    exposure += capital * (bounds.end - cursor);
    const duration = bounds.end - bounds.start,
        excludedTrades = reconciliation.invalidDates + reconciliation.unresolvedAmounts.size,
        reliable = excludedTrades === 0 && reconciliation.uncoveredSales === 0;
    return {
        average: duration > 0 ? exposure / duration : null,
        durationDays: duration / 86400000,
        endCapital: capital,
        reliable,
        excludedTrades,
        uncoveredSales: reconciliation.uncoveredSales,
        reconciledTrades: reconciliation.reconciledTrades
    }
}

function annualizeDividendYield(dividends, capitalExposure) {
    const averageCapital = capitalExposure?.average, durationDays = capitalExposure?.durationDays,
        capitalYears = averageCapital * durationDays / 365.2425;
    return capitalExposure?.reliable && Number.isFinite(dividends) && dividends >= 0 && capitalYears > 0
        ? dividends / capitalYears
        : null
}

function dividendsView() {
    const periods = visible(), wanted = new Set(periods.map(item => item.month)),
        isinByTicker = new Map((S.live?.metadata?.instruments || []).filter(item => item?.ticker && item?.isin).map(item => [String(item.ticker).toUpperCase(), String(item.isin)])),
        dividendEvents = [], interestEvents = [];
    let excludedAmounts = 0, excludedCashback = 0;
    S.data.forEach(row => {
        const action = String(row.Action || ''), date = String(row['Time (UTC)'] || ''), month = date.slice(0, 7);
        if (!wanted.has(month)) return;
        if (/cashback/i.test(action)) {
            excludedCashback++;
            return
        }
        if (/Interest/i.test(action)) {
            const amount = baseAmount(row, 'Total');
            if (amount === null) {
                excludedAmounts++;
                return
            }
            const type = /^Interest on cash$/i.test(action) ? 'Liquidités' : /^Lending interest$/i.test(action) ? 'Prêt de titres' : 'Autres intérêts';
            interestEvents.push({ date, month, type, amount, instrument: row.Ticker || row.ISIN || row.Name || '—' });
            return
        }
        if (!/Dividend/i.test(action)) return;
        const net = baseAmount(row, 'Total'), convertedTax = toEur(row, 'Withholding tax');
        if (net === null || convertedTax === null) {
            excludedAmounts++;
            return
        }
        const tax = Math.abs(convertedTax), gross = net + tax,
            isin = row.ISIN || isinByTicker.get(String(row.Ticker || '').toUpperCase()) || '',
            country = dividendCountryFromIsin(isin);
        dividendEvents.push({
            date, month, ticker: row.Ticker || row.ISIN || 'Autres', name: row.Name || '',
            isin, country, net, tax, gross
        })
    });
    const months = Object.fromEntries(periods.map(item => [item.month, {
            month: item.month, dividends: 0, cashInterest: 0, lendingInterest: 0, otherInterest: 0
        }])),
        payers = {}, withholdingCountries = {};
    dividendEvents.forEach(event => {
        months[event.month].dividends += event.gross;
        const payer = payers[event.ticker] ??= { ticker: event.ticker, name: event.name, gross: 0, count: 0 },
            country = withholdingCountries[event.country.key] ??= { ...event.country, gross: 0, tax: 0, count: 0 };
        payer.gross += event.gross;
        payer.count++;
        country.gross += event.gross;
        country.tax += event.tax;
        country.count++
    });
    interestEvents.forEach(event => {
        const field = event.type === 'Liquidités' ? 'cashInterest' : event.type === 'Prêt de titres' ? 'lendingInterest' : 'otherInterest';
        months[event.month][field] += event.amount
    });
    const netDividends = dividendEvents.reduce((sum, event) => sum + event.net, 0),
        tax = dividendEvents.reduce((sum, event) => sum + event.tax, 0),
        grossDividends = netDividends + tax,
        cashInterest = interestEvents.filter(event => event.type === 'Liquidités').reduce((sum, event) => sum + event.amount, 0),
        lendingInterest = interestEvents.filter(event => event.type === 'Prêt de titres').reduce((sum, event) => sum + event.amount, 0),
        otherInterest = interestEvents.filter(event => event.type === 'Autres intérêts').reduce((sum, event) => sum + event.amount, 0),
        interestTotal = cashInterest + lendingInterest + otherInterest,
        receivedTotal = netDividends + interestTotal,
        grossIncome = grossDividends + interestTotal,
        capitalExposure = timeWeightedInvestedCapital(S.data, incomePeriodBounds(periods)),
        modeLabel = 'Dividendes bruts estimés';
    document.querySelector('#incomePeriod').textContent = visiblePeriodLabel();
    document.querySelector('#incomeChartSubtitle').textContent = `${modeLabel} et intérêts nets encaissés`;
    document.querySelector('#dividendModeLabel').textContent = modeLabel;
    document.querySelector('#incomeReceivedTotal').textContent = money.format(receivedTotal);
    document.querySelector('#incomeReceivedDetail').textContent = `${dividendEvents.length + interestEvents.length} paiement(s) · Cashback exclu${excludedCashback ? ` (${excludedCashback})` : ''}`;
    document.querySelector('#dividendTotal').textContent = money.format(grossDividends);
    document.querySelector('#dividendCount').textContent = `${dividendEvents.length} paiement(s) · ${Object.keys(payers).length} payeur(s)`;
    document.querySelector('#netDividendTotal').textContent = money.format(netDividends);
    document.querySelector('#netDividendDetail').textContent = `${dividendEvents.length} paiement(s)`;
    document.querySelector('#interestTotal').textContent = money.format(interestTotal);
    document.querySelector('#cashInterestTotal').textContent = money.format(cashInterest);
    document.querySelector('#lendingInterestTotal').textContent = money.format(lendingInterest);
    document.querySelector('#interestCount').textContent = `${interestEvents.length} paiement(s) · Liquidités ${money.format(cashInterest)} · Prêt de titres ${money.format(lendingInterest)}${otherInterest ? ` · Autres intérêts ${money.format(otherInterest)}` : ''}`;
    document.querySelector('#dividendTax').textContent = money.format(-tax);
    document.querySelector('#withholdingRate').textContent = grossDividends ? `${P.format(tax / grossDividends)} du brut estimé` : '—';
    const dividendYield = capitalExposure.reliable && capitalExposure.average > 0 ? grossDividends / capitalExposure.average : null,
        annualizedYield = annualizeDividendYield(grossDividends, capitalExposure),
        dividendYieldDetail = document.querySelector('#dividendCapitalYieldDetail');
    document.querySelector('#dividendCapitalYield').textContent = dividendYield === null ? '—' : P.format(dividendYield);
    dividendYieldDetail.textContent = !capitalExposure.reliable
        ? `⚠ Calcul indisponible${capitalExposure.excludedTrades ? ` · ${capitalExposure.excludedTrades} opération(s) non rapprochée(s)` : ''}${capitalExposure.uncoveredSales ? ` · ${capitalExposure.uncoveredSales} vente(s) sans achat correspondant` : ''}`
        : !(capitalExposure.average > 0)
            ? 'Aucun capital investi calculable sur la période'
            : `${money.format(grossDividends)} bruts ÷ ${money.format(capitalExposure.average)} investis en moyenne${capitalExposure.reconciledTrades ? ` · ${capitalExposure.reconciledTrades} opération(s) atypique(s) rapprochée(s)` : ''}${S.historyConfirmed ? '' : ' · ⚠ Historique non confirmé'}`;
    document.querySelector('#annualizedDividendYield').textContent = annualizedYield === null ? '—' : `${P.format(annualizedYield)} / an`;
    const annualizedDetail = document.querySelector('#annualizedDividendYieldDetail'),
        observedDays = Math.max(1, Math.round(capitalExposure.durationDays || 0));
    annualizedDetail.textContent = annualizedYield === null
        ? 'Même couverture que le rendement de période'
        : `Annualisation linéaire sur ${observedDays} jour(s) · ${observedDays < 365 ? '⚠ Sensible au calendrier des distributions' : 'Sans réinvestissement'}`;
    document.querySelector('#monthlyIncomeAvg').textContent = money.format(grossIncome / Math.max(1, periods.length));
    const coverage = document.querySelector('#incomeCoverageStatus'), paymentCount = dividendEvents.length + interestEvents.length;
    coverage.textContent = excludedAmounts ? `⚠ ${excludedAmounts} montant(s) exclu(s)` : paymentCount ? `✔ ${paymentCount} paiement(s)` : '— Aucun revenu';
    coverage.className = `quality-status ${excludedAmounts ? 'warn' : paymentCount ? 'ok' : 'info'}`;

    const payerList = Object.values(payers).sort((left, right) => right.gross - left.gross),
        payerMaximum = Math.max(.000001, ...payerList.map(payer => Math.abs(payer.gross))),
        payerTotal = payerList.reduce((sum, payer) => sum + payer.gross, 0);
    document.querySelector('#payerCount').textContent = `${payerList.length} payeur(s)`;
    document.querySelector('#payerCount').className = `quality-status ${payerList.length ? 'ok' : 'info'}`;
    document.querySelector('#dividendPayers').innerHTML = payerList.length ? payerList.slice(0, 6).map(payer => {
        const name = payer.name || payer.ticker, share = payerTotal ? payer.gross / payerTotal : 0;
        return `<div class="income-payer-row">
            <span class="income-payer-name"><strong translate="no">${e(name)}</strong><small><span translate="no">${e(payer.ticker)}</span> · ${payer.count} paiement(s)</small></span>
            <span class="income-payer-value"><b>${e(money.format(payer.gross))}</b><small>${e(P.format(share))}</small></span>
            <span class="income-payer-track" aria-hidden="true"><i style="width:${Math.min(100, Math.abs(payer.gross) / payerMaximum * 100).toFixed(2)}%"></i></span>
        </div>`
    }).join('') : '<div class="empty">Aucun dividende sur la période</div>';

    const countryList = Object.values(withholdingCountries).filter(country => country.tax > 0).sort((left, right) => right.tax - left.tax),
        identifiedCountryCount = countryList.filter(country => country.key !== 'unknown').length;
    document.querySelector('#withholdingCountryCount').textContent = `${identifiedCountryCount}/${countryList.length} pays identifié(s)`;
    document.querySelector('#withholdingCountryCount').className = `quality-status ${!countryList.length ? 'info' : identifiedCountryCount === countryList.length ? 'ok' : 'warn'}`;
    document.querySelector('#withholdingCountries').innerHTML = countryList.length ? countryList.slice(0, 6).map(country => {
        const rate = country.gross ? country.tax / country.gross : 0;
        return `<div class="income-country-row">
            <span><strong translate="no">${e(country.label)}</strong><small>${country.count} paiement(s)</small></span>
            <b>${e(money.format(country.tax))}</b>
            <em>${e(P.format(rate))}</em>
        </div>`
    }).join('') : '<div class="empty">Aucune retenue documentée</div>';

    const paymentFilter = document.querySelector('#incomePaymentType').value,
        payments = [
            ...dividendEvents.map(event => ({
                date: event.date, kind: 'dividend', kindLabel: 'Dividende', origin: event.name || event.ticker,
                detail: `${event.ticker} · Brut estimé ${money.format(event.gross)}`, amount: event.net
            })),
            ...interestEvents.map(event => ({
                date: event.date, kind: 'interest', kindLabel: 'Intérêt', origin: event.instrument === '—' ? event.type : event.instrument,
                detail: event.type, amount: event.amount
            }))
        ].filter(payment => paymentFilter === 'all' || payment.kind === paymentFilter).sort((left, right) => right.date.localeCompare(left.date));
    document.querySelector('#incomePaymentRows').innerHTML = payments.map(payment => `<tr>
        <td>${e(new Date(payment.date).toLocaleDateString(uiLocale()))}</td>
        <td><span class="income-kind ${payment.kind}">${e(payment.kindLabel)}</span></td>
        <td class="income-payment-origin"><strong translate="no">${e(payment.origin)}</strong><small>${e(payment.detail)}</small></td>
        <td>${e(money.format(payment.amount))}</td>
    </tr>`).join('') || '<tr><td colspan="4" class="empty">Aucun revenu sur la période</td></tr>';
    renderIncomeTimeline(Object.values(months))
}

function taxData() {
    let year = document.querySelector('#taxYear').value,
        sales = [],
        divNet = 0,
        divTax = 0,
        interest = 0,
        excluded = 0,
        withholdingCountries = {};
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
                const withholding = Math.abs(tax), countryInfo = dividendCountryFromIsin(r.ISIN),
                    country = withholdingCountries[countryInfo.key] ??= {
                        ...countryInfo,
                        gross: 0,
                        tax: 0,
                        count: 0
                    };
                divNet += net;
                divTax += withholding;
                country.gross += net + withholding;
                country.tax += withholding;
                country.count++
            }
        } else if (/Interest/i.test(r.Action)) {
            const value = baseAmount(r, 'Total');
            if (value === null) excluded++;
            else interest += value
        }
    });
    let gains = sales.reduce((s, x) => s + Math.max(0, x.result), 0),
        losses = Math.abs(sales.reduce((s, x) => s + Math.min(0, x.result), 0)),
        countries = Object.values(withholdingCountries)
            .filter(country => country.tax > 0)
            .sort((left, right) => right.tax - left.tax);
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
        excluded,
        withholdingCountries: countries
    }
}

function csvDownload(name, rows) {
    const safeCell = value => {
        const text = String(value ?? ''), protectedText = /^[=+\-@\t\r\n＝＋－＠]/u.test(text) ? `'${text}` : text;
        return `"${protectedText.replaceAll('"', '""')}"`
    };
    let text = rows.map(row => row.map(safeCell).join(';')).join('\n'),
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
    document.querySelector('#taxWithholdingTotal').textContent = money.format(d.divTax);
    const identifiedCountryCount = d.withholdingCountries.filter(country => country.key !== 'unknown').length,
        countryCount = document.querySelector('#taxWithholdingCountryCount');
    countryCount.textContent = d.withholdingCountries.length
        ? `${identifiedCountryCount}/${d.withholdingCountries.length} pays identifié(s)`
        : 'Aucune retenue exportée';
    countryCount.className = `quality-status ${!d.withholdingCountries.length ? 'info' : identifiedCountryCount === d.withholdingCountries.length ? 'ok' : 'warn'}`;
    document.querySelector('#taxWithholdingByCountry').innerHTML = d.withholdingCountries.length
        ? d.withholdingCountries.map(country => `<tr>
            <td><b translate="no">${e(country.label)}</b><small>${country.key === 'unknown' ? 'ISIN absent ou non reconnu' : `Préfixe ISIN ${e(country.key)}`}</small></td>
            <td>${e(money.format(country.gross))}</td>
            <td class="negative">${e(money.format(country.tax))}</td>
            <td>${e(P.format(country.gross ? country.tax / country.gross : 0))}</td>
            <td>${country.count}</td>
        </tr>`).join('')
        : '<tr><td colspan="5" class="empty">Aucune retenue étrangère exportée pour cette année.</td></tr>';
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
    document.querySelector('#taxSales').innerHTML = [...d.sales].sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${new Date(x.date).toLocaleDateString(uiLocale())}</td><td><b>${e(x.ticker)}</b></td><td>${money.format(x.proceeds)}</td><td>${money.format(x.cost)}</td><td class="positive">${x.result>0?money.format(x.result):'—'}</td><td class="negative">${x.result<0?money.format(Math.abs(x.result)):'—'}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Aucune cession détectée pour cette année.</td></tr>';
    S.taxDetail = d
}
