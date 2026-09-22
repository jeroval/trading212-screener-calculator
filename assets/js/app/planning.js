'use strict';

function projectionInputs() {
    return {
        initial: Math.max(0, n(document.querySelector('#projectionInitial').value)),
        monthly: Math.max(0, n(document.querySelector('#projectionMonthly').value)),
        years: Math.max(1, n(document.querySelector('#projectionYears').value)),
        low: n(document.querySelector('#returnLow').value),
        base: n(document.querySelector('#returnBase').value),
        high: n(document.querySelector('#returnHigh').value),
        fees: Math.max(0, n(document.querySelector('#projectionFees').value)),
        inflation: Math.max(0, n(document.querySelector('#projectionInflation').value)),
        tax: Math.max(0, Math.min(100, n(document.querySelector('#projectionTax').value))) / 100,
        target: Math.max(0, n(document.querySelector('#projectionTarget').value)),
        withdrawal: Math.max(0, n(document.querySelector('#withdrawalRate').value)) / 100
    }
}

function simulateProjection(initial, monthly, years, annualReturn, fees, tax, inflation) {
    let balance = initial,
        contributions = initial,
        netAnnualRate = Math.max(-99, annualReturn - fees) / 100,
        monthlyRate = Math.pow(1 + netAnnualRate, 1 / 12) - 1,
        rows = [{
            year: 0,
            balance,
            contributions,
            gains: 0,
            afterTax: balance,
            real: balance
        }];
    for (let month = 1; month <= years * 12; month++) {
        balance = balance * (1 + monthlyRate) + monthly;
        contributions += monthly;
        if (month % 12 === 0) {
            let year = month / 12,
                gains = balance - contributions,
                afterTax = balance - Math.max(0, gains) * tax,
                real = afterTax / Math.pow(1 + inflation / 100, year);
            rows.push({
                year,
                balance,
                contributions,
                gains,
                afterTax,
                real
            })
        }
    }
    return rows
}

