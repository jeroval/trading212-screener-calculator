'use strict';

function visible() {
    let a = S.a?.months || [];
    if (S.customRange) return a.filter(item => item.month >= S.customRange.start && item.month <= S.customRange.end);
    let
        k = S.range === 'max' ? a.length : S.range === 'ytd' ? ytdMonthCount() : +S.range;
    k = Math.min(k, +document.querySelector('#zoom').value);
    return a.slice(-k)
}

function intervalKey(month) {
    if (S.interval === 'year') return month.slice(0, 4);
    if (S.interval === 'quarter') return `${month.slice(0,4)}-Q${Math.floor((+month.slice(5,7)-1)/3)+1}`;
    return month
}

function intervalLabel(item) {
    if (item.label) return item.label;
    return mn(item.month)
}

function aggregateTimeSeries(items, sumKeys) {
    if (S.interval === 'month') return items.map(item => ({ ...item, label: mn(item.month), rangeStart: item.month, rangeEnd: item.month }));
    const groups = [];
    items.forEach(item => {
        const key = intervalKey(item.month);
        let group = groups.at(-1);
        if (!group || group.key !== key) {
            group = { ...item, key, rangeStart: item.month, rangeEnd: item.month };
            sumKeys.forEach(field => group[field] = 0);
            groups.push(group)
        }
        sumKeys.forEach(field => group[field] += item[field] || 0);
        group.rangeEnd = item.month;
        ['endBook', 'contrib', 'pnlCum', 'pnlDocumentedCum', 'capital', 'capitalDocumented', 'cumulativeReliable'].forEach(field => {
            if (field in item) group[field] = item[field]
        })
    });
    groups.forEach(group => {
        group.month = group.rangeStart;
        group.label = S.interval === 'year' ? group.key : `T${group.key.at(-1)} ${group.key.slice(0,4)}`;
        if ('returnPct' in group) {
            const base = Math.max(0, ((group.startBook || 0) + (group.endBook || 0)) / 2);
            group.returnPct = group.unknownAmounts ? null : base ? group.pnl / base : 0
        }
    });
    return groups
}

function chartMonths() {
    return aggregateTimeSeries(visible(), ['realized', 'income', 'pnl', 'expenses', 'flow', 'unknownAmounts'])
}

function visibleHistoryRows(rows = S.data) {
    const months = visible();
    if (!months.length) return [];
    const start = months[0].month, end = months.at(-1).month;
    return rows.filter(row => {
        const month = String(row['Time (UTC)'] || '').slice(0, 7);
        return month >= start && month <= end
    })
}

function periodChartMonths() {
    const points = chartMonths(), firstMonth = visible()[0]?.month;
    if (!points.length || !firstMonth) return points;
    const previous = S.a?.months?.filter(month => month.month < firstMonth).at(-1),
        contributionBefore = previous?.contrib || 0,
        documentedResultBefore = previous?.pnlDocumentedCum || 0;
    return points.map(point => ({
        ...point,
        contrib: point.contrib - contributionBefore,
        pnlDocumentedCum: point.pnlDocumentedCum - documentedResultBefore,
        pnlCum: Number.isFinite(point.pnlCum) ? point.pnlCum - documentedResultBefore : null
    }))
}

function applyChartRange(start, end) {
    const current = S.a?.months?.length ? visible() : rawSnapshotPoints();
    if (!start || !end || !current.length || start === current[0].month && end === current.at(-1).month) return;
    S.rangeHistory.push({ range: S.range, customRange: S.customRange ? { ...S.customRange } : null, zoom: +document.querySelector('#zoom').value });
    S.customRange = { start, end };
    S.range = 'custom';
    document.querySelectorAll('#periods button').forEach(button => button.classList.remove('active'));
    document.querySelector('#zoom').value = current.length;
    if (S.a) render();
    else refreshCapitalView()
}

function syncRangeControls() {
    const label = document.querySelector('#rangeLabel'),
        back = document.querySelector('#rangeBack');
    if (label) label.textContent = visiblePeriodLabel();
    if (back) back.hidden = !S.rangeHistory.length
}

function visiblePeriodLabel() {
    const months = S.a?.months?.length ? visible() : rawSnapshotPoints();
    return months.length ? `${mn(months[0].month)} → ${mn(months.at(-1).month)}` : 'Aucune période'
}

function ytdMonthCount() {
    if (!S.a?.months.length) {
        const points = rawSnapshotPoints();
        if (!points.length) return 0;
        const latestYear = points.at(-1).date.slice(0, 4);
        return new Set(points.filter(point => point.date.startsWith(latestYear)).map(point => point.month)).size
    }
    const latestYear = S.a.months.at(-1).month.slice(0, 4);
    return S.a.months.filter(month => month.month.startsWith(latestYear)).length
}

function val(id, x, p = false) {
    let z = document.querySelector(id);
    if (x === null || !Number.isFinite(x)) {
        z.textContent = '—';
        z.classList.remove('positive', 'negative');
        return
    }
    z.textContent = p ? P.format(x) : money.format(x);
    z.classList.toggle('positive', x > 0);
    z.classList.toggle('negative', x < 0)
}

function moneyOrDash(value) {
    return Number.isFinite(value) ? money.format(value) : '—'
}

function percentOrDash(value) {
    return Number.isFinite(value) ? P.format(value) : '—'
}

function axes(W, H, p, min, max, fmt) {
    let s = '';
    for (let i = 0; i < 5; i++) {
        let y = p.t + (H - p.t - p.b) * i / 4,
            v = max - (max - min) * i / 4;
        s += `<line x1="${p.l}" y1="${y}" x2="${W-p.r}" y2="${y}" stroke="#273650"/><text x="${p.l-7}" y="${y+4}" text-anchor="end" fill="#7e8caa" font-size="10">${fmt(v)}</text>`
    }
    return s
}

function disableChartHover(svg) {
    if (svg?._chartHoverCleanup) svg._chartHoverCleanup();
    const tooltip = document.querySelector('#chartTooltip');
    if (tooltip) tooltip.classList.remove('visible')
}

