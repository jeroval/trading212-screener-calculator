'use strict';

function projectionInputs() {
    return {
        initial: Math.max(0, finiteApiNumber(document.querySelector('#projectionInitial').value) ?? 0),
        monthly: Math.max(0, finiteApiNumber(document.querySelector('#projectionMonthly').value) ?? 0),
        years: Math.max(1, Math.min(50, Math.round(finiteApiNumber(document.querySelector('#projectionYears').value) ?? 1))),
        annualReturn: Math.max(-99, Math.min(1000, finiteApiNumber(document.querySelector('#returnBase').value) ?? 0))
    }
}

function simulateProjection(initial, monthly, years, annualReturn) {
    return FinancialCalculations.projection(initial, monthly, years, annualReturn)
}

function projectionCalendarMonthCount(firstDate, lastDate) {
    const first = String(firstDate || '').slice(0, 7).split('-').map(Number),
        last = String(lastDate || '').slice(0, 7).split('-').map(Number);
    if (first.length !== 2 || last.length !== 2 || !first[0] || first[1] < 1 || first[1] > 12 || !last[0] || last[1] < 1 || last[1] > 12) return 0;
    const count = (last[0] - first[0]) * 12 + last[1] - first[1] + 1;
    return Math.max(0, count)
}

function projectionMonthlyDepositDefaults() {
    const coverage = coverageDiagnostics(), startDate = S.openingBalance?.date || coverage.first,
        months = projectionCalendarMonthCount(startDate, coverage.last);
    if (!months) return { monthly: 0, source: 'fallback', months: 0 };
    let deposits = 0, unavailable = 0;
    S.data.forEach(row => {
        if (row.Action !== 'Deposit' || String(row['Time (UTC)'] || '').slice(0, 10) < startDate) return;
        const amount = signedExternalFlow(row);
        if (amount === null) unavailable++;
        else if (amount > 0) deposits += amount
    });
    if (unavailable && deposits === 0) return { monthly: null, source: 'unavailable', months };
    return {
        monthly: deposits / months,
        source: unavailable ? 'partial' : deposits ? 'history' : 'none',
        months
    }
}

function projectionPortfolioDefaults() {
    const liveCapital = S.activeSource === 'api' && S.live?.connected ? finiteApiNumber(accountTotalValue()) : null,
        reconstructedCapital = finiteApiNumber(S.a?.capital),
        initial = liveCapital !== null ? Math.max(0, liveCapital) : reconstructedCapital !== null ? Math.max(0, reconstructedCapital) : 0,
        performance = typeof performanceIndexData === 'function' ? performanceIndexData() : null,
        performanceReturn = Number.isFinite(performance?.xirr) ? performance.xirr * 100 : null,
        annualReturn = performanceReturn === null ? 5 : Math.max(-99, Math.min(1000, performanceReturn)),
        monthlyDefaults = projectionMonthlyDepositDefaults();
    return {
        initial,
        annualReturn,
        monthly: monthlyDefaults.monthly,
        monthlySource: monthlyDefaults.source,
        monthlyMonths: monthlyDefaults.months,
        capitalSource: liveCapital !== null ? 'api' : reconstructedCapital !== null ? 'portfolio' : 'fallback',
        returnSource: performanceReturn === null ? 'fallback' : annualReturn === performanceReturn ? 'performance' : 'performance-capped'
    }
}

function projectionSourceText(kind, source) {
    if (kind === 'monthly') {
        if (source === 'history') return `Moyenne des dépôts observés sur ${document.querySelector('#projectionMonthly').dataset.projectionMonths || 0} mois`;
        if (source === 'partial') return `Moyenne partielle des dépôts observés sur ${document.querySelector('#projectionMonthly').dataset.projectionMonths || 0} mois`;
        if (source === 'unavailable') return 'Moyenne indisponible · conversion de dépôt requise';
        if (source === 'none') return 'Aucun dépôt observé';
        if (source === 'manual') return 'Valeur personnalisée';
        return 'En attente de l’historique'
    }
    if (kind === 'capital') {
        if (source === 'api') return 'Valeur actuelle API';
        if (source === 'portfolio') return 'Capital reconstitué';
        if (source === 'manual') return 'Valeur personnalisée';
        return 'À renseigner'
    }
    if (source === 'performance') return 'Performance du dashboard';
    if (source === 'performance-capped') return 'Performance plafonnée à 1 000 %';
    if (source === 'manual') return 'Valeur personnalisée';
    return 'Hypothèse par défaut'
}

