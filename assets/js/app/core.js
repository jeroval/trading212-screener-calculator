'use strict';
const uiLocale = () => window.PortfolioI18n?.locale || 'fr',
    money = {
        format: value => new Intl.NumberFormat(uiLocale(), { style: 'currency', currency: 'EUR' }).format(value)
    },
    P = {
        format: value => new Intl.NumberFormat(uiLocale(), { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(value)
    },
    D = {
        format: value => new Intl.DateTimeFormat(uiLocale(), { month: 'short', year: '2-digit' }).format(value)
    },
    C = ['#6ea2ff', '#35d39e', '#a88bff', '#f5b955', '#ff7892', '#55c9e8', '#a5d568', '#ee8e55'];
const IMPORT_LIMITS = Object.freeze({
    files: 25,
    fileBytes: 25 * 1024 * 1024,
    textCharacters: 25 * 1024 * 1024,
    rows: 250000,
    columns: 128,
    cellCharacters: 100000
});
const S = {
        data: [],
        datasets: { csv: [], api: [] },
        a: null,
        activeSource: 'none',
        range: 12,
        sort: 'pnl',
        dir: -1,
        search: '',
        positionPage: 1,
        positionPageSize: 30,
        tradingChartMode: 'result',
        expandedPositions: new Set(),
        interval: 'month',
        customRange: null,
        rangeHistory: [],
        privacy: false,
        live: null,
        apiReconciliation: null,
        rowReferences: new WeakMap(),
        qualityCache: null,
        qualityCheckedRows: null,
        qualityCheckedCurrency: '',
        qualityCheckedAt: null,
        runtimeDiagnostics: [],
        qualityIssues: [],
        qualityFilter: 'all',
        rebalanceTargets: {},
        connectorAvailable: false,
        connectorVersion: 0,
        connectorToken: '',
        apiSession: false,
        baseCurrency: 'EUR',
        historyTimer: null,
        historyConfirmed: false,
        openingBalance: null,
        openingBalanceMode: 'uninitialized',
        imports: [],
        duplicateCount: 0,
        duplicateCounts: { csv: 0, api: 0 },
        coverageSettings: {
            csv: { historyConfirmed: false, openingBalance: null, openingBalanceMode: 'uninitialized' },
            api: { historyConfirmed: false, openingBalance: null, openingBalanceMode: 'uninitialized' }
        },
        demoLoaded: false
    },
    n = x => parseFloat(String(x || '').replace(',', '.')) || 0,
    e = s => String(s ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    } [c])),
    mn = m => D.format(new Date(m + '-15T12:00:00Z'));

function metricInfoButton(label, explanation) {
    return `<button type="button" class="metric-info-trigger" aria-label="Explication : ${e(label)}" aria-expanded="false" data-info="${e(explanation)}">🛈</button>`
}

function initializeMetricInfo() {
    if (document.body.dataset.metricInfoReady === '1') return;
    document.body.dataset.metricInfoReady = '1';
    const popover = document.createElement('div');
    popover.id = 'metricInfoPopover';
    popover.className = 'metric-info-popover';
    popover.setAttribute('role', 'tooltip');
    popover.hidden = true;
    document.body.appendChild(popover);
    let active = null, pinned = false;

    const close = () => {
        if (active) {
            active.setAttribute('aria-expanded', 'false');
            active.removeAttribute('aria-describedby')
        }
        active = null;
        pinned = false;
        popover.hidden = true
    };
    const open = (trigger, keepOpen = false) => {
        active?.setAttribute('aria-expanded', 'false');
        active = trigger;
        pinned = keepOpen;
        popover.textContent = trigger.dataset.info || '';
        popover.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        trigger.setAttribute('aria-describedby', popover.id);
        const rect = trigger.getBoundingClientRect(), margin = 12,
            width = Math.min(320, window.innerWidth - margin * 2);
        popover.style.width = `${width}px`;
        const height = popover.offsetHeight,
            left = Math.min(window.innerWidth - width - margin, Math.max(margin, rect.left + rect.width / 2 - width / 2)),
            below = rect.bottom + 8,
            top = below + height <= window.innerHeight - margin ? below : Math.max(margin, rect.top - height - 8);
        popover.style.left = `${left}px`;
        popover.style.top = `${top}px`
    };

    document.addEventListener('mouseover', event => {
        const trigger = event.target.closest?.('.metric-info-trigger');
        if (trigger && !trigger.contains(event.relatedTarget)) open(trigger)
    });
    document.addEventListener('mouseout', event => {
        const trigger = event.target.closest?.('.metric-info-trigger');
        if (trigger && !pinned && !trigger.contains(event.relatedTarget) && !popover.contains(event.relatedTarget)) close()
    });
    document.addEventListener('focusin', event => {
        const trigger = event.target.closest?.('.metric-info-trigger');
        if (trigger) open(trigger)
    });
    document.addEventListener('focusout', event => {
        if (!pinned && active && !popover.contains(event.relatedTarget)) close()
    });
    document.addEventListener('click', event => {
        const trigger = event.target.closest?.('.metric-info-trigger');
        if (trigger) {
            event.preventDefault();
            if (active === trigger && pinned) close();
            else open(trigger, true);
            return
        }
        if (!popover.contains(event.target)) close()
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') close()
    });
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true)
}

