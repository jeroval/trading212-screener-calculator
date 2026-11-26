'use strict';

const CARD_EXPORTED_CATEGORIES = Object.freeze({
    RETAIL_STORES: 'Commerces',
    BUSINESS_SERVICES: 'Services professionnels',
    RESTAURANTS: 'Restaurants',
    GROCERIES: 'Alimentation',
    TRANSPORTATION: 'Transports',
    TRANSPORTATION_SERVICES: 'Transports',
    TRAVEL: 'Voyages',
    ENTERTAINMENT: 'Loisirs',
    HEALTH: 'Santé',
    HEALTHCARE: 'Santé',
    UTILITIES: 'Services essentiels',
    FINANCIAL_SERVICES: 'Services financiers',
    CASH_WITHDRAWAL: 'Retraits',
    OTHER: 'Autres'
});

function cardEstimatedCategory(label) {
    const value = String(label || '').toLowerCase(), categories = [
        ['Alimentation', /carrefour|auchan|leclerc|intermarch|monoprix|lidl|aldi|casino|supermarch|grocery|market/],
        ['Restaurants', /restaurant|cafe|café|bar\b|uber eats|deliveroo|just eat|mcdonald|burger|pizza|bakery|boulanger/],
        ['Transports', /sncf|ratp|uber\b|bolt\b|taxi|parking|péage|peage|totalenergies|shell|esso|bp\b/],
        ['Abonnements', /netflix|spotify|amazon prime|disney|apple\.com|google|microsoft|adobe|subscription/],
        ['Shopping', /amazon|zalando|ikea|decathlon|fnac|darty|zara|h&m|uniqlo|shopping/],
        ['Voyages', /hotel|booking|airbnb|air france|easyjet|ryanair|transavia|expedia/],
        ['Santé', /pharmacie|pharmacy|doctolib|medical|optique|optical/]
    ];
    return categories.find(([, pattern]) => pattern.test(value))?.[0] || null
}

