'use strict';

(() => {
  const STORAGE_KEY = 'portfolio-studio-language';
  const SUPPORTED = new Set(['fr', 'en-GB']);

  // Les vues restent écrites en français : cette table traduit aussi les contenus
  // recréés dynamiquement par les modules de assets/js/app, sans dupliquer les modèles HTML.
  const EN = window.PORTFOLIO_TRANSLATIONS?.['en-GB'];
  if (!EN) throw new Error('Le catalogue de traduction en-GB est introuvable.');

  const REVERSE = Object.fromEntries(Object.entries(EN).map(([fr, en]) => [en, fr]));
  const FRAGMENTS = Object.entries(EN)
    .filter(([fr, en]) => fr !== en && fr.length >= 4 && en.length >= 4)
    .sort((left, right) => right[0].length - left[0].length);
  const REVERSE_FRAGMENTS = FRAGMENTS.map(([fr, en]) => [en, fr])
    .sort((left, right) => right[0].length - left[0].length);
  const RULES = [
    [/^(\d+) opération\(s\)$/u, '$1 operation(s)', /^(\d+) operation\(s\)$/u, '$1 opération(s)'],
    [/^(\d+) opérations$/u, '$1 transactions', /^(\d+) transactions$/u, '$1 opérations'],
    [/^(\d+) position\(s\) ouverte\(s\)$/u, '$1 open position(s)', /^(\d+) open position\(s\)$/u, '$1 position(s) ouverte(s)'],
    [/^(\d+) position\(s\)$/u, '$1 holding(s)', /^(\d+) holding\(s\)$/u, '$1 position(s)'],
    [/^(\d+) fichier\(s\)$/u, '$1 file(s)', /^(\d+) file\(s\)$/u, '$1 fichier(s)'],
    [/^(\d+) mois$/u, '$1 months', /^(\d+) months$/u, '$1 mois'],
    [/^(\d+) ans$/u, '$1 years', /^(\d+) years$/u, '$1 ans'],
    [/^([\d\s.,]+) j \(~([\d\s.,]+) mois\)$/u, '$1 days (~$2 months)', /^([\d\s.,]+) days \(~([\d\s.,]+) months\)$/u, '$1 j (~$2 mois)'],
    [/^(.+\d) au (\d.+)$/u, '$1 to $2', /^(.+\d) to (\d.+)$/u, '$1 au $2'],
    [/^(\d+) opérations · (\d+) mois · (\d+) instruments$/u, '$1 transactions · $2 months · $3 instruments', /^(\d+) transactions · (\d+) months · (\d+) instruments$/u, '$1 opérations · $2 mois · $3 instruments'],
    [/^⚠ (\d+) point\(s\) à vérifier$/u, '⚠ $1 item(s) to check', /^⚠ (\d+) item\(s\) to check$/u, '⚠ $1 point(s) à vérifier'],
    [/^Déclaration (\d{4}) [·—] revenus (\d{4})$/u, 'Tax return $1 · income $2', /^Tax return (\d{4}) [·—] income (\d{4})$/u, 'Déclaration $1 · revenus $2'],
    [/^Actualisé le (.+)$/u, 'Updated on $1', /^Updated on (.+)$/u, 'Actualisé le $1'],
    [/^Depuis le (.+)$/u, 'Since $1', /^Since (.+)$/u, 'Depuis le $1'],
    [/^Du (.+) à aujourd’hui$/u, 'From $1 to today', /^From (.+) to today$/u, 'Du $1 à aujourd’hui']
  ];

  function storedLocale() {
    try { return localStorage.getItem(STORAGE_KEY); }
    catch (_) { return null; }
  }

  const savedLocale = storedLocale();
  let locale = SUPPORTED.has(savedLocale) ? savedLocale : 'fr';
  let translating = false;

  function translate(value, requestedLocale = locale) {
    if (typeof value !== 'string' || !value.trim()) return value;
    const leading = value.match(/^\s*/u)[0];
    const trailing = value.match(/\s*$/u)[0];
    const source = value.trim();
    const exact = requestedLocale === 'en-GB' ? EN[source] : REVERSE[source];
    if (exact) return `${leading}${exact}${trailing}`;
    const alreadyTranslated = requestedLocale === 'en-GB'
      ? Object.prototype.hasOwnProperty.call(REVERSE, source)
      : Object.prototype.hasOwnProperty.call(EN, source);
    if (alreadyTranslated) return value;
    for (const [frPattern, enReplacement, enPattern, frReplacement] of RULES) {
      const pattern = requestedLocale === 'en-GB' ? frPattern : enPattern;
      if (pattern.test(source)) {
        return `${leading}${source.replace(pattern, requestedLocale === 'en-GB' ? enReplacement : frReplacement)}${trailing}`;
      }
    }
    const fragments = requestedLocale === 'en-GB' ? FRAGMENTS : REVERSE_FRAGMENTS;
    let translatedSource = source;
    fragments.forEach(([from, to]) => {
      if (translatedSource.includes(from)) translatedSource = translatedSource.split(from).join(to);
    });
    if (translatedSource !== source) return `${leading}${translatedSource}${trailing}`;
    return value;
  }

  function translateElement(element) {
    if (!(element instanceof Element) || element.matches('script, style')) return;
    ['title', 'placeholder', 'aria-label', 'data-info'].forEach(attribute => {
      if (element.hasAttribute(attribute)) {
        const current = element.getAttribute(attribute);
        const translated = translate(current);
        if (translated !== current) element.setAttribute(attribute, translated);
      }
    });
    element.childNodes.forEach(node => {
      if (node.nodeType === Node.TEXT_NODE) {
        const translated = translate(node.nodeValue);
        if (translated !== node.nodeValue) node.nodeValue = translated;
      }
      else if (node.nodeType === Node.ELEMENT_NODE) translateElement(node);
    });
  }

  function refresh(root = document.body) {
    if (!root || translating) return;
    translating = true;
    try {
      if (root.nodeType === Node.TEXT_NODE) {
        const translated = translate(root.nodeValue);
        if (translated !== root.nodeValue) root.nodeValue = translated;
      }
      else if (root.nodeType === Node.ELEMENT_NODE) translateElement(root);
      const title = document.querySelector('title');
      if (title) {
        const translated = translate(title.textContent);
        if (translated !== title.textContent) title.textContent = translated;
      }
    } finally {
      translating = false;
      // Les mutations provoquées par nos propres traductions ne doivent jamais
      // programmer un nouveau cycle d'observation.
      observer.takeRecords();
    }
  }

  function setLocale(nextLocale) {
    locale = SUPPORTED.has(nextLocale) ? nextLocale : 'fr';
    try { localStorage.setItem(STORAGE_KEY, locale); }
    catch (_) { /* Le mode fichier privé peut interdire le stockage local. */ }
    document.documentElement.lang = locale;
    const selector = document.querySelector('#languageSelect');
    if (selector) selector.value = locale;
    refresh();
    document.dispatchEvent(new CustomEvent('portfolio:languagechange', { detail: { locale } }));
  }

  const observer = new MutationObserver(mutations => {
    if (translating) return;
    mutations.forEach(mutation => {
      if (mutation.type === 'characterData') refresh(mutation.target);
      mutation.addedNodes.forEach(refresh);
    });
  });

  window.PortfolioI18n = {
    get locale() { return locale; },
    refresh,
    setLocale,
    translate
  };

  const start = () => {
    const selector = document.querySelector('#languageSelect');
    if (selector) {
      selector.value = locale;
      selector.addEventListener('change', event => setLocale(event.target.value));
    }
    document.documentElement.lang = locale;
    refresh();
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