function initializePanelExpansion() {
    if (document.body.dataset.panelExpansionReady === '1') return;
    document.body.dataset.panelExpansionReady = '1';
    const backdrop = document.createElement('div');
    backdrop.className = 'panel-focus-backdrop';
    backdrop.hidden = true;
    document.body.appendChild(backdrop);
    const floatingControls = document.createElement('nav');
    floatingControls.className = 'panel-focus-controls';
    floatingControls.setAttribute('aria-label', 'Contrôles de période du panneau agrandi');
    floatingControls.hidden = true;
    document.body.appendChild(floatingControls);
    let activePanel = null, previousFocus = null, controlMoves = [];
    const localized = text => window.PortfolioI18n?.translate(text) || text;
    const updateButton = (button, expanded) => {
        const label = localized(expanded ? 'Rétrécir le panneau' : 'Agrandir le panneau');
        button.setAttribute('aria-expanded', String(expanded));
        button.setAttribute('aria-label', label);
        button.title = label
    };
    const notifyResize = panel => requestAnimationFrame(() => {
        window.dispatchEvent(new Event('resize'));
        document.dispatchEvent(new CustomEvent('portfolio:panelresize', { detail: { panel } }))
    });
    const restoreControls = () => {
        controlMoves.forEach(({ element, placeholder }) => {
            if (placeholder.parentNode) placeholder.parentNode.insertBefore(element, placeholder);
            placeholder.remove()
        });
        controlMoves = [];
        floatingControls.hidden = true
    };
    const showControls = panel => {
        const toolbar = document.querySelector('.toolbar'), controls = [];
        panel.style.removeProperty('--panel-controls-space');
        panel.style.removeProperty('--panel-controls-offset');
        if (toolbar && !toolbar.hidden) controls.push(document.querySelector('#periods'), document.querySelector('.chart-controls'));
        controls.push(document.querySelector('#privacyToggle'));
        controls.filter(Boolean).forEach(element => {
            const placeholder = document.createComment('panel-control-position');
            element.parentNode.insertBefore(placeholder, element);
            controlMoves.push({ element, placeholder });
            floatingControls.appendChild(element)
        });
        if (!controlMoves.length) return;
        floatingControls.hidden = false;
        requestAnimationFrame(() => {
            if (activePanel === panel) {
                const controlsSpace = Math.ceil(floatingControls.getBoundingClientRect().height + 22);
                panel.style.setProperty('--panel-controls-space', `${controlsSpace}px`);
                panel.style.setProperty('--panel-controls-offset', `${Math.ceil(controlsSpace / 2)}px`)
            }
        })
    };
    const close = () => {
        if (!activePanel) return;
        const panel = activePanel, button = panel.querySelector(':scope > .panel-expand-toggle');
        panel.classList.remove('panel-expanded');
        panel.style.removeProperty('--panel-controls-space');
        panel.style.removeProperty('--panel-controls-offset');
        updateButton(button, false);
        restoreControls();
        activePanel = null;
        backdrop.hidden = true;
        document.body.classList.remove('panel-focus-open');
        if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
        previousFocus = null;
        notifyResize(panel)
    };
    const open = panel => {
        if (activePanel === panel) {
            close();
            return
        }
        if (activePanel) close();
        activePanel = panel;
        previousFocus = document.activeElement;
        panel.classList.add('panel-expanded');
        backdrop.hidden = false;
        document.body.classList.add('panel-focus-open');
        updateButton(panel.querySelector(':scope > .panel-expand-toggle'), true);
        showControls(panel);
        notifyResize(panel)
    };
    const enhance = root => {
        const panels = [root?.matches?.('.panel') ? root : null, ...(root?.querySelectorAll?.('.panel') || [])].filter(Boolean);
        panels.forEach(panel => {
            if (panel.dataset.expandablePanel === 'true') return;
            panel.dataset.expandablePanel = 'true';
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'panel-expand-toggle';
            button.innerHTML = '<svg class="panel-expand-icon panel-expand-icon-open" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3H3v6M15 3h6v6M21 15v6h-6M9 21H3v-6"/></svg><svg class="panel-expand-icon panel-expand-icon-close" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h6V3M21 9h-6V3M21 15h-6v6M3 15h6v6"/></svg>';
            updateButton(button, false);
            button.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                open(panel)
            });
            panel.appendChild(button)
        })
    };
    enhance(document.querySelector('#viewHost'));
    const observer = new MutationObserver(mutations => mutations.forEach(mutation => mutation.addedNodes.forEach(node => {
        if (node.nodeType === Node.ELEMENT_NODE) enhance(node)
    })));
    observer.observe(document.querySelector('#viewHost'), { childList: true, subtree: true });
    backdrop.addEventListener('click', close);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && activePanel) close()
    });
    document.addEventListener('portfolio:languagechange', () => {
        document.querySelectorAll('.panel-expand-toggle').forEach(button => updateButton(button, button.getAttribute('aria-expanded') === 'true'))
    })
}

