'use strict';

const DATA_TABLE_STATES = new WeakMap(),
    DATA_TABLE_ADAPTERS = new WeakMap(),
    DATA_TABLE_ROW_ORDER = new WeakMap(),
    DATA_TABLE_STOP_WORDS = new Set([
        'avec', 'dans', 'des', 'les', 'pour', 'sur', 'une', 'the', 'and', 'for', 'with',
        'total', 'estimé', 'estime', 'estimated', 'valeur', 'value', 'montant', 'amount'
    ]);
let dataTableRowSequence = 0,
    dataTablePopover = null,
    dataTablePopoverTrigger = null,
    dataTableObserver = null,
    dataTableRefreshFrame = 0;

function dataTableLocalized(text) {
    return window.PortfolioI18n?.translate(text) || text
}

function normalizeDataTableText(value) {
    return String(value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .toLocaleLowerCase(uiLocale())
}

function dataTableCellText(cell) {
    if (!cell) return '';
    if (cell.hasAttribute('data-table-value')) return cell.dataset.tableValue || '';
    const parts = [cell.textContent || ''];
    cell.querySelectorAll('input, select, textarea').forEach(control => {
        if (control instanceof HTMLSelectElement) parts.push(control.selectedOptions[0]?.textContent || control.value);
        else if (control.type !== 'checkbox' && control.type !== 'radio') parts.push(control.value)
    });
    return parts.join(' ').replace(/\s+/g, ' ').trim()
}

function dataTableState(table) {
    if (!DATA_TABLE_STATES.has(table)) {
        DATA_TABLE_STATES.set(table, {
            filters: new Map(),
            sortColumn: null,
            sortDirection: 'asc'
        })
    }
    return DATA_TABLE_STATES.get(table)
}

function dataTableRows(table) {
    const body = table.tBodies[0];
    if (!body) return [];
    return [...body.rows].filter(row => {
        if (row.dataset.tableFilterEmpty === 'true' || row.classList.contains('position-detail-row')) return false;
        const cells = [...row.cells];
        return cells.length && !cells.some(cell => cell.classList.contains('empty') || Number(cell.colSpan) > 1)
    })
}

function dataTableValues(table) {
    const adapter = DATA_TABLE_ADAPTERS.get(table);
    if (adapter?.rows && !document.body.classList.contains('privacy-mode')) return adapter.rows().map(row => [...row]);
    return dataTableRows(table).map(row => [...row.cells].map(dataTableCellText))
}

function dataTableFilterMatches(filter, value) {
    const normalized = normalizeDataTableText(value);
    if (filter.query && !normalized.includes(normalizeDataTableText(filter.query))) return false;
    if (!filter.choices.length) return true;
    return filter.choices.some(choice => choice.kind === 'value'
        ? normalized === choice.value
        : normalized.includes(choice.value))
}

function dataTableMatches(table, values) {
    const state = DATA_TABLE_STATES.get(table);
    if (!state || !state.filters.size) return true;
    for (const [columnIndex, filter] of state.filters) {
        if (!dataTableFilterMatches(filter, values[columnIndex] ?? '')) return false
    }
    return true
}

function dataTableNumber(value) {
    const source = String(value ?? '').trim();
    if (!source || /^(?:—|–|-|n\/?a)$/iu.test(source)) return null;
    let cleaned = source
        .replace(/(?:^|\s)[A-Z]{3}(?=\s|$)/gi, '')
        .replace(/(?:\p{Sc}\p{L}{0,3}|\p{L}{0,3}\p{Sc})/gu, '')
        .replace(/[\s\u00a0\u202f]/g, '')
        .replace(/[\p{Sc}%]/gu, '');
    if (/[\p{L}]/u.test(cleaned) || !/[0-9]/.test(cleaned)) return null;
    const comma = cleaned.lastIndexOf(','), dot = cleaned.lastIndexOf('.');
    if (comma >= 0 && dot >= 0) {
        const decimal = comma > dot ? ',' : '.';
        cleaned = cleaned.replace(decimal === ',' ? /\./g : /,/g, '').replace(decimal, '.')
    } else if (comma >= 0) {
        const decimalDigits = cleaned.length - comma - 1;
        cleaned = !uiLocale().toLowerCase().startsWith('fr') && decimalDigits === 3 && cleaned.indexOf(',') === comma
            ? cleaned.replace(',', '')
            : cleaned.replace(',', '.')
    } else if (dot >= 0) {
        const decimalDigits = cleaned.length - dot - 1;
        if (uiLocale().toLowerCase().startsWith('fr') && decimalDigits === 3 && cleaned.indexOf('.') === dot && !cleaned.startsWith('0.')) {
            cleaned = cleaned.replace('.', '')
        }
    }
    const number = Number(cleaned);
    return Number.isFinite(number) ? number : null
}

function dataTableDate(value) {
    const source = String(value ?? '').trim();
    let match = source.match(/^(\d{4})-(\d{2})-(\d{2})(?:\b|T)/u);
    if (match) return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    match = source.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/u);
    if (match) return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    return null
}

