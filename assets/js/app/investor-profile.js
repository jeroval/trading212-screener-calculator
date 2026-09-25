'use strict';

function tradingActivityData() {
    const periods = visible(), periodKeys = new Set(periods.map(item => item.month)),
        monthly = new Map(periods.map(item => [item.month, {
            month: item.month, buyVolume: 0, sellVolume: 0, grossGains: 0, grossLosses: 0,
            netResult: 0, buyCount: 0, saleCount: 0, validSales: 0, excludedSales: 0, excludedBuys: 0
        }])), trades = [], byLine = new Map();
    let buyCount = 0, saleCount = 0, excludedSales = 0, excludedBuys = 0;
    S.data.forEach(row => {
        const action = row.Action || '', month = String(row['Time (UTC)'] || '').slice(0, 7);
        if (!periodKeys.has(month) || action !== 'Market buy' && action !== 'Market sell') return;
        const bucket = monthly.get(month), hasTotal = String(row.Total ?? '').trim() !== '',
            total = hasTotal ? baseAmount(row, 'Total') : null;
        if (action === 'Market buy') {
            buyCount++;
            bucket.buyCount++;
            if (total === null) {
                excludedBuys++;
                bucket.excludedBuys++
            } else bucket.buyVolume += Math.abs(total);
            return
        }
        saleCount++;
        bucket.saleCount++;
        if (total !== null) bucket.sellVolume += Math.abs(total);
        const hasResult = String(row.Result ?? '').trim() !== '', result = hasResult ? baseAmount(row, 'Result') : null;
        if (result === null || total === null) {
            excludedSales++;
            bucket.excludedSales++;
            return
        }
        const proceeds = Math.abs(total), cost = Math.max(0, proceeds - result),
            ticker = row.Ticker || row.ISIN || 'Autres', name = row.Name || ticker,
            trade = { ticker, name, result, cost, pct: cost > 0 ? result / cost : result === 0 ? 0 : null, date: row['Time (UTC)'] };
        trades.push(trade);
        bucket.validSales++;
        bucket.netResult += result;
        if (result > 0) bucket.grossGains += result;
        else if (result < 0) bucket.grossLosses += Math.abs(result);
        const line = byLine.get(ticker) || { ticker, name, result: 0, cost: 0, count: 0, wins: 0, losses: 0 };
        line.result += result;
        line.cost += cost;
        line.count++;
        if (result > 0) line.wins++;
        else if (result < 0) line.losses++;
        byLine.set(ticker, line)
    });
    const buckets = aggregateTimeSeries([...monthly.values()], [
        'buyVolume', 'sellVolume', 'grossGains', 'grossLosses', 'netResult',
        'buyCount', 'saleCount', 'validSales', 'excludedSales', 'excludedBuys'
    ]);
    let cumulative = 0;
    buckets.forEach(bucket => {
        cumulative += bucket.netResult;
        bucket.cumulativeResult = cumulative
    });
    return {
        buckets, trades, lines: [...byLine.values()], buyCount, saleCount, excludedSales, excludedBuys,
        metrics: FinancialCalculations.realizedTradingMetrics(trades)
    }
}

function tradingAxisMoney(value) {
    return `${new Intl.NumberFormat(uiLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(value)} €`
}