function updateProjectionSourceLabels() {
    const capitalInput = document.querySelector('#projectionInitial'), returnInput = document.querySelector('#returnBase'), monthlyInput = document.querySelector('#projectionMonthly');
    document.querySelector('#projectionCapitalSource').textContent = projectionSourceText('capital', capitalInput.dataset.projectionSource || 'fallback');
    document.querySelector('#projectionReturnSource').textContent = projectionSourceText('return', returnInput.dataset.projectionSource || 'fallback');
    document.querySelector('#projectionMonthlySource').textContent = projectionSourceText('monthly', monthlyInput.dataset.projectionSource || 'fallback')
}

function syncProjectionAutoValues() {
    const defaults = projectionPortfolioDefaults(), capitalInput = document.querySelector('#projectionInitial'), returnInput = document.querySelector('#returnBase'), monthlyInput = document.querySelector('#projectionMonthly');
    if (capitalInput.dataset.projectionSource !== 'manual') {
        capitalInput.value = defaults.initial.toFixed(2);
        capitalInput.dataset.projectionSource = defaults.capitalSource
    }
    if (returnInput.dataset.projectionSource !== 'manual') {
        returnInput.value = defaults.annualReturn.toFixed(2);
        returnInput.dataset.projectionSource = defaults.returnSource
    }
    if (monthlyInput.dataset.projectionSource !== 'manual') {
        monthlyInput.value = defaults.monthly === null ? '' : defaults.monthly.toFixed(2);
        monthlyInput.dataset.projectionSource = defaults.monthlySource;
        monthlyInput.dataset.projectionMonths = String(defaults.monthlyMonths)
    }
}

function applyProjectionDefaults(shouldRender = true) {
    const defaults = projectionPortfolioDefaults(), capitalInput = document.querySelector('#projectionInitial'), returnInput = document.querySelector('#returnBase'), monthlyInput = document.querySelector('#projectionMonthly');
    capitalInput.value = defaults.initial.toFixed(2);
    capitalInput.dataset.projectionSource = defaults.capitalSource;
    returnInput.value = defaults.annualReturn.toFixed(2);
    returnInput.dataset.projectionSource = defaults.returnSource;
    monthlyInput.value = defaults.monthly === null ? '' : defaults.monthly.toFixed(2);
    monthlyInput.dataset.projectionSource = defaults.monthlySource;
    monthlyInput.dataset.projectionMonths = String(defaults.monthlyMonths);
    document.querySelector('#projectionYears').value = '20';
    updateProjectionSourceLabels();
    if (shouldRender) projectionView(false)
}

function markProjectionInputManual(input) {
    if (input.id === 'projectionInitial' || input.id === 'returnBase' || input.id === 'projectionMonthly') input.dataset.projectionSource = 'manual';
    projectionView(false)
}

function projectionCompactMoney(value) {
    const absolute = Math.abs(value);
    if (absolute >= 1_000_000) return `${(value / 1_000_000).toLocaleString(uiLocale(), { maximumFractionDigits: 1 })} M€`;
    if (absolute >= 1_000) return `${Math.round(value / 1_000).toLocaleString(uiLocale())} k€`;
    return money.format(value)
}

let projectionChartState = null, projectionResizeTimer = null;

