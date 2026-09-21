'use strict';

function realizedInsights() {
    let wanted = new Set(visible().map(x => x.month)),
        trades = [],
        byLine = {};
    S.data.forEach(r => {
        if (r.Action !== 'Market sell' || !wanted.has((r['Time (UTC)'] || '').slice(0, 7))) return;
        let result = baseAmount(r, 'Result'),
            proceeds = baseAmount(r, 'Total');
        if (result === null || proceeds === null) return;
        let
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
    const valid = cashflows.filter(flow => flow.date instanceof Date && !Number.isNaN(flow.date.getTime()) && Number.isFinite(flow.value));
    if (valid.length < 2 || !valid.some(flow => flow.value < 0) || !valid.some(flow => flow.value > 0)) return null;
    const origin = valid.reduce((first, flow) => flow.date < first ? flow.date : first, valid[0].date),
        npv = rate => valid.reduce((sum, flow) => sum + flow.value / (1 + rate) ** ((flow.date - origin) / 31_536_000_000), 0);
    let low = -.9999, high = 1, lowValue = npv(low), highValue = npv(high);
    while (lowValue * highValue > 0 && high < 1_000_000) {
        high = high * 2 + 1;
        highValue = npv(high)
    }
    if (!Number.isFinite(lowValue) || !Number.isFinite(highValue) || lowValue * highValue > 0) return null;
    for (let iteration = 0; iteration < 200; iteration++) {
        const middle = (low + high) / 2,
            middleValue = npv(middle);
        if (!Number.isFinite(middleValue)) return null;
        if (Math.abs(middleValue) < .000001) return middle;
        if (lowValue * middleValue > 0) {
            low = middle;
            lowValue = middleValue
        } else high = middle
    }
    return (low + high) / 2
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
    return `${Math.round(days).toLocaleString('fr-FR')} j (~${(days / 30.4375).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} mois)`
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
    document.querySelector('#profileXirr').textContent = performance.xirr === null ? 'Non calculable' : `${P.format(performance.xirr)} / an`;
    document.querySelector('#profileXirrDetail').textContent = performance.xirr === null ? 'Flux datés et valeur actuelle requis' : `${Math.max(0, performance.cashflowCount - 1)} flux externe(s) + valeur finale${performance.qualified ? '' : ' · historique non confirmé'}`;
    document.querySelector('#profileWinRate').textContent = trading.winRate === null ? '—' : P.format(trading.winRate);
    document.querySelector('#profileWinRateDetail').textContent = trading.saleCount ? `${trading.wins} vente(s) positive(s) sur ${trading.saleCount} convertible(s)` : 'Historique des ventes requis';
    document.querySelector('#profilePositiveMonths').textContent = trading.positiveMonthRate === null ? '—' : P.format(trading.positiveMonthRate);
    document.querySelector('#profilePositiveMonthsDetail').textContent = trading.knownMonths ? `${trading.positiveMonths} mois positif(s) sur ${trading.knownMonths} calculable(s) · sans latent historique` : 'Historique mensuel requis';
    document.querySelector('#profileAverageTradeReturn').textContent = trading.meanReturn === null ? '—' : P.format(trading.meanReturn);
    document.querySelector('#profileMedianTradeReturn').textContent = trading.medianReturn === null ? '—' : P.format(trading.medianReturn);

    document.querySelector('#profileTradesPerMonth').textContent = trading.tradesPerMonth === null ? '—' : trading.tradesPerMonth.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    document.querySelector('#profileTradeCount').textContent = trading.count ? `${trading.count.toLocaleString('fr-FR')} achat(s) et vente(s) sur ${trading.elapsedMonths} mois` : 'Historique requis';
    document.querySelector('#profileActiveDays').textContent = trading.activeDaysPerMonth === null ? '—' : trading.activeDaysPerMonth.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    document.querySelector('#profileActiveWeeks').textContent = trading.activeWeeks ? trading.activeWeeks.toLocaleString('fr-FR') : '—';
    document.querySelector('#profileActiveWeeksDetail').textContent = trading.elapsedWeeks ? `${P.format(trading.activeWeeks / trading.elapsedWeeks)} des ${trading.elapsedWeeks} semaines couvertes` : 'Historique requis';
    document.querySelector('#profileClosedHolding').textContent = profileDurationLabel(holding.closedDays);
    document.querySelector('#profileOpenHolding').textContent = profileDurationLabel(holding.openDays);
    document.querySelector('#profileOpenHoldingDetail').textContent = holding.openDays === null ? 'Portefeuille actuel et historique compatibles requis' : `${holding.openPositionsCovered}/${holding.openPositionCount} position(s) rapprochée(s) · ${P.format(holding.openValueCoverage)}`;

    document.querySelector('#profilePositionCount').textContent = concentration.count || '—';
    document.querySelector('#profileMeanPosition').textContent = concentration.mean === null ? '—' : P.format(concentration.mean);
    document.querySelector('#profileMedianPosition').textContent = concentration.median === null ? '—' : P.format(concentration.median);
    document.querySelector('#profileLargestPosition').textContent = concentration.largest === null ? '—' : P.format(concentration.largest);
    document.querySelector('#profileTopThree').textContent = concentration.count ? P.format(concentration.topThree) : '—';
    document.querySelector('#profileEffectivePositions').textContent = concentration.effective === null ? '—' : concentration.effective.toLocaleString('fr-FR', { maximumFractionDigits: 2 });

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
            ['Concentration du portefeuille', concentrationReady, concentrationReady ? `${concentration.effective.toLocaleString('fr-FR',{maximumFractionDigits:1})} positions effectives · top 3 ${P.format(concentration.topThree)}` : 'Valorisation actuelle requise'],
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
