'use strict';

const LIMITS = Object.freeze({
    textCharacters: 25 * 1024 * 1024,
    rows: 250000,
    columns: 128,
    cellCharacters: 100000
});

function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    if (text.length > LIMITS.textCharacters) throw new Error('Fichier CSV trop volumineux (25 Mo maximum)');
    const output = [];
    let row = [], value = '', quoted = false;
    const pushCell = () => {
        if (value.length > LIMITS.cellCharacters) throw new Error('Cellule CSV anormalement volumineuse');
        row.push(value);
        if (row.length > LIMITS.columns) throw new Error('Fichier CSV trop large (128 colonnes maximum)');
        value = ''
    };
    const pushRow = () => {
        pushCell();
        if (row.some(Boolean)) output.push(row);
        if (output.length > LIMITS.rows + 1) throw new Error('Historique trop volumineux (250 000 opérations maximum)');
        row = []
    };
    for (let index = 0; index < text.length; index++) {
        const character = text[index];
        if (character === '"') {
            if (quoted && text[index + 1] === '"') {
                value += '"';
                index++
            } else quoted = !quoted
        } else if (character === ',' && !quoted) pushCell();
        else if ((character === '\r' || character === '\n') && !quoted) {
            if (character === '\r' && text[index + 1] === '\n') index++;
            pushRow()
        } else value += character
    }
    if (quoted) throw new Error('Guillemet CSV non fermé');
    if (value || row.length) pushRow();
    const headers = output.shift() || [];
    return output.map(values => Object.fromEntries(headers.map((header, index) => [header, values[index] || ''])))
}

self.onmessage = event => {
    try {
        const buffer = event.data?.buffer;
        if (!(buffer instanceof ArrayBuffer)) throw new Error('Contenu CSV invalide');
        const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        self.postMessage({ rows: parseCsv(text) })
    } catch (error) {
        self.postMessage({ error: error instanceof Error ? error.message : 'Analyse CSV impossible' })
    }
};