const currencyColumns = {
    'Total': 'Currency (Total)',
    'Result': 'Currency (Result)',
    'Charge amount': 'Currency (Charge amount)',
    'Deposit fee': 'Currency (Deposit fee)',
    'Withholding tax': 'Currency (Withholding tax)',
    'Stamp duty reserve tax': 'Currency (Stamp duty reserve tax)',
    'Currency conversion fee': 'Currency (Currency conversion fee)',
    'French transaction tax': 'Currency (French transaction tax)'
};

function datasetBaseCurrency(rows) {
    const counts = new Map();
    rows.filter(row => row.Action === 'Deposit').forEach(row => {
        const currency = String(row['Currency (Total)'] || row['Currency (Charge amount)'] || '').trim().toUpperCase();
        if (currency) counts.set(currency, (counts.get(currency) || 0) + 1)
    });
    if (!counts.size) rows.forEach(row => {
        const currency = String(row['Currency (Total)'] || '').trim().toUpperCase();
        if (currency) counts.set(currency, (counts.get(currency) || 0) + 1)
    });
    return [...counts.entries()].sort((left, right) => right[1] - left[1])[0]?.[0] || 'EUR'
}

function baseAmount(row, field, baseCurrency = S.baseCurrency) {
    const raw = String(row[field] || '').trim();
    if (!raw) return 0;
    const value = Number(raw.replace(',', '.')),
        currency = String(row[currencyColumns[field]] || '').trim().toUpperCase();
    if (!Number.isFinite(value)) return null;
    if (!value) return 0;
    if (!currency) return null;
    if (currency === baseCurrency) return value;
    const rate = n(row['Exchange rate']);
    if (!(rate > 0) || Math.abs(rate - 1) <= 1e-8) return null;
    // Trading 212 exports income withholding in its source currency and gives
    // the conversion into the account currency for that field. Transaction
    // totals/results instead use the inverse quote (foreign units per base
    // unit), so keep their existing division convention. Withholdings are
    // rounded per cash event, matching the broker's annual EUR statement.
    if (field === 'Withholding tax') return Math.round(value * rate * 100) / 100;
    return value / rate
}

const currencyNumberPattern = String.raw`(?:\d{1,3}(?:[ \u00a0\u202f.,]\d{3})+|\d+)(?:[,.]\d+)?`,
    currencyTokenPattern = String.raw`(?:\u20ac|\u00a3|\u00a5|\$US|\$|EUR|USD|GBP|CHF)`,
    signedCurrencyNumberPattern = String.raw`[+\-\u2212]?\s*${currencyNumberPattern}(?:\s*[kM])?`,
    currencyPattern = new RegExp(
        String.raw`(?:${currencyTokenPattern}\s*${signedCurrencyNumberPattern}|${signedCurrencyNumberPattern}\s*${currencyTokenPattern})`,
        'gi'
    );

