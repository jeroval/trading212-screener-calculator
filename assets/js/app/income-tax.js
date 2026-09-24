'use strict';

function seriesBars(selector, a, key, color = '#6ea2ff') {
    a = aggregateTimeSeries(a, [key]);
    let svg = document.querySelector(selector),
        W = 760,
        H = 310,
        p = {
            l: 53,
            r: 15,
            t: 18,
            b: 38
        },
        v = a.map(x => x[key]),
        max = Math.max(1, ...v),
        min = Math.min(0, ...v),
        span = max - min || 1,
        ph = H - p.t - p.b,
        zero = p.t + max / span * ph,
        bw = (W - p.l - p.r) / Math.max(1, a.length),
        hover = [],
        s = axes(W, H, p, min, max, x => Math.round(x) + '€') + `<line x1="${p.l}" y1="${zero}" x2="${W-p.r}" y2="${zero}" stroke="#8c9ab4"/>`;
    a.forEach((x, i) => {
        let z = x[key],
            h = Math.abs(z) / span * ph,
            X = p.l + i * bw + bw * .16,
            Y = z >= 0 ? zero - h : zero;
        const itemColor = z < 0 ? '#ff697e' : color,
            labels = { all: 'Tous les coûts', fx: 'Conversion', withholding: 'Retenues', taxes: 'Taxes', other: 'Autres coûts', value: 'Dividendes' };
        s += `<rect x="${X}" y="${Y}" width="${Math.max(3,bw*.68)}" height="${Math.max(1,h)}" rx="3" fill="${itemColor}"/><text x="${X+bw*.34}" y="${H-12}" text-anchor="middle" fill="#7e8caa" font-size="10">${intervalLabel(x)}</text>`;
        hover.push({ x: X + bw * .34, y: p.t + (max - z) / span * ph, color: itemColor, title: intervalLabel(x), rangeStart: x.rangeStart, rangeEnd: x.rangeEnd, rows: [
            { label: labels[key] || 'Valeur', value: money.format(z), color: itemColor }
        ] })
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = s;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b })
}

function toEur(r, col) {
    return baseAmount(r, col)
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
        fxOps = 0;
    S.data.forEach(r => {
        let m = (r['Time (UTC)'] || '').slice(0, 7);
        if (!wanted.has(m)) return;
        let f = Math.abs(baseAmount(r, 'Currency conversion fee') ?? 0),
            w = Math.abs(toEur(r, 'Withholding tax') ?? 0),
            t = Math.abs(toEur(r, 'Stamp duty reserve tax') ?? 0) + Math.abs(toEur(r, 'French transaction tax') ?? 0),
            extra = (r.Action === 'New card cost' ? Math.abs(baseAmount(r, 'Total') ?? 0) : 0) + Math.abs(baseAmount(r, 'Deposit fee') ?? 0);
        fx += f;
        withholding += w;
        taxes += t;
        other += extra;
        if (f) fxOps++;
        months[m].fx += f;
        months[m].withholding += w;
        months[m].taxes += t;
        months[m].other += extra;
        months[m].all += f + w + t + extra;
        if (/Market buy|Market sell/.test(r.Action)) {
            let total = baseAmount(r, 'Total'),
                code = r['Currency (Price / share)'] || 'EUR',
                rate = n(r['Exchange rate']),
                x = curr[code] ??= {
                    code,
                    count: 0,
                    buy: 0,
                    sell: 0,
                    rates: [],
                    fees: 0
                };
            x.count++;
            if (total !== null && r.Action === 'Market buy') x.buy += total;
            else if (total !== null) x.sell += total;
            if (rate) x.rates.push(rate);
            x.fees += f;
            curr[code] = x;
            if (total !== null) volume += total
        }
    });
    let all = fx + withholding + taxes + other;
    document.querySelector('#allCosts').textContent = money.format(all);
    document.querySelector('#fxCosts').textContent = money.format(fx);
    document.querySelector('#fxOperations').textContent = `${fxOps} opérations facturées`;
    document.querySelector('#withholdingCosts').textContent = money.format(withholding);
    document.querySelector('#transactionTaxes').textContent = money.format(taxes);
    document.querySelector('#totalCostRate').textContent = volume ? (all / volume * 100).toFixed(3) + ' %' : '—';
    document.querySelector('#costPeriod').textContent = visiblePeriodLabel();
    let types = [
            ['Conversion', fx],
            ['Retenues', withholding],
            ['Taxes de transaction', taxes],
            ['Carte et frais de dépôt', other]
        ],
        max = Math.max(1, ...types.map(x => x[1]));
    document.querySelector('#costTypes').innerHTML = types.map(([label, value], i) => `<div class="alloc-row"><div class="alloc-name"><span>${label}</span><span>${money.format(value)}</span></div><div class="track"><div class="fill" style="width:${value/max*100}%;background:${C[(i+2)%C.length]}"></div></div></div>`).join('');
    document.querySelector('#currencyRows').innerHTML = Object.values(curr).sort((a, b) => b.buy + b.sell - a.buy - a.sell).map(x => {
        let avg = x.rates.length ? x.rates.reduce((s, v) => s + v, 0) / x.rates.length : 0;
        return `<tr><td><b>${e(x.code)}</b></td><td>${x.count}</td><td>${money.format(x.buy)}</td><td>${money.format(x.sell)}</td><td>${avg.toFixed(4)}</td><td>${x.rates.length?Math.min(...x.rates).toFixed(4):'—'}</td><td>${x.rates.length?Math.max(...x.rates).toFixed(4):'—'}</td><td>${money.format(x.fees)}</td></tr>`
    }).join('');
    seriesBars('#costChart', Object.values(months), document.querySelector('#costMetric').value, '#f5b955')
}