function compareDataTableValues(left, right, collator) {
    const leftDate = dataTableDate(left), rightDate = dataTableDate(right);
    if (leftDate !== null && rightDate !== null) return leftDate - rightDate;
    const leftNumber = dataTableNumber(left), rightNumber = dataTableNumber(right);
    if (leftNumber !== null && rightNumber !== null) return leftNumber - rightNumber;
    return collator.compare(String(left ?? ''), String(right ?? ''))
}

function updateDataTableHeaderState(table) {
    const state = dataTableState(table), adapterState = DATA_TABLE_ADAPTERS.get(table)?.sortState?.(),
        activeColumn = adapterState?.columnIndex ?? state.sortColumn,
        direction = adapterState?.direction || state.sortDirection;
    table.querySelectorAll('thead th[data-table-column]').forEach(header => {
        const columnIndex = Number(header.dataset.tableColumn), active = columnIndex === activeColumn,
            label = header.querySelector('.table-column-label')?.textContent.trim() || '',
            sortButton = header.querySelector('.table-sort-action'),
            sortSymbol = header.querySelector('.table-sort-symbol'),
            filterButton = header.querySelector('.table-filter-action'),
            filter = state.filters.get(columnIndex), filtered = Boolean(filter && (filter.query || filter.choices.length));
        if (sortButton && sortSymbol) {
            const symbol = active ? direction === 'asc' ? '▲' : '▼' : '▲▼';
            if (sortSymbol.textContent !== symbol) sortSymbol.textContent = symbol;
            sortButton.classList.toggle('active', active);
            sortButton.setAttribute('aria-pressed', String(active));
            const action = active
                ? dataTableLocalized(direction === 'asc' ? 'Tri croissant' : 'Tri décroissant')
                : dataTableLocalized('Trier par');
            sortButton.setAttribute('aria-label', `${action} ${label}`.trim());
            sortButton.title = `${dataTableLocalized('Trier par')} ${label}`.trim()
        }
        header.setAttribute('aria-sort', active ? direction === 'asc' ? 'ascending' : 'descending' : 'none');
        if (filterButton) {
            filterButton.classList.toggle('active', filtered);
            filterButton.setAttribute('aria-pressed', String(filtered));
            const filterLabel = `${dataTableLocalized('Filtrer par')} ${label}`.trim();
            filterButton.setAttribute('aria-label', filterLabel);
            filterButton.title = filterLabel
        }
    })
}

function showDataTableEmptyState(table, visibleRows) {
    const body = table.tBodies[0];
    if (!body) return;
    let emptyRow = body.querySelector(':scope > tr[data-table-filter-empty="true"]');
    if (visibleRows || !dataTableRows(table).length) {
        emptyRow?.remove();
        return
    }
    if (emptyRow) return;
    emptyRow = document.createElement('tr');
    emptyRow.dataset.tableFilterEmpty = 'true';
    const cell = document.createElement('td');
    cell.className = 'empty';
    cell.colSpan = Math.max(1, table.tHead?.rows[table.tHead.rows.length - 1]?.cells.length || 1);
    cell.textContent = dataTableLocalized('Aucune ligne ne correspond aux filtres.');
    emptyRow.appendChild(cell);
    body.appendChild(emptyRow)
}

function applyGenericDataTable(table) {
    const state = dataTableState(table), rows = dataTableRows(table), collator = new Intl.Collator(uiLocale(), {
        numeric: true,
        sensitivity: 'base'
    });
    rows.forEach(row => {
        if (!DATA_TABLE_ROW_ORDER.has(row)) DATA_TABLE_ROW_ORDER.set(row, dataTableRowSequence++);
        row.hidden = !dataTableMatches(table, [...row.cells].map(dataTableCellText))
    });
    const desiredRows = [...rows];
    if (state.sortColumn !== null) {
        desiredRows.sort((left, right) => {
            const leftValue = dataTableCellText(left.cells[state.sortColumn]),
                rightValue = dataTableCellText(right.cells[state.sortColumn]),
                leftEmpty = !normalizeDataTableText(leftValue) || /^(?:—|–|-|n\/?a)$/iu.test(leftValue.trim()),
                rightEmpty = !normalizeDataTableText(rightValue) || /^(?:—|–|-|n\/?a)$/iu.test(rightValue.trim());
            if (leftEmpty !== rightEmpty) return leftEmpty ? 1 : -1;
            const compared = compareDataTableValues(leftValue, rightValue, collator);
            return compared
                ? compared * (state.sortDirection === 'asc' ? 1 : -1)
                : DATA_TABLE_ROW_ORDER.get(left) - DATA_TABLE_ROW_ORDER.get(right)
        })
    }
    const currentRows = dataTableRows(table), sameOrder = currentRows.length === desiredRows.length
        && desiredRows.every((row, index) => currentRows[index] === row);
    if (!sameOrder) desiredRows.forEach(row => table.tBodies[0].appendChild(row));
    showDataTableEmptyState(table, rows.filter(row => !row.hidden).length)
}

