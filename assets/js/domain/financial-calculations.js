'use strict';

window.FinancialCalculations = Object.freeze((() => {
    function xirr(cashflows) {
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

    function projection(initial, monthly, years, annualReturn) {
        const duration = Math.max(1, Math.min(100, Math.round(Number.isFinite(years) ? years : 1))),
            safeReturn = Number.isFinite(annualReturn) ? Math.max(-99, Math.min(1000, annualReturn)) : 0,
            safeMonthly = Number.isFinite(monthly) ? Math.max(0, monthly) : 0,
            monthlyRate = Math.pow(1 + safeReturn / 100, 1 / 12) - 1;
        let balance = Number.isFinite(initial) ? Math.max(0, initial) : 0,
            contributions = balance,
            rows = [{ year: 0, balance, contributions, gains: 0 }];
        for (let month = 1; month <= duration * 12; month++) {
            balance = balance * (1 + monthlyRate) + safeMonthly;
            contributions += safeMonthly;
            if (month % 12 === 0) {
                const year = month / 12,
                    gains = balance - contributions;
                rows.push({ year, balance, contributions, gains })
            }
        }
        return rows
    }

    function rebalance(lines, targets, budget, mode, minimum) {
        const currentTotal = lines.reduce((sum, line) => sum + line.value, 0),
            targetTotal = lines.reduce((sum, line) => sum + targets[line.key], 0),
            valid = lines.length > 0 && currentTotal > 0 && lines.every(line => Number.isFinite(targets[line.key]) && targets[line.key] >= 0) && Math.abs(targetTotal - 100) <= .01,
            requestedAmount = Number.isFinite(budget) ? Math.max(0, budget) : 0,
            withdrawal = mode === 'sell' ? Math.min(requestedAmount, currentTotal) : 0,
            finalBase = Math.max(0, currentTotal + (mode === 'sell' ? -withdrawal : requestedAmount)),
            safeMinimum = Number.isFinite(minimum) ? Math.max(0, minimum) : 0;
        const trades = new Map(lines.map(line => [line.key, 0]));
        if (valid && mode === 'full') {
            lines.forEach(line => trades.set(line.key, targets[line.key] / 100 * finalBase - line.value))
        } else if (valid && mode === 'buy' && requestedAmount > 0) {
            const deficits = lines.map(line => ({ key: line.key, value: Math.max(0, targets[line.key] / 100 * finalBase - line.value) })),
                totalDeficit = deficits.reduce((sum, item) => sum + item.value, 0),
                scale = totalDeficit ? Math.min(1, requestedAmount / totalDeficit) : 0;
            deficits.forEach(item => trades.set(item.key, item.value * scale))
        } else if (valid && mode === 'sell' && withdrawal > 0) {
            const surpluses = lines.map(line => ({ key: line.key, value: Math.max(0, line.value - targets[line.key] / 100 * finalBase) })),
                totalSurplus = surpluses.reduce((sum, item) => sum + item.value, 0),
                scale = totalSurplus ? Math.min(1, withdrawal / totalSurplus) : 0;
            surpluses.forEach(item => trades.set(item.key, -item.value * scale))
        }
        trades.forEach((value, key) => {
            if (Math.abs(value) < safeMinimum) trades.set(key, 0)
        });
        if (valid && mode === 'full') {
            const buys = [...trades.values()].reduce((sum, value) => sum + Math.max(0, value), 0),
                sells = [...trades.values()].reduce((sum, value) => sum + Math.max(0, -value), 0),
                funds = requestedAmount + sells;
            if (buys > funds && buys > 0) trades.forEach((value, key) => trades.set(key, value > 0 ? value * funds / buys : value))
        }
        const rows = lines.map(line => ({ ...line, target: targets[line.key], trade: trades.get(line.key) || 0 })),
            investedAfter = rows.reduce((sum, line) => sum + line.value + line.trade, 0);
        rows.forEach(line => {
            line.currentWeight = currentTotal ? line.value / currentTotal : null;
            line.projectedValue = line.value + line.trade;
            line.projectedWeight = investedAfter ? line.projectedValue / investedAfter : null;
            line.drift = line.currentWeight === null ? null : line.target / 100 - line.currentWeight
        });
        const buys = rows.reduce((sum, line) => sum + Math.max(0, line.trade), 0),
            sells = rows.reduce((sum, line) => sum + Math.max(0, -line.trade), 0),
            driftBefore = valid ? rows.reduce((sum, line) => sum + Math.abs(line.currentWeight - line.target / 100), 0) / 2 : null,
            driftAfter = valid && investedAfter > 0 ? rows.reduce((sum, line) => sum + Math.abs(line.projectedWeight - line.target / 100), 0) / 2 : null,
            residualCash = mode === 'sell' ? 0 : requestedAmount + sells - buys,
            unfundedWithdrawal = mode === 'sell' ? Math.max(0, requestedAmount - sells) : 0;
        return { valid, targetTotal, currentTotal, finalBase, buys, sells, residualCash, requestedWithdrawal: mode === 'sell' ? requestedAmount : 0, withdrawal, unfundedWithdrawal, driftBefore, driftAfter, rows }
    }

    function riskMetrics(data) {
        const points = data?.points || [], monthlyPoints = points.slice(1),
            calculable = monthlyPoints.filter(point => Number.isFinite(point.monthlyReturn)),
            returns = calculable.map(point => point.monthlyReturn), orderedReturns = [...returns].sort((left, right) => left - right),
            mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : null,
            monthlyDeviation = returns.length > 1 ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1)) : null,
            volatility = Number.isFinite(monthlyDeviation) ? monthlyDeviation * Math.sqrt(12) : null,
            sharpe = Number.isFinite(mean) && monthlyDeviation > 0 ? mean / monthlyDeviation * Math.sqrt(12) : null,
            medianReturn = orderedReturns.length ? orderedReturns.length % 2 ? orderedReturns[Math.floor(orderedReturns.length / 2)] : (orderedReturns[orderedReturns.length / 2 - 1] + orderedReturns[orderedReturns.length / 2]) / 2 : null,
            profitable = returns.filter(value => value > 0).length,
            best = calculable.length ? [...calculable].sort((left, right) => right.monthlyReturn - left.monthlyReturn)[0] : null,
            worst = calculable.length ? [...calculable].sort((left, right) => left.monthlyReturn - right.monthlyReturn)[0] : null,
            elapsedDays = points.length > 1 ? (points.at(-1).timestamp - points[0].timestamp) / 86_400_000 : 0,
            cumulativeFactor = Number.isFinite(data?.cumulativeReturn) ? 1 + data.cumulativeReturn : null,
            annualizedReturn = elapsedDays >= 28 && cumulativeFactor > 0 ? cumulativeFactor ** (365.2425 / elapsedDays) - 1 : null;
        let positiveStreak = 0, negativeStreak = 0, currentPositive = 0, currentNegative = 0;
        monthlyPoints.forEach(point => {
            if (!Number.isFinite(point.monthlyReturn)) {
                currentPositive = 0;
                currentNegative = 0
            } else if (point.monthlyReturn > 0) {
                currentPositive++;
                currentNegative = 0;
                positiveStreak = Math.max(positiveStreak, currentPositive)
            } else if (point.monthlyReturn < 0) {
                currentNegative++;
                currentPositive = 0;
                negativeStreak = Math.max(negativeStreak, currentNegative)
            } else {
                currentPositive = 0;
                currentNegative = 0
            }
        });
        const valued = points.filter(point => Number.isFinite(point.baseValue));
        let runningPeak = valued[0] || null, maximumDrawdown = 0, maximumPeak = runningPeak, maximumTrough = runningPeak;
        valued.forEach(point => {
            if (!runningPeak || point.baseValue >= runningPeak.baseValue) runningPeak = point;
            const drawdown = runningPeak?.baseValue > 0 ? point.baseValue / runningPeak.baseValue - 1 : null;
            if (Number.isFinite(drawdown) && drawdown < maximumDrawdown) {
                maximumDrawdown = drawdown;
                maximumPeak = runningPeak;
                maximumTrough = point
            }
        });
        const recovery = maximumDrawdown < 0 ? valued.find(point => point.timestamp > maximumTrough.timestamp && point.baseValue >= maximumPeak.baseValue) || null : null,
            recoveryRequired = valued.length && maximumDrawdown > -1 ? -maximumDrawdown / (1 + maximumDrawdown) : null,
            currentPeak = valued.reduce((peak, point) => !peak || point.baseValue >= peak.baseValue ? point : peak, null),
            currentValue = valued.at(-1),
            currentDrawdown = currentPeak?.baseValue > 0 && currentValue ? currentValue.baseValue / currentPeak.baseValue - 1 : null;
        return {
            annualizedReturn, volatility, sharpe, medianReturn, profitable,
            calculableCount: calculable.length, totalCount: monthlyPoints.length,
            profitableRate: calculable.length ? profitable / calculable.length : null,
            best, worst, positiveStreak, negativeStreak,
            maximumDrawdown: valued.length ? maximumDrawdown : null,
            maximumPeak, maximumTrough, recovery, recoveryRequired, currentDrawdown, currentPeak
        }
    }

    function capitalContext(data, risk) {
        const capitals = (data?.points || []).slice(1)
                .map(point => point.capital)
                .filter(value => Number.isFinite(value) && value >= 0),
            averageCapital = capitals.length
                ? capitals.reduce((sum, value) => sum + value, 0) / capitals.length
                : null,
            gain = Number.isFinite(data?.gain) ? data.gain : null,
            gainOnAverageCapital = Number.isFinite(gain) && averageCapital > 0 ? gain / averageCapital : null,
            peakCapital = Number.isFinite(risk?.maximumPeak?.capital) ? risk.maximumPeak.capital : null,
            maximumCapitalLoss = Number.isFinite(risk?.maximumDrawdown) && peakCapital > 0
                ? peakCapital * risk.maximumDrawdown
                : null;
        return { averageCapital, gain, gainOnAverageCapital, peakCapital, maximumCapitalLoss }
    }

    function realizedTradingMetrics(trades) {
        const valid = (trades || []).filter(trade => Number.isFinite(trade?.result) && Number.isFinite(trade?.cost) && trade.cost >= 0),
            wins = valid.filter(trade => trade.result > 0),
            losses = valid.filter(trade => trade.result < 0),
            breakEven = valid.length - wins.length - losses.length,
            netResult = valid.reduce((sum, trade) => sum + trade.result, 0),
            soldCost = valid.reduce((sum, trade) => sum + trade.cost, 0),
            grossGains = wins.reduce((sum, trade) => sum + trade.result, 0),
            grossLosses = Math.abs(losses.reduce((sum, trade) => sum + trade.result, 0)),
            averageWin = wins.length ? grossGains / wins.length : null,
            averageLoss = losses.length ? -grossLosses / losses.length : null,
            expectancy = valid.length ? netResult / valid.length : null,
            winRate = valid.length ? wins.length / valid.length : null,
            weightedReturn = soldCost > 0 ? netResult / soldCost : null,
            profitFactor = grossLosses > 0 ? grossGains / grossLosses : null,
            payoff = averageWin !== null && averageLoss !== null && averageLoss !== 0 ? averageWin / Math.abs(averageLoss) : null;
        return {
            count: valid.length, wins: wins.length, losses: losses.length, breakEven,
            netResult, soldCost, grossGains, grossLosses, averageWin, averageLoss,
            expectancy, winRate, weightedReturn, profitFactor, payoff
        }
    }

    return { xirr, projection, rebalance, riskMetrics, capitalContext, realizedTradingMetrics }
})());
