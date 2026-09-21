'use strict';

function activityBars(months, key) {
    months = aggregateTimeSeries(months, ['external', 'trades', 'income', 'fees']);
    let svg = document.querySelector('#flowChart'),
        W = 760,
        H = 310,
        p = { l: 53, r: 15, t: 18, b: 38 },
        values = months.map(month => month[key]),
        max = Math.max(0, ...values),
        min = Math.min(0, ...values),
        span = max - min || 1,
        plotHeight = H - p.t - p.b,
        zero = p.t + max / span * plotHeight,
        barWidth = (W - p.l - p.r) / Math.max(1, months.length),
        hover = [],
        output = axes(W, H, p, min, max, value => Math.round(value) + '€') +
            `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    months.forEach((month, index) => {
        const value = month[key],
            height = Math.abs(value) / span * plotHeight,
            x = p.l + index * barWidth + barWidth * .16,
            y = value >= 0 ? zero - height : zero;
        const color = value >= 0 ? '#6ea2ff' : '#ff697e';
        output += `<rect x="${x}" y="${y}" width="${Math.max(3,barWidth*.68)}" height="${Math.max(1,height)}" rx="3" fill="${color}"/><text x="${x+barWidth*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(month)}</text>`;
        hover.push({ x: x + barWidth * .34, y: p.t + (max - value) / span * plotHeight, color, title: intervalLabel(month), rangeStart: month.rangeStart, rangeEnd: month.rangeEnd, rows: [
            { label: 'Flux externes', value: money.format(month.external), color: '#6ea2ff' },
            { label: 'Achats / ventes nets', value: money.format(month.trades), color: '#a88bff' },
            { label: 'Revenus', value: money.format(month.income), color: '#35d39e' },
            { label: 'Frais et taxes', value: money.format(month.fees), color: '#f5b955' }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = output;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function activity() {
    let wanted = new Set(visible().map(x => x.month)),
        months = Object.fromEntries(visible().map(x => [x.month, {
            month: x.month,
            external: 0,
            trades: 0,
            income: 0,
            fees: 0
        }])),
        actions = {},
        sources = {},
        curr = new Set,
        orders = 0,
        buys = 0,
        sells = 0,
        volume = 0,
        fx = 0,
        withholding = 0,
        stamp = 0,
        french = 0,
        ancillary = 0;
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        let a = r.Action || 'Autre',
            total = baseAmount(r, 'Total'),
            mo = months[m];
        actions[a] = (actions[a] || 0) + 1;
        if (r['Currency (Price / share)']) curr.add(r['Currency (Price / share)']);
        let f = Math.abs(baseAmount(r, 'Currency conversion fee') ?? 0),
            w = Math.abs(baseAmount(r, 'Withholding tax') ?? 0),
            st = Math.abs(baseAmount(r, 'Stamp duty reserve tax') ?? 0),
            fr = Math.abs(baseAmount(r, 'French transaction tax') ?? 0),
            other = (a === 'New card cost' ? Math.abs(total ?? 0) : 0) + Math.abs(baseAmount(r, 'Deposit fee') ?? 0);
        fx += f;
        withholding += w;
        stamp += st;
        french += fr;
        ancillary += other;
        mo.fees += f + w + st + fr + other;
        if (a === 'Market buy') {
            orders++;
            buys++;
            if (total !== null) {
                volume += total;
                mo.trades -= total
            }
        } else if (a === 'Market sell') {
            orders++;
            sells++;
            if (total !== null) {
                volume += total;
                mo.trades += total
            }
        } else if (a === 'Deposit' || a === 'Withdrawal' || a === 'Card debit') {
            const flow = signedExternalFlow(r);
            if (flow !== null) mo.external += flow
        }
        if (/Dividend|Interest|cashback/i.test(a)) {
            if (total === null) return;
            mo.income += total;
            let type = /Dividend/i.test(a) ? 'dividend' : 'interest',
                t = r.Ticker || (/cashback/i.test(a) ? 'Cashback' : 'Trésorerie'),
                x = sources[t] ??= {
                    ticker: t,
                    name: r.Name || t,
                    count: 0,
                    total: 0,
                    tax: 0,
                    type
                };
            x.count++;
            x.total += total;
            x.tax += w;
            sources[t] = x
        }
    });
    let fees = fx + withholding + stamp + french + ancillary;
    document.querySelector('#turnover').textContent = money.format(volume);
    document.querySelector('#fees').textContent = money.format(fees);
    document.querySelector('#feeRate').textContent = volume ? `${(fees/volume*100).toFixed(3)} % du volume` : '—';
    document.querySelector('#orders').textContent = orders.toLocaleString('fr-FR');
    document.querySelector('#buySellCount').textContent = `${buys} achats · ${sells} ventes`;
    document.querySelector('#currencies').textContent = curr.size;
    let grouped = {
        Achats: buys,
        Ventes: sells,
        Dividendes: 0,
        Intérêts: 0,
        Flux: 0,
        Autres: 0
    };
    Object.entries(actions).forEach(([a, c]) => {
        if (/Dividend/i.test(a)) grouped.Dividendes += c;
        else if (/Interest|cashback/i.test(a)) grouped['Intérêts'] += c;
        else if (/Deposit|Withdrawal|Card debit/i.test(a)) grouped.Flux += c;
        else if (a !== 'Market buy' && a !== 'Market sell') grouped.Autres += c
    });
    let mx = Math.max(...Object.values(grouped), 1);
    document.querySelector('#actionsBreakdown').innerHTML = Object.entries(grouped).map(([k, v], i) => `<div class="alloc-row"><div class="alloc-name"><span>${k}</span><span>${v}</span></div><div class="track"><div class="fill" style="width:${v/mx*100}%;background:${C[i%C.length]}"></div></div></div>`).join('');
    let filter = document.querySelector('#incomeFilter').value,
        src = Object.values(sources).filter(x => filter === 'all' || x.type === filter).sort((a, b) => b.total - a.total),
        sum = src.reduce((s, x) => s + x.total, 0);
    document.querySelector('#incomeRows').innerHTML = src.map(x => `<tr><td><b>${e(x.ticker)}</b></td><td>${e(x.name)}</td><td>${x.count}</td><td>${money.format(x.total)}</td><td>${money.format(x.tax)}</td><td>${sum?(x.total/sum*100).toFixed(1):0} %</td></tr>`).join('') || '<tr><td colspan="6" class="empty">Aucun revenu</td></tr>';
    let costs = [
            ['Conversion de devises', fx],
            ['Retenues à la source', withholding],
            ['Stamp duty', stamp],
            ['Taxe française', french],
            ['Autres coûts explicites', ancillary]
        ],
        cm = Math.max(...costs.map(x => x[1]), 1);
    document.querySelector('#costBreakdown').innerHTML = costs.map(([k, v], i) => `<div class="alloc-row"><div class="alloc-name"><span>${k}</span><span>${money.format(v)}</span></div><div class="track"><div class="fill" style="width:${v/cm*100}%;background:${C[(i+3)%C.length]}"></div></div></div>`).join('');
    document.querySelector('#activityPeriod').textContent = visiblePeriodLabel();
    activityBars(Object.values(months), document.querySelector('#flowMetric').value)
}

function cardCategory(label) {
    const value = String(label || '').toLowerCase();
    const categories = [
        ['Alimentation', /carrefour|auchan|leclerc|intermarch|monoprix|lidl|aldi|casino|supermarch|grocery|market/],
        ['Restaurants', /restaurant|cafe|café|bar\b|uber eats|deliveroo|just eat|mcdonald|burger|pizza|bakery|boulanger/],
        ['Transport', /sncf|ratp|uber\b|bolt\b|taxi|parking|péage|peage|totalenergies|shell|esso|bp\b/],
        ['Abonnements', /netflix|spotify|amazon prime|disney|apple\.com|google|microsoft|adobe|subscription/],
        ['Shopping', /amazon|zalando|ikea|decathlon|fnac|darty|zara|h&m|uniqlo|shopping/],
        ['Voyages', /hotel|booking|airbnb|air france|easyjet|ryanair|transavia|expedia/],
        ['Santé', /pharmacie|pharmacy|doctolib|medical|optique|optical/]
    ];
    return categories.find(([, pattern]) => pattern.test(value))?.[0] || 'Autres'
}

function cardMerchant(row) {
    const candidates = [row.Merchant, row['Merchant name'], row['Merchant Name'], row.Name, row.Notes, row.Description, row.Reference];
    return candidates.map(value => String(value || '').trim()).find(Boolean) || 'Commerçant non renseigné'
}

function cardDescription(row, merchant) {
    const candidates = [row.Notes, row.Description, row.Reference, row.Name];
    return candidates.map(value => String(value || '').trim()).find(value => value && value !== merchant) || ''
}

function cardAmount(row) {
    if (!String(row.Total || '').trim()) return null;
    const value = baseAmount(row, 'Total');
    return value === null ? null : Math.abs(value)
}

function renderCardDashboard() {
    const root = document.querySelector('#card');
    if (!root) return;
    const months = new Set((S.a ? visible() : []).map(item => item.month)),
        inPeriod = row => !months.size || months.has(String(row['Time (UTC)'] || '').slice(0, 7)),
        relevant = S.data.filter(row => inPeriod(row) && (row.Action === 'Card debit' || row.Action === 'New card cost' || /cashback/i.test(row.Action || ''))),
        purchases = relevant.filter(row => row.Action === 'Card debit'),
        cashbacks = relevant.filter(row => /cashback/i.test(row.Action || '')),
        fees = relevant.filter(row => row.Action === 'New card cost'),
        knownPurchases = purchases.map(row => ({ row, amount: cardAmount(row), merchant: cardMerchant(row) })).filter(item => item.amount !== null),
        knownCashbacks = cashbacks.map(row => cardAmount(row)).filter(value => value !== null),
        knownFees = fees.map(row => cardAmount(row)).filter(value => value !== null),
        spend = knownPurchases.reduce((sum, item) => sum + item.amount, 0),
        cashback = knownCashbacks.reduce((sum, value) => sum + value, 0),
        feeTotal = knownFees.reduce((sum, value) => sum + value, 0),
        unknownAmounts = relevant.length - knownPurchases.length - knownCashbacks.length - knownFees.length,
        identifiedMerchants = knownPurchases.filter(item => item.merchant !== 'Commerçant non renseigné').length,
        activeDays = new Set(purchases.map(row => String(row['Time (UTC)'] || '').slice(0, 10)).filter(Boolean)).size;

    document.querySelector('#cardPeriod').textContent = S.a ? visiblePeriodLabel() : 'Aucune période';
    document.querySelector('#cardSpend').textContent = purchases.length ? money.format(spend) : '—';
    document.querySelector('#cardSpendCount').textContent = `${purchases.length} paiement(s)`;
    document.querySelector('#cardCashback').textContent = cashbacks.length ? money.format(cashback) : money.format(0);
    document.querySelector('#cardCashbackCount').textContent = `${cashbacks.length} versement(s)`;
    document.querySelector('#cardNetCost').textContent = relevant.length ? money.format(spend + feeTotal - cashback) : '—';
    document.querySelector('#cardCashbackRate').textContent = spend ? P.format(cashback / spend) : '—';
    document.querySelector('#cardAverageSpend').textContent = knownPurchases.length ? money.format(spend / knownPurchases.length) : '—';
    document.querySelector('#cardActiveDays').textContent = activeDays ? activeDays.toLocaleString('fr-FR') : '—';
    document.querySelector('#cardFrequency').textContent = activeDays ? `${(purchases.length / activeDays).toLocaleString('fr-FR',{maximumFractionDigits:1})} paiement(s) par jour actif` : 'Aucune utilisation';

    const status = document.querySelector('#cardDataStatus'), message = document.querySelector('#cardDataMessage');
    if (!relevant.length) {
        status.textContent = 'Aucune opération';
        status.className = 'quality-status info';
        message.textContent = 'Aucune opération carte ou cashback dans la période affichée.'
    } else if (unknownAmounts) {
        status.textContent = 'Données partielles';
        status.className = 'quality-status warn';
        message.textContent = `${unknownAmounts} montant(s) sont exclus faute de devise ou de conversion fiable. ${identifiedMerchants}/${purchases.length} commerçant(s) sont identifiables.`
    } else {
        status.textContent = 'Données disponibles';
        status.className = 'quality-status ok';
        message.textContent = `${relevant.length} opération(s) détectée(s), dont ${identifiedMerchants}/${purchases.length} paiement(s) avec un libellé identifiable.`
    }

    const byMonth = new Map();
    relevant.forEach(row => {
        const month = String(row['Time (UTC)'] || '').slice(0, 7);
        if (!month) return;
        const item = byMonth.get(month) || { month, spend: 0, cashback: 0, fees: 0 };
        const amount = cardAmount(row);
        if (amount === null) return;
        if (row.Action === 'Card debit') item.spend += amount;
        else if (row.Action === 'New card cost') item.fees += amount;
        else item.cashback += amount;
        byMonth.set(month, item)
    });
    const monthly = [...byMonth.values()].sort((left, right) => left.month.localeCompare(right.month)),
        monthlyMax = Math.max(1, ...monthly.map(item => item.spend));
    document.querySelector('#cardMonthlyChart').innerHTML = monthly.length ? monthly.map(item => {
        const net = item.spend + item.fees - item.cashback, height = Math.max(3, item.spend / monthlyMax * 100);
        return `<div class="card-month" title="${e(mn(item.month))} · ${e(money.format(item.spend))}"><div class="card-bar-space"><i style="height:${height}%"></i></div><b>${e(money.format(item.spend))}</b><span>${e(mn(item.month))}</span><small>Net ${e(money.format(net))}</small></div>`
    }).join('') : '<div class="empty">Aucune dépense carte sur la période.</div>';

    const categoryTotals = new Map(), merchantTotals = new Map();
    knownPurchases.forEach(item => {
        const category = cardCategory(`${item.merchant} ${item.row.Notes || ''} ${item.row.Description || ''}`);
        categoryTotals.set(category, (categoryTotals.get(category) || 0) + item.amount);
        merchantTotals.set(item.merchant, (merchantTotals.get(item.merchant) || 0) + item.amount)
    });
    const renderBreakdown = (selector, entries) => {
        const sorted = [...entries].sort((left, right) => right[1] - left[1]), maximum = Math.max(1, ...sorted.map(item => item[1]));
        document.querySelector(selector).innerHTML = sorted.length ? sorted.slice(0, 8).map(([label, value], index) => `<div class="alloc-row"><div class="alloc-name"><span><i class="dot" style="background:${C[index%C.length]}"></i>${e(label)}</span><span>${e(money.format(value))}</span></div><div class="track"><div class="fill" style="width:${value/maximum*100}%;background:${C[index%C.length]}"></div></div></div>`).join('') : '<div class="empty">Aucune information disponible.</div>'
    };
    renderBreakdown('#cardCategories', categoryTotals);
    renderBreakdown('#cardMerchants', merchantTotals);

    const transactions = relevant.map(row => {
        const amount = cardAmount(row), merchant = cardMerchant(row), purchase = row.Action === 'Card debit', reward = /cashback/i.test(row.Action || '');
        return { row, amount, merchant, description: cardDescription(row, merchant), category: purchase ? cardCategory(`${merchant} ${row.Notes || ''} ${row.Description || ''}`) : '—', type: purchase ? 'Paiement' : reward ? 'Cashback' : 'Frais de carte' }
    }).sort((left, right) => String(right.row['Time (UTC)'] || '').localeCompare(String(left.row['Time (UTC)'] || '')));
    document.querySelector('#cardTransactionCount').textContent = `${transactions.length} opération(s)`;
    document.querySelector('#cardTransactionRows').innerHTML = transactions.slice(0, 50).map(item => `<tr><td>${formatDay(item.row['Time (UTC)'])}</td><td><span class="card-kind ${item.type === 'Cashback' ? 'reward' : item.type === 'Paiement' ? 'payment' : 'fee'}">${e(item.type)}</span></td><td><b>${e(item.merchant)}</b>${item.description ? `<small>${e(item.description)}</small>` : ''}</td><td>${e(item.category)}</td><td class="${item.type === 'Cashback' ? 'positive' : 'negative'}">${item.amount === null ? 'Non calculable' : `${item.type === 'Cashback' ? '+' : '−'}${e(money.format(item.amount))}`}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">Aucune opération carte sur la période.</td></tr>';
    maskPrivateValues()
}