function maskPrivateValues() {
    const roots = [document.body].filter(Boolean);
    const privateAttributes = [
        ['title', 'privacyTitle'],
        ['aria-label', 'privacyAriaLabel'],
        ['data-info', 'privacyInfo']
    ];
    const translated = value => window.PortfolioI18n?.translate(value) || value;
    if (!S.privacy) {
        document.querySelectorAll('.privacy-value').forEach(node => {
            const original = translated(node.dataset.privacyText || node.textContent);
            if (node.namespaceURI === 'http://www.w3.org/2000/svg') {
                node.textContent = original;
                node.classList.remove('privacy-value');
                delete node.dataset.privacyText
            }
            else node.replaceWith(document.createTextNode(original))
        });
        privateAttributes.forEach(([attribute, datasetKey]) => {
            document.querySelectorAll(`[data-${datasetKey.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}]`).forEach(node => {
                node.setAttribute(attribute, translated(node.dataset[datasetKey]));
                delete node.dataset[datasetKey]
            })
        });
        return
    }
    roots.forEach(root => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), nodes = [];
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (!node.parentElement.closest('.privacy-value,script,style,option') && currencyPattern.test(node.data)) nodes.push(node);
            currencyPattern.lastIndex = 0
        }
        nodes.forEach(node => {
            if (node.parentElement.namespaceURI === 'http://www.w3.org/2000/svg') {
                const element = node.parentElement;
                element.dataset.privacyText = element.textContent;
                element.textContent = element.textContent.replace(currencyPattern, '••••');
                element.classList.add('privacy-value');
                currencyPattern.lastIndex = 0;
                return
            }
            const fragment = document.createDocumentFragment();
            let start = 0;
            node.data.replace(currencyPattern, (match, offset) => {
                fragment.append(node.data.slice(start, offset));
                const span = document.createElement('span');
                span.className = 'privacy-value';
                span.dataset.privacyText = match;
                span.textContent = '••••';
                fragment.append(span);
                start = offset + match.length;
                return match
            });
            fragment.append(node.data.slice(start));
            node.replaceWith(fragment);
            currencyPattern.lastIndex = 0
        })
    });
    privateAttributes.forEach(([attribute, datasetKey]) => {
        document.querySelectorAll(`[${attribute}]`).forEach(node => {
            const value = node.getAttribute(attribute) || '';
            if (!currencyPattern.test(value)) {
                currencyPattern.lastIndex = 0;
                return
            }
            node.dataset[datasetKey] = value;
            node.setAttribute(attribute, value.replace(currencyPattern, '••••'));
            currencyPattern.lastIndex = 0
        })
    })
}

function setPrivacy(enabled) {
    S.privacy = enabled;
    document.body.classList.toggle('privacy-mode', enabled);
    const button = document.querySelector('#privacyToggle');
    button.classList.toggle('active', enabled);
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? 'Afficher les montants' : 'Masquer les montants');
    button.title = enabled ? 'Afficher les montants en euros' : 'Masquer les montants en euros';
    try { localStorage.setItem('portfolioPrivacy', enabled ? '1' : '0') } catch (_) { /* Stockage local indisponible. */ }
    maskPrivateValues()
}

function csv(t) {
    t = String(t).replace(/^\uFEFF/, '');
    if (t.length > IMPORT_LIMITS.textCharacters) throw new Error('Fichier CSV trop volumineux (25 Mo maximum)');
    let out = [],
        r = [],
        v = '',
        q = false,
        recordNumber = 1,
        sourceRecords = [];
    const pushRow = () => {
        if (v.length > IMPORT_LIMITS.cellCharacters) throw new Error('Cellule CSV anormalement volumineuse');
        r.push(v);
        if (r.length > IMPORT_LIMITS.columns) throw new Error('Fichier CSV trop large (128 colonnes maximum)');
        if (r.some(Boolean)) {
            out.push(r);
            sourceRecords.push(recordNumber);
            if (out.length > IMPORT_LIMITS.rows + 1) throw new Error('Historique trop volumineux (250 000 opérations maximum)')
        }
        recordNumber++;
        r = [];
        v = ''
    };
    for (let i = 0; i < t.length; i++) {
        let c = t[i];
        if (c === '"') {
            if (q && t[i + 1] === '"') {
                v += '"';
                i++
            } else q = !q
        } else if (c === ',' && !q) {
            if (v.length > IMPORT_LIMITS.cellCharacters) throw new Error('Cellule CSV anormalement volumineuse');
            r.push(v);
            if (r.length > IMPORT_LIMITS.columns) throw new Error('Fichier CSV trop large (128 colonnes maximum)');
            v = ''
        } else if (/\r|\n/.test(c) && !q) {
            if (c === '\r' && t[i + 1] === '\n') i++;
            pushRow()
        } else v += c
    }
    if (q) throw new Error('Guillemet CSV non fermé');
    if (v || r.length) pushRow();
    let h = out.shift() || [];
    sourceRecords.shift();
    const rows = out.map(r => Object.fromEntries(h.map((x, i) => [x, r[i] || ''])));
    Object.defineProperty(rows, 'sourceRecords', { value: sourceRecords });
    return rows
}

