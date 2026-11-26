'use strict';

// Primitives de rendu partagées par les graphiques du tableau de bord.
// Elles restent sans état propre : l'état global et les formats sont fournis
// par core.js, chargé avant ce fichier.
function val(id, value, percentage = false) {
    const element = document.querySelector(id);
    if (value === null || !Number.isFinite(value)) {
        element.textContent = '—';
        element.classList.remove('positive', 'negative');
        return
    }
    element.textContent = percentage ? P.format(value) : money.format(value);
    element.classList.toggle('positive', value > 0);
    element.classList.toggle('negative', value < 0)
}

function moneyOrDash(value) {
    return Number.isFinite(value) ? money.format(value) : '—'
}

function percentOrDash(value) {
    return Number.isFinite(value) ? P.format(value) : '—'
}

function axes(width, height, padding, minimum, maximum, formatValue) {
    let markup = '';
    for (let index = 0; index < 5; index++) {
        const y = padding.t + (height - padding.t - padding.b) * index / 4;
        const value = maximum - (maximum - minimum) * index / 4;
        markup += `<line x1="${padding.l}" y1="${y}" x2="${width-padding.r}" y2="${y}" stroke="var(--line)"/><text x="${padding.l-7}" y="${y+4}" text-anchor="end" fill="var(--muted)" font-size="11">${formatValue(value)}</text>`
    }
    return markup
}
