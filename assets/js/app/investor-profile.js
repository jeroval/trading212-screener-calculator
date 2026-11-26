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
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="var(--muted)">Aucune opération d’achat ou de vente sur cette période</text>';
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
        if (index % labelEvery === 0 || index === buckets.length - 1) markup += `<text x="${center}" y="${H-13}" text-anchor="middle" fill="var(--muted)" font-size="10">${e(intervalLabel(bucket))}</text>`;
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
            name: String(metadataByTicker().get(String(position.instrument?.ticker || ''))?.name || position.instrument?.name || position.instrument?.ticker || position.instrument?.isin || '—'),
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
            name: String(position.name || position.ticker || position.isin || '—'),
            value: finiteApiNumber(position.currentValue),
            type: String(position.type || '')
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
    let buyVolume = 0, sellVolume = 0, unknownVolume = 0;
    trades.forEach(row => {
        const date = new Date(row['Time (UTC)']), day = String(row['Time (UTC)']).slice(0, 10);
        activeMonths.add(day.slice(0, 7));
        activeDays.add(day);
        const week = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
        week.setUTCDate(week.getUTCDate() - (week.getUTCDay() + 6) % 7);
        activeWeeks.add(week.toISOString().slice(0, 10));
        const total = baseAmount(row, 'Total');
        if (total === null) unknownVolume++;
        else if (row.Action === 'Market buy') buyVolume += Math.abs(total);
        else sellVolume += Math.abs(total);
        if (row.Action !== 'Market sell') return;
        const result = baseAmount(row, 'Result'), proceeds = total;
        if (result === null || proceeds === null) return;
        const cost = Math.max(0, proceeds - result);
        sales.push({ result, cost, returnPct: cost > 0 ? result / cost : null })
    });
    const elapsedWeeks = first && last ? Math.max(1, Math.floor((last - first) / 604_800_000) + 1) : 0,
        returns = sales.map(sale => sale.returnPct).filter(Number.isFinite),
        wins = sales.filter(sale => sale.result > 0).length,
        knownMonths = (S.a?.months || []).filter(month => !month.unknownAmounts),
        positiveMonths = knownMonths.filter(month => month.pnl > 0).length,
        realized = FinancialCalculations.realizedTradingMetrics(sales);
    return {
        count: trades.length,
        first,
        last,
        elapsedMonths,
        activeMonths: activeMonths.size,
        activeDays: activeDays.size,
        activeWeeks: activeWeeks.size,
        elapsedWeeks,
        activeWeekRate: elapsedWeeks ? activeWeeks.size / elapsedWeeks : null,
        tradesPerMonth: elapsedMonths ? trades.length / elapsedMonths : null,
        activeDaysPerMonth: elapsedMonths ? activeDays.size / elapsedMonths : null,
        buyVolume,
        sellVolume,
        unknownVolume,
        saleCount: sales.length,
        wins,
        winRate: sales.length ? wins / sales.length : null,
        meanReturn: returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : null,
        medianReturn: median(returns),
        knownMonths: knownMonths.length,
        positiveMonths,
        positiveMonthRate: knownMonths.length ? positiveMonths / knownMonths.length : null,
        realized
    }
}

function profileWeightedMedian(entries) {
    const ordered = entries.filter(entry => Number.isFinite(entry.days) && Number.isFinite(entry.weight) && entry.weight > 0)
        .sort((left, right) => left.days - right.days), total = ordered.reduce((sum, entry) => sum + entry.weight, 0);
    if (!total) return null;
    let cumulative = 0;
    return ordered.find(entry => (cumulative += entry.weight) >= total / 2)?.days ?? null
}

function profileDurationDistribution(entries) {
    const buckets = [
        { label: '≤ 1 mois', matches: days => days < 30, weight: 0 },
        { label: '1–6 mois', matches: days => days >= 30 && days < 183, weight: 0 },
        { label: '6–12 mois', matches: days => days >= 183 && days < 365, weight: 0 },
        { label: '> 1 an', matches: days => days >= 365, weight: 0 }
    ];
    entries.forEach(entry => {
        const bucket = buckets.find(item => item.matches(entry.days));
        if (bucket && Number.isFinite(entry.weight) && entry.weight > 0) bucket.weight += entry.weight
    });
    const total = buckets.reduce((sum, bucket) => sum + bucket.weight, 0);
    return buckets.map(bucket => ({ ...bucket, share: total ? bucket.weight / total : 0 }))
}