function projectionChart(series) {
    const svg = document.querySelector('#projectionChart');
    if (!svg) return;
    projectionChartState = { series };
    let W = Math.max(420, Math.round(svg.clientWidth || 820)),
        H = Math.max(220, Math.round(svg.clientHeight || 280)),
        p = { l: W < 520 ? 52 : 64, r: 18, t: 18, b: 34 },
        minimum = 0,
        maximum = Math.max(1, ...series.map(x => x.contributions), ...series.map(x => x.balance)),
        valueRange = Math.max(1, maximum - minimum),
        years = series.length - 1,
        X = year => p.l + year / Math.max(1, years) * (W - p.l - p.r),
        Y = value => p.t + (maximum - value) / valueRange * (H - p.t - p.b),
        out = axes(W, H, p, minimum, maximum, projectionCompactMoney),
        settings = [['contributions', '#6ea2ff'], ['balance', '#35d39e']];
    settings.forEach(([field, color]) => {
        const points = series.map(x => `${X(x.year)},${Y(x[field])}`).join(' ');
        out += `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
        series.forEach(x => {
            if (x.year === 0 || x.year === years || x.year % Math.max(1, Math.ceil(years / 8)) === 0) {
                out += `<circle cx="${X(x.year)}" cy="${Y(x[field])}" r="3" fill="${color}"/>`
            }
        })
    });
    let tick = Math.max(1, Math.ceil(years / 8));
    for (let year = 0; year <= years; year += tick) out += `<text x="${X(year)}" y="${H-13}" text-anchor="middle" fill="var(--muted)" font-size="10">${year} ans</text>`;
    if (years % tick) out += `<text x="${X(years)}" y="${H-13}" text-anchor="middle" fill="var(--muted)" font-size="10">${years} ans</text>`;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = out;
    enableChartHover(svg, series.map(point => ({
        x: X(point.year),
        y: Y(point.balance),
        color: '#35d39e',
        title: point.year ? `Année ${point.year}` : 'Aujourd’hui',
        rows: [
            { label: 'Capital placé', value: money.format(point.contributions), color: '#6ea2ff' },
            { label: 'Capital total composé', value: money.format(point.balance), color: '#35d39e' }
        ]
    })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function resizeProjectionChart() {
    clearTimeout(projectionResizeTimer);
    projectionResizeTimer = setTimeout(() => {
        if (document.querySelector('#projections')?.classList.contains('active') && projectionChartState) projectionChart(projectionChartState.series)
    }, 90)
}

document.addEventListener('portfolio:panelresize', event => {
    if (event.detail?.panel?.querySelector('#projectionChart')) resizeProjectionChart()
});

function rebalanceDisplayTicker(value) {
    const ticker = String(value || '—').trim().replace(/_EQ$/u, '');
    if (/^[A-Z0-9.]+_[A-Z]{2}$/u.test(ticker)) return ticker.replace(/_[A-Z]{2}$/u, '');
    return ticker.replace(/(?<=[A-Z0-9])[a-z]$/u, '')
}

function rebalanceInstrumentName(value, rawTicker, isin) {
    const name = String(value || '').trim(), technicalTicker = String(rawTicker || '').trim();
    if (name && name !== technicalTicker) return name;
    return rebalanceDisplayTicker(technicalTicker || isin || '—')
}

function rebalancePositions() {
    const currency = S.live?.account?.currency || S.baseCurrency || 'EUR';
    if (S.activeSource === 'api' && S.live?.connected && Array.isArray(S.live.positions)) {
        let excluded = 0;
        const metadata = typeof metadataByTicker === 'function' ? metadataByTicker() : new Map(),
            lines = S.live.positions.map(position => {
                const instrument = position.instrument || {}, rawTicker = String(instrument.ticker || ''), details = metadata.get(rawTicker) || instrument,
                    value = finiteApiNumber(position.walletImpact?.currentValue), price = finiteApiNumber(position.currentPrice);
                if (value === null || value < 0) {
                    excluded++;
                    return null
                }
                return {
                    key: String(instrument.isin || rawTicker || ''),
                    ticker: rebalanceDisplayTicker(rawTicker || instrument.isin),
                    isin: String(details.isin || instrument.isin || ''),
                    name: rebalanceInstrumentName(details.name || details.shortName || instrument.name, rawTicker, instrument.isin),
                    type: String(details.type || instrument.type || ''),
                    value,
                    price,
                    quantity: finiteApiNumber(position.quantity),
                    instrumentCurrency: details.currencyCode || instrument.currencyCode || currency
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
        const row = sourceRows.get(String(line.ticker)) || {}, rawTicker = String(line.ticker || row.Ticker || '');
        return {
            key: String(row.ISIN || rawTicker),
            ticker: rebalanceDisplayTicker(rawTicker || row.ISIN),
            isin: String(row.ISIN || ''),
            name: rebalanceInstrumentName(line.name || row.Name, rawTicker, row.ISIN),
            type: '',
            value: Number(line.cost),
            price: null,
            quantity: finiteApiNumber(line.qty),
            instrumentCurrency: S.baseCurrency
        }
    });
    return { source: 'csv', currency: S.baseCurrency || 'EUR', cash: 0, lines, excluded: 0 }
}

function calculateRebalancePlan(lines, targets, budget, mode, minimum) {
    return FinancialCalculations.rebalance(lines, targets, budget, mode, minimum)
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

function updateRebalanceInfo(selector, label, explanation) {
    const trigger = document.querySelector(selector);
    if (!trigger) return;
    trigger.setAttribute('aria-label', `Explication : ${label}`);
    trigger.dataset.info = explanation
}

function rebalanceBalanceReading(drift) {
    if (!Number.isFinite(drift)) return { score: null, label: 'Non calculable', level: 'neutral' };
    const deviation = Math.max(0, Math.min(100, drift * 100)), score = 100 - deviation;
    if (deviation <= 2) return { score, label: 'Très bien équilibré', level: 'excellent' };
    if (deviation <= 5) return { score, label: 'Bien équilibré', level: 'good' };
    if (deviation <= 10) return { score, label: 'Légèrement déséquilibré', level: 'watch' };
    if (deviation <= 20) return { score, label: 'Déséquilibré', level: 'poor' };
    return { score, label: 'Très déséquilibré', level: 'critical' }
}

function rebalanceView() {
    const body = document.querySelector('#rebalanceRows');
    if (!body) return;
    const portfolio = rebalancePositions(), total = portfolio.lines.reduce((sum, line) => sum + line.value, 0), useCash = document.querySelector('#rebalanceUseCash'),
        cashAmount = document.querySelector('#rebalanceCashAmount'),
        amount = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceContribution').value) || 0), minimum = Math.max(0, finiteApiNumber(document.querySelector('#rebalanceMinimum').value) || 0),
        mode = document.querySelector('#rebalanceMode').value;
    useCash.disabled = mode === 'sell' || portfolio.source !== 'api' || portfolio.cash <= 0;
    if (useCash.disabled) useCash.checked = false;
    cashAmount.textContent = portfolio.source === 'api' ? apiCurrency(portfolio.cash, portfolio.currency) : '—';
    const allTargetsMissing = portfolio.lines.length > 0 && portfolio.lines.every(line => !Number.isFinite(S.rebalanceTargets[line.key]));
    let assignedDefault = 0;
    portfolio.lines.forEach((line, index) => {
        if (!Number.isFinite(S.rebalanceTargets[line.key])) {
            const raw = total ? line.value / total * 100 : 0;
            S.rebalanceTargets[line.key] = allTargetsMissing && index === portfolio.lines.length - 1 ? Math.max(0, Math.round((100 - assignedDefault) * 100) / 100) : Math.round(raw * 100) / 100
        }
        assignedDefault += S.rebalanceTargets[line.key]
    });
    const calculationAmount = mode === 'sell' ? amount : amount + (useCash.checked ? portfolio.cash : 0),
        plan = calculateRebalancePlan(portfolio.lines, S.rebalanceTargets, calculationAmount, mode, minimum), currency = portfolio.currency,
        withdrawing = mode === 'sell';
    const source = document.querySelector('#rebalanceSource'), status = document.querySelector('#rebalanceStatus'), notice = document.querySelector('#rebalanceNotice'),
        targetTotal = document.querySelector('#rebalanceTargetTotal');
    const amountLabel = withdrawing ? 'Montant à retirer' : 'Nouvel apport',
        amountHelp = withdrawing
        ? 'Somme à libérer par des ventes, sans simuler d’achat.'
        : 'Somme ajoutée aux liquidités utilisables.',
        modeHelp = mode === 'buy'
        ? 'Aucune vente : le budget renforce uniquement les positions sous-pondérées.'
        : withdrawing
            ? 'Aucun achat : les ventes privilégient les positions surpondérées.'
            : 'Les achats et ventes rapprochent toutes les positions de leur cible.';
    document.querySelector('#rebalanceAmountLabel').textContent = amountLabel;
    document.querySelector('#rebalanceAmountHelp').textContent = amountHelp;
    document.querySelector('#rebalanceModeHelp').textContent = modeHelp;
    updateRebalanceInfo('#rebalanceAmountInfo', amountLabel, amountHelp);
    updateRebalanceInfo('#rebalanceModeInfo', 'Type d’ajustement', modeHelp);
    source.textContent = portfolio.source === 'api'
        ? `Valeurs de marché Trading 212 · ${portfolio.lines.length} placement(s) · ${apiCurrency(portfolio.cash, currency)} de liquidités disponibles`
        : `Coûts restants du CSV · ${portfolio.lines.length} placement(s) · valeurs de marché indisponibles`;
    const withdrawalNeedsAmount = withdrawing && amount <= 0,
        withdrawalShortfall = withdrawing && plan.valid && plan.unfundedWithdrawal >= .005;
    status.textContent = !portfolio.lines.length
        ? 'Aucune position ouverte'
        : !plan.valid
            ? 'Cibles à corriger'
            : withdrawalNeedsAmount
                ? 'Montant à renseigner'
                : withdrawalShortfall ? 'Retrait partiellement couvert' : 'Simulation prête';
    status.className = `quality-status ${!portfolio.lines.length || withdrawalNeedsAmount ? 'info' : plan.valid && !withdrawalShortfall ? 'ok' : 'warn'}`;
    notice.textContent = portfolio.excluded
        ? `${portfolio.excluded} position(s) sans valeur exploitable sont exclues. Aucun montant nul n’est substitué et aucun ordre n’est envoyé.`
        : portfolio.source === 'api'
            ? 'Simulation locale fondée sur les valeurs de marché Trading 212. Aucun ordre n’est envoyé. Les frais, taxes, variations de cours et arrondis d’exécution ne sont pas estimés.'
            : 'Simulation locale approximative fondée sur les coûts restants du CSV, sans valeur de marché. Aucun ordre n’est envoyé.';
    const projectedValue = Math.max(0, plan.currentTotal + plan.buys - plan.sells),
        boughtPositions = plan.rows.filter(line => line.trade >= .005).length,
        soldPositions = plan.rows.filter(line => line.trade <= -.005).length,
        actionMetric = document.querySelector('#rebalanceActionMetric'), balanceMetric = document.querySelector('#rebalanceBalanceMetric');
    document.querySelector('#rebalanceCurrentValue').textContent = portfolio.lines.length ? apiCurrency(plan.currentTotal, currency) : '—';
    document.querySelector('#rebalanceProjectedValue').textContent = plan.valid ? apiCurrency(projectedValue, currency) : '—';
    const projectedLabel = withdrawing ? 'Valeur après retrait' : 'Valeur après simulation',
        projectedHelp = withdrawing ? 'Positions après les ventes proposées' : 'Positions après les ajustements proposés';
    document.querySelector('#rebalanceProjectedLabel').textContent = projectedLabel;
    updateRebalanceInfo('#rebalanceProjectedInfo', projectedLabel, projectedHelp);
    if (mode === 'full') {
        const actionLabel = 'À acheter', actionHelp = 'Montant total des achats',
            balanceLabel = 'À vendre', balanceHelp = 'Montant total des ventes';
        document.querySelector('#rebalanceActionLabel').textContent = actionLabel;
        document.querySelector('#rebalanceActionValue').textContent = plan.valid ? apiCurrency(plan.buys, currency) : '—';
        document.querySelector('#rebalanceBalanceLabel').textContent = balanceLabel;
        document.querySelector('#rebalanceBalanceValue').textContent = plan.valid ? apiCurrency(plan.sells, currency) : '—';
        updateRebalanceInfo('#rebalanceActionInfo', actionLabel, actionHelp);
        updateRebalanceInfo('#rebalanceBalanceInfo', balanceLabel, balanceHelp);
        actionMetric.className = 'buy';
        balanceMetric.className = 'sell'
    } else if (withdrawing) {
        const actionLabel = 'Positions vendues', actionHelp = 'Placements contribuant au retrait',
            balanceLabel = 'Retrait non couvert', balanceHelp = plan.valid && plan.unfundedWithdrawal < .005 ? 'Retrait entièrement financé' : 'À financer autrement';
        document.querySelector('#rebalanceActionLabel').textContent = actionLabel;
        document.querySelector('#rebalanceActionValue').textContent = plan.valid ? soldPositions.toLocaleString(uiLocale()) : '—';
        document.querySelector('#rebalanceBalanceLabel').textContent = balanceLabel;
        document.querySelector('#rebalanceBalanceValue').textContent = plan.valid ? apiCurrency(plan.unfundedWithdrawal, currency) : '—';
        updateRebalanceInfo('#rebalanceActionInfo', actionLabel, actionHelp);
        updateRebalanceInfo('#rebalanceBalanceInfo', balanceLabel, balanceHelp);
        actionMetric.className = 'sell';
        balanceMetric.className = 'sell'
    } else {
        const actionLabel = 'Positions renforcées', actionHelp = 'Placements recevant un achat',
            balanceLabel = 'Reste non alloué', balanceHelp = 'Liquidités non affectées';
        document.querySelector('#rebalanceActionLabel').textContent = actionLabel;
        document.querySelector('#rebalanceActionValue').textContent = plan.valid ? boughtPositions.toLocaleString(uiLocale()) : '—';
        document.querySelector('#rebalanceBalanceLabel').textContent = balanceLabel;
        document.querySelector('#rebalanceBalanceValue').textContent = plan.valid ? apiCurrency(Math.max(0, plan.residualCash), currency) : '—';
        updateRebalanceInfo('#rebalanceActionInfo', actionLabel, actionHelp);
        updateRebalanceInfo('#rebalanceBalanceInfo', balanceLabel, balanceHelp);
        actionMetric.className = 'buy';
        balanceMetric.className = ''
    }
    const balanceBefore = rebalanceBalanceReading(plan.driftBefore), balanceAfter = rebalanceBalanceReading(plan.driftAfter);
    document.querySelector('#rebalanceDriftBefore').textContent = plan.driftBefore === null ? '—' : P.format(plan.driftBefore);
    document.querySelector('#rebalanceDriftAfter').textContent = plan.driftAfter === null ? '—' : P.format(plan.driftAfter);
    [['Before', balanceBefore], ['After', balanceAfter]].forEach(([suffix, reading]) => {
        const card = document.querySelector(`#rebalanceBalance${suffix}`), score = document.querySelector(`#rebalanceScore${suffix}`),
            statusLabel = document.querySelector(`#rebalanceBalanceStatus${suffix}`);
        card.dataset.level = reading.level;
        score.textContent = reading.score === null ? '—' : reading.score.toLocaleString(uiLocale(), { maximumFractionDigits: 2 });
        statusLabel.textContent = reading.label
    });
    const totalLabel = plan.targetTotal.toLocaleString(uiLocale(), { maximumFractionDigits: 2 });
    targetTotal.textContent = `Total : ${totalLabel} %`;
    targetTotal.className = `rebalance-target-total ${plan.valid ? 'valid' : 'invalid'}`;
    const targetDelta = 100 - plan.targetTotal;
    document.querySelector('#rebalancePlanDetail').textContent = !portfolio.lines.length
        ? 'Ajoutez une source de données pour commencer.'
        : !plan.valid
            ? `${targetDelta > 0 ? 'Ajoutez' : 'Retirez'} ${Math.abs(targetDelta).toLocaleString(uiLocale(), { maximumFractionDigits: 2 })} point(s) pour atteindre 100 %.`
            : withdrawing && amount <= 0
                ? 'Indiquez le montant à retirer du portefeuille.'
                : withdrawing && plan.unfundedWithdrawal >= .005
                    ? `${apiCurrency(plan.sells, currency)} libérés · ${apiCurrency(plan.unfundedWithdrawal, currency)} restent à financer`
                    : withdrawing
                        ? `Ventes uniquement · retrait de ${apiCurrency(plan.sells, currency)} couvert`
            : mode === 'buy' && calculationAmount <= 0 && plan.driftBefore > .00005
                ? 'Ajoutez un apport ou activez les liquidités pour réduire l’écart.'
                : `${mode === 'buy' ? 'Aucune vente simulée' : 'Achats et ventes simulés'} · ${apiCurrency(Math.max(0, plan.residualCash), currency)} non alloué`;
    [['#rebalanceDriftBeforeBar', balanceBefore], ['#rebalanceDriftAfterBar', balanceAfter]].forEach(([selector, reading]) => {
        const bar = document.querySelector(selector), track = bar.parentElement, score = reading.score ?? 0;
        bar.style.width = `${score}%`;
        if (reading.score === null) track.removeAttribute('aria-valuenow');
        else track.setAttribute('aria-valuenow', reading.score.toFixed(2));
        track.setAttribute('aria-valuetext', reading.score === null ? reading.label : `${reading.label}, ${reading.score.toFixed(2)} / 100`)
    });
    body.innerHTML = [...plan.rows].sort((left, right) => right.value - left.value).map(line => {
        const action = !plan.valid ? 'pending' : Math.abs(line.trade) < .005 ? 'hold' : line.trade > 0 ? 'buy' : 'sell',
            label = action === 'buy' ? 'Acheter' : action === 'sell' ? 'Vendre' : action === 'pending' ? 'En attente' : 'Aucun',
            impliedUnitValue = portfolio.source === 'api' && line.quantity && line.quantity > 0 && line.value > 0 ? line.value / line.quantity : null,
            units = plan.valid && impliedUnitValue && Math.abs(line.trade) >= .005 ? line.trade / impliedUnitValue : null,
            instrumentMeta = [line.ticker, line.type].filter(Boolean).join(' · ') || line.isin || '—',
            amount = plan.valid && Math.abs(line.trade) >= .005 ? apiCurrency(Math.abs(line.trade), currency) : '—',
            unitsText = units === null ? '' : `${Math.abs(units).toLocaleString(uiLocale(), { maximumFractionDigits: 6 })} part(s) indicative(s)`;
        return `<tr>
            <td class="rebalance-instrument"><b>${e(line.name)}</b><small>${e(instrumentMeta)}</small></td>
            <td class="rebalance-now" data-table-value="${e(apiCurrency(line.value,currency))}"><strong>${apiCurrency(line.value,currency)}</strong><small>${line.currentWeight === null ? '—' : P.format(line.currentWeight)}</small></td>
            <td data-table-value="${Number(line.target).toFixed(2)}"><span class="rebalance-target-field"><input aria-label="Pondération cible pour ${e(line.name)}" aria-invalid="${plan.valid ? 'false' : 'true'}" class="rebalance-target" data-rebalance-key="${e(line.key)}" type="number" min="0" max="100" step="0.1" value="${Number(line.target).toFixed(2)}"><i>%</i></span></td>
            <td class="rebalance-adjustment"><span class="rebalance-action ${action}">${label}</span><strong>${amount}</strong>${unitsText ? `<small>${unitsText}</small>` : ''}</td>
            <td class="rebalance-after" data-table-value="${!plan.valid || line.projectedWeight === null ? '' : e(P.format(line.projectedWeight))}"><strong>${!plan.valid || line.projectedWeight === null ? '—' : P.format(line.projectedWeight)}</strong><small>Poids estimé</small></td>
        </tr>`
    }).join('') || '<tr><td colspan="5" class="empty">Aucune position ouverte disponible.</td></tr>';
    maskPrivateValues()
}

function projectionView(syncDefaults = true) {
    if (!document.querySelector('#projectionInitial')) return;
    if (syncDefaults) syncProjectionAutoValues();
    const q = projectionInputs(),
        series = simulateProjection(q.initial, q.monthly, q.years, q.annualReturn),
        last = series.at(-1);
    val('#projectionFinal', last.balance);
    val('#projectionContrib', last.contributions);
    val('#projectionGains', last.gains);
    document.querySelector('#projectionDuration').textContent = `Après ${q.years} ans`;
    updateProjectionSourceLabels();
    projectionChart(series)
}