function refreshDataTableTools(table = null) {
    const tables = table
        ? [table]
        : [...document.querySelectorAll('table.data')];
    tables.filter(item => item?.matches?.('table.data')).forEach(item => {
        enhanceDataTable(item);
        if (!DATA_TABLE_ADAPTERS.has(item)) applyGenericDataTable(item);
        updateDataTableHeaderState(item)
    })
}

function registerDataTableAdapter(table, adapter) {
    if (!table || !adapter) return;
    DATA_TABLE_ADAPTERS.set(table, adapter);
    enhanceDataTable(table);
    updateDataTableHeaderState(table)
}

function dataTableChoices(values) {
    const limitedValues = values.slice(0, 10000).map(value => String(value ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean),
        unique = new Map();
    limitedValues.forEach(value => {
        const normalized = normalizeDataTableText(value);
        if (!normalized) return;
        const current = unique.get(normalized) || { kind: 'value', value: normalized, label: value.slice(0, 100), count: 0 };
        current.count++;
        unique.set(normalized, current)
    });
    if (unique.size <= 24) {
        return {
            label: 'Valeurs détectées',
            choices: [...unique.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label, uiLocale()))
        }
    }
    const keywords = new Map();
    limitedValues.forEach(value => {
        const rowKeywords = new Set((normalizeDataTableText(value).slice(0, 500).match(/[\p{L}][\p{L}\p{N}'’-]+/gu) || [])
            .filter(keyword => keyword.length >= 2 && !DATA_TABLE_STOP_WORDS.has(keyword)));
        rowKeywords.forEach(keyword => keywords.set(keyword, (keywords.get(keyword) || 0) + 1))
    });
    const keywordChoices = [...keywords.entries()]
        .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], uiLocale()))
        .slice(0, 30)
        .map(([value, count]) => ({ kind: 'keyword', value, label: value, count }));
    return keywordChoices.length
        ? { label: 'Mots-clés détectés', choices: keywordChoices }
        : { label: 'Valeurs détectées', choices: [...unique.values()].slice(0, 30) }
}

function closeDataTablePopover(restoreFocus = false) {
    if (!dataTablePopover || dataTablePopover.hidden) return;
    dataTablePopover.hidden = true;
    dataTablePopoverTrigger?.setAttribute('aria-expanded', 'false');
    if (restoreFocus && dataTablePopoverTrigger?.isConnected) dataTablePopoverTrigger.focus({ preventScroll: true });
    dataTablePopoverTrigger = null
}

function positionDataTablePopover(trigger) {
    const margin = 12, rect = trigger.getBoundingClientRect(), width = Math.min(360, window.innerWidth - margin * 2);
    dataTablePopover.style.width = `${width}px`;
    dataTablePopover.hidden = false;
    const height = dataTablePopover.offsetHeight,
        left = Math.min(window.innerWidth - width - margin, Math.max(margin, rect.right - width)),
        below = rect.bottom + 8,
        top = below + height <= window.innerHeight - margin ? below : Math.max(margin, rect.top - height - 8);
    dataTablePopover.style.left = `${left}px`;
    dataTablePopover.style.top = `${top}px`
}