function enableChartHover(svg, points, bounds) {
    if (!svg || !points.length) return;
    if (svg._chartHoverCleanup) svg._chartHoverCleanup();
    let tooltip = document.querySelector('#chartTooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'chartTooltip';
        tooltip.className = 'chart-tooltip';
        tooltip.setAttribute('role', 'status');
        document.body.appendChild(tooltip);
        document.addEventListener('pointerdown', event => {
            if (event.target.closest('svg')) return;
            tooltip.classList.remove('visible');
            document.querySelectorAll('.chart-crosshair').forEach(crosshair => crosshair.style.display = 'none')
        })
    }
    const ns = 'http://www.w3.org/2000/svg',
        overlay = document.createElementNS(ns, 'g'),
        vertical = document.createElementNS(ns, 'line'),
        horizontal = document.createElementNS(ns, 'line'),
        marker = document.createElementNS(ns, 'circle'),
        selection = document.createElementNS(ns, 'rect');
    overlay.classList.add('chart-crosshair');
    overlay.style.display = 'none';
    vertical.setAttribute('y1', bounds.top);
    vertical.setAttribute('y2', bounds.bottom);
    horizontal.setAttribute('x1', bounds.left);
    horizontal.setAttribute('x2', bounds.right);
    marker.setAttribute('r', '5');
    overlay.append(vertical, horizontal, marker);
    selection.classList.add('chart-selection');
    selection.setAttribute('y', bounds.top);
    selection.setAttribute('height', bounds.bottom - bounds.top);
    selection.style.display = 'none';
    svg.appendChild(selection);
    svg.appendChild(overlay);
    let drag = null;
    const svgPosition = event => {
        const matrix = svg.getScreenCTM();
        if (matrix) {
            const pointer = svg.createSVGPoint();
            pointer.x = event.clientX;
            pointer.y = event.clientY;
            return pointer.matrixTransform(matrix.inverse()).x
        }
        const rect = svg.getBoundingClientRect(),
            box = svg.viewBox.baseVal;
        return box.x + (event.clientX - rect.left) * box.width / rect.width
    }, show = event => {
        const svgX = svgPosition(event),
            point = points.reduce((best, item) => Math.abs(item.x - svgX) < Math.abs(best.x - svgX) ? item : best);
        vertical.setAttribute('x1', point.x);
        vertical.setAttribute('x2', point.x);
        horizontal.setAttribute('y1', point.y);
        horizontal.setAttribute('y2', point.y);
        marker.setAttribute('cx', point.x);
        marker.setAttribute('cy', point.y);
        marker.setAttribute('stroke', point.color || '#6ea2ff');
        overlay.style.display = '';
        tooltip.innerHTML = `<b>${e(point.title)}</b>${point.rows.map(row => {
            const value = String(row.value ?? ''), longValue = value.length > 26;
            return `<span${longValue ? ' class="long-value"' : ''}><i style="background:${row.color || point.color || '#6ea2ff'}"></i><em>${e(row.label)}</em><strong>${e(value)}</strong></span>`
        }).join('')}`;
        tooltip.classList.add('visible');
        if (S.privacy) maskPrivateValues();
        const tip = tooltip.getBoundingClientRect(),
            left = Math.min(innerWidth - tip.width - 10, Math.max(10, event.clientX + 16)),
            top = Math.min(innerHeight - tip.height - 10, Math.max(10, event.clientY - tip.height / 2));
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`
        if (drag && drag.pointerId === event.pointerId) {
            const current = Math.max(bounds.left, Math.min(bounds.right, svgX)),
                start = Math.max(bounds.left, Math.min(bounds.right, drag.svgX));
            if (Math.abs(event.clientX - drag.clientX) > 6) {
                selection.style.display = '';
                selection.setAttribute('x', Math.min(start, current));
                selection.setAttribute('width', Math.abs(current - start))
            }
        }
    }, startSelection = event => {
        show(event);
        if (!points.some(point => point.rangeStart)) return;
        drag = { pointerId: event.pointerId, clientX: event.clientX, svgX: svgPosition(event) };
        if (svg.setPointerCapture) {
            try { svg.setPointerCapture(event.pointerId) } catch (_) { /* Événement tactile simulé sans pointeur natif actif. */ }
        }
    }, finishSelection = event => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        const startX = drag.svgX,
            endX = svgPosition(event),
            moved = Math.abs(event.clientX - drag.clientX),
            nearest = value => points.reduce((best, item) => Math.abs(item.x - value) < Math.abs(best.x - value) ? item : best),
            left = nearest(Math.min(startX, endX)),
            right = nearest(Math.max(startX, endX));
        drag = null;
        selection.style.display = 'none';
        if (moved > 12 && left.rangeStart && right.rangeEnd) applyChartRange(left.rangeStart, right.rangeEnd)
    }, hide = event => {
        if (event.pointerType === 'touch' || drag) return;
        overlay.style.display = 'none';
        tooltip.classList.remove('visible')
    };
    svg.addEventListener('pointermove', show);
    svg.addEventListener('pointerdown', startSelection);
    svg.addEventListener('pointerup', finishSelection);
    svg.addEventListener('pointercancel', finishSelection);
    svg.addEventListener('pointerleave', hide);
    svg._chartHoverCleanup = () => {
        svg.removeEventListener('pointermove', show);
        svg.removeEventListener('pointerdown', startSelection);
        svg.removeEventListener('pointerup', finishSelection);
        svg.removeEventListener('pointercancel', finishSelection);
        svg.removeEventListener('pointerleave', hide)
    }
}

function bars(id, metric) {
    let svg = document.querySelector(id),
        a = chartMonths(),
        W = 760,
        H = id === '#performanceChart' ? 400 : 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        get = x => x.unknownAmounts ? null : metric === 'pct' ? x.returnPct : metric === 'income' ? x.income : metric === 'realized' ? x.realized : x.pnl,
        v = a.map(get).filter(Number.isFinite),
        max = Math.max(0, ...v),
        min = Math.min(0, ...v),
        span = max - min || 1,
        ph = H - p.t - p.b,
        zero = p.t + max / span * ph,
        fmt = metric === 'pct' ? x => (x * 100).toFixed(1) + '%' : x => Math.round(x) + '€',
        bw = (W - p.l - p.r) / a.length,
        hover = [],
        patternId = id.slice(1) + '-unknown',
        s = `<defs><pattern id="${patternId}" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#7183a5" stroke-width="2"/></pattern></defs>` + axes(W, H, p, min, max, fmt) + `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    a.forEach((x, i) => {
        let z = get(x),
            X = p.l + i * bw + bw * .16,
            known = Number.isFinite(z),
            h = known ? Math.abs(z) / span * ph : ph,
            Y = known ? z >= 0 ? zero - h : zero : p.t,
            label = known ? metric === 'pct' ? P.format(z) : money.format(z) : 'Donnée non convertible';
        if (!known) {
            s += `<rect x="${X}" y="${p.t}" width="${Math.max(3,bw*.68)}" height="${ph}" rx="3" fill="url(#${patternId})" opacity=".28"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
            hover.push({ x: X + bw * .34, y: p.t + ph / 2, color: '#8e9dbb', title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [{ label: 'Performance', value: '— donnée non convertible', color: '#8e9dbb' }] });
            return
        }
        const color = z >= 0 ? '#35d39e' : '#ff697e',
            metricLabel = metric === 'pct' ? 'Performance' : metric === 'income' ? 'Revenus' : metric === 'realized' ? 'Plus-values' : 'Résultat';
        s += `<rect x="${X}" y="${Y}" width="${Math.max(3,bw*.68)}" height="${Math.max(1,h)}" rx="3" fill="${color}"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
        hover.push({ x: X + bw * .34, y: p.t + (max - z) / span * ph, color, title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [
            { label: metricLabel, value: label, color },
            { label: 'Résultat', value: money.format(x.pnl) },
            { label: 'Revenus', value: money.format(x.income) },
            { label: 'Plus-values', value: money.format(x.realized) }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function interpolationInstrumentKey(item) {
    return String(item?.ISIN || item?.isin || item?.instrument?.isin || item?.Ticker || item?.ticker || item?.instrument?.ticker || '').trim().toUpperCase()
}

function interpolationCashImpact(row) {
    const action = row.Action || '', total = baseAmount(row, 'Total');
    if (action === 'Deposit' || action === 'Withdrawal' || action === 'Card debit') return signedExternalFlow(row);
    if (action === 'Market buy') return total === null ? null : -total;
    if (action === 'Market sell' || /Dividend|Interest|cashback/i.test(action) || action === 'New card cost' || action === 'Currency conversion') return total;
    return 0
}

function interpolatedUnitPrice(anchors, regime, timestamp) {
    const candidates = (anchors || []).filter(anchor => anchor.regime === regime);
    if (!candidates.length) return { value: null, method: 'unavailable' };
    let previous = null, next = null;
    candidates.forEach(anchor => {
        if (anchor.timestamp <= timestamp && (!previous || anchor.timestamp > previous.timestamp)) previous = anchor;
        if (anchor.timestamp >= timestamp && (!next || anchor.timestamp < next.timestamp)) next = anchor
    });
    if (previous && next && previous.timestamp !== next.timestamp) {
        const ratio = (timestamp - previous.timestamp) / (next.timestamp - previous.timestamp),
            value = previous.value > 0 && next.value > 0
                ? Math.exp(Math.log(previous.value) + ratio * (Math.log(next.value) - Math.log(previous.value)))
                : previous.value + ratio * (next.value - previous.value);
        return { value, method: 'interpolated' }
    }
    if (previous) return { value: previous.value, method: previous.timestamp === timestamp ? 'observed' : 'carried' };
    if (next) return { value: next.value, method: 'backfilled' };
    return { value: null, method: 'unavailable' }
}

function interpolatedCapitalPoints() {
    if (!S.data.length || !S.a?.months?.length) return [];
    const ordered = [...S.data].filter(row => row['Time (UTC)']).sort((left, right) => new Date(left['Time (UTC)']) - new Date(right['Time (UTC)'])),
        splitDays = new Map(), anchors = new Map(), quantities = new Map(), snapshots = Array.isArray(S.live?.snapshots) ? [...S.live.snapshots] : [],
        liveAccount = S.live?.account || {}, liveInvestments = liveAccount.investments || {}, liveCash = liveAccount.cash || {},
        liveTotal = S.activeSource === 'api' && S.live?.connected ? finiteApiNumber(accountTotalValue()) : null;
    if (liveTotal !== null && S.live?.syncedAt) snapshots.push({
        date: String(S.live.syncedAt).slice(0, 10),
        syncedAt: S.live.syncedAt,
        currency: liveAccount.currency || S.baseCurrency,
        totalValue: liveTotal,
        cashAvailable: finiteApiNumber(liveCash.availableToTrade ?? liveCash.total),
        investments: liveInvestments,
        positions: Array.isArray(S.live.positions) ? S.live.positions : []
    });
    ordered.forEach(row => {
        if (!/Stock distribution|Stock split open|Stock split close/.test(row.Action || '')) return;
        const key = interpolationInstrumentKey(row), day = String(row['Time (UTC)']).slice(0, 10);
        if (key && day) (splitDays.get(key) || splitDays.set(key, new Set()).get(key)).add(day)
    });
    const boundaries = new Map([...splitDays].map(([key, days]) => [key, [...days].sort().map(day => Date.parse(`${day}T00:00:00Z`))])),
        regimeAt = (key, timestamp) => (boundaries.get(key) || []).filter(boundary => boundary <= timestamp).length,
        addAnchor = (key, timestamp, value) => {
            if (!key || !Number.isFinite(timestamp) || !Number.isFinite(value) || value <= 0) return;
            const list = anchors.get(key) || [];
            list.push({ timestamp, value, regime: regimeAt(key, timestamp) });
            anchors.set(key, list)
        };
    ordered.forEach(row => {
        if (!['Market buy', 'Market sell'].includes(row.Action)) return;
        const quantity = n(row['No. of shares']), total = baseAmount(row, 'Total'), timestamp = Date.parse(row['Time (UTC)']);
        if (quantity > 0 && total !== null) addAnchor(interpolationInstrumentKey(row), timestamp, Math.abs(total / quantity))
    });
    snapshots.sort((left, right) => String(left.syncedAt || left.date).localeCompare(String(right.syncedAt || right.date)));
    const latestSnapshot = snapshots.at(-1), latestTimestamp = Date.parse(String(latestSnapshot?.syncedAt || latestSnapshot?.date || S.live?.syncedAt || '')),
        livePositions = Array.isArray(latestSnapshot?.positions) && latestSnapshot.positions.length ? latestSnapshot.positions : Array.isArray(S.live?.positions) ? S.live.positions : [];
    livePositions.forEach(position => {
        const quantity = finiteApiNumber(position.quantity), value = finiteApiNumber(position.currentValue ?? position.walletImpact?.currentValue);
        if (quantity > 0 && value !== null) addAnchor(interpolationInstrumentKey(position), latestTimestamp, value / quantity)
    });
    anchors.forEach(list => list.sort((left, right) => left.timestamp - right.timestamp));
    const lastHistoryDay = String(ordered.at(-1)?.['Time (UTC)'] || '').slice(0, 10),
        latestObservedDay = String(latestSnapshot?.date || latestSnapshot?.syncedAt || '').slice(0, 10),
        latestAvailableDay = [lastHistoryDay, latestObservedDay].filter(Boolean).sort().at(-1) || lastHistoryDay;
    let rowIndex = 0, cash = 0, cashReliable = true;
    return S.a.months.map(month => {
        const year = Number(month.month.slice(0, 4)), monthNumber = Number(month.month.slice(5, 7)),
            naturalCutoff = Date.UTC(year, monthNumber, 0, 23, 59, 59, 999),
            isLatestMonth = latestAvailableDay.startsWith(month.month),
            cutoff = isLatestMonth ? Date.parse(`${latestAvailableDay}T23:59:59.999Z`) : naturalCutoff;
        while (rowIndex < ordered.length && Date.parse(ordered[rowIndex]['Time (UTC)']) <= cutoff) {
            const row = ordered[rowIndex++], action = row.Action || '', key = interpolationInstrumentKey(row), quantity = n(row['No. of shares']),
                impact = interpolationCashImpact(row);
            if (impact === null) cashReliable = false;
            else cash += impact;
            if (key && action === 'Market buy') quantities.set(key, (quantities.get(key) || 0) + quantity);
            else if (key && action === 'Market sell') quantities.set(key, Math.max(0, (quantities.get(key) || 0) - quantity));
            else if (key && (action === 'Stock distribution' || action === 'Stock split open')) quantities.set(key, (quantities.get(key) || 0) + quantity);
            else if (key && action === 'Stock split close') quantities.set(key, Math.max(0, (quantities.get(key) || 0) - quantity))
        }
        let positionsValue = 0, interpolatedPositions = 0, carriedPositions = 0, backfilledPositions = 0, unavailablePositions = 0;
        quantities.forEach((quantity, key) => {
            if (quantity <= 1e-7) return;
            const price = interpolatedUnitPrice(anchors.get(key), regimeAt(key, cutoff), cutoff);
            if (price.value === null) unavailablePositions++;
            else {
                positionsValue += quantity * price.value;
                if (price.method === 'interpolated') interpolatedPositions++;
                else if (price.method === 'carried') carriedPositions++;
                else if (price.method === 'backfilled') backfilledPositions++
            }
        });
        let estimatedValue = unavailablePositions ? null : cash + positionsValue, displayedCash = cash,
            displayedPositionsValue = positionsValue, pointCashReliable = cashReliable, observed = false, observedDate = '';
        if (latestSnapshot && latestObservedDay.startsWith(month.month)) {
            const observedValue = finiteApiNumber(latestSnapshot.totalValue), observedCash = finiteApiNumber(latestSnapshot.cashAvailable),
                observedPositions = finiteApiNumber(latestSnapshot.investments?.currentValue);
            if (observedValue !== null) {
                estimatedValue = observedValue;
                if (observedCash !== null) displayedCash = observedCash;
                if (observedPositions !== null) displayedPositionsValue = observedPositions;
                pointCashReliable = observedCash !== null;
                observed = true;
                observedDate = latestObservedDay
            }
        }
        return {
            month: month.month,
            cutoff,
            estimatedValue,
            cash: displayedCash,
            positionsValue: displayedPositionsValue,
            cashReliable: pointCashReliable,
            interpolatedPositions,
            carriedPositions,
            backfilledPositions,
            unavailablePositions,
            observed,
            observedDate
        }
    })
}

function performanceIndexData() {
    const capitalPoints = interpolatedCapitalPoints(), visibleMonths = visible().map(item => item.month);
    if (!capitalPoints.length || !visibleMonths.length) return null;
    const firstMonth = visibleMonths[0], lastMonth = visibleMonths.at(-1), firstIndex = capitalPoints.findIndex(point => point.month === firstMonth),
        selected = capitalPoints.filter(point => point.month >= firstMonth && point.month <= lastMonth),
        previous = firstIndex > 0 ? capitalPoints[firstIndex - 1] : null,
        startCapital = previous?.estimatedValue ?? 0,
        startTimestamp = Date.UTC(Number(firstMonth.slice(0, 4)), Number(firstMonth.slice(5, 7)) - 1, 1),
        rows = [...S.data].filter(row => row['Time (UTC)']).sort((left, right) => Date.parse(left['Time (UTC)']) - Date.parse(right['Time (UTC)']));
    let priorCapital = startCapital, cumulativeFactor = 1, cumulativeReliable = Number.isFinite(startCapital), cumulativeFlows = 0;
    const points = [{
        key: `${firstMonth}-start`, month: firstMonth, label: 'Début', timestamp: startTimestamp,
        capital: startCapital, funding: startCapital, monthlyReturn: 0, cumulativeReturn: 0, baseValue: 10_000,
        observed: Boolean(previous?.observed), reliable: cumulativeReliable
    }];
    selected.forEach(point => {
        const year = Number(point.month.slice(0, 4)), monthNumber = Number(point.month.slice(5, 7)),
            periodStart = Date.UTC(year, monthNumber - 1, 1), periodEnd = point.cutoff || Date.UTC(year, monthNumber, 0, 23, 59, 59, 999),
            duration = Math.max(1, periodEnd - periodStart), monthRows = rows.filter(row => {
                const timestamp = Date.parse(row['Time (UTC)']);
                return timestamp >= periodStart && timestamp <= periodEnd
            });
        let netFlow = 0, weightedFlows = 0, unavailableFlows = 0;
        monthRows.forEach(row => {
            const flow = signedExternalFlow(row);
            if (flow === null) unavailableFlows++;
            else if (flow) {
                const timestamp = Math.max(periodStart, Math.min(periodEnd, Date.parse(row['Time (UTC)']))),
                    weight = (periodEnd - timestamp) / duration;
                netFlow += flow;
                weightedFlows += flow * weight
            }
        });
        cumulativeFlows += netFlow;
        const denominator = priorCapital + weightedFlows,
            monthlyReturn = !unavailableFlows && Number.isFinite(priorCapital) && Number.isFinite(point.estimatedValue) && denominator > .01
                ? (point.estimatedValue - priorCapital - netFlow) / denominator
                : null;
        if (!Number.isFinite(monthlyReturn) || monthlyReturn <= -1) cumulativeReliable = false;
        else if (cumulativeReliable) cumulativeFactor *= 1 + monthlyReturn;
        points.push({
            key: point.month, month: point.month, label: mn(point.month), timestamp: periodEnd,
            capital: point.estimatedValue, funding: startCapital + cumulativeFlows, netFlow,
            monthlyReturn, cumulativeReturn: cumulativeReliable ? cumulativeFactor - 1 : null,
            baseValue: cumulativeReliable ? 10_000 * cumulativeFactor : null,
            observed: point.observed, reliable: cumulativeReliable,
            interpolatedPositions: point.interpolatedPositions,
            carriedPositions: point.carriedPositions,
            backfilledPositions: point.backfilledPositions,
            unavailablePositions: point.unavailablePositions
        });
        priorCapital = point.estimatedValue
    });
    const last = points.at(-1), external = externalFlowSummary(visibleHistoryRows()),
        endCapital = last?.capital ?? null,
        gain = Number.isFinite(startCapital) && Number.isFinite(endCapital) && !external.unavailable
            ? endCapital - startCapital - external.net : null,
        cashflows = [];
    if (startCapital > 0) cashflows.push({ date: new Date(startTimestamp), value: -startCapital });
    visibleHistoryRows().forEach(row => {
        const flow = signedExternalFlow(row), timestamp = Date.parse(row['Time (UTC)']);
        if (flow && flow !== null && Number.isFinite(timestamp)) cashflows.push({ date: new Date(timestamp), value: -flow })
    });
    if (Number.isFinite(endCapital) && last?.timestamp) cashflows.push({ date: new Date(last.timestamp), value: endCapital });
    return {
        points,
        startCapital,
        endCapital,
        netFlow: external.unavailable ? null : external.net,
        unavailableFlows: external.unavailable,
        gain,
        cumulativeReturn: last?.cumulativeReturn ?? null,
        baseValue: last?.baseValue ?? null,
        xirr: external.unavailable ? null : profileXirr(cashflows),
        cashflowCount: cashflows.length,
        finalObserved: Boolean(selected.at(-1)?.observed)
    }
}

function performanceDisplayPoints(rawPoints) {
    if (S.interval === 'month' || rawPoints.length < 3) return rawPoints;
    const start = rawPoints[0], grouped = [];
    rawPoints.slice(1).forEach(point => {
        const key = intervalKey(point.month), previous = grouped.at(-1);
        if (previous?.intervalKey === key) grouped[grouped.length - 1] = { ...point, intervalKey: key };
        else grouped.push({ ...point, intervalKey: key })
    });
    let previousCumulative = start.cumulativeReturn;
    return [start, ...grouped.map(point => {
        const previousFactor = Number.isFinite(previousCumulative) ? 1 + previousCumulative : null,
            currentFactor = Number.isFinite(point.cumulativeReturn) ? 1 + point.cumulativeReturn : null,
            periodReturn = previousFactor && currentFactor ? currentFactor / previousFactor - 1 : null;
        previousCumulative = point.cumulativeReturn;
        return {
            ...point,
            label: S.interval === 'year' ? point.intervalKey : `T${point.intervalKey.at(-1)} ${point.intervalKey.slice(0, 4)}`,
            monthlyReturn: periodReturn
        }
    })]
}

function performanceRiskMetrics(data) {
    const points = data?.points || [], monthlyPoints = points.slice(1),
        calculable = monthlyPoints.filter(point => Number.isFinite(point.monthlyReturn)),
        returns = calculable.map(point => point.monthlyReturn), orderedReturns = [...returns].sort((left, right) => left - right),
        mean = returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : null,
        monthlyDeviation = returns.length > 1
            ? Math.sqrt(returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1))
            : null,
        volatility = Number.isFinite(monthlyDeviation) ? monthlyDeviation * Math.sqrt(12) : null,
        sharpe = Number.isFinite(mean) && monthlyDeviation > 0 ? mean / monthlyDeviation * Math.sqrt(12) : null,
        medianReturn = orderedReturns.length
            ? orderedReturns.length % 2 ? orderedReturns[Math.floor(orderedReturns.length / 2)] : (orderedReturns[orderedReturns.length / 2 - 1] + orderedReturns[orderedReturns.length / 2]) / 2
            : null,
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
            currentNegative = 0;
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
    const recovery = maximumDrawdown < 0
            ? valued.find(point => point.timestamp > maximumTrough.timestamp && point.baseValue >= maximumPeak.baseValue) || null
            : null,
        recoveryRequired = valued.length && maximumDrawdown > -1 ? -maximumDrawdown / (1 + maximumDrawdown) : null,
        currentPeak = valued.reduce((peak, point) => !peak || point.baseValue >= peak.baseValue ? point : peak, null),
        currentValue = valued.at(-1),
        currentDrawdown = currentPeak?.baseValue > 0 && currentValue ? currentValue.baseValue / currentPeak.baseValue - 1 : null;
    return {
        annualizedReturn,
        volatility,
        sharpe,
        medianReturn,
        profitable,
        calculableCount: calculable.length,
        totalCount: monthlyPoints.length,
        profitableRate: calculable.length ? profitable / calculable.length : null,
        best,
        worst,
        positiveStreak,
        negativeStreak,
        maximumDrawdown: valued.length ? maximumDrawdown : null,
        maximumPeak,
        maximumTrough,
        recovery,
        recoveryRequired,
        currentDrawdown,
        currentPeak
    }
}

function renderPerformanceHeatmap(data = performanceIndexData()) {
    const head = document.querySelector('#performanceHeatmapHead'),
        body = document.querySelector('#performanceHeatmapRows'),
        summary = document.querySelector('#performanceHeatmapSummary');
    if (!head || !body || !summary) return;
    const monthLabels = Array.from({ length: 12 }, (_, month) => new Intl.DateTimeFormat(uiLocale(), { month: 'short' })
            .format(new Date(Date.UTC(2024, month, 1))).replace('.', '')),
        points = (data?.points || []).slice(1).filter(point => /^\d{4}-\d{2}$/u.test(point.month || '')),
        calculable = points.filter(point => Number.isFinite(point.monthlyReturn)),
        byMonth = new Map(points.map(point => [point.month, point])),
        years = [...new Set(points.map(point => point.month.slice(0, 4)))].sort((left, right) => right.localeCompare(left)),
        best = calculable.reduce((result, point) => !result || point.monthlyReturn > result.monthlyReturn ? point : result, null),
        worst = calculable.reduce((result, point) => !result || point.monthlyReturn < result.monthlyReturn ? point : result, null),
        formatReturn = value => {
            const formattedValue = (Math.abs(value) * 100).toLocaleString(uiLocale(), {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1
            });
            return `${formattedValue} %`
        };
    head.innerHTML = `<tr><th scope="col">Année · performance</th>${monthLabels.map(label => `<th scope="col">${e(label)}</th>`).join('')}</tr>`;
    body.innerHTML = years.length ? years.map(year => {
        const yearPoints = calculable.filter(point => point.month.startsWith(`${year}-`)),
            annualReturn = yearPoints.length ? yearPoints.reduce((factor, point) => factor * (1 + point.monthlyReturn), 1) - 1 : null,
            annualDirection = annualReturn > 0 ? 'positive' : annualReturn < 0 ? 'negative' : 'neutral',
            annualSymbol = annualReturn > 0 ? '▲' : annualReturn < 0 ? '▼' : '•',
            annualLabel = Number.isFinite(annualReturn) ? formatReturn(annualReturn) : '—';
        const cells = Array.from({ length: 12 }, (_, index) => {
            const key = `${year}-${String(index + 1).padStart(2, '0')}`, point = byMonth.get(key);
            if (!point || !Number.isFinite(point.monthlyReturn)) return '<td class="unavailable" title="Mois non calculable">—</td>';
            const value = point.monthlyReturn, isBest = point === best, isWorst = point === worst,
                direction = isBest ? 'best' : isWorst ? 'worst' : value > 0 ? 'positive' : value < 0 ? 'negative' : 'neutral',
                symbol = isBest ? '★' : isWorst ? '◆' : value > 0 ? '▲' : value < 0 ? '▼' : '•',
                formatted = formatReturn(value);
            const meaning = isBest ? 'meilleur mois' : isWorst ? 'pire mois' : value > 0 ? 'gain' : value < 0 ? 'perte' : 'stable';
            return `<td class="${direction}" title="${e(`${monthLabels[index]} ${year} · ${meaning} · ${formatted}`)}"><span aria-hidden="true">${symbol}</span>${e(formatted)}</td>`
        }).join('');
        const annualTitle = `${year} · performance composée sur ${yearPoints.length} mois calculable(s) · ${annualDirection === 'positive' ? 'gain' : annualDirection === 'negative' ? 'perte' : 'stable'} : ${annualLabel}`;
        return `<tr><th scope="row" title="${e(annualTitle)}"><span class="heatmap-year">${e(year)}</span><span class="heatmap-year-return ${annualDirection}">${annualSymbol} ${e(annualLabel)}</span></th>${cells}</tr>`
    }).join('') : '<tr><td colspan="13" class="empty">Aucun rendement mensuel calculable sur la période.</td></tr>';
    summary.textContent = calculable.length
        ? `${calculable.length} mois calculable(s) · meilleur et pire mois mis en évidence`
        : 'Historique mensuel insuffisant pour calculer les rendements'
}

function renderPerformanceChart(data = performanceIndexData()) {
    const svg = document.querySelector('#performanceChart'), legend = document.querySelector('#performanceChartLegend');
    if (!svg || !legend) return;
    const expanded = Boolean(svg.closest('.panel-expanded')),
        mode = document.querySelector('[data-performance-mode].active')?.dataset.performanceMode || 'performance',
        W = expanded ? Math.max(980, Math.round(svg.clientWidth || 980)) : 980,
        H = expanded ? Math.max(390, Math.round(svg.clientHeight || 390)) : 390,
        p = { l: 64, r: 20, t: 24, b: 42 },
        rawPoints = performanceDisplayPoints(data?.points || []);
    let runningPeak = null;
    const points = rawPoints.map(point => {
            if (!Number.isFinite(point.baseValue)) return { ...point, drawdown: null };
            runningPeak = runningPeak === null ? point.baseValue : Math.max(runningPeak, point.baseValue);
            return { ...point, drawdown: runningPeak > 0 ? point.baseValue / runningPeak - 1 : 0 }
        }),
        definitions = mode === 'drawdown'
            ? [{ key: 'drawdown', label: 'Baisse depuis le dernier sommet', color: '#ff697e', get: point => point.drawdown }]
            : [{ key: 'percent', label: 'Performance cumulée estimée', color: '#35d39e', get: point => point.cumulativeReturn }];
    const values = definitions.flatMap(series => points.map(series.get).filter(Number.isFinite));
    if (points.length < 2 || !values.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="490" y="195" text-anchor="middle" fill="#8e9dbb" font-size="13">Capital historique insuffisant pour calculer la performance</text>';
        legend.innerHTML = '';
        disableChartHover(svg);
        return
    }
    let min = Math.min(...values), max = Math.max(...values);
    min = Math.min(0, min);
    max = Math.max(0, max);
    const padding = Math.max((max - min) * .12, .01);
    min -= padding;
    max += padding;
    const span = max - min || 1, X = index => p.l + index * (W - p.l - p.r) / Math.max(1, points.length - 1),
        Y = value => p.t + (max - value) / span * (H - p.t - p.b),
        formatAxis = value => `${(value * 100).toFixed(1)}%`;
    let markup = axes(W, H, p, min, max, formatAxis);
    if (min <= 0 && max >= 0) markup += `<line class="performance-zero-line" x1="${p.l}" y1="${Y(0)}" x2="${W - p.r}" y2="${Y(0)}"/>`;
    definitions.forEach(series => {
        const chartPoints = points.map(point => ({ point, value: series.get(point) }));
        chartPoints.forEach((item, index) => {
            const previous = chartPoints[index - 1];
            if (!previous || !Number.isFinite(previous.value) || !Number.isFinite(item.value)) return;
            const color = mode === 'drawdown' ? (item.value < 0 ? '#ff697e' : '#8fa6ce') : item.value >= 0 ? '#35d39e' : '#ff697e';
            markup += `<line x1="${X(index - 1)}" y1="${Y(previous.value)}" x2="${X(index)}" y2="${Y(item.value)}" stroke="${color}" stroke-width="3" stroke-linecap="round"/>`
        });
        chartPoints.forEach((item, index) => {
            if (!Number.isFinite(item.value)) return;
            const color = mode === 'drawdown' ? (item.value < 0 ? '#ff697e' : '#8fa6ce') : item.value >= 0 ? '#35d39e' : '#ff697e';
            markup += `<circle cx="${X(index)}" cy="${Y(item.value)}" r="${item.point.observed ? 5 : 3.5}" fill="#101a2c" stroke="${color}" stroke-width="2"/>`
        })
    });
    const labelStep = Math.max(1, Math.ceil(points.length / 9));
    points.forEach((point, index) => {
        if (index % labelStep && index !== points.length - 1) return;
        markup += `<text x="${X(index)}" y="${H - 14}" text-anchor="middle" fill="#7e8caa" font-size="10">${e(point.label)}</text>`
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = markup;
    legend.innerHTML = mode === 'drawdown'
        ? '<span><i style="--legend-color:#ff697e"></i>Écart sous le dernier sommet</span><small>0 % : nouveau sommet · point agrandi : valorisation API observée</small>'
        : '<span><i style="--legend-color:#35d39e"></i>Performance positive</span><span><i style="--legend-color:#ff697e"></i>Performance négative</span><small>Point agrandi : valorisation API observée</small>';
    const hover = points.map((point, index) => {
        const primaryValue = definitions[0].get(point), rows = definitions.map(series => ({
            label: series.label,
            value: percentOrDash(series.get(point)),
            color: series.color
        }));
        if (index) {
            rows.push({ label: 'Rendement de la période', value: percentOrDash(point.monthlyReturn), color: point.monthlyReturn >= 0 ? '#35d39e' : '#ff697e' });
            rows.push({ label: 'Capital interpolé', value: moneyOrDash(point.capital), color: '#a88bff' });
            rows.push({ label: 'Flux externe net', value: moneyOrDash(point.netFlow), color: '#f5b955' });
            rows.push({ label: 'Qualité du point', value: point.observed ? 'Valorisation API observée' : 'Valorisation historique estimée', color: point.observed ? '#35d39e' : '#f5b955' })
        }
        return {
            x: X(index), y: Number.isFinite(primaryValue) ? Y(primaryValue) : p.t + (H - p.t - p.b) / 2,
            color: definitions[0].color, title: point.label, rows,
            rangeStart: index ? point.month : null, rangeEnd: index ? point.month : null
        }
    });
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function renderPerformanceDashboard() {
    const data = performanceIndexData(), risk = performanceRiskMetrics(data);
    const setMetric = (selector, value, formatter, direction = value) => {
        const element = document.querySelector(selector);
        if (!element) return;
        element.textContent = Number.isFinite(value) ? formatter(value) : 'Non calculable';
        element.classList.toggle('positive', Number.isFinite(direction) && direction > 0);
        element.classList.toggle('negative', Number.isFinite(direction) && direction < 0)
    };
    setMetric('#performanceCumulative', data?.cumulativeReturn, P.format);
    setMetric('#performanceAnnualized', risk.annualizedReturn, P.format);
    setMetric('#performanceXirr', data?.xirr, value => `${P.format(value)} / an`);
    document.querySelector('#performanceCumulativeDetail').textContent = data?.cumulativeReturn === null || data?.cumulativeReturn === undefined
        ? 'Capital interpolé et flux convertibles requis' : `${Math.max(0, (data.points?.length || 1) - 1)} période(s) composée(s)`;
    document.querySelector('#performanceAnnualizedDetail').textContent = risk.annualizedReturn === null
        ? 'Au moins 28 jours de performance calculable requis' : `Composée sur ${risk.calculableCount} mois calculable(s)`;
    document.querySelector('#performanceXirrDetail').textContent = data?.xirr === null || data?.xirr === undefined
        ? 'Flux datés et deux valorisations requis' : `${Math.max(0, data.cashflowCount - 2)} flux externe(s) dans la période`;
    setMetric('#performanceMaxDrawdown', risk.maximumDrawdown, P.format);
    setMetric('#performanceDrawdownLoss', risk.maximumDrawdown, P.format);
    setMetric('#performanceRecoveryRequired', risk.recoveryRequired, P.format);
    setMetric('#performanceCurrentDrawdown', risk.currentDrawdown, P.format);
    setMetric('#performanceVolatility', risk.volatility, P.format, null);
    setMetric('#performanceSharpe', risk.sharpe, value => value.toLocaleString(uiLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
    setMetric('#performanceProfitableMonths', risk.profitableRate, P.format);
    document.querySelector('#performanceMaxDrawdownDetail').textContent = risk.maximumPeak && risk.maximumTrough && risk.maximumDrawdown < 0
        ? `${risk.maximumPeak.label} → ${risk.maximumTrough.label}` : 'Aucun recul mensuel calculé';
    document.querySelector('#performanceCurrentDrawdownDetail').textContent = risk.currentPeak
        ? `Depuis le sommet de ${risk.currentPeak.label}` : 'Sommet calculable requis';
    document.querySelector('#performanceProfitableMonthsDetail').textContent = risk.calculableCount
        ? `${risk.profitable}/${risk.calculableCount} mois calculables` : 'Rendements mensuels requis';
    const drawdownStatus = document.querySelector('#performanceDrawdownStatus');
    drawdownStatus.textContent = risk.maximumDrawdown === null ? 'Non calculable' : risk.maximumDrawdown === 0 ? 'Aucun recul' : risk.recovery ? 'Sommet récupéré' : 'Non récupéré';
    drawdownStatus.className = `quality-status ${risk.maximumDrawdown === null ? 'warn' : risk.maximumDrawdown === 0 || risk.recovery ? 'ok' : 'info'}`;
    document.querySelector('#performanceDrawdownPeak').textContent = risk.maximumDrawdown < 0 ? risk.maximumPeak?.label || '—' : '—';
    document.querySelector('#performanceDrawdownTrough').textContent = risk.maximumDrawdown < 0 ? risk.maximumTrough?.label || '—' : '—';
    document.querySelector('#performanceDrawdownRecovery').textContent = risk.maximumDrawdown < 0 ? risk.recovery?.label || 'Pas encore' : '—';
    setMetric('#performanceMedianMonth', risk.medianReturn, P.format);
    document.querySelector('#performancePositiveStreak').textContent = risk.calculableCount ? `${risk.positiveStreak} mois` : '—';
    document.querySelector('#performanceNegativeStreak').textContent = risk.calculableCount ? `${risk.negativeStreak} mois` : '—';
    document.querySelector('#performanceCoverageRatio').textContent = risk.totalCount ? `${risk.calculableCount}/${risk.totalCount}` : '—';
    const chartMode = document.querySelector('[data-performance-mode].active')?.dataset.performanceMode || 'performance';
    document.querySelector('#performanceChartSubtitle').textContent = chartMode === 'drawdown'
        ? 'Baisse par rapport au dernier sommet estimé de la période'
        : 'Rendement composé estimé · dépôts, retraits et paiements par carte neutralisés';
    renderPerformanceChart(data);
    renderPerformanceHeatmap(data)
}

document.addEventListener('portfolio:panelresize', event => {
    if (event.detail?.panel?.querySelector('#performanceChart')) renderPerformanceChart()
});

function interpolatedCapitalChartPoints() {
    const visibleMonths = new Set(visible().map(month => month.month)), grouped = new Map();
    interpolatedCapitalPoints().filter(point => visibleMonths.has(point.month)).forEach(point => {
        const key = intervalKey(point.month), previous = grouped.get(key), rangeStart = previous?.rangeStart || point.month;
        grouped.set(key, {
            ...point,
            key,
            rangeStart,
            rangeEnd: point.month,
            label: S.interval === 'year' ? key : S.interval === 'quarter' ? `T${key.at(-1)} ${key.slice(0,4)}` : mn(point.month)
        })
    });
    return [...grouped.values()]
}

function rawSnapshotPoints() {
    if (S.activeSource !== 'api') return [];
    const snapshots = Array.isArray(S.live?.snapshots) ? [...S.live.snapshots] : [], byDay = new Map();
    snapshots.sort((a, b) => String(a.syncedAt || a.date).localeCompare(String(b.syncedAt || b.date))).forEach(item => {
        const day = String(item.date || item.syncedAt || '').slice(0, 10), value = finiteApiNumber(item.totalValue);
        if (day && value !== null) byDay.set(day, { ...item, date: day, month: day.slice(0, 7) })
    });
    return [...byDay.values()]
}

function capitalSeriesDefinitions() {
    const history = S.a ? periodChartMonths() : [], lifetimeHistory = S.a ? chartMonths() : [];
    return [
        {
            key: 'interpolated', label: 'Capital interpolé · historique estimé', color: '#a88bff', dash: '7 5',
            help: 'Historique estimé en additionnant la trésorerie reconstruite et les positions valorisées par interpolation géométrique entre les prix d’achat, de vente et les prix API disponibles. Le dernier point est remplacé par la valeur totale observée lors de la dernière synchronisation API — positions plus trésorerie : il ne s’agit donc pas d’une interpolation et cette valeur est fiable à l’heure indiquée.',
            data: S.a ? interpolatedCapitalChartPoints() : [], get: point => point.estimatedValue,
            currency: () => S.baseCurrency
        },
        {
            key: 'contrib', label: 'Flux externes nets · cumul depuis l’origine', color: '#f5b955',
            help: 'Dépôts cumulés moins retraits et paiements par carte depuis l’ouverture du compte, aux dates de la période affichée. L’écart avec le capital interpolé représente ainsi la performance cumulée approximative.',
            data: lifetimeHistory, get: point => point.contrib, currency: () => S.baseCurrency
        },
        {
            key: 'pnl', label: 'Résultat net réalisé', color: '#35d39e',
            help: 'Cumul des résultats de ventes, dividendes, intérêts et cashback, diminués des frais documentés depuis le début de la période affichée. Le latent est exclu.',
            data: history, get: point => point.pnlCum ?? point.pnlDocumentedCum, currency: () => S.baseCurrency
        }
    ]
}

function selectedCapitalSeries() {
    const selected = new Set([...document.querySelectorAll('#lineMetrics [data-capital-series]:checked:not(:disabled)')].map(input => input.value));
    return capitalSeriesDefinitions().filter(series => selected.has(series.key))
}

function renderCapitalChartForAvailableSource() {
    const controls = [...document.querySelectorAll('#lineMetrics [data-capital-series]')], svg = document.querySelector('#capitalChart');
    if (!controls.length || !svg) return;
    renderSourceAwareInterface();
    const hasHistory = Boolean(S.a?.months?.length),
        hasInterpolation = hasHistory && interpolatedCapitalPoints().some(point => Number.isFinite(point.estimatedValue)),
        availability = { interpolated: hasInterpolation, contrib: hasHistory, pnl: hasHistory };
    controls.forEach(input => {
        input.disabled = !availability[input.value];
        if (input.disabled) input.checked = false
    });
    if (!controls.some(input => input.checked && !input.disabled)) {
        const fallback = controls.find(input => input.value === 'interpolated' && !input.disabled)
            || controls.find(input => !input.disabled);
        if (fallback) fallback.checked = true
    }
    line()
}

function refreshCapitalView() {
    renderCapitalChartForAvailableSource();
    const label = visiblePeriodLabel(), summaryPeriod = document.querySelector('#summaryPeriod');
    if (summaryPeriod) summaryPeriod.textContent = label;
    syncRangeControls();
    maskPrivateValues()
}

function renderCapitalSeriesLegend(series) {
    const target = document.querySelector('#lineMetrics');
    if (!target) return;
    const selected = new Set(series.map(item => item.key));
    capitalSeriesDefinitions().forEach(item => {
        const row = target.querySelector(`[data-series-row="${item.key}"]`),
            input = row?.querySelector('[data-capital-series]'),
            label = row?.querySelector('[data-series-label]'),
            period = row?.querySelector('[data-series-period]'),
            value = row?.querySelector('[data-series-value]');
        if (!row || !input || !label || !period || !value) return;
        const point = item.data.filter(entry => Number.isFinite(item.get(entry))).at(-1);
        row.classList.toggle('selected', selected.has(item.key));
        label.innerHTML = `${e(item.label)} ${metricInfoButton(item.label, item.help)}`;
        period.textContent = point
            ? (point.observedDate ? formatDay(point.observedDate) : point.date ? formatDay(point.date) : intervalLabel(point))
                + (['contrib', 'pnl'].includes(item.key) && point.cumulativeReliable === false ? ' · partiel' : '')
            : 'Donnée indisponible';
        value.textContent = point ? apiCurrency(item.get(point), item.currency(point)) : '—'
    })
}

function line() {
    const svg = document.querySelector('#capitalChart'), series = selectedCapitalSeries(), W = 760, H = 310,
        p = { l: 53, r: 15, t: 18, b: 38 }, subtitle = document.querySelector('#capitalChartSubtitle'),
        pointKey = point => point.key || point.month;
    renderCapitalSeriesLegend(series);
    if (subtitle) subtitle.textContent = !series.length
        ? 'Cochez une ou plusieurs courbes à afficher'
        : series.length > 1
            ? 'Comparaison superposée sur une même échelle monétaire'
            : series[0].key === 'interpolated'
                ? (series[0].data.at(-1)?.observed
                    ? 'Historique estimé par interpolation · dernière valeur observée lors de la synchronisation API'
                    : 'Estimation : trésorerie reconstruite + positions interpolées entre les prix de transaction')
                : series[0].help;
    if (!series.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">Cochez au moins une courbe</text>';
        disableChartHover(svg);
        return
    }
    const domain = [...new Set(series.flatMap(item => item.data.map(pointKey).filter(Boolean)))].sort(),
        domainIndex = new Map(domain.map((key, index) => [key, index])),
        values = series.flatMap(item => item.data.map(item.get).filter(Number.isFinite));
    if (!domain.length || !values.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">Aucune valeur calculable dans la période affichée</text>';
        disableChartHover(svg);
        return
    }
    const max = Math.max(1, ...values), min = Math.min(0, ...values), span = max - min,
        X = i => p.l + i * (W - p.l - p.r) / Math.max(1, domain.length - 1),
        Y = z => p.t + (max - z) / span * (H - p.t - p.b),
        seriesMaps = new Map(series.map(item => [item.key, new Map(item.data.map(point => [pointKey(point), point]))]));
    let s = axes(W, H, p, min, max, value => Math.round(value) + '€');
    series.forEach(item => {
        const known = item.data.map(point => ({ point, index: domainIndex.get(pointKey(point)), value: item.get(point) }))
            .filter(entry => Number.isFinite(entry.value) && Number.isFinite(entry.index)),
            path = known.map(entry => `${X(entry.index)},${Y(entry.value)}`).join(' '),
            partial = item.key === 'pnl' && known.some(entry => entry.point.cumulativeReliable === false),
            dash = (item.dash || partial) ? ` stroke-dasharray="${item.dash || '4 4'}"` : '';
        if (path) s += `<polyline points="${path}" fill="none" stroke="${item.color}" stroke-width="3"${dash}/>`;
        known.forEach(entry => {
            s += `<circle cx="${X(entry.index)}" cy="${Y(entry.value)}" r="3.5" fill="#121b2c" stroke="${item.color}" stroke-width="2"/>`
        })
    });
    const labelStep = Math.max(1, Math.ceil(domain.length / 12));
    domain.forEach((key, index) => {
        if (index % labelStep !== 0 && index !== domain.length - 1) return;
        const point = series.map(item => seriesMaps.get(item.key).get(key)).find(Boolean);
        s += `<text x="${X(index)}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${point ? intervalLabel(point) : e(key)}</text>`
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    const hover = domain.map((key, index) => {
        const entries = series.map(item => ({ item, point: seriesMaps.get(item.key).get(key) }))
            .filter(entry => entry.point && Number.isFinite(entry.item.get(entry.point))),
            representative = entries[0]?.point;
        if (!representative) return null;
        const rows = entries.map(entry => ({
            label: entry.item.label,
            value: apiCurrency(entry.item.get(entry.point), entry.item.currency(entry.point)),
            color: entry.item.color
        }));
        const interpolation = entries.find(entry => entry.item.key === 'interpolated')?.point;
        if (interpolation) rows.push({
            label: 'Méthode',
            value: interpolation.observed ? `Instantané API · ${formatDay(interpolation.observedDate)}` : `${interpolation.interpolatedPositions} interpolée(s) · ${interpolation.carriedPositions} reportée(s) · ${interpolation.backfilledPositions} rétropolée(s)`
        });
        return {
            x: X(index), y: Y(entries[0].item.get(entries[0].point)), color: entries[0].item.color,
            title: intervalLabel(representative), rangeStart: representative.rangeStart, rangeEnd: representative.rangeEnd, rows
        }
    }).filter(Boolean);
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function allocationDisplayTicker(value) {
    const ticker = String(value || '—').trim().replace(/_EQ$/u, '');
    if (/^[A-Z0-9.]+_[A-Z]{2}$/u.test(ticker)) return ticker.replace(/_[A-Z]{2}$/u, '');
    return ticker.replace(/(?<=[A-Z0-9])[a-z]$/u, '')
}

function allocationPerformanceScale(positions) {
    const returns = positions.map(position => position.returnPct).filter(Number.isFinite);
    return {
        gain: Math.max(0, ...returns),
        loss: Math.abs(Math.min(0, ...returns))
    }
}

function allocationPerformanceColor(returnPct, scale) {
    if (!Number.isFinite(returnPct)) return '#4b5568';
    const interpolate = (from, to, ratio) => `rgb(${from.map((value, index) => Math.round(value + (to[index] - value) * ratio)).join(' ')})`,
        yellow = [245, 190, 55];
    if (returnPct >= 0) {
        const ratio = scale.gain > 0 ? Math.min(1, returnPct / scale.gain) : 0;
        return interpolate(yellow, [74, 222, 128], ratio)
    }
    const ratio = scale.loss > 0 ? Math.min(1, Math.abs(returnPct) / scale.loss) : 0;
    return interpolate(yellow, [116, 24, 35], ratio)
}

function allocationSource() {
    if (S.activeSource === 'api' && S.live?.connected && Array.isArray(S.live.positions)) {
        const metadata = metadataByTicker(), accountCurrency = String(S.live.account?.currency || 'EUR'),
            positions = S.live.positions.map(position => {
            const instrument = position.instrument || {}, rawTicker = String(instrument.ticker || instrument.isin || '—'),
                details = metadata.get(rawTicker) || instrument,
                invested = finiteApiNumber(position.walletImpact?.totalCost),
                pnl = finiteApiNumber(position.walletImpact?.unrealizedProfitLoss);
            return {
                ticker: allocationDisplayTicker(rawTicker),
                name: String(details.name || instrument.name || rawTicker),
                value: finiteApiNumber(position.walletImpact?.currentValue),
                invested,
                pnl,
                returnPct: invested !== null && invested > 0 && pnl !== null ? pnl / invested : null,
                price: finiteApiNumber(position.currentPrice),
                valueCurrency: accountCurrency,
                priceCurrency: String(details.currencyCode || instrument.currencyCode || accountCurrency)
            }
        }).filter(position => position.value !== null && position.value > .01);
        if (positions.length) return { positions, basis: 'Valeurs de marché actuelles · source Trading 212' }
    }
    return {
        positions: (S.a?.lines || []).filter(line => line.reliable && line.status === 'open' && line.cost > .01).map(line => ({
            ticker: allocationDisplayTicker(line.ticker),
            name: String(line.name || line.ticker || '—'),
            value: line.cost,
            invested: line.cost,
            pnl: null,
            returnPct: null,
            price: null,
            valueCurrency: S.baseCurrency || 'EUR',
            priceCurrency: S.baseCurrency || 'EUR'
        })),
        basis: 'Coût restant reconstitué · approximation sans valeur de marché'
    }
}

function positionAllocationTooltip(tooltip, tile, clientX, clientY) {
    const tileRect = tile.getBoundingClientRect(), margin = 12,
        preferredX = Number.isFinite(clientX) ? clientX + 14 : tileRect.left + tileRect.width / 2,
        preferredY = Number.isFinite(clientY) ? clientY + 14 : tileRect.bottom + 8,
        rect = tooltip.getBoundingClientRect(),
        left = Math.min(window.innerWidth - rect.width - margin, Math.max(margin, preferredX)),
        top = preferredY + rect.height <= window.innerHeight - margin
            ? preferredY
            : Math.max(margin, (Number.isFinite(clientY) ? clientY : tileRect.top) - rect.height - 14);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`
}

function showAllocationTooltip(tile, position, clientX, clientY) {
    const host = document.querySelector('#viewHost') || document.body;
    let tooltip = document.querySelector('#allocationTooltip');
    if (!tooltip) {
        tooltip = document.createElement('div');
        tooltip.id = 'allocationTooltip';
        tooltip.className = 'allocation-tooltip';
        tooltip.setAttribute('role', 'tooltip');
        host.appendChild(tooltip)
    }
    const heading = document.createElement('strong'), name = document.createElement('small');
    heading.textContent = position.ticker;
    name.textContent = position.name;
    tooltip.replaceChildren(heading, name);
    [
        ['Montant investi', apiCurrencyOrDash(position.invested, position.valueCurrency)],
        ['Gain / perte', position.returnPct === null ? 'Non disponible' : `${apiCurrencyOrDash(position.pnl, position.valueCurrency)} · ${P.format(position.returnPct)}`, 'performance'],
        ['Dernier prix connu', apiCurrencyOrDash(position.price, position.priceCurrency)]
    ].forEach(([label, value, type]) => {
        const row = document.createElement('span'), key = document.createElement('i'), result = document.createElement('b');
        key.textContent = label;
        result.textContent = value;
        if (type === 'performance' && Number.isFinite(position.returnPct)) {
            result.className = position.returnPct >= 0 ? 'allocation-gain' : 'allocation-loss'
        }
        row.append(key, result);
        tooltip.appendChild(row)
    });
    tooltip.hidden = false;
    tile.setAttribute('aria-describedby', tooltip.id);
    positionAllocationTooltip(tooltip, tile, clientX, clientY);
    if (S.privacy) maskPrivateValues()
}

function hideAllocationTooltip(tile) {
    tile?.removeAttribute('aria-describedby');
    const tooltip = document.querySelector('#allocationTooltip');
    if (tooltip) tooltip.hidden = true
}

function treemapLayout(items) {
    const rectangles = [];
    function divide(nodes, x, y, width, height) {
        if (!nodes.length) return;
        const total = nodes.reduce((sum, node) => sum + node.value, 0);
        if (nodes.length === 1 || total <= 0) {
            rectangles.push({ ...nodes[0], x, y, width, height });
            return
        }
        let running = 0, split = 1, bestDistance = Infinity;
        for (let index = 1; index < nodes.length; index++) {
            running += nodes[index - 1].value;
            const distance = Math.abs(total / 2 - running);
            if (distance < bestDistance) {
                bestDistance = distance;
                split = index
            }
        }
        const first = nodes.slice(0, split), second = nodes.slice(split),
            firstTotal = first.reduce((sum, node) => sum + node.value, 0), ratio = firstTotal / total;
        if (width >= height) {
            const firstWidth = width * ratio;
            divide(first, x, y, firstWidth, height);
            divide(second, x + firstWidth, y, width - firstWidth, height)
        } else {
            const firstHeight = height * ratio;
            divide(first, x, y, width, firstHeight);
            divide(second, x, y + firstHeight, width, height - firstHeight)
        }
    }
    divide(items, 0, 0, 100, 100);
    return rectangles
}

function allocation() {
    const source = allocationSource(), positions = source.positions.sort((left, right) => right.value - left.value),
        total = positions.reduce((sum, position) => sum + position.value, 0), target = document.querySelector('#allocationTreemap'),
        performanceScale = allocationPerformanceScale(positions);
    document.querySelector('#allocationBasis').textContent = source.basis;
    if (!target || !total) {
        if (target) target.innerHTML = '<div class="empty">Aucune position ouverte</div>';
        return
    }
    const layout = treemapLayout(positions);
    target.innerHTML = layout.map(position => {
        const weight = position.value / total, area = position.width * position.height,
            density = area < 350 ? ' micro' : area < 700 ? ' compact' : '',
            performance = position.returnPct === null ? 'performance indisponible' : `gain / perte ${P.format(position.returnPct)}`,
            label = `${position.name} (${position.ticker}) · ${(weight * 100).toFixed(1)} % · ${performance}`;
        return `<div class="allocation-tile${density}" role="listitem" tabindex="0" aria-label="${e(label)}" style="left:${position.x}%;top:${position.y}%;width:${position.width}%;height:${position.height}%;--tile-color:${allocationPerformanceColor(position.returnPct, performanceScale)}"><strong>${e(position.ticker)}</strong><span class="allocation-tile-weight">${(weight*100).toFixed(1)} %</span><small>${e(position.name)}</small></div>`
    }).join('');
    target.querySelectorAll('.allocation-tile').forEach((tile, index) => {
        tile.addEventListener('mouseenter', event => showAllocationTooltip(tile, layout[index], event.clientX, event.clientY));
        tile.addEventListener('mousemove', event => {
            const tooltip = document.querySelector('#allocationTooltip');
            if (tooltip && !tooltip.hidden) positionAllocationTooltip(tooltip, tile, event.clientX, event.clientY)
        });
        tile.addEventListener('mouseleave', () => hideAllocationTooltip(tile));
        tile.addEventListener('focus', () => showAllocationTooltip(tile, layout[index]));
        tile.addEventListener('blur', () => hideAllocationTooltip(tile))
    })
}

function stats() {
    let a = chartMonths(),
        knownReturns = a.filter(x => Number.isFinite(x.returnPct)),
        b = [...knownReturns].sort((x, y) => y.returnPct - x.returnPct),
        wins = a.filter(x => x.pnl > 0).length,
        g = a.reduce((s, x) => s + Math.max(0, x.pnl), 0),
        l = Math.abs(a.reduce((s, x) => s + Math.min(0, x.pnl), 0));
    document.querySelector('#best').innerHTML = b.length ? `${intervalLabel(b[0])} <span class="positive">${P.format(b[0].returnPct)}</span>` : '—';
    document.querySelector('#worst').innerHTML = b.length ? `${intervalLabel(b.at(-1))} <span class="negative">${P.format(b.at(-1).returnPct)}</span>` : '—';
    document.querySelector('#wins').textContent = a.length ? `${Math.round(wins/a.length*100)} % (${wins}/${a.length})` : 'Non calculable';
    const factor = document.querySelector('#factor'), factorDetail = document.querySelector('#factorDetail'), incomplete = a.some(month => month.unknownAmounts);
    if (!a.length || !g && !l) {
        factor.textContent = 'Non calculable';
        factorDetail.textContent = 'Aucun gain ni perte documenté'
    } else if (incomplete) {
        factor.textContent = 'Non fiable';
        factorDetail.textContent = 'Au moins un montant est exclu'
    } else if (!l) {
        factor.textContent = 'Non borné';
        factorDetail.textContent = 'Aucune perte documentée sur la période'
    } else {
        factor.textContent = (g / l).toFixed(2);
        factorDetail.textContent = 'Gains documentés ÷ pertes documentées'
    }
}

function heat() {
    let ms = visible(),
        metric = document.querySelector('#heatMetric').value,
        status = document.querySelector('#heatStatus').value,
        minimum = Math.max(0, n(document.querySelector('#heatMinCapital').value)),
        limitValue = document.querySelector('#heatLimit').value,
        capital = line => line.status === 'open' ? line.cost : line.invested,
        activeDuringPeriod = line => ms.some(month => {
            const data = line.months[month.month];
            return data && (data.pnl || data.boughtCost || data.soldCost)
        }),
        matchesStatus = line => status === 'all' ||
            status === 'open' && line.status === 'open' ||
            status === 'closed' && line.status === 'closed' && activeDuringPeriod(line) ||
            status === 'period' && activeDuringPeriod(line),
        matching = [...S.a.lines].filter(line => line.reliable && matchesStatus(line) && capital(line) >= minimum)
            .sort((left, right) => capital(right) - capital(left) || Math.abs(right.pnl) - Math.abs(left.pnl)),
        ls = limitValue === 'all' ? matching : matching.slice(0, +limitValue),
        calc = z => {
            if (z.unknownAmounts) return null;
            if (metric !== 'pct') return z.pnl;
            if (!z.pnl) return 0;
            const saleBase = z.soldCost || 0;
            const holdingBase = Math.max(z.startCost || 0, z.endCost || 0, z.boughtCost || 0);
            const base = saleBase > .01 ? saleBase : holdingBase;
            return base > .01 ? z.pnl / base : null
        },
        values = [];
    ls.forEach(x => ms.forEach(m => values.push(calc(x.months[m.month] || {
        pnl: 0,
        startCost: 0,
        endCost: 0
    }))));
    let finiteValues = values.filter(Number.isFinite),
        max = Math.max(.0001, ...finiteValues.map(Math.abs)),
        color = v => !Number.isFinite(v) || !v ? '#19243a' : v > 0 ? `rgba(53,211,158,${.18+.72*Math.min(1,v/max)})` : `rgba(255,105,126,${.18+.72*Math.min(1,-v/max)})`;
    const header = ms.map(x => `<th>${mn(x.month)}</th>`).join('');
    const body = ls.map(line => {
        const cells = ms.map(month => {
            const value = calc(line.months[month.month] || {
                pnl: 0,
                startCost: 0,
                endCost: 0
            });
            const label = value === null ? '—' : metric === 'pct' ? P.format(value) : money.format(value);
            return `<td style="background:${color(value)}" title="${label}">${label}</td>`
        }).join('');
        return `<tr data-capital="${capital(line)}"><td><b>${e(line.ticker)}</b><br><small>${e(line.name)}</small><small class="heat-capital">${line.status==='open'?'Capital actuel':'Capital historique'} : ${money.format(capital(line))}</small></td>${cells}</tr>`
    }).join('');
    document.querySelector('#heatSummary').textContent = `${ls.length.toLocaleString(uiLocale())} ligne(s) affichée(s) sur ${matching.length.toLocaleString(uiLocale())} · triées par capital décroissant`;
    document.querySelector('#heatTable').innerHTML = `<thead><tr><th>Instrument / capital investi</th>${header}</tr></thead><tbody>${body || `<tr><td colspan="${ms.length+1}" class="empty">Aucune position ne correspond aux filtres.</td></tr>`}</tbody>`
}

function positionTradeHistory(line) {
    const groups = new Map();
    S.data.forEach(row => {
        const action = row.Action || '', ticker = row.Ticker || row.ISIN || 'Autres';
        if (ticker !== line.ticker || !['Market buy', 'Market sell'].includes(action)) return;
        const date = String(row['Time (UTC)'] || '').slice(0, 10);
        if (!date) return;
        const key = `${date}|${action}`, quantity = Math.abs(n(row['No. of shares'])),
            total = baseAmount(row, 'Total'), result = action === 'Market sell' ? baseAmount(row, 'Result') : 0,
            rawPrice = n(row['Price / share']), priceCurrency = String(row['Currency (Price / share)'] || '').trim().toUpperCase(),
            group = groups.get(key) || {
                date, action, quantity: 0, total: 0, totalKnown: true, result: 0, resultKnown: true,
                priceWeighted: 0, priceQuantity: 0, priceCurrency, executions: 0
            };
        group.quantity += quantity;
        group.executions++;
        if (total === null) group.totalKnown = false;
        else group.total += Math.abs(total);
        if (action === 'Market sell') {
            if (result === null) group.resultKnown = false;
            else group.result += result
        }
        if (rawPrice > 0 && quantity > 0 && (!group.priceCurrency || group.priceCurrency === priceCurrency)) {
            group.priceCurrency ||= priceCurrency;
            group.priceWeighted += rawPrice * quantity;
            group.priceQuantity += quantity
        }
        groups.set(key, group)
    });
    return [...groups.values()].sort((left, right) => right.date.localeCompare(left.date) || left.action.localeCompare(right.action))
}

function positionTradeHistoryRow(line) {
    const operations = positionTradeHistory(line), buys = operations.filter(item => item.action === 'Market buy').length,
        sells = operations.length - buys;
    const rows = operations.map(item => {
        const isSale = item.action === 'Market sell', averagePrice = item.priceQuantity ? item.priceWeighted / item.priceQuantity : null,
            resultClass = isSale && item.resultKnown ? item.result >= 0 ? 'positive' : 'negative' : '';
        return `<tr>
            <td>${formatDay(item.date)}</td>
            <td><span class="position-operation ${isSale ? 'sell' : 'buy'}">${isSale ? 'Vente' : 'Achat'}</span>${item.executions > 1 ? `<small>${item.executions} exécutions regroupées</small>` : ''}</td>
            <td>${item.totalKnown ? money.format(item.total) : '—'}</td>
            <td>${item.quantity.toLocaleString(uiLocale(), { maximumFractionDigits: 6 })}</td>
            <td>${averagePrice === null ? '—' : apiCurrency(averagePrice, item.priceCurrency || S.baseCurrency)}</td>
            <td class="${resultClass}">${isSale && item.resultKnown ? money.format(item.result) : '—'}</td>
        </tr>`
    }).join('');
    return `<tr class="position-detail-row"><td colspan="10"><div class="position-detail">
        <div class="position-detail-heading"><strong>Historique des achats et ventes</strong><span>${buys} achat(s) · ${sells} vente(s) · regroupés par date</span></div>
        <div class="scroll"><table class="position-operation-table">
            <thead><tr><th>Date</th><th>Opération</th><th>Montant total</th><th>Quantité totale</th><th>Prix moyen exécuté</th><th>Résultat réalisé</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6" class="empty">Aucun achat ou vente documenté.</td></tr>'}</tbody>
        </table></div>
    </div></td></tr>`
}

function positions() {
    let lines = S.a.lines.filter(line =>
        (S.filter === 'all' || line.status === S.filter) &&
        (!S.search || `${line.ticker} ${line.name}`.toLowerCase().includes(S.search))
    );
    lines.sort((left, right) => {
        const value = typeof left[S.sort] === 'string'
            ? left[S.sort].localeCompare(right[S.sort])
            : left[S.sort] - right[S.sort];
        return value * S.dir
    });
    document.querySelector('#lines').innerHTML = lines.map((line, index) => {
        const expanded = S.expandedPositions.has(line.ticker), detailId = `position-detail-${index}`;
        return `<tr class="position-summary-row${expanded ? ' expanded' : ''}" data-position-key="${e(line.ticker)}">
            <td><button class="position-line-toggle" type="button" aria-expanded="${expanded}" aria-controls="${detailId}"><span class="position-chevron" aria-hidden="true">›</span><span><span class="ticker">${e(line.ticker)}</span><span class="name">${e(line.name)}</span></span></button></td>
            <td><span class="badge">${line.status === 'open' ? 'Ouverte' : 'Clôturée'}</span></td>
            <td>${line.qty.toLocaleString(uiLocale(), { maximumFractionDigits: 6 })}</td>
            <td>${line.reliable && line.avg ? money.format(line.avg) : '—'}</td>
            <td>${line.reliable ? money.format(line.cost) : '—'}</td>
            <td>${line.reliable ? money.format(line.bought) : '—'}</td>
            <td>${line.reliable ? money.format(line.sold) : '—'}</td>
            <td>${line.reliable ? money.format(line.income) : '—'}</td>
            <td class="${line.reliable ? line.pnl >= 0 ? 'positive' : 'negative' : ''}">${line.reliable ? money.format(line.pnl) : '—'}</td>
            <td class="${line.reliable ? line.realizedPct >= 0 ? 'positive' : 'negative' : ''}">${percentOrDash(line.realizedPct)}</td>
        </tr>${expanded ? positionTradeHistoryRow(line).replace('class="position-detail-row"', `class="position-detail-row" id="${detailId}"`) : ''}`
    }).join('') || '<tr><td class="empty" colspan="10">Aucune ligne</td></tr>'
}