function dividendsView() {
    let wanted = new Set(visible().map(x => x.month)),
        rate = Math.max(0, Math.min(100, n(document.querySelector('#taxRate').value))) / 100,
        mode = S.taxMode || 'net',
        events = [],
        interestEvents = [];
    S.data.forEach(r => {
        const action = String(r.Action || ''), date = String(r['Time (UTC)'] || ''), month = date.slice(0, 7);
        if (!wanted.has(month)) return;
        if (/Interest/i.test(action)) {
            const amount = baseAmount(r, 'Total');
            if (amount === null) return;
            const type = /^Interest on cash$/i.test(action) ? 'Liquidités' : /^Lending interest$/i.test(action) ? 'Prêt de titres' : 'Autres intérêts';
            interestEvents.push({ date, month, type, amount, instrument: r.Ticker || r.ISIN || r.Name || '—' });
            return
        }
        if (!/Dividend/i.test(action)) return;
        let net = baseAmount(r, 'Total'),
            tax = toEur(r, 'Withholding tax');
        if (net === null || tax === null) return;
        let
            gross = net + tax;
        events.push({
            date: r['Time (UTC)'],
            month: r['Time (UTC)'].slice(0, 7),
            ticker: r.Ticker || r.ISIN || 'Autres',
            name: r.Name || '',
            net,
            tax,
            gross,
            flat: gross * (1 - rate)
        })
    });
    let key = mode === 'gross' ? 'gross' : mode === 'flat' ? 'flat' : 'net',
        months = Object.fromEntries(visible().map(x => [x.month, {
            month: x.month,
            value: 0
        }])),
        payers = {};
    events.forEach(x => {
        months[x.month].value += x[key];
        let p = payers[x.ticker] ??= {
            ticker: x.ticker,
            name: x.name,
            net: 0,
            gross: 0,
            flat: 0,
            count: 0
        };
        p.net += x.net;
        p.gross += x.gross;
        p.flat += x.flat;
        p.count++;
        payers[x.ticker] = p
    });
    let net = events.reduce((s, x) => s + x.net, 0),
        tax = events.reduce((s, x) => s + x.tax, 0),
        gross = net + tax,
        total = events.reduce((s, x) => s + x[key], 0),
        openCost = S.a.lines.filter(x => x.status === 'open').reduce((s, x) => s + x.cost, 0);
    document.querySelector('#dividendModeLabel').textContent = mode === 'gross' ? 'Dividendes bruts estimés' : mode === 'flat' ? 'Après fiscalité simulée' : 'Dividendes nets encaissés';
    document.querySelector('#dividendTotal').textContent = money.format(total);
    document.querySelector('#dividendCount').textContent = `${events.length} paiements · ${visiblePeriodLabel()}`;
    document.querySelector('#dividendGross').textContent = money.format(gross);
    document.querySelector('#dividendTax').textContent = money.format(tax);
    document.querySelector('#withholdingRate').textContent = gross ? `${(tax/gross*100).toFixed(1)} % du brut estimé` : '—';
    document.querySelector('#yieldOnCost').textContent = openCost ? P.format(net / openCost) : '—';
    document.querySelector('#monthlyDividendAvg').textContent = money.format(total / Math.max(1, visible().length));
    document.querySelector('#payerCount').textContent = Object.keys(payers).length;
    let ps = Object.values(payers).sort((a, b) => b[key] - a[key]),
        max = Math.max(1, ...ps.map(x => x[key]));
    document.querySelector('#dividendPayers').innerHTML = ps.slice(0, 12).map((x, i) => `<div class="alloc-row"><div class="alloc-name"><span><b>${e(x.ticker)}</b> · ${x.count} paiements</span><span>${money.format(x[key])}</span></div><div class="track"><div class="fill" style="width:${x[key]/max*100}%;background:${C[i%C.length]}"></div></div></div>`).join('');
    let select = document.querySelector('#dividendTicker'),
        selected = select.value,
        opts = ['<option value="all">Tous les instruments</option>', ...ps.map(x => `<option value="${e(x.ticker)}">${e(x.ticker)}</option>`)];
    select.innerHTML = opts.join('');
    if (ps.some(x => x.ticker === selected)) select.value = selected;
    let filter = select.value;
    document.querySelector('#dividendRows').innerHTML = [...events].filter(x => filter === 'all' || x.ticker === filter).sort((a, b) => b.date.localeCompare(a.date)).map(x => `<tr><td>${new Date(x.date).toLocaleDateString(uiLocale())}</td><td><b>${e(x.ticker)}</b></td><td>${e(x.name)}</td><td>${money.format(x.gross)}</td><td>${money.format(x.tax)}</td><td>${money.format(x.net)}</td><td>${money.format(x.flat)}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">Aucun dividende</td></tr>';
    const interestMonths = Object.fromEntries(visible().map(x => [x.month, { month: x.month, value: 0 }]));
    interestEvents.forEach(event => interestMonths[event.month].value += event.amount);
    const cashInterest = interestEvents.filter(event => event.type === 'Liquidités').reduce((sum, event) => sum + event.amount, 0),
        lendingInterest = interestEvents.filter(event => event.type === 'Prêt de titres').reduce((sum, event) => sum + event.amount, 0),
        otherInterest = interestEvents.filter(event => event.type === 'Autres intérêts').reduce((sum, event) => sum + event.amount, 0),
        interestTotal = cashInterest + lendingInterest + otherInterest;
    document.querySelector('#interestTotal').textContent = money.format(interestTotal);
    document.querySelector('#cashInterestTotal').textContent = money.format(cashInterest);
    document.querySelector('#lendingInterestTotal').textContent = money.format(lendingInterest);
    document.querySelector('#interestCount').textContent = `${interestEvents.length} versement(s) · liquidités + prêt de titres${otherInterest ? ' + autres' : ''}`;
    document.querySelector('#interestRows').innerHTML = [...interestEvents].sort((left, right) => right.date.localeCompare(left.date)).map(event => `<tr><td>${new Date(event.date).toLocaleDateString(uiLocale())}</td><td>${e(event.type)}</td><td>${e(event.instrument)}</td><td>${money.format(event.amount)}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">Aucun intérêt sur la période</td></tr>';
    seriesBars('#dividendChart', Object.values(months), 'value', '#35d39e');
    seriesBars('#interestChart', Object.values(interestMonths), 'value', '#6ea2ff')
}

function taxData() {
    let year = document.querySelector('#taxYear').value,
        sales = [],
        divNet = 0,
        divTax = 0,
        interest = 0,
        excluded = 0;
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
                divNet += net;
                divTax += tax
            }
        } else if (/Interest/i.test(r.Action)) {
            const value = baseAmount(r, 'Total');
            if (value === null) excluded++;
            else interest += value
        }
    });
    let gains = sales.reduce((s, x) => s + Math.max(0, x.result), 0),
        losses = Math.abs(sales.reduce((s, x) => s + Math.min(0, x.result), 0));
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
        excluded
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