function openDataTableFilter(table, columnIndex, trigger) {
    const state = dataTableState(table), existing = state.filters.get(columnIndex) || { query: '', choices: [] },
        values = dataTableValues(table).map(row => row[columnIndex] ?? ''), detected = dataTableChoices(values),
        header = table.querySelector(`thead th[data-table-column="${columnIndex}"]`),
        columnLabel = header?.querySelector('.table-column-label')?.textContent.trim() || '';
    dataTablePopover.replaceChildren();
    dataTablePopoverTrigger?.setAttribute('aria-expanded', 'false');
    dataTablePopoverTrigger = trigger;
    trigger.setAttribute('aria-expanded', 'true');

    const heading = document.createElement('div');
    heading.className = 'table-filter-heading';
    const title = document.createElement('strong');
    title.id = 'dataTableFilterTitle';
    title.textContent = `${dataTableLocalized('Filtrer la colonne')} « ${columnLabel} »`;
    dataTablePopover.setAttribute('aria-labelledby', title.id);
    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'table-filter-close';
    closeButton.textContent = '×';
    closeButton.setAttribute('aria-label', dataTableLocalized('Fermer'));
    closeButton.addEventListener('click', () => closeDataTablePopover(true));
    heading.append(title, closeButton);

    const form = document.createElement('form');
    const searchLabel = document.createElement('label');
    searchLabel.className = 'table-filter-search';
    const searchTitle = document.createElement('span');
    searchTitle.textContent = dataTableLocalized('Texte libre');
    const search = document.createElement('input');
    search.type = 'search';
    search.value = existing.query;
    search.placeholder = dataTableLocalized('Saisir un texte…');
    search.autocomplete = 'off';
    searchLabel.append(searchTitle, search);
    form.appendChild(searchLabel);

    const fieldset = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = dataTableLocalized(detected.label);
    fieldset.appendChild(legend);
    const selectedKeys = new Set(existing.choices.map(choice => `${choice.kind}:${choice.value}`));
    if (detected.choices.length) {
        const choices = document.createElement('div');
        choices.className = 'table-filter-choices';
        detected.choices.forEach(choice => {
            const label = document.createElement('label'), checkbox = document.createElement('input'), text = document.createElement('span');
            checkbox.type = 'checkbox';
            checkbox.checked = selectedKeys.has(`${choice.kind}:${choice.value}`);
            checkbox.dataTableChoice = choice;
            text.textContent = `${choice.label} (${choice.count})`;
            label.append(checkbox, text);
            choices.appendChild(label)
        });
        fieldset.appendChild(choices)
    } else {
        const noValue = document.createElement('p');
        noValue.textContent = dataTableLocalized('Aucune valeur détectée.');
        fieldset.appendChild(noValue)
    }
    form.appendChild(fieldset);

    const actions = document.createElement('div');
    actions.className = 'table-filter-actions';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = dataTableLocalized('Effacer le filtre');
    clear.addEventListener('click', () => {
        state.filters.delete(columnIndex);
        const adapter = DATA_TABLE_ADAPTERS.get(table);
        if (adapter?.refresh) adapter.refresh();
        else refreshDataTableTools(table);
        closeDataTablePopover(true)
    });
    const apply = document.createElement('button');
    apply.type = 'submit';
    apply.className = 'primary';
    apply.textContent = dataTableLocalized('Appliquer');
    actions.append(clear, apply);
    form.appendChild(actions);
    form.addEventListener('submit', event => {
        event.preventDefault();
        const choices = [...fieldset.querySelectorAll('input[type="checkbox"]:checked')].map(input => input.dataTableChoice);
        if (search.value.trim() || choices.length) state.filters.set(columnIndex, { query: search.value.trim(), choices });
        else state.filters.delete(columnIndex);
        const adapter = DATA_TABLE_ADAPTERS.get(table);
        if (adapter?.refresh) adapter.refresh();
        else refreshDataTableTools(table);
        closeDataTablePopover(true)
    });
    dataTablePopover.append(heading, form);
    positionDataTablePopover(trigger);
    search.focus({ preventScroll: true })
}

function sortDataTable(table, columnIndex) {
    const state = dataTableState(table), adapter = DATA_TABLE_ADAPTERS.get(table), adapterState = adapter?.sortState?.(),
        currentColumn = adapterState?.columnIndex ?? state.sortColumn,
        currentDirection = adapterState?.direction || state.sortDirection,
        direction = currentColumn === columnIndex && currentDirection === 'asc' ? 'desc' : 'asc';
    state.sortColumn = columnIndex;
    state.sortDirection = direction;
    if (adapter?.sort) adapter.sort(columnIndex, direction);
    else refreshDataTableTools(table)
}