function projectionChart(series) {
    let svg = document.querySelector('#projectionChart'),
        W = 820,
        H = 400,
        p = { l: 65, r: 20, t: 24, b: 40 },
        all = Object.values(series).flat(),
        max = Math.max(1, ...all.map(x => x.afterTax)),
        years = series.base.length - 1,
        X = year => p.l + year / Math.max(1, years) * (W - p.l - p.r),
        Y = value => p.t + (max - value) / max * (H - p.t - p.b),
        out = axes(W, H, p, 0, max, value => value >= 1e6 ? (value / 1e6).toFixed(1) + 'M€' : Math.round(value / 1000) + 'k€'),
        settings = [['low', '#f5b955'], ['base', '#6ea2ff'], ['high', '#35d39e']];
    settings.forEach(([key, color]) => {
        let points = series[key].map(x => `${X(x.year)},${Y(x.afterTax)}`).join(' ');
        out += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="${key==='base'?3:2}" stroke-linejoin="round"/>`;
        series[key].forEach(x => {
            if (x.year === 0 || x.year === years || x.year % Math.max(1, Math.ceil(years / 8)) === 0) {
                out += `<circle cx="${X(x.year)}" cy="${Y(x.afterTax)}" r="3" fill="${color}"/>`
            }
        })
    });
    let tick = Math.max(1, Math.ceil(years / 8));
    for (let year = 0; year <= years; year += tick) out += `<text x="${X(year)}" y="${H-13}" text-anchor="middle" fill="#7e8caa" font-size="10">${year} ans</text>`;
    if (years % tick) out += `<text x="${X(years)}" y="${H-13}" text-anchor="middle" fill="#7e8caa" font-size="10">${years} ans</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
    enableChartHover(svg, series.base.map((point, index) => ({
        x: X(point.year),
        y: Y(point.afterTax),
        color: '#6ea2ff',
        title: point.year ? `Année ${point.year}` : 'Aujourd’hui',
        rows: [
            { label: 'Prudent', value: money.format(series.low[index].afterTax), color: '#f5b955' },
            { label: 'Central', value: money.format(point.afterTax), color: '#6ea2ff' },
            { label: 'Dynamique', value: money.format(series.high[index].afterTax), color: '#35d39e' },
            { label: 'Versements', value: money.format(point.contributions), color: '#a88bff' }
        ]
    })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

const strategicTargets = {
    'IE00BYVQ9F29': 15,
    'NL0011683594': 20,
    'IE00BM67HM91': 5,
    'IE00BDFBTQ78': 5,
    'IE00BGYWFS63': 20,
    'LU0290357176': 5,
    'IE000JXFRNI0': 9,
    'LU1645380442': 6,
    'IE00B4ND3602': 10,
    'IE00BZ1NCS44': 5
};

function rebalancePositions() {
    const currency = S.live?.account?.currency || S.baseCurrency || 'EUR';
    if (S.activeSource === 'api' && S.live?.connected && Array.isArray(S.live.positions)) {
        let excluded = 0;
        const lines = S.live.positions.map(position => {
            const instrument = position.instrument || {}, value = finiteApiNumber(position.walletImpact?.currentValue), price = finiteApiNumber(position.currentPrice);
            if (value === null || value < 0) {
                excluded++;
                return null
            }
            return {
                key: String(instrument.isin || instrument.ticker || ''),
                ticker: String(instrument.ticker || instrument.isin || '—'),
                isin: String(instrument.isin || ''),
                name: String(instrument.name || ''),
                value,
                price,
                quantity: finiteApiNumber(position.quantity),
                instrumentCurrency: instrument.currency || currency
            }
        }).filter(line => line?.key);
        return { source: 'api', currency, cash: Math.max(0, finiteApiNumber(S.live.account?.cash?.availableToTrade) || 0), lines, excluded }
    }
    const sourceRows = new Map();
    S.data.forEach(row => {
        const ticker = String(row.Ticker || row.ISIN || '');
        if (ticker) sourceRows.set(ticker, row)
    });
    const lines = (S.a?.lines || []).filter(line => line.reliable && line.status === 'open' && finiteApiNumber(line.cost) !== null && line.cost >= 0).map(line => {
        const row = sourceRows.get(String(line.ticker)) || {};
        return {
            key: String(row.ISIN || line.ticker),
            ticker: String(line.ticker),
            isin: String(row.ISIN || ''),
            name: String(line.name || row.Name || ''),
            value: Number(line.cost),
            price: null,
            quantity: finiteApiNumber(line.qty),
            instrumentCurrency: S.baseCurrency
        }
    });
    return { source: 'csv', currency: S.baseCurrency || 'EUR', cash: 0, lines, excluded: 0 }
}

function calculateRebalancePlan(lines, targets, budget, mode, minimum) {
    const currentTotal = lines.reduce((sum, line) => sum + line.value, 0), targetTotal = lines.reduce((sum, line) => sum + targets[line.key], 0),
        valid = lines.length > 0 && currentTotal > 0 && lines.every(line => Number.isFinite(targets[line.key]) && targets[line.key] >= 0) && Math.abs(targetTotal - 100) <= .01,
        finalBase = currentTotal + budget;
    let trades = new Map(lines.map(line => [line.key, 0]));
    if (valid && mode === 'full') {
        lines.forEach(line => trades.set(line.key, targets[line.key] / 100 * finalBase - line.value))
    } else if (valid && mode === 'buy' && budget > 0) {
        const deficits = lines.map(line => ({ key: line.key, value: Math.max(0, targets[line.key] / 100 * finalBase - line.value) })), totalDeficit = deficits.reduce((sum, item) => sum + item.value, 0), scale = totalDeficit ? Math.min(1, budget / totalDeficit) : 0;
        deficits.forEach(item => trades.set(item.key, item.value * scale))
    }
    trades.forEach((value, key) => {
        if (Math.abs(value) < minimum) trades.set(key, 0)
    });
    if (valid && mode === 'full') {
        const buys = [...trades.values()].reduce((sum, value) => sum + Math.max(0, value), 0), sells = [...trades.values()].reduce((sum, value) => sum + Math.max(0, -value), 0), funds = budget + sells;
        if (buys > funds && buys > 0) trades.forEach((value, key) => trades.set(key, value > 0 ? value * funds / buys : value))
    }
    const rows = lines.map(line => ({ ...line, target: targets[line.key], trade: trades.get(line.key) || 0 })), investedAfter = rows.reduce((sum, line) => sum + line.value + line.trade, 0);
    rows.forEach(line => {
        line.currentWeight = currentTotal ? line.value / currentTotal : null;
        line.projectedValue = line.value + line.trade;
        line.projectedWeight = investedAfter ? line.projectedValue / investedAfter : null;
        line.drift = line.currentWeight === null ? null : line.target / 100 - line.currentWeight
    });
    const buys = rows.reduce((sum, line) => sum + Math.max(0, line.trade), 0), sells = rows.reduce((sum, line) => sum + Math.max(0, -line.trade), 0),
        driftBefore = valid ? rows.reduce((sum, line) => sum + Math.abs(line.currentWeight - line.target / 100), 0) / 2 : null,
        driftAfter = valid ? rows.reduce((sum, line) => sum + Math.abs(line.projectedWeight - line.target / 100), 0) / 2 : null;
    return { valid, targetTotal, currentTotal, finalBase, buys, sells, residualCash: budget + sells - buys, driftBefore, driftAfter, rows }
}

function setRebalanceTargets(values) {
    const portfolio = rebalancePositions();
    const proposed = portfolio.lines.map((line, index) => Math.max(0, Number(values(line, index, portfolio.lines)) || 0)), total = proposed.reduce((sum, value) => sum + value, 0);
    let assigned = 0;
    portfolio.lines.forEach((line, index) => {
        let value = Math.round(proposed[index] * 100) / 100;
        if (index === portfolio.lines.length - 1 && Math.abs(total - 100) <= .01) value = Math.max(0, Math.round((100 - assigned) * 100) / 100);
        S.rebalanceTargets[line.key] = value;
        assigned += value
    });
    rebalanceView()
}

function rebalanceView() {
    const body = document.querySelector('#rebalanceRows');
    if (!body) return;
    const portfolio = rebalancePositions(), total = portfolio.lines.reduce((sum, line) => sum + line.value, 0), useCash = document.querySelector('#rebalanceUseCash'),
        contribution = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceContribution').value) || 0), minimum = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceMinimum').value) || 0),
        mode = document.querySelector('#rebalanceMode').value;
    useCash.disabled = portfolio.source !== 'api' || portfolio.cash <= 0;
    if (useCash.disabled) useCash.checked = false;
    const allTargetsMissing = portfolio.lines.length > 0 && portfolio.lines.every(line => !Number.isFinite(S.rebalanceTargets[line.key]));
    let assignedDefault = 0;
    portfolio.lines.forEach((line, index) => {
        if (!Number.isFinite(S.rebalanceTargets[line.key])) {
            const raw = total ? line.value / total * 100 : 0;
            S.rebalanceTargets[line.key] = allTargetsMissing && index === portfolio.lines.length - 1 ? Math.max(0, Math.round((100 - assignedDefault) * 100) / 100) : Math.round(raw * 100) / 100
        }
        assignedDefault += S.rebalanceTargets[line.key]
    });
    const budget = contribution + (useCash.checked ? portfolio.cash : 0), plan = calculateRebalancePlan(portfolio.lines, S.rebalanceTargets, budget, mode, minimum), currency = portfolio.currency;
    const source = document.querySelector('#rebalanceSource'), status = document.querySelector('#rebalanceStatus'), notice = document.querySelector('#rebalanceNotice');
    source.textContent = portfolio.source === 'api' ? `Source : valeurs de marché API · ${portfolio.lines.length} position(s) ouverte(s) · liquidités disponibles ${apiCurrency(portfolio.cash, currency)}` : `Source : coûts restants CSV · ${portfolio.lines.length} position(s) ouverte(s) · pondérations de marché indisponibles`;
    status.textContent = !portfolio.lines.length ? 'Aucune position ouverte' : plan.valid ? portfolio.source === 'api' ? 'Calcul de marché disponible' : 'Approximation au coût' : `Cibles à corriger : ${plan.targetTotal.toLocaleString(uiLocale(),{maximumFractionDigits:2})} %`;
    status.className = `quality-status ${!portfolio.lines.length ? 'info' : plan.valid && portfolio.source === 'api' ? 'ok' : 'warn'}`;
    notice.textContent = portfolio.excluded ? `${portfolio.excluded} position(s) API sans valeur exploitable sont exclues et signalées ; aucun montant nul n’a été substitué.` : portfolio.source === 'api' ? 'Les recommandations utilisent les valeurs actuelles de Trading 212. Elles restent indicatives et aucun ordre n’est envoyé.' : 'Sans API, les coûts restants servent uniquement d’approximation. Connectez Trading 212 pour obtenir les poids de marché actuels.';
    document.querySelector('#rebalanceCurrentValue').textContent = portfolio.lines.length ? apiCurrency(plan.currentTotal, currency) : '—';
    document.querySelector('#rebalanceBudget').textContent = portfolio.lines.length ? apiCurrency(budget, currency) : '—';
    document.querySelector('#rebalanceBuys').textContent = plan.valid ? apiCurrency(plan.buys, currency) : '—';
    document.querySelector('#rebalanceSells').textContent = plan.valid ? apiCurrency(plan.sells, currency) : '—';
    document.querySelector('#rebalanceDriftBefore').textContent = plan.driftBefore === null ? '—' : P.format(plan.driftBefore);
    document.querySelector('#rebalanceDriftAfter').textContent = plan.driftAfter === null ? '—' : P.format(plan.driftAfter);
    document.querySelector('#rebalanceTargetTotal').textContent = `Cibles : ${plan.targetTotal.toLocaleString(uiLocale(),{maximumFractionDigits:2})} %`;
    document.querySelector('#rebalancePlanDetail').textContent = !plan.valid ? 'La somme des pondérations doit être égale à 100 %.' : `${mode === 'buy' ? 'Achats uniquement' : 'Achats et ventes'} · trésorerie non utilisée projetée : ${apiCurrency(plan.residualCash, currency)}`;
    body.innerHTML = plan.rows.map(line => {
        const action = !plan.valid || Math.abs(line.trade) < .005 ? 'hold' : line.trade > 0 ? 'buy' : 'sell', label = action === 'buy' ? 'Acheter' : action === 'sell' ? 'Vendre' : 'Conserver',
            impliedUnitValue = portfolio.source === 'api' && line.quantity && line.quantity > 0 && line.value > 0 ? line.value / line.quantity : null,
            units = plan.valid && impliedUnitValue ? line.trade / impliedUnitValue : null;
        return `<tr><td><b>${e(line.ticker)}</b><br><small>${e(line.name || line.isin)}</small></td><td>${apiCurrency(line.value,currency)}</td><td>${line.currentWeight === null ? '—' : P.format(line.currentWeight)}</td><td><span class="input-suffix"><input class="rebalance-target" data-rebalance-key="${e(line.key)}" type="number" min="0" max="100" step="0.1" value="${Number(line.target).toFixed(2)}"><i>%</i></span></td><td class="${line.drift === null ? '' : line.drift >= 0 ? 'positive' : 'negative'}">${line.drift === null ? '—' : P.format(line.drift)}</td><td><span class="rebalance-action ${action}">${label}</span></td><td class="${line.trade > 0 ? 'positive' : line.trade < 0 ? 'negative' : ''}">${plan.valid ? apiCurrency(Math.abs(line.trade),currency) : '—'}</td><td>${units === null ? '—' : `${units > 0 ? '+' : '−'}${Math.abs(units).toLocaleString(uiLocale(),{maximumFractionDigits:6})}`}</td><td>${line.projectedWeight === null ? '—' : P.format(line.projectedWeight)}</td></tr>`
    }).join('') || '<tr><td colspan="9" class="empty">Aucune position ouverte disponible.</td></tr>';
    maskPrivateValues()
}

function projectionView() {
    let q = projectionInputs(),
        series = {
            low: simulateProjection(q.initial, q.monthly, q.years, q.low, q.fees, q.tax, q.inflation),
            base: simulateProjection(q.initial, q.monthly, q.years, q.base, q.fees, q.tax, q.inflation),
            high: simulateProjection(q.initial, q.monthly, q.years, q.high, q.fees, q.tax, q.inflation)
        },
        last = series.base.at(-1);
    document.querySelector('#projectionYearsLabel').textContent = q.years;
    val('#projectionFinal', last.afterTax);
    val('#projectionReal', last.real);
    val('#projectionContrib', last.contributions);
    val('#projectionGains', last.gains);
    val('#projectionIncome', last.afterTax * q.withdrawal / 12);
    document.querySelector('#withdrawalLabel').textContent = `Avec un retrait annuel de ${(q.withdrawal*100).toFixed(1)} %`;
    let goalSeries = simulateProjection(q.initial, q.monthly, 100, q.base, q.fees, q.tax, q.inflation),
        goal = goalSeries.find(x => x.afterTax >= q.target);
    document.querySelector('#projectionGoal').textContent = goal ? `${goal.year} ans` : '> 100 ans';
    document.querySelector('#projectionGoalDetail').textContent = `Objectif ${money.format(q.target)}`;
    projectionChart(series);
    document.querySelector('#projectionRows').innerHTML = series.base.slice(1).map(x => `<tr><td><b>${x.year}</b></td><td>${money.format(x.balance)}</td><td>${money.format(x.contributions)}</td><td class="${x.gains>=0?'positive':'negative'}">${money.format(x.gains)}</td><td>${money.format(x.afterTax)}</td><td>${money.format(x.real)}</td></tr>`).join('');
    let horizons = [5, 10, 15, 20, 30, 40],
        returns = [2, 4, 6, 8, 10],
        cells = returns.flatMap(rate => horizons.map(years => simulateProjection(q.initial, q.monthly, years, rate, q.fees, q.tax, q.inflation).at(-1).afterTax)),
        max = Math.max(1, ...cells),
        index = 0;
    document.querySelector('#sensitivityTable').innerHTML = `<thead><tr><th>Rendement</th>${horizons.map(x=>`<th>${x} ans</th>`).join('')}</tr></thead><tbody>${returns.map(rate=>`<tr><td><b>${rate} %</b></td>${horizons.map(()=>{let value=cells[index++],alpha=.12+.68*value/max;return`<td style="background:rgba(110,162,255,${alpha})">${value>=1e6?(value/1e6).toFixed(2)+' M€':Math.round(value/1000)+' k€'}</td>`}).join('')}</tr>`).join('')}</tbody>`
}

function resetProjection() {
    let months = Math.max(1, S.a?.months.length || 1),
        flows = externalFlowSummary(S.data);
    if (Number.isFinite(S.a?.capital)) document.querySelector('#projectionInitial').value = Math.max(0, S.a.capital).toFixed(2);
    if (!flows.unavailable) document.querySelector('#projectionMonthly').value = Math.max(0, flows.deposits / months).toFixed(2);
    projectionView()
}