function profileHoldingMetrics(portfolio) {
    const corporateActions = new Set(['Stock distribution', 'Stock split open', 'Stock split close']),
        excluded = new Set(S.data.filter(row => corporateActions.has(row.Action)).map(profileInstrumentKey)), lots = new Map();
    const closedEntries = [], openEntries = [];
    let closedQuantity = 0, closedQuantityDays = 0, closedCostQuantity = 0, matchedSales = 0, eligibleSales = 0, unmatchedQuantity = 0;
    [...S.data].sort((left, right) => new Date(left['Time (UTC)']) - new Date(right['Time (UTC)'])).forEach(row => {
        const key = profileInstrumentKey(row), quantity = n(row['No. of shares']), date = new Date(row['Time (UTC)']);
        if (!key || excluded.has(key) || !Number.isFinite(date.getTime()) || quantity <= 0) return;
        if (row.Action === 'Market buy') {
            if (!lots.has(key)) lots.set(key, []);
            const total = baseAmount(row, 'Total');
            lots.get(key).push({ quantity, date, unitCost: total === null ? null : Math.abs(total) / quantity })
        } else if (row.Action === 'Market sell') {
            eligibleSales++;
            let remaining = quantity, matched = 0;
            const queue = lots.get(key) || [];
            while (remaining > 1e-10 && queue.length) {
                const lot = queue[0], used = Math.min(lot.quantity, remaining), days = Math.max(0, (date - lot.date) / 86_400_000);
                closedQuantity += used;
                closedQuantityDays += used * days;
                if (Number.isFinite(lot.unitCost)) closedCostQuantity += used;
                closedEntries.push({ days, weight: Number.isFinite(lot.unitCost) ? used * lot.unitCost : used });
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
        openEntries.push({ days: averageDays, weight: position.value });
        openPositionsCovered++
    });
    const totalPositionValue = portfolio.positions.reduce((sum, position) => sum + position.value, 0);
    return {
        closedDays: closedQuantity ? closedQuantityDays / closedQuantity : null,
        closedMedianDays: profileWeightedMedian(closedEntries),
        closedDistribution: profileDurationDistribution(closedEntries),
        closedCostCoverage: closedQuantity ? closedCostQuantity / closedQuantity : null,
        matchedSales,
        eligibleSales,
        unmatchedQuantity,
        excludedInstruments: excluded.size,
        openDays: openValue ? openValueDays / openValue : null,
        openDistribution: profileDurationDistribution(openEntries),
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

function profileInstrumentSearchText(...values) {
    return values.filter(Boolean).join(' ').normalize('NFD').replace(/[\u0300-\u036f]/gu, '')
        .toUpperCase().replace(/[^A-Z0-9$]+/gu, ' ').trim()
}

function profileAssetClass(position) {
    const type = profileInstrumentSearchText(position?.type),
        name = profileInstrumentSearchText(position?.name, position?.ticker),
        isFund = /\b(ETF|FUND|ETC|ETN|MUTUAL)\b/u.test(type) || /\b(ETF|ETC|ETN|UCITS|FUND)\b/u.test(name),
        isExchangeTradedCommodity = /\b(ETC|COMMODITY|COMMODITIES|METAL|METALS)\b/u.test(type),
        representsCompanies = /\b(MINER|MINERS|MINING|PRODUCER|PRODUCERS|EXPLORATION|EQUITY|EQUITIES|STOCK|STOCKS|SHARE|SHARES)\b/u.test(name),
        preciousMetal = /\b(PHYSICAL )?(GOLD|SILVER|PLATINUM|PALLADIUM)\b|\bPRECIOUS METALS?\b|\bBULLION\b/u.test(name),
        fixedIncome = /\b(BOND|BONDS|TREASURY|TREASURIES|GILT|GILTS|FIXED INCOME|AGGREGATE|HIGH YIELD|INVESTMENT GRADE|SOVEREIGN|TIPS|MONEY MARKET|FLOATING RATE|INFLATION LINKED|DURATION)\b/u.test(name),
        commodity = /\b(COMMODITY|COMMODITIES|COMMODITY SWAP|COMMODITY INDEX|ROLL YIELD|FUTURES|CRUDE|BRENT|WTI|NATURAL GAS|AGRICULTURE|WHEAT|CORN|COCOA|COFFEE|SUGAR|LIVESTOCK|INDUSTRIAL METALS?|COPPER|ALUMINIUM|ALUMINUM|NICKEL|ZINC|TIN|URANIUM)\b/u.test(name);
    if (/\bCRYPTO\b/u.test(type)) return 'Crypto-actifs';
    if (isFund || isExchangeTradedCommodity) {
        if (representsCompanies) return 'ETF – Actions';
        if (preciousMetal) return 'ETF – Métaux précieux';
        if (fixedIncome) return 'ETF – Obligations';
        if (commodity || isExchangeTradedCommodity) return 'ETF – Matières premières';
        return 'ETF – Actions'
    }
    if (/\b(BOND|DEBT)\b/u.test(type) || fixedIncome) return 'Obligations';
    if (/\b(REIT|REAL ESTATE)\b/u.test(type)) return 'Immobilier coté';
    if (/\b(STOCK|EQUITY|SHARE)\b/u.test(type)) return 'Actions';
    return type ? 'Autres instruments' : 'Type indisponible'
}

function profileAllocation(portfolio) {
    const totals = new Map(), total = portfolio.positions.reduce((sum, position) => sum + position.value, 0);
    portfolio.positions.forEach(position => {
        const category = profileAssetClass(position);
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

function profileDurationCompact(days) {
    if (!Number.isFinite(days)) return '—';
    if (days < 60) return `${Math.round(days).toLocaleString(uiLocale())} j`;
    const months = days / 30.4375;
    if (months < 24) return `${months.toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} mois`;
    return `${(days / 365.2425).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} ans`
}

function profileLifetimePerformanceData() {
    const months = (S.a?.months || []).map(month => month.month).filter(Boolean);
    return months.length ? performanceIndexData(months) : null
}

function profileDecisionTimeline(data) {
    if (!data?.points?.length) return { points: [], declineCount: 0, netDuringDeclines: null, volumeDuringDeclines: 0, trait: 'Réaction aux baisses inconnue' };
    const activity = new Map();
    S.data.forEach(row => {
        if (!['Market buy', 'Market sell'].includes(row.Action)) return;
        const month = String(row['Time (UTC)'] || '').slice(0, 7), total = baseAmount(row, 'Total');
        if (!month) return;
        const bucket = activity.get(month) || { buys: 0, sells: 0, unknown: 0 };
        if (total === null) bucket.unknown++;
        else if (row.Action === 'Market buy') bucket.buys += Math.abs(total);
        else bucket.sells += Math.abs(total);
        activity.set(month, bucket)
    });
    let peak = null;
    const points = data.points.slice(1).map(point => {
        if (Number.isFinite(point.baseValue) && (!Number.isFinite(peak) || point.baseValue > peak)) peak = point.baseValue;
        const drawdown = Number.isFinite(point.baseValue) && peak > 0 ? point.baseValue / peak - 1 : null,
            trades = activity.get(point.month) || { buys: 0, sells: 0, unknown: 0 };
        return {
            ...point,
            drawdown,
            buyVolume: trades.buys,
            sellVolume: trades.sells,
            netTrade: trades.buys - trades.sells,
            tradeVolume: trades.buys + trades.sells,
            unknownTrades: trades.unknown
        }
    }), declines = points.filter(point => Number.isFinite(point.drawdown) && point.drawdown < -.005),
        netDuringDeclines = declines.length ? declines.reduce((sum, point) => sum + point.netTrade, 0) : null,
        volumeDuringDeclines = declines.reduce((sum, point) => sum + point.tradeVolume, 0),
        material = Math.max(50, volumeDuringDeclines * .05),
        trait = !declines.length ? 'Aucune baisse mesurable' : Math.abs(netDuringDeclines) <= material ? 'Exposition stable en baisse' : netDuringDeclines > 0 ? 'Acheteur net en baisse' : 'Vendeur net en baisse';
    return { points, declineCount: declines.length, netDuringDeclines, volumeDuringDeclines, trait }
}

function renderProfileDecisionChart(timeline) {
    const svg = document.querySelector('#profileRiskBehaviorChart'), status = document.querySelector('#profileRiskBehaviorStatus'),
        summary = document.querySelector('#profileRiskBehaviorSummary');
    if (!svg) return;
    if (!timeline.points.length || timeline.points.filter(point => Number.isFinite(point.drawdown)).length < 3) {
        disableChartHover(svg);
        svg.setAttribute('viewBox', '0 0 760 140');
        svg.innerHTML = '<text x="380" y="70" text-anchor="middle" fill="var(--muted)">Historique de valorisation insuffisant</text>';
        status.textContent = 'Historique requis';
        status.className = 'quality-status warn';
        summary.textContent = 'Réaction aux baisses non mesurable';
        return
    }
    const points = timeline.points.slice(-24), W = 760, H = 140, left = 38, right = 12,
        width = W - left - right, drawdownTop = 16, drawdownBottom = 76, tradeBase = 105, tradeRange = 25,
        x = index => left + (points.length === 1 ? width / 2 : index / (points.length - 1) * width),
        maximumDrawdown = Math.max(.01, ...points.map(point => Math.abs(Math.min(0, point.drawdown || 0)))),
        drawdownY = point => drawdownTop + Math.abs(Math.min(0, point.drawdown || 0)) / maximumDrawdown * (drawdownBottom - drawdownTop),
        maximumTrade = Math.max(1, ...points.map(point => Math.abs(point.netTrade))),
        line = points.map((point, index) => `${index ? 'L' : 'M'}${x(index).toFixed(1)},${drawdownY(point).toFixed(1)}`).join(' '),
        area = `M${x(0).toFixed(1)},${drawdownTop} ${line.replace(/^M/u, 'L')} L${x(points.length - 1).toFixed(1)},${drawdownTop} Z`,
        barWidth = Math.max(3, Math.min(14, width / Math.max(1, points.length) * .55)),
        bars = points.map((point, index) => {
            const height = Math.abs(point.netTrade) / maximumTrade * tradeRange;
            if (height < .5) return '';
            const buy = point.netTrade >= 0, y = buy ? tradeBase - height : tradeBase,
                label = `${point.month} · ${buy ? 'achats nets' : 'ventes nettes'} ${money.format(Math.abs(point.netTrade))}`;
            return `<rect class="${buy ? 'profile-net-buy' : 'profile-net-sell'}" x="${(x(index)-barWidth/2).toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${height.toFixed(1)}"><title>${e(label)}</title></rect>`
        }).join(''),
        hover = points.map((point, index) => ({
            x: x(index),
            y: drawdownY(point),
            color: '#a88bff',
            title: mn(point.month),
            rows: [
                { label: 'Drawdown', value: P.format(point.drawdown || 0), color: '#a88bff' },
                { label: 'Achats', value: money.format(point.buyVolume), color: '#35d39e' },
                { label: 'Ventes', value: money.format(point.sellVolume), color: '#ff697e' },
                {
                    label: 'Solde net',
                    value: `${point.netTrade > 0 ? '+' : point.netTrade < 0 ? '−' : ''}${money.format(Math.abs(point.netTrade))}`,
                    color: point.netTrade >= 0 ? '#35d39e' : '#ff697e'
                }
            ]
        })),
        worst = points.reduce((result, point, index) => !result || (point.drawdown ?? 0) < result.point.drawdown ? { point, index } : result, null),
        first = points[0], last = points.at(-1);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = `<line class="profile-risk-grid" x1="${left}" y1="${drawdownTop}" x2="${W-right}" y2="${drawdownTop}" />
        <path class="profile-risk-area" d="${area}"/><path class="profile-risk-line" d="${line}"/>
        <line class="profile-risk-divider" x1="${left}" y1="88" x2="${W-right}" y2="88" />
        <line class="profile-trade-baseline" x1="${left}" y1="${tradeBase}" x2="${W-right}" y2="${tradeBase}" />${bars}
        <circle class="profile-risk-worst" cx="${x(worst.index).toFixed(1)}" cy="${drawdownY(worst.point).toFixed(1)}" r="3.5"/>
        <text class="profile-risk-label" x="4" y="20">0 %</text><text class="profile-risk-label" x="4" y="75">${e(P.format(-maximumDrawdown))}</text>
        <text class="profile-risk-date" x="${left}" y="134">${e(mn(first.month))}</text><text class="profile-risk-date" x="${W-right}" y="134" text-anchor="end">${e(mn(last.month))}</text>`;
    enableChartHover(svg, hover, { left, right: W - right, top: drawdownTop, bottom: tradeBase + tradeRange });
    status.textContent = `${timeline.points.length} mois analysés`;
    status.className = 'quality-status ok';
    summary.textContent = timeline.declineCount
        ? `Solde sur ${timeline.declineCount} mois sous un sommet : ${timeline.netDuringDeclines >= 0 ? '+' : '−'}${money.format(Math.abs(timeline.netDuringDeclines))}`
        : timeline.trait
}

function renderProfileTraits(trading, holding, concentration, timeline) {
    const activityTrait = trading.tradesPerMonth === null ? 'Activité inconnue' : trading.tradesPerMonth >= 50 ? 'Très actif' : trading.tradesPerMonth >= 15 ? 'Actif' : trading.tradesPerMonth >= 4 ? 'Régulier' : 'Occasionnel',
        horizonDays = holding.closedMedianDays ?? holding.openDays,
        horizonShort = horizonDays === null ? 'Inconnu' : horizonDays < 30 ? 'Court' : horizonDays < 183 ? 'Court à moyen' : horizonDays < 365 ? 'Moyen' : 'Long',
        structureShort = concentration.effective === null ? 'Inconnue' : concentration.topThree > .75 || concentration.effective < 4 ? 'Concentré' : concentration.topThree > .5 || concentration.effective < 8 ? 'Intermédiaire' : 'Diversifié',
        declineShort = timeline.trait === 'Acheteur net en baisse' ? 'Acheteur net' : timeline.trait === 'Vendeur net en baisse' ? 'Vendeur net' : timeline.trait === 'Exposition stable en baisse' ? 'Exposition stable' : timeline.trait,
        traits = [
            ['↗', 'Cadence', activityTrait],
            ['◷', 'Horizon', horizonShort],
            ['▦', 'Structure', structureShort],
            ['↘', 'En période de baisse', declineShort]
        ];
    document.querySelector('#profileTraits').innerHTML = traits.map(([icon, label, value]) => `<div class="profile-trait"><i aria-hidden="true">${icon}</i><div><small>${e(label)}</small><strong>${e(value)}</strong></div></div>`).join('');
    document.querySelector('#profileSummary').textContent = S.data.length || concentration.count
        ? 'Une lecture factuelle de votre cadence, de votre horizon et du risque effectivement observé.'
        : 'Importez un historique et connectez le portefeuille pour décrire votre comportement.'
}

function renderProfileHoldingDistribution(holding) {
    const target = document.querySelector('#profileHoldingDistribution'), status = document.querySelector('#profileHoldingStatus'),
        rows = [
            ['Clôturées', holding.closedDistribution, holding.matchedSales],
            ['Ouvertes', holding.openDistribution, holding.openPositionsCovered]
        ], hasData = rows.some(([, buckets]) => buckets.some(bucket => bucket.share > 0));
    if (!hasData) {
        target.innerHTML = '<div class="empty">Aucune durée de détention rapprochable.</div>';
        status.textContent = 'Historique requis';
        status.className = 'quality-status warn';
        return
    }
    target.innerHTML = rows.map(([label, buckets, count]) => {
        const available = buckets.some(bucket => bucket.share > 0), segments = available ? buckets.map(bucket => `<span class="profile-holding-segment" style="width:${(bucket.share * 100).toFixed(3)}%" aria-label="${e(bucket.label)} : ${e(P.format(bucket.share))}">${bucket.share >= .09 ? e(P.format(bucket.share)) : ''}</span>`).join('') : '<span class="empty">—</span>';
        return `<div class="profile-holding-row"><strong>${e(label)}${count ? ` · ${count}` : ''}</strong><div class="profile-holding-bar">${segments}</div></div>`
    }).join('') + `<div class="profile-holding-legend">${holding.closedDistribution.map(bucket => `<span>${e(bucket.label)}</span>`).join('')}</div>`;
    status.textContent = `${holding.matchedSales} vente(s) · ${holding.openPositionsCovered} ouverte(s)`;
    status.className = `quality-status ${holding.matchedSales || holding.openPositionsCovered ? 'ok' : 'warn'}`
}

function renderProfilePortfolioMap(portfolio, concentration) {
    const target = document.querySelector('#profilePortfolioMap'), status = document.querySelector('#profileAllocationStatus'),
        total = portfolio.positions.reduce((sum, position) => sum + position.value, 0), typed = portfolio.positions.filter(position => position.type).length;
    document.querySelector('#profilePositionCount').textContent = concentration.count || '—';
    document.querySelector('#profileTopThree').textContent = concentration.count ? P.format(concentration.topThree) : '—';
    document.querySelector('#profileEffectivePositions').textContent = concentration.effective === null ? '—' : concentration.effective.toLocaleString(uiLocale(), { maximumFractionDigits: 1 });
    if (!total) {
        target.innerHTML = '<div class="empty">Connectez l’API pour visualiser le portefeuille actuel.</div>';
        status.textContent = 'Portefeuille requis';
        status.className = 'quality-status warn';
        return
    }
    const groups = new Map();
    portfolio.positions.forEach(position => {
        const category = profileAssetClass(position), group = groups.get(category) || { name: category, value: 0, positions: [] };
        group.value += position.value;
        group.positions.push(position);
        groups.set(category, group)
    });
    target.setAttribute('role', 'list');
    target.innerHTML = [...groups.values()].sort((left, right) => right.value - left.value).map((group, index) => {
        const color = C[index % C.length], groupWeight = group.value / total,
            positions = group.positions.sort((left, right) => right.value - left.value).map(position => {
                const weight = position.value / total, name = position.name || position.ticker;
                return `<div class="profile-position-tile" role="listitem" aria-label="${e(name)} · ${e(P.format(weight))}" style="flex-grow:${Math.max(.001, position.value)}"><strong>${e(name)}</strong><small>${e(P.format(weight))}</small></div>`
            }).join('');
        return `<section class="profile-asset-group" style="flex-grow:${Math.max(.001, group.value)};--asset-color:${color}"><header><span>${e(group.name)}</span><b>${e(P.format(groupWeight))}</b></header><div class="profile-asset-positions">${positions}</div></section>`
    }).join('');
    status.textContent = typed === portfolio.positions.length ? `${typed} position(s) classée(s)` : `${typed}/${portfolio.positions.length} position(s) classée(s)`;
    status.className = `quality-status ${typed === portfolio.positions.length && typed ? 'ok' : 'warn'}`
}

function renderProfile() {
    const portfolio = profilePortfolioState(), trading = profileTradingMetrics(), holding = profileHoldingMetrics(portfolio),
        concentration = profileConcentration(portfolio), performanceData = profileLifetimePerformanceData(),
        risk = performanceData ? performanceRiskMetrics(performanceData) : null,
        capital = performanceData ? FinancialCalculations.capitalContext(performanceData, risk) : null,
        years = trading.first && trading.last ? Math.max(1 / 12, (trading.last - trading.first) / 31_556_952_000) : null,
        annualTurnover = capital?.averageCapital > 0 && years ? Math.min(trading.buyVolume, trading.sellVolume) / capital.averageCapital / years : null,
        timeline = profileDecisionTimeline(performanceData),
        period = trading.first && trading.last ? `${formatDay(trading.first.toISOString())} → ${formatDay(trading.last.toISOString())}` : 'Aucun historique de transactions';
    document.querySelector('#profilePeriod').textContent = period;
    const dataStatus = document.querySelector('#profileDataStatus'), complete = Boolean(S.data.length && portfolio.positions.length);
    dataStatus.textContent = complete ? 'Historique et portefeuille disponibles' : S.data.length ? 'Portefeuille actuel indisponible' : portfolio.positions.length ? 'Historique indisponible' : 'Données requises';
    dataStatus.className = `quality-status ${complete ? 'ok' : 'warn'}`;

    document.querySelector('#profileTradesPerMonth').textContent = trading.tradesPerMonth === null ? '—' : `${trading.tradesPerMonth.toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} / mois`;
    document.querySelector('#profileTradeCount').textContent = trading.count ? `${trading.count.toLocaleString(uiLocale())} opérations` : 'Historique requis';
    document.querySelector('#profileActiveWeeks').textContent = trading.activeWeekRate === null ? '—' : P.format(trading.activeWeekRate);
    document.querySelector('#profileActiveWeeksDetail').textContent = trading.elapsedWeeks ? `${trading.activeWeeks} des ${trading.elapsedWeeks} semaines` : 'Historique requis';
    document.querySelector('#profileClosedHolding').textContent = profileDurationCompact(holding.closedMedianDays);
    document.querySelector('#profileClosedHoldingDetail').textContent = holding.matchedSales ? `${holding.matchedSales}/${holding.eligibleSales} vente(s) rapprochée(s) · coût documenté ${P.format(holding.closedCostCoverage || 0)}` : 'Historique compatible requis';
    document.querySelector('#profileOpenHolding').textContent = profileDurationCompact(holding.openDays);
    document.querySelector('#profileOpenHoldingDetail').textContent = holding.openDays === null ? 'Portefeuille actuel et historique compatibles requis' : `${holding.openPositionsCovered}/${holding.openPositionCount} position(s) rapprochée(s) · ${P.format(holding.openValueCoverage)}`;
    document.querySelector('#profileTurnover').textContent = annualTurnover === null ? '—' : `${annualTurnover.toLocaleString(uiLocale(), { maximumFractionDigits: 2 })}× / an`;
    document.querySelector('#profileTurnoverDetail').textContent = annualTurnover === null ? 'Capital historique requis' : `${money.format(Math.min(trading.buyVolume, trading.sellVolume))} renouvelés${trading.unknownVolume ? ` · ${trading.unknownVolume} montant(s) exclu(s)` : ''}`;
    const realized = trading.realized, profitFactor = realized.count && realized.grossLosses ? realized.profitFactor : null;
    document.querySelector('#profileProfitFactor').textContent = !realized.count ? '—' : !realized.grossLosses && realized.grossGains ? '∞' : profitFactor === null ? '—' : profitFactor.toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    document.querySelector('#profileProfitFactorDetail').textContent = realized.count ? `${realized.count} vente(s) · ${P.format(realized.winRate)} gagnante(s)` : 'Ventes calculables requises';
    document.querySelector('#profileVolatility').textContent = risk?.volatility === null || risk?.volatility === undefined ? '—' : P.format(risk.volatility);
    document.querySelector('#profileVolatilityDetail').textContent = risk?.calculableCount ? `${risk.calculableCount} rendement(s) mensuel(s)` : 'Historique de valorisation requis';
    document.querySelector('#profileMaxDrawdown').textContent = risk?.maximumDrawdown === null || risk?.maximumDrawdown === undefined ? '—' : P.format(risk.maximumDrawdown);
    document.querySelector('#profileMaxDrawdownDetail').textContent = risk?.maximumPeak && risk?.maximumTrough ? `${mn(risk.maximumPeak.month)} → ${mn(risk.maximumTrough.month)}` : 'Historique de valorisation requis';

    renderProfileTraits(trading, holding, concentration, timeline);
    renderProfileDecisionChart(timeline);
    renderProfileHoldingDistribution(holding);
    renderProfilePortfolioMap(portfolio, concentration);
    maskPrivateValues()
}