function enhanceDataTable(table) {
    if (!table.tHead || table.dataset.tableToolsReady === 'true') return;
    const headerRow = table.tHead.rows[table.tHead.rows.length - 1];
    if (!headerRow) return;
    table.dataset.tableToolsReady = 'true';
    [...headerRow.cells].forEach((header, columnIndex) => {
        header.dataset.tableColumn = String(columnIndex);
        const wrapper = document.createElement('div'), label = document.createElement('span'),
            sortButton = document.createElement('button'), sortSymbol = document.createElement('span'), filterButton = document.createElement('button');
        wrapper.className = 'table-column-header';
        label.className = 'table-column-label';
        while (header.firstChild) label.appendChild(header.firstChild);
        sortButton.type = 'button';
        sortButton.className = 'table-sort-action';
        sortSymbol.className = 'table-sort-symbol';
        sortSymbol.textContent = '▲▼';
        sortSymbol.setAttribute('aria-hidden', 'true');
        sortButton.append(label, sortSymbol);
        sortButton.addEventListener('click', event => {
            event.stopPropagation();
            sortDataTable(table, columnIndex)
        });
        filterButton.type = 'button';
        filterButton.className = 'table-column-action table-filter-action';
        const filterIcon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
            filterPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        filterIcon.classList.add('table-filter-icon');
        filterIcon.setAttribute('viewBox', '0 0 16 16');
        filterIcon.setAttribute('aria-hidden', 'true');
        filterIcon.setAttribute('focusable', 'false');
        filterPath.setAttribute('d', 'M2.5 3.5h11L9 8.2v4.1L7 13.5V8.2L2.5 3.5z');
        filterIcon.appendChild(filterPath);
        filterButton.appendChild(filterIcon);
        filterButton.setAttribute('aria-haspopup', 'dialog');
        filterButton.setAttribute('aria-expanded', 'false');
        filterButton.addEventListener('click', event => {
            event.stopPropagation();
            if (dataTablePopoverTrigger === filterButton && !dataTablePopover.hidden) closeDataTablePopover(true);
            else openDataTableFilter(table, columnIndex, filterButton)
        });
        wrapper.append(sortButton, filterButton);
        header.appendChild(wrapper)
    });
    updateDataTableHeaderState(table)
}

function scheduleDataTableRefresh(table) {
    if (table) table.dataset.tableToolsRefresh = 'pending';
    if (dataTableRefreshFrame) return;
    dataTableRefreshFrame = requestAnimationFrame(() => {
        dataTableRefreshFrame = 0;
        document.querySelectorAll('table.data[data-table-tools-refresh="pending"]').forEach(item => {
            delete item.dataset.tableToolsRefresh;
            refreshDataTableTools(item)
        })
    })
}

function initializeDataTableTools(root = document) {
    if (document.body.dataset.tableToolsReady === 'true') return;
    document.body.dataset.tableToolsReady = 'true';
    dataTablePopover = document.createElement('div');
    dataTablePopover.id = 'dataTableFilterPopover';
    dataTablePopover.className = 'table-filter-popover';
    dataTablePopover.setAttribute('role', 'dialog');
    dataTablePopover.hidden = true;
    document.body.appendChild(dataTablePopover);
    refreshDataTableTools();
    const host = root.querySelector?.('#viewHost') || document.querySelector('#viewHost');
    if (host) {
        dataTableObserver = new MutationObserver(mutations => {
            const tables = new Set();
            mutations.forEach(mutation => {
                const owner = mutation.target.closest?.('table.data');
                if (owner) tables.add(owner);
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType !== Node.ELEMENT_NODE) return;
                    if (node.matches?.('table.data')) tables.add(node);
                    node.querySelectorAll?.('table.data').forEach(table => tables.add(table));
                    const table = node.closest?.('table.data');
                    if (table) tables.add(table)
                })
            });
            tables.forEach(scheduleDataTableRefresh)
        });
        dataTableObserver.observe(host, { childList: true, subtree: true })
    }
    document.addEventListener('click', event => {
        if (!dataTablePopover.hidden && !dataTablePopover.contains(event.target) && event.target !== dataTablePopoverTrigger) closeDataTablePopover()
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !dataTablePopover.hidden) closeDataTablePopover(true)
    });
    ['input', 'change'].forEach(eventName => document.addEventListener(eventName, event => {
        const table = event.target.closest?.('table.data');
        if (table && DATA_TABLE_STATES.get(table)?.filters.size) refreshDataTableTools(table)
    }));
    window.addEventListener('resize', () => closeDataTablePopover());
    window.addEventListener('scroll', event => {
        if (!(event.target instanceof Node) || !dataTablePopover?.contains(event.target)) closeDataTablePopover()
    }, true);
    document.addEventListener('portfolio:languagechange', () => {
        closeDataTablePopover();
        document.querySelectorAll('table.data').forEach(table => {
            dataTableState(table).filters.clear();
            const adapter = DATA_TABLE_ADAPTERS.get(table);
            if (adapter?.refresh) adapter.refresh();
            else refreshDataTableTools(table)
        })
    })
}