const fingerprintFields = [
    'Action', 'Time (UTC)', 'ISIN', 'Ticker', 'Name', 'Notes', 'Merchant',
    'Merchant name', 'Merchant Name', 'Description', 'Reference', 'No. of shares',
    'Price / share', 'Currency (Price / share)', 'Exchange rate', 'Result',
    'Currency (Result)', 'Total', 'Currency (Total)', 'Withholding tax',
    'Currency (Withholding tax)', 'Stamp duty reserve tax',
    'Currency (Stamp duty reserve tax)', 'Currency conversion fee',
    'Currency (Currency conversion fee)', 'French transaction tax',
    'Currency (French transaction tax)'
];

function transactionKey(row) {
    const id = String(row.ID || '').trim();
    if (id) return `id:${id}`;
    return `row:${JSON.stringify(fingerprintFields.map(field => String(row[field] || '').trim()))}`
}

function occurrenceAwareKeys(rows) {
    const occurrences = new Map();
    return rows.map(row => {
        const base = transactionKey(row);
        if (base.startsWith('id:')) return base;
        const occurrence = (occurrences.get(base) || 0) + 1;
        occurrences.set(base, occurrence);
        return `${base}#occurrence:${occurrence}`
    })
}

function readCsvFile(file) {
    return new Promise((resolve, reject) => {
        if (file.size > IMPORT_LIMITS.fileBytes) {
            reject(new Error(`${file.name} dépasse la limite de 25 Mo`));
            return
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error(`Lecture impossible : ${file.name}`));
        reader.readAsText(file)
    })
}

function parseCsvFile(file) {
    if (file.size > IMPORT_LIMITS.fileBytes) {
        return Promise.reject(new Error(`${file.name} dépasse la limite de 25 Mo`))
    }
    if (location.protocol === 'file:' || typeof Worker === 'undefined' || typeof file.arrayBuffer !== 'function') {
        return readCsvFile(file).then(text => {
            const rows = csv(text), records = rows.sourceRecords || [];
            rows.forEach((row, index) => S.rowReferences.set(row, { source: 'CSV', file: file.name, record: records[index] || index + 2 }));
            return rows
        })
    }
    return new Promise((resolve, reject) => {
        const worker = new Worker(`assets/js/workers/csv-worker.js?v=${ASSET_VERSION}`);
        const timeout = setTimeout(() => {
            worker.terminate();
            reject(new Error(`Analyse trop longue interrompue : ${file.name}`))
        }, 30000);
        const finish = callback => value => {
            clearTimeout(timeout);
            worker.terminate();
            callback(value)
        };
        worker.onmessage = finish(event => {
            if (event.data?.error) reject(new Error(event.data.error));
            else {
                const rows = Array.isArray(event.data?.rows) ? event.data.rows : [], records = event.data?.records || [];
                rows.forEach((row, index) => S.rowReferences.set(row, { source: 'CSV', file: file.name, record: records[index] || index + 2 }));
                resolve(rows)
            }
        });
        worker.onerror = finish(() => reject(new Error(`Analyse CSV impossible : ${file.name}`)));
        file.arrayBuffer()
            .then(buffer => worker.postMessage({ buffer }, [buffer]))
            .catch(finish(error => reject(error)))
    })
}

const ignoredQualityEvents = new Set([
    'calculation_csv_import_failed', 'calculation_csv_parse_failed', 'calculation_quality_warning',
    'calculation_amounts_excluded', 'dataset_rebuilt', 'application_loaded'
]);