function renderTradingChart(data) {
    const svg = document.querySelector('#tradingChart'), legend = document.querySelector('#tradingChartLegend'),
        title = document.querySelector('#tradingChartTitle'), subtitle = document.querySelector('#tradingChartSubtitle'),
        resultMode = S.tradingChartMode === 'result', buckets = data.buckets,
        W = 760, H = 310, p = { l: 62, r: resultMode ? 74 : 18, t: 20, b: 42 };
    document.querySelectorAll('[data-trading-chart-mode]').forEach(button => {
        const active = button.dataset.tradingChartMode === S.tradingChartMode;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active))
    });
    title.textContent = resultMode ? 'Résultat réalisé dans le temps' : 'Activité d’achat et de vente';
    subtitle.textContent = resultMode ? 'Gains et pertes par période · cumul net en ligne' : 'Montants vendus au-dessus · montants achetés au-dessous';
    svg.setAttribute('aria-label', resultMode ? 'Graphique des gains, pertes et du résultat réalisé cumulé' : 'Graphique des montants achetés et vendus');
    if (!buckets.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="#8e9dbb">Aucune opération d’achat ou de vente sur cette période</text>';
        legend.innerHTML = '';
        return
    }
    const positive = buckets.map(bucket => resultMode ? bucket.grossGains : bucket.sellVolume),
        negative = buckets.map(bucket => -(resultMode ? bucket.grossLosses : bucket.buyVolume)),
        maximum = Math.max(0, ...positive), minimum = Math.min(0, ...negative), span = maximum - minimum || 1,
        plotHeight = H - p.t - p.b, zero = p.t + maximum / span * plotHeight,
        band = (W - p.l - p.r) / Math.max(1, buckets.length), barWidth = Math.max(3, Math.min(28, band * .56)),
        hover = [];
    let markup = axes(W, H, p, minimum, maximum, tradingAxisMoney) + `<line class="trading-zero-line" x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}"></line>`;
    buckets.forEach((bucket, index) => {
        const x = p.l + index * band + (band - barWidth) / 2,
            positiveValue = positive[index], negativeValue = negative[index],
            positiveHeight = positiveValue / span * plotHeight, negativeHeight = Math.abs(negativeValue) / span * plotHeight,
            center = x + barWidth / 2;
        markup += `<rect class="trading-bar positive-bar" x="${x}" y="${zero-positiveHeight}" width="${barWidth}" height="${Math.max(positiveValue ? 1 : 0,positiveHeight)}" rx="3"></rect>`;
        markup += `<rect class="trading-bar negative-bar" x="${x}" y="${zero}" width="${barWidth}" height="${Math.max(negativeValue ? 1 : 0,negativeHeight)}" rx="3"></rect>`;
        const labelEvery = Math.max(1, Math.ceil(buckets.length / 8));
        if (index % labelEvery === 0 || index === buckets.length - 1) markup += `<text x="${center}" y="${H-13}" text-anchor="middle" fill="#7e8caa" font-size="10">${e(intervalLabel(bucket))}</text>`;
        hover.push({ x: center, y: resultMode ? zero - positiveHeight : zero, color: resultMode ? '#35d39e' : '#6ea2ff', title: intervalLabel(bucket), rangeStart: bucket.rangeStart, rangeEnd: bucket.rangeEnd, rows: resultMode ? [
            { label: 'Gains réalisés', value: money.format(bucket.grossGains), color: '#35d39e' },
            { label: 'Pertes réalisées', value: money.format(-bucket.grossLosses), color: '#ff697e' },
            { label: 'Résultat net', value: money.format(bucket.netResult), color: bucket.netResult >= 0 ? '#35d39e' : '#ff697e' },
            { label: 'Cumul net', value: money.format(bucket.cumulativeResult), color: '#f5b955' },
            { label: 'Ventes calculables', value: bucket.validSales.toLocaleString(uiLocale()) }
        ] : [
            { label: 'Montant vendu', value: money.format(bucket.sellVolume), color: '#35d39e' },
            { label: 'Montant acheté', value: money.format(bucket.buyVolume), color: '#6ea2ff' },
            { label: 'Nombre de ventes', value: bucket.saleCount.toLocaleString(uiLocale()) },
            { label: 'Nombre d’achats', value: bucket.buyCount.toLocaleString(uiLocale()) }
        ] })
    });
    if (resultMode) {
        const values = buckets.map(bucket => bucket.cumulativeResult), lineMin = Math.min(0, ...values), lineMax = Math.max(0, ...values), lineSpan = lineMax - lineMin || 1,
            lineY = value => p.t + (lineMax - value) / lineSpan * plotHeight,
            path = buckets.map((bucket, index) => `${index ? 'L' : 'M'} ${p.l + index * band + band / 2} ${lineY(bucket.cumulativeResult)}`).join(' ');
        markup += `<path class="trading-cumulative-line" d="${path}"></path>`;
        const finalBucket = buckets.at(-1), finalX = p.l + (buckets.length - 1) * band + band / 2, finalY = lineY(finalBucket.cumulativeResult);
        markup += `<circle class="trading-cumulative-dot" cx="${finalX}" cy="${finalY}" r="4"><title>${e(money.format(finalBucket.cumulativeResult))}</title></circle>`;
        [lineMax, (lineMax + lineMin) / 2, lineMin].forEach((value, index) => {
            const y = p.t + plotHeight * index / 2;
            markup += `<text x="${W-5}" y="${y+4}" text-anchor="end" fill="#f5b955" font-size="9">${e(tradingAxisMoney(value))}</text>`
        })
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = markup;
    legend.innerHTML = resultMode
        ? '<span><i class="gain"></i>Gains réalisés</span><span><i class="loss"></i>Pertes réalisées</span><span><i class="cumulative"></i>Cumul net</span>'
        : '<span><i class="sell"></i>Ventes</span><span><i class="buy"></i>Achats</span><small>Les achats sont affichés sous l’axe pour distinguer les flux.</small>';
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function renderTradingAttribution(data) {
    const target = document.querySelector('#realizedAttribution'),
        gains = data.lines.filter(line => line.result > 0).sort((left, right) => right.result - left.result).slice(0, 3),
        losses = data.lines.filter(line => line.result < 0).sort((left, right) => left.result - right.result).slice(0, 3),
        lines = [...gains, ...losses], maximum = Math.max(1, ...lines.map(line => Math.abs(line.result)));
    target.innerHTML = lines.length ? `<div class="trading-attribution-head"><span>Instrument</span><span>Contribution</span><span>Résultat</span></div>${lines.map(line => {
        const rate = line.cost > 0 ? line.result / line.cost : null, positive = line.result >= 0,
            label = `${line.name} · ${money.format(line.result)}${rate === null ? '' : ` · ${P.format(rate)}`}`;
        return `<div class="trading-attribution-row" aria-label="${e(label)}">
            <span class="trading-instrument"><strong>${e(line.name)}</strong><small>${e(line.ticker)} · ${line.wins}/${line.count} ventes positives</small></span>
            <span class="trading-contribution-track"><i class="${positive ? 'gain' : 'loss'}" style="--contribution-width:${Math.abs(line.result)/maximum*48}%"></i></span>
            <span class="${positive ? 'positive' : 'negative'}">${e(money.format(line.result))}${rate === null ? '' : `<small>${e(P.format(rate))}</small>`}</span>
        </div>`
    }).join('')}` : '<div class="empty">Aucune vente calculable sur cette période</div>'
}

function renderTradeDistribution(data) {
    const target = document.querySelector('#tradeDistribution'),
        bins = [
            { label: '≤ −10 %', matches: value => value <= -.1, loss: true },
            { label: '−10 à −5 %', matches: value => value > -.1 && value <= -.05, loss: true },
            { label: '−5 à 0 %', matches: value => value > -.05 && value < 0, loss: true },
            { label: '0 à 2 %', matches: value => value >= 0 && value < .02 },
            { label: '2 à 5 %', matches: value => value >= .02 && value < .05 },
            { label: '5 à 10 %', matches: value => value >= .05 && value < .1 },
            { label: '≥ 10 %', matches: value => value >= .1 }
        ], values = data.trades.map(trade => trade.pct).filter(Number.isFinite);
    bins.forEach(bin => bin.count = values.filter(bin.matches).length);
    const maximum = Math.max(1, ...bins.map(bin => bin.count));
    target.innerHTML = values.length ? bins.map(bin => {
        const height = Math.max(3, bin.count / maximum * 100);
        return `<div class="trade-distribution-bin ${bin.loss ? 'loss' : 'gain'}" style="--distribution-height:${height}%" aria-label="${e(bin.label)} : ${bin.count} vente(s)"><span class="trade-distribution-value">${bin.count}</span><i style="height:${height}%"></i><small>${e(bin.label)}</small></div>`
    }).join('') : '<div class="empty">Aucun rendement de vente calculable</div>';
    const ordered = data.trades.filter(trade => Number.isFinite(trade.pct)).sort((left, right) => right.pct - left.pct),
        tradeLabel = trade => trade ? `<span>${e(trade.name)}</span><b class="${trade.result >= 0 ? 'positive' : 'negative'}">${e(P.format(trade.pct))} · ${e(money.format(trade.result))}</b>` : '—';
    document.querySelector('#bestTrade').innerHTML = tradeLabel(ordered[0]);
    document.querySelector('#worstTrade').innerHTML = tradeLabel(ordered.at(-1))
}

function renderTradingDashboard() {
    const data = tradingActivityData(), metrics = data.metrics;
    document.querySelector('#activityPeriod').textContent = visiblePeriodLabel();
    val('#tradingNetResult', metrics.count ? metrics.netResult : null);
    val('#tradingWeightedReturn', metrics.weightedReturn, true);
    val('#tradingWinRate', metrics.winRate, true);
    val('#tradingGrossGains', metrics.count ? metrics.grossGains : null);
    val('#tradingGrossLosses', metrics.losses ? -metrics.grossLosses : metrics.count ? 0 : null);
    val('#tradingAverageWin', metrics.averageWin);
    val('#tradingAverageLoss', metrics.averageLoss);
    val('#tradingExpectancy', metrics.expectancy);
    const factor = document.querySelector('#tradingProfitFactor'), factorDetail = document.querySelector('#tradingProfitFactorDetail');
    if (!metrics.count) {
        factor.textContent = '—';
        factorDetail.textContent = 'Aucune vente calculable'
    } else if (!metrics.grossLosses) {
        factor.textContent = metrics.grossGains ? '∞' : '—';
        factorDetail.textContent = metrics.grossGains ? 'Aucune perte sur la période' : 'Aucun gain ni perte'
    } else {
        factor.textContent = metrics.profitFactor.toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        factorDetail.textContent = 'Gains bruts ÷ pertes brutes'
    }
    factor.classList.toggle('positive', metrics.profitFactor > 1);
    factor.classList.toggle('negative', metrics.profitFactor !== null && metrics.profitFactor < 1);
    document.querySelector('#tradingNetResultDetail').textContent = `${metrics.count} vente(s) calculable(s) sur ${data.saleCount}`;
    document.querySelector('#tradingWinRateDetail').textContent = `${metrics.wins} gagnante(s) · ${metrics.losses} perdante(s)${metrics.breakEven ? ` · ${metrics.breakEven} neutre(s)` : ''}`;
    const quality = document.querySelector('#tradingQualityNote'), excluded = data.excludedSales + data.excludedBuys;
    quality.className = `trading-scope-note ${excluded ? 'warn' : data.buyCount || data.saleCount ? 'ok' : 'info'}`;
    quality.textContent = !data.buyCount && !data.saleCount
        ? 'Aucun achat ou vente de titres sur la période affichée.'
        : `${data.buyCount} achat(s) · ${data.saleCount} vente(s). Le résultat n’est constaté qu’au moment d’une vente.${excluded ? ` ${excluded} opération(s) sans montant ou conversion fiable sont exclues des calculs concernés.` : ''}`;
    renderTradingChart(data);
    renderTradingAttribution(data);
    renderTradeDistribution(data);
    maskPrivateValues()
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
    return FinancialCalculations.xirr(cashflows)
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
    return `${Math.round(days).toLocaleString(uiLocale())} j (~${(days / 30.4375).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} mois)`
}

function renderPerformanceXirr() {
    const performance = profilePerformance(profilePortfolioState()), value = document.querySelector('#performanceXirr');
    if (!value) return;
    value.textContent = performance.xirr === null ? 'Non calculable' : `${P.format(performance.xirr)} / an`;
    document.querySelector('#performanceXirrDetail').textContent = performance.xirr === null ? 'Flux datés et valeur actuelle requis' : `${Math.max(0, performance.cashflowCount - 1)} flux externe(s) + valeur finale${performance.qualified ? '' : ' · historique non confirmé'}`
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
    document.querySelector('#profileAverageTradeReturn').textContent = trading.meanReturn === null ? '—' : P.format(trading.meanReturn);
    document.querySelector('#profileMedianTradeReturn').textContent = trading.medianReturn === null ? '—' : P.format(trading.medianReturn);

    document.querySelector('#profileTradesPerMonth').textContent = trading.tradesPerMonth === null ? '—' : trading.tradesPerMonth.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
    document.querySelector('#profileTradeCount').textContent = trading.count ? `${trading.count.toLocaleString(uiLocale())} achat(s) et vente(s) sur ${trading.elapsedMonths} mois` : 'Historique requis';
    document.querySelector('#profileActiveDays').textContent = trading.activeDaysPerMonth === null ? '—' : trading.activeDaysPerMonth.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
    document.querySelector('#profileActiveWeeks').textContent = trading.activeWeeks ? trading.activeWeeks.toLocaleString(uiLocale()) : '—';
    document.querySelector('#profileActiveWeeksDetail').textContent = trading.elapsedWeeks ? `${P.format(trading.activeWeeks / trading.elapsedWeeks)} des ${trading.elapsedWeeks} semaines couvertes` : 'Historique requis';
    document.querySelector('#profileClosedHolding').textContent = profileDurationLabel(holding.closedDays);
    document.querySelector('#profileOpenHolding').textContent = profileDurationLabel(holding.openDays);
    document.querySelector('#profileOpenHoldingDetail').textContent = holding.openDays === null ? 'Portefeuille actuel et historique compatibles requis' : `${holding.openPositionsCovered}/${holding.openPositionCount} position(s) rapprochée(s) · ${P.format(holding.openValueCoverage)}`;

    document.querySelector('#profilePositionCount').textContent = concentration.count || '—';
    document.querySelector('#profileMeanPosition').textContent = concentration.mean === null ? '—' : P.format(concentration.mean);
    document.querySelector('#profileMedianPosition').textContent = concentration.median === null ? '—' : P.format(concentration.median);
    document.querySelector('#profileLargestPosition').textContent = concentration.largest === null ? '—' : P.format(concentration.largest);
    document.querySelector('#profileTopThree').textContent = concentration.count ? P.format(concentration.topThree) : '—';
    document.querySelector('#profileEffectivePositions').textContent = concentration.effective === null ? '—' : concentration.effective.toLocaleString(uiLocale(), { maximumFractionDigits: 2 });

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
            ['Concentration du portefeuille', concentrationReady, concentrationReady ? `${concentration.effective.toLocaleString(uiLocale(),{maximumFractionDigits:1})} positions effectives · top 3 ${P.format(concentration.topThree)}` : 'Valorisation actuelle requise'],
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
