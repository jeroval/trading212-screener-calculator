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
    const snapshotMode = document.querySelector('#lineMetric')?.value === 'snapshot', current = snapshotMode ? snapshotChartPoints() : visible();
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
    if (label) label.textContent = `${visiblePeriodLabel()} · ${S.interval === 'month' ? 'mensuel' : S.interval === 'quarter' ? 'trimestriel' : 'annuel'}`;
    if (back) back.hidden = !S.rangeHistory.length
}

function visiblePeriodLabel() {
    const months = S.a?.months?.length ? visible() : snapshotChartPoints();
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
        tooltip.innerHTML = `<b>${e(point.title)}</b>${point.rows.map(row => `<span><i style="background:${row.color || point.color || '#6ea2ff'}"></i>${e(row.label)}<strong>${e(row.value)}</strong></span>`).join('')}`;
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

function rawSnapshotPoints() {
    if (S.activeSource !== 'api') return [];
    const snapshots = Array.isArray(S.live?.snapshots) ? [...S.live.snapshots] : [], byDay = new Map();
    snapshots.sort((a, b) => String(a.syncedAt || a.date).localeCompare(String(b.syncedAt || b.date))).forEach(item => {
        const day = String(item.date || item.syncedAt || '').slice(0, 10), value = finiteApiNumber(item.totalValue);
        if (day && value !== null) byDay.set(day, { ...item, date: day, month: day.slice(0, 7) })
    });
    return [...byDay.values()]
}

function snapshotChartPoints() {
    let points = rawSnapshotPoints();
    if (S.customRange) points = points.filter(item => item.month >= S.customRange.start && item.month <= S.customRange.end);
    else if (S.range === 'ytd' && points.length) {
        const year = points.at(-1).date.slice(0, 4);
        points = points.filter(item => item.date.startsWith(year))
    } else if (S.range !== 'max' && Number(S.range) > 0 && points.length) {
        const months = [...new Set(points.map(item => item.month))], retained = new Set(months.slice(-Number(S.range)));
        points = points.filter(item => retained.has(item.month))
    }
    const grouped = new Map();
    points.forEach(item => {
        const key = S.interval === 'year' ? item.month.slice(0, 4) : S.interval === 'quarter' ? `${item.month.slice(0,4)}-Q${Math.floor((+item.month.slice(5,7)-1)/3)+1}` : item.month;
        const previous = grouped.get(key), rangeStart = previous?.rangeStart || item.month;
        grouped.set(key, {
            ...item,
            key,
            rangeStart,
            rangeEnd: item.month,
            label: S.interval === 'year' ? key : S.interval === 'quarter' ? `T${key.at(-1)} ${key.slice(0,4)}` : mn(item.month)
        })
    });
    return [...grouped.values()]
}

function renderCapitalChartForAvailableSource() {
    const selector = document.querySelector('#lineMetric'), svg = document.querySelector('#capitalChart');
    if (!selector || !svg) return;
    renderSourceAwareInterface();
    const hasCsv = Boolean(S.a?.months?.length), hasApi = rawSnapshotPoints().length > 0;
    [...selector.options].forEach(option => {
        const csvOption = option.value !== 'snapshot';
        option.disabled = csvOption ? !hasCsv : !hasApi
    });
    const selectedAvailable = selector.value === 'snapshot' ? hasApi : hasCsv;
    if (S.capitalSourceAuto || !selectedAvailable) selector.value = hasCsv ? 'capital' : hasApi ? 'snapshot' : 'capital';
    if (!hasCsv && hasApi) {
        const months = new Set(rawSnapshotPoints().map(item => item.month)).size, zoom = document.querySelector('#zoom');
        zoom.max = Math.max(3, months);
        zoom.value = Math.min(Number(S.range) || months, Math.max(3, months))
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

function renderCapitalSeriesLegend(selectedKey) {
    const target = document.querySelector('#capitalSeriesLegend');
    if (!target) return;
    const history = S.a ? periodChartMonths() : [], snapshot = snapshotChartPoints().at(-1), latest = history.at(-1),
        historicalValue = (field, documentedField) => latest ? latest[field] ?? latest[documentedField] : null,
        rows = [
            { key: 'capital', label: 'Capital reconstitué · fin de période', help: 'Valeur comptable reconstituée à la fin de la période affichée : flux externes cumulés depuis l’origine plus résultats documentés. Ce n’est pas une valorisation historique de marché.', value: historicalValue('capital', 'capitalDocumented'), period: latest ? intervalLabel(latest) : '', currency: S.baseCurrency },
            { key: 'contrib', label: 'Flux externes nets · période', help: 'Dépôts moins retraits et paiements par carte dans la période actuellement sélectionnée.', value: latest?.contrib, period: latest ? intervalLabel(latest) : '', currency: S.baseCurrency },
            { key: 'pnl', label: 'Résultat documenté · période', help: 'Résultats de ventes, dividendes, intérêts et cashback, diminués des frais documentés dans la période sélectionnée. Le latent des positions ouvertes est exclu.', value: historicalValue('pnlCum', 'pnlDocumentedCum'), period: latest ? intervalLabel(latest) : '', currency: S.baseCurrency },
            { key: 'snapshot', label: 'Valeur du portefeuille', help: 'Dernière valeur totale enregistrée par l’API : positions ouvertes valorisées au marché plus trésorerie.', value: finiteApiNumber(snapshot?.totalValue), period: snapshot ? formatDay(snapshot.date) : '', currency: snapshot?.currency || S.live?.account?.currency || 'EUR' }
        ].filter(row => Number.isFinite(row.value));
    target.innerHTML = rows.length ? rows.map(row => `<div class="capital-series-row${row.key === selectedKey ? ' selected' : ''}"><span><span class="metric-label">${e(row.label)} ${metricInfoButton(row.label, row.help)}</span><small>${e(row.period)}</small></span><strong>${apiCurrency(row.value, row.currency)}</strong></div>`).join('') : '<div class="empty">Aucune valeur disponible</div>'
}

function line() {
    let svg = document.querySelector('#capitalChart'), selector = document.querySelector('#lineMetric'),
        key = selector.value,
        a = key === 'snapshot' ? snapshotChartPoints() : S.a ? periodChartMonths() : [],
        W = 760,
        H = 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        get = x => key === 'pnl' ? x.pnlCum ?? x.pnlDocumentedCum : key === 'capital' ? x.capital ?? x.capitalDocumented : key === 'snapshot' ? finiteApiNumber(x.totalValue) : x[key],
        subtitle = document.querySelector('#capitalChartSubtitle'), profile = sourceProfile(), historySource = profile.apiOnly ? 'l’historique API' : 'la couverture CSV importée';
    renderCapitalSeriesLegend(key);
    if (subtitle) subtitle.textContent = key === 'snapshot' ? 'Valorisations exactes enregistrées par les instantanés API — aucun historique de cours n’est inventé' : `Apports et résultats documentés dans ${historySource}`;
    if (!a.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = `<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">${key === 'snapshot' ? 'Aucun instantané API dans la période affichée' : profile.apiOnly ? 'Aucune donnée historique API dans la période affichée' : 'Aucune donnée CSV dans la période affichée'}</text>`;
        disableChartHover(svg);
        return
    }
    let
        v = a.map(get).filter(Number.isFinite);
    if (!v.length) {
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.innerHTML = '<text x="380" y="155" text-anchor="middle" fill="#8e9dbb" font-size="13">Cumul non calculable : conversion ou historique manquant</text>';
        disableChartHover(svg);
        return
    }
    let
        max = Math.max(1, ...v),
        min = Math.min(0, ...v),
        span = max - min,
        X = i => p.l + i * (W - p.l - p.r) / Math.max(1, a.length - 1),
        Y = z => p.t + (max - z) / span * (H - p.t - p.b),
        known = a.map((item, index) => ({ item, index, value: get(item) })).filter(point => Number.isFinite(point.value)),
        pts = known.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        allKnown = known.length === a.length,
        partialStart = ['capital', 'pnl'].includes(key) ? a.findIndex(item => item.cumulativeReliable === false) : -1,
        partial = partialStart >= 0,
        exactPoints = known.filter(point => !partial || point.index < partialStart),
        partialPoints = partial ? known.filter(point => point.index >= Math.max(0, partialStart - 1)) : [],
        exactPath = exactPoints.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        partialPath = partialPoints.map(point => `${X(point.index)},${Y(point.value)}`).join(' '),
        s = axes(W, H, p, min, max, x => Math.round(x) + '€')
            + (!partial && allKnown ? `<polygon points="${p.l},${H-p.b} ${pts} ${X(a.length-1)},${H-p.b}" fill="#6ea2ff18"/>` : '')
            + (exactPath ? `<polyline points="${exactPath}" fill="none" stroke="#6ea2ff" stroke-width="3"/>` : '')
            + (partialPath ? `<polyline points="${partialPath}" fill="none" stroke="#f5b955" stroke-width="3" stroke-dasharray="7 5"/>` : '');
    if (partial) {
        if (subtitle) subtitle.textContent += ` · cumul documenté partiel (${S.a.excludedAmounts} montant(s) exclu(s))`;
        s += `<text x="${W-p.r}" y="${p.t+11}" text-anchor="end" fill="#f5b955" font-size="10">Courbe partielle : ${S.a.excludedAmounts} montant(s) exclu(s)</text>`;
        dashboardLog('warning', 'chart_partial_data', `${S.a.excludedAmounts} montant(s) non convertibles ; cumul documenté affiché en pointillés`, 'summary.capital')
    } else if (!allKnown) {
        s += `<text x="${W-p.r}" y="${p.t+11}" text-anchor="end" fill="#f5b955" font-size="10">Courbe interrompue : donnée non convertible</text>`;
        dashboardLog('warning', 'chart_incomplete_data', 'Au moins un point du graphique ne peut pas être calculé', 'summary.capital')
    }
    const labelStep = Math.max(1, Math.ceil(a.length / 12));
    a.forEach((x, i) => {
        const partialPoint = partial && i >= partialStart, color = partialPoint ? '#f5b955' : '#6ea2ff';
        if (Number.isFinite(get(x))) s += `<circle cx="${X(i)}" cy="${Y(get(x))}" r="4" fill="#121b2c" stroke="${color}" stroke-width="2"/>`;
        if (i % labelStep === 0 || i === a.length - 1) s += `<text x="${X(i)}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, known.map(({ item: x, index: i }) => ({ x: X(i), y: Y(get(x)), color: partial && i >= partialStart ? '#f5b955' : '#6ea2ff', title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: key === 'snapshot' ? [
        { label: 'Valeur totale', value: apiCurrencyOrDash(get(x), x.currency || 'EUR'), color: '#6ea2ff' },
        { label: 'Positions', value: apiCurrencyOrDash(x.investments?.currentValue, x.currency || 'EUR') },
        { label: 'Trésorerie', value: apiCurrencyOrDash(x.cashAvailable, x.currency || 'EUR') },
        { label: 'Latent', value: apiCurrencyOrDash(x.investments?.unrealizedProfitLoss, x.currency || 'EUR'), color: finiteApiNumber(x.investments?.unrealizedProfitLoss) >= 0 ? '#35d39e' : '#ff697e' }
    ] : [
        { label: key === 'capital' ? profile.apiOnly ? 'Capital reconstitué API' : 'Capital reconstitué CSV' : key === 'pnl' ? 'Résultat documenté · période' : 'Flux externes nets · période', value: money.format(get(x)), color: '#6ea2ff' },
        { label: profile.apiOnly ? 'Capital reconstitué API' : 'Capital reconstitué CSV', value: Number.isFinite(x.capital) ? money.format(x.capital) : `${money.format(x.capitalDocumented)} documentés` },
        { label: 'Résultat documenté · période', value: Number.isFinite(x.pnlCum) ? money.format(x.pnlCum) : `${money.format(x.pnlDocumentedCum)} documentés` },
        { label: 'Flux externes nets · période', value: money.format(x.contrib) },
        ...(x.cumulativeReliable === false ? [{ label: 'Fiabilité', value: 'Partiel · montant(s) exclu(s)', color: '#f5b955' }] : [])
    ] })), { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function allocationSource() {
    if (S.activeSource === 'api' && S.live?.connected && Array.isArray(S.live.positions)) {
        const metadata = metadataByTicker(), positions = S.live.positions.map(position => {
            const instrument = position.instrument || {}, ticker = String(instrument.ticker || instrument.isin || '—'),
                details = metadata.get(ticker) || instrument;
            return {
                ticker,
                name: String(details.name || instrument.name || ticker),
                value: finiteApiNumber(position.walletImpact?.currentValue)
            }
        }).filter(position => position.value !== null && position.value > .01);
        if (positions.length) return { positions, basis: 'Valeurs de marché actuelles · source Trading 212' }
    }
    return {
        positions: (S.a?.lines || []).filter(line => line.reliable && line.status === 'open' && line.cost > .01).map(line => ({
            ticker: String(line.ticker || '—'),
            name: String(line.name || line.ticker || '—'),
            value: line.cost
        })),
        basis: 'Coût restant reconstitué · approximation sans valeur de marché'
    }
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
        total = positions.reduce((sum, position) => sum + position.value, 0), target = document.querySelector('#allocationTreemap');
    document.querySelector('#allocationBasis').textContent = source.basis;
    if (!target || !total) {
        if (target) target.innerHTML = '<div class="empty">Aucune position ouverte</div>';
        return
    }
    target.innerHTML = treemapLayout(positions).map((position, index) => {
        const weight = position.value / total, area = position.width * position.height,
            density = area < 350 ? ' micro' : area < 700 ? ' compact' : '',
            label = `${position.name} (${position.ticker}) · ${(weight * 100).toFixed(1)} %`;
        return `<div class="allocation-tile${density}" role="listitem" tabindex="0" aria-label="${e(label)}" title="${e(label)}" style="left:${position.x}%;top:${position.y}%;width:${position.width}%;height:${position.height}%;--tile-color:${C[index%C.length]}"><strong>${e(position.ticker)}</strong><span class="allocation-tile-weight">${(weight*100).toFixed(1)} %</span><small>${e(position.name)}</small></div>`
    }).join('')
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
    document.querySelector('#lines').innerHTML = lines.map(line => `
        <tr>
            <td><div class="ticker">${e(line.ticker)}</div><div class="name">${e(line.name)}</div></td>
            <td><span class="badge">${line.status === 'open' ? 'Ouverte' : 'Clôturée'}</span></td>
            <td>${line.qty.toLocaleString(uiLocale(), { maximumFractionDigits: 6 })}</td>
            <td>${line.reliable && line.avg ? money.format(line.avg) : '—'}</td>
            <td>${line.reliable ? money.format(line.cost) : '—'}</td>
            <td>${line.reliable ? money.format(line.bought) : '—'}</td>
            <td>${line.reliable ? money.format(line.sold) : '—'}</td>
            <td>${line.reliable ? money.format(line.income) : '—'}</td>
            <td class="${line.reliable ? line.pnl >= 0 ? 'positive' : 'negative' : ''}">${line.reliable ? money.format(line.pnl) : '—'}</td>
            <td class="${line.reliable ? line.realizedPct >= 0 ? 'positive' : 'negative' : ''}">${percentOrDash(line.realizedPct)}</td>
        </tr>
    `).join('') || '<tr><td class="empty" colspan="10">Aucune ligne</td></tr>'
}