function clientLog(level, event, details = {}) {
    if (level === 'error' && !ignoredQualityEvents.has(event) && !String(event).startsWith('calculation_')) {
        const inputSecrets = ['#apiKey', '#apiSecret'].map(selector => document.querySelector(selector)?.value).filter(Boolean),
            rawMessage = String(details.message || ''),
            safeMessage = inputSecrets.reduce((message, secret) => message.split(secret).join('[masqué]'), rawMessage).slice(0, 240),
            titleByEvent = {
                panel_render_error: `Erreur d’affichage · ${details.source || 'panneau'}`,
                dashboard_javascript_error: 'Erreur JavaScript',
                dashboard_unhandled_rejection: 'Opération asynchrone interrompue',
                dashboard_history_sync_render_failed: 'Échec de synchronisation API',
                dashboard_api_snapshot_failed: 'Échec de lecture API',
                dashboard_api_connection_failed: 'Échec de connexion API',
                dashboard_api_refresh_failed: 'Échec d’actualisation API'
            },
            runtimeItem = {
                event: String(event || 'client_error').slice(0, 80),
                level,
                title: titleByEvent[event] || 'Erreur technique',
                message: safeMessage,
                source: /^panel_render_error$|^dashboard_(?:javascript_error|unhandled_rejection)$/.test(event) ? String(details.source || '').slice(0, 80) : '',
                timestamp: new Date().toISOString()
            },
            runtimeKey = `${runtimeItem.event}|${runtimeItem.source}|${runtimeItem.message}`;
        if (!S.runtimeDiagnostics.some(item => item.key === runtimeKey)) {
            S.runtimeDiagnostics.push({ ...runtimeItem, key: runtimeKey });
            if (S.runtimeDiagnostics.length > 100) S.runtimeDiagnostics.splice(0, S.runtimeDiagnostics.length - 100);
            if (location.hash === '#api-report' && details.source !== 'api-report') requestAnimationFrame(() => typeof renderQualityDashboard === 'function' && renderQualityDashboard())
        }
    }
    if (location.protocol === 'file:') return;
    const payload = {
        level,
        event,
        route: location.hash || '#summary',
        protocol: location.protocol,
        ...details
    };
    fetch('/api/debug/client-log', {
        method: 'POST',
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            'X-Portfolio-Request': '1',
            ...(S.connectorToken ? { 'X-Portfolio-Token': S.connectorToken } : {})
        },
        body: JSON.stringify(payload)
    }).catch(() => {})
}

const loggedDashboardIssues = new Set();

function dashboardLog(level, event, message, source = '', error = null) {
    const key = `${event}|${source}|${message}`;
    if (loggedDashboardIssues.has(key)) return;
    loggedDashboardIssues.add(key);
    clientLog(level, event, {
        message,
        source,
        stack: error?.stack || ''
    })
}

function runPanelRender(panel, callback) {
    try {
        callback();
        document.querySelector(`#${panel} > .dashboard-render-error`)?.remove()
    } catch (error) {
        dashboardLog('error', 'panel_render_error', error?.message || String(error), panel, error);
        const view = document.querySelector(`#${panel}`);
        if (view && !view.querySelector(':scope > .dashboard-render-error')) {
            const notice = document.createElement('aside');
            notice.className = 'dashboard-render-error';
            notice.textContent = `Affichage partiellement indisponible (${panel}). Le diagnostic a été enregistré dans logs/dashboard.ndjson.`;
            view.prepend(notice)
        }
    }
}

function validateDashboardRender() {
    const host = document.querySelector('#viewHost');
    if (!host) return;
    const invalidText = host.textContent.match(/\b(?:NaN|undefined|null)\b/i);
    if (invalidText) dashboardLog('error', 'dashboard_invalid_text', `Valeur invalide affichée : ${invalidText[0]}`, document.querySelector('.view.active')?.id || 'unknown');
    const ids = new Set();
    host.querySelectorAll('[id]').forEach(node => {
        if (ids.has(node.id)) dashboardLog('error', 'dashboard_duplicate_id', `Identifiant HTML dupliqué : ${node.id}`, document.querySelector('.view.active')?.id || 'unknown');
        ids.add(node.id)
    });
    if (S.a) host.querySelectorAll('svg').forEach(svg => {
        if (!svg.childNodes.length && svg.closest('.view')?.classList.contains('active')) dashboardLog('warning', 'chart_empty_render', `Graphique vide : ${svg.id || 'sans identifiant'}`, svg.closest('.view')?.id || 'unknown')
    })
}

window.addEventListener('error', event => clientLog('error', 'dashboard_javascript_error', {
    message: event.message || 'Erreur JavaScript',
    source: event.filename || '',
    line: event.lineno || 0,
    column: event.colno || 0,
    stack: event.error?.stack || ''
}));

window.addEventListener('unhandledrejection', event => clientLog('error', 'dashboard_unhandled_rejection', {
    message: event.reason?.message || String(event.reason || 'Promesse rejetée'),
    stack: event.reason?.stack || ''
}));