function cardCategory(row, merchant = '') {
    const exported = String(row['Merchant category'] || '').trim().toUpperCase();
    if (exported) {
        const knownLabel = CARD_EXPORTED_CATEGORIES[exported], readable = exported.toLowerCase().split('_')
            .map(word => word ? word[0].toUpperCase() + word.slice(1) : '').join(' ');
        return { label: knownLabel || readable, source: 'exported', noTranslate: !knownLabel }
    }
    const estimated = cardEstimatedCategory(`${merchant} ${row.Notes || ''} ${row.Description || ''}`);
    return estimated
        ? { label: estimated, source: 'estimated', noTranslate: false }
        : { label: 'Non classé', source: 'unknown', noTranslate: false }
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

function cardAxisMoney(value) {
    return new Intl.NumberFormat(uiLocale(), {
        style: 'currency', currency: S.baseCurrency, notation: 'compact', maximumFractionDigits: 1
    }).format(value)
}

function renderCardTimeline(months) {
    const svg = document.querySelector('#cardMonthlyChart'),
        buckets = aggregateTimeSeries(months, ['spend', 'cashback', 'fees', 'purchaseCount', 'unknown']),
        maximum = Math.max(1, ...buckets.map(bucket => Math.max(bucket.spend + bucket.fees, bucket.cashback))),
        W = 760, H = 250, p = { l: 58, r: 16, t: 18, b: 38 };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    if (!buckets.length || !buckets.some(bucket => bucket.spend || bucket.cashback || bucket.fees || bucket.unknown)) {
        disableChartHover(svg);
        svg.innerHTML = `<text x="${W/2}" y="${H/2}" text-anchor="middle" fill="var(--muted)">Aucune opération carte sur cette période</text>`;
        return buckets
    }
    const plotHeight = H - p.t - p.b, Y = value => p.t + (maximum - value) / maximum * plotHeight,
        zero = Y(0), band = (W - p.l - p.r) / buckets.length,
        barWidth = Math.max(4, Math.min(34, band * .62)),
        labelCount = Math.min(8, buckets.length),
        labelIndices = new Set(Array.from({ length: labelCount }, (_, index) =>
            Math.round(index * (buckets.length - 1) / Math.max(1, labelCount - 1)))), hover = [];
    let markup = axes(W, H, p, 0, maximum, cardAxisMoney);
    buckets.forEach((bucket, index) => {
        const center = p.l + band * index + band / 2, x = center - barWidth / 2,
            outflow = bucket.spend + bucket.fees, net = outflow - bucket.cashback;
        if (bucket.spend) {
            markup += `<rect class="card-spend-bar" x="${x.toFixed(1)}" y="${Y(bucket.spend).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(1, zero-Y(bucket.spend)).toFixed(1)}" rx="2" fill="#6ea2ff"></rect>`
        }
        if (bucket.fees) {
            markup += `<rect class="card-fee-bar" x="${x.toFixed(1)}" y="${Y(outflow).toFixed(1)}" width="${barWidth.toFixed(1)}" height="${Math.max(1, Y(bucket.spend)-Y(outflow)).toFixed(1)}" rx="2" fill="#f5b955"></rect>`
        }
        if (bucket.cashback) {
            markup += `<circle class="card-cashback-point" cx="${center.toFixed(1)}" cy="${Y(bucket.cashback).toFixed(1)}" r="4" fill="#35d39e"></circle>`
        }
        if (labelIndices.has(index)) {
            markup += `<text class="card-axis-label" x="${center}" y="${H-12}" text-anchor="middle" fill="var(--muted)" font-size="10">${e(intervalLabel(bucket))}</text>`
        }
        const rows = [
            { label: 'Dépenses carte', value: money.format(bucket.spend), color: '#6ea2ff' },
            { label: 'Frais de carte', value: money.format(bucket.fees), color: '#f5b955' },
            { label: 'Cashback reçu', value: money.format(bucket.cashback), color: '#35d39e' },
            { label: 'Dépense nette', value: bucket.unknown ? 'Non calculable' : money.format(net), color: '#edf4ff' },
            { label: 'Paiements', value: String(bucket.purchaseCount || 0), color: '#8fa1bb' }
        ];
        if (bucket.unknown) rows.push({ label: 'Montants exclus', value: String(bucket.unknown), color: '#ff697e' });
        hover.push({
            x: center, y: Y(outflow), color: '#6ea2ff', title: intervalLabel(bucket),
            rangeStart: bucket.rangeStart, rangeEnd: bucket.rangeEnd, rows
        })
    });
    svg.innerHTML = markup;
    enableChartHover(svg, hover, { left: p.l, right: W - p.r, top: p.t, bottom: H - p.b });
    return buckets
}

function renderCardDashboard() {
    const root = document.querySelector('#card');
    if (!root) return;
    const periods = S.a ? visible() : [], wanted = new Set(periods.map(item => item.month)),
        inPeriod = row => !wanted.size || wanted.has(String(row['Time (UTC)'] || '').slice(0, 7)),
        relevant = S.data.filter(row => inPeriod(row) && (row.Action === 'Card debit' || row.Action === 'New card cost' || /cashback/i.test(row.Action || ''))),
        purchases = relevant.filter(row => row.Action === 'Card debit'),
        cashbacks = relevant.filter(row => /cashback/i.test(row.Action || '')),
        fees = relevant.filter(row => row.Action === 'New card cost'),
        purchaseItems = purchases.map(row => {
            const merchant = cardMerchant(row);
            return { row, amount: cardAmount(row), merchant, category: cardCategory(row, merchant) }
        }),
        knownPurchases = purchaseItems.filter(item => item.amount !== null),
        knownCashbacks = cashbacks.map(row => ({ row, amount: cardAmount(row) })).filter(item => item.amount !== null),
        knownFees = fees.map(row => ({ row, amount: cardAmount(row) })).filter(item => item.amount !== null),
        spend = knownPurchases.reduce((sum, item) => sum + item.amount, 0),
        cashback = knownCashbacks.reduce((sum, item) => sum + item.amount, 0),
        feeTotal = knownFees.reduce((sum, item) => sum + item.amount, 0),
        purchaseUnknown = purchases.length - knownPurchases.length,
        cashbackUnknown = cashbacks.length - knownCashbacks.length,
        feeUnknown = fees.length - knownFees.length,
        unknownAmounts = purchaseUnknown + cashbackUnknown + feeUnknown,
        identifiedMerchants = purchaseItems.filter(item => item.merchant !== 'Commerçant non renseigné').length,
        complete = relevant.length > 0 && !unknownAmounts;

    document.querySelector('#cardPeriod').textContent = S.a ? visiblePeriodLabel() : 'Aucune période';
    document.querySelector('#cardSpend').textContent = purchases.length ? money.format(spend) : '—';
    document.querySelector('#cardSpendCount').textContent = purchaseUnknown
        ? `${knownPurchases.length}/${purchases.length} paiement(s) calculable(s)` : `${purchases.length} paiement(s)`;
    document.querySelector('#cardFees').textContent = relevant.length ? money.format(feeTotal) : '—';
    document.querySelector('#cardFeeCount').textContent = feeUnknown
        ? `${knownFees.length}/${fees.length} frais calculable(s)` : `${fees.length} frais documenté(s)`;
    document.querySelector('#cardCashback').textContent = relevant.length ? money.format(cashback) : '—';
    document.querySelector('#cardCashbackCount').textContent = cashbackUnknown
        ? `${knownCashbacks.length}/${cashbacks.length} versement(s) calculable(s)` : `${cashbacks.length} versement(s)`;
    document.querySelector('#cardNetCost').textContent = !relevant.length ? '—' : complete ? money.format(spend + feeTotal - cashback) : 'Non calculable';
    document.querySelector('#cardNetCostDetail').textContent = !relevant.length ? 'Historique carte requis' : complete
        ? `${money.format(spend)} + ${money.format(feeTotal)} − ${money.format(cashback)}`
        : `${unknownAmounts} montant(s) exclu(s)`;
    const cashbackRate = !purchaseUnknown && !cashbackUnknown && spend > 0 ? cashback / spend : null;
    document.querySelector('#cardCashbackRate').textContent = cashbackRate === null ? '—' : P.format(cashbackRate);
    document.querySelector('#cardCashbackRateDetail').textContent = cashbackRate === null
        ? purchases.length ? 'Base de calcul incomplète' : 'Aucune dépense calculable'
        : `${money.format(cashback)} ÷ ${money.format(spend)}`;
    const average = purchases.length && !purchaseUnknown ? spend / purchases.length : null;
    document.querySelector('#cardAverageSpend').textContent = average === null ? '—' : money.format(average);
    document.querySelector('#cardAverageSpendDetail').textContent = average === null
        ? purchases.length ? 'Montants incomplets' : 'Aucun paiement' : `Calcul sur ${purchases.length} paiement(s)`;

    const status = document.querySelector('#cardDataStatus'), message = document.querySelector('#cardDataMessage');
    if (!relevant.length) {
        status.textContent = 'Données requises';
        status.className = 'quality-status info';
        message.textContent = 'Importez un export contenant des opérations « Card debit » ou « Cashback ».'
    } else if (unknownAmounts) {
        status.textContent = 'Données partielles';
        status.className = 'quality-status warn';
        message.textContent = `Achats par carte uniquement · ${unknownAmounts} montant(s) sont exclus faute de devise ou de conversion fiable. ${identifiedMerchants}/${purchases.length} commerçant(s) sont identifiables.`
    } else {
        status.textContent = 'Données disponibles';
        status.className = 'quality-status ok';
        message.textContent = `Achats par carte uniquement · ${relevant.length} opération(s) détectée(s) · ${identifiedMerchants}/${purchases.length} commerçant(s) identifiables.`
    }

    const byMonth = new Map(periods.map(period => [period.month, {
        month: period.month, spend: 0, cashback: 0, fees: 0, purchaseCount: 0, unknown: 0
    }]));
    relevant.forEach(row => {
        const month = String(row['Time (UTC)'] || '').slice(0, 7);
        if (!month) return;
        const item = byMonth.get(month) || { month, spend: 0, cashback: 0, fees: 0, purchaseCount: 0, unknown: 0 },
            amount = cardAmount(row);
        if (row.Action === 'Card debit') item.purchaseCount++;
        if (amount === null) item.unknown++;
        else if (row.Action === 'Card debit') item.spend += amount;
        else if (row.Action === 'New card cost') item.fees += amount;
        else item.cashback += amount;
        byMonth.set(month, item)
    });
    const timeline = [...byMonth.values()].sort((left, right) => left.month.localeCompare(right.month)),
        buckets = renderCardTimeline(timeline),
        completeBuckets = buckets.filter(bucket => !bucket.unknown && (bucket.spend || bucket.fees)),
        peak = completeBuckets.reduce((best, bucket) => {
            const net = bucket.spend + bucket.fees - bucket.cashback;
            return !best || net > best.net ? { bucket, net } : best
        }, null);
    document.querySelector('#cardPeakPeriod').textContent = peak ? intervalLabel(peak.bucket) : '—';
    document.querySelector('#cardPeakDetail').textContent = peak
        ? `${money.format(peak.net)} net · ${peak.bucket.purchaseCount} paiement(s)`
        : unknownAmounts ? 'Aucun intervalle complet' : 'Aucune dépense documentée';

    const categoryTotals = new Map();
    knownPurchases.forEach(item => {
        const key = item.category.label, current = categoryTotals.get(key) || {
            label: item.category.label, noTranslate: item.category.noTranslate,
            sources: { exported: 0, estimated: 0, unknown: 0 }, value: 0, count: 0
        };
        current.value += item.amount;
        current.count++;
        current.sources[item.category.source]++;
        categoryTotals.set(key, current)
    });
    const categories = [...categoryTotals.values()].sort((left, right) => right.value - left.value),
        categoryMaximum = Math.max(1, ...categories.map(item => item.value)),
        categorizedSpend = categories.reduce((sum, item) => sum + item.value, 0),
        categorySourceLabels = { exported: 'Catégorie exportée', estimated: 'Estimation locale', unknown: 'Non classé' },
        categorySourceSummary = item => {
            const labels = Object.entries(item.sources).filter(([, count]) => count).map(([source]) => categorySourceLabels[source]);
            return labels.join(' + ')
        };
    document.querySelector('#cardCategories').innerHTML = categories.length ? categories.map((item, index) => `<div class="card-category-row">
        <span class="card-category-name"><strong${item.noTranslate ? ' translate="no"' : ''}>${e(item.label)}</strong><small>${e(categorySourceSummary(item))} · ${item.count} paiement(s)</small></span>
        <span class="card-category-value"><b>${e(money.format(item.value))}</b><small>${categorizedSpend ? e(P.format(item.value / categorizedSpend)) : '—'}</small></span>
        <span class="card-category-track"><i style="width:${item.value/categoryMaximum*100}%;background:${C[index%C.length]}"></i></span>
    </div>`).join('') : '<div class="empty">Aucune dépense catégorisable sur cette période.</div>';
    const sourceCounts = purchaseItems.reduce((counts, item) => {
        counts[item.category.source]++;
        return counts
    }, { exported: 0, estimated: 0, unknown: 0 }), categoryStatus = document.querySelector('#cardCategoryStatus');
    categoryStatus.textContent = purchases.length
        ? `${sourceCounts.exported} exportée(s) · ${sourceCounts.estimated} estimée(s)${sourceCounts.unknown ? ` · ${sourceCounts.unknown} non classée(s)` : ''}`
        : 'Aucune catégorie';
    categoryStatus.className = `quality-status ${sourceCounts.unknown || sourceCounts.estimated ? 'warn' : purchases.length ? 'ok' : 'info'}`;

    const transactions = relevant.map(row => {
        const amount = cardAmount(row), purchase = row.Action === 'Card debit', reward = /cashback/i.test(row.Action || ''),
            merchant = purchase ? cardMerchant(row) : reward ? 'Cashback Trading 212' : 'Frais de carte Trading 212',
            category = purchase ? cardCategory(row, merchant) : null;
        return {
            row, amount, merchant, rawMerchant: purchase && merchant !== 'Commerçant non renseigné',
            description: cardDescription(row, merchant), category,
            type: purchase ? 'Paiement' : reward ? 'Cashback' : 'Frais de carte'
        }
    }).sort((left, right) => String(right.row['Time (UTC)'] || '').localeCompare(String(left.row['Time (UTC)'] || ''))),
        displayedTransactions = transactions.slice(0, 60), transactionCount = document.querySelector('#cardTransactionCount');
    transactionCount.textContent = transactions.length > displayedTransactions.length
        ? `${transactions.length} opération(s) · ${displayedTransactions.length} récente(s) affichée(s)`
        : `${transactions.length} opération(s)`;
    transactionCount.className = `quality-status ${transactions.length ? 'ok' : 'info'}`;
    document.querySelector('#cardTransactionRows').innerHTML = displayedTransactions.map(item => {
        const categoryLabel = item.category?.label || '—', categorySource = item.category ? categorySourceLabels[item.category.source] : '',
            sign = item.type === 'Cashback' ? '+' : '−', amountClass = item.amount === null ? '' : item.type === 'Cashback' ? 'positive' : 'negative';
        return `<tr><td>${e(formatDay(item.row['Time (UTC)']))}</td><td><span class="card-kind ${item.type === 'Cashback' ? 'reward' : item.type === 'Paiement' ? 'payment' : 'fee'}">${e(item.type)}</span></td><td class="card-merchant-cell"><strong${item.rawMerchant ? ' translate="no"' : ''}>${e(item.merchant)}</strong>${item.description ? `<small translate="no">${e(item.description)}</small>` : ''}</td><td class="card-category-cell"><span${item.category?.noTranslate ? ' translate="no"' : ''}>${e(categoryLabel)}</span>${categorySource ? `<small>${e(categorySource)}</small>` : ''}</td><td class="${amountClass}">${item.amount === null ? 'Non calculable' : `${sign}${e(money.format(item.amount))}`}</td></tr>`
    }).join('') || '<tr><td colspan="5" class="empty">Aucune opération carte sur cette période.</td></tr>';
    maskPrivateValues()
}
