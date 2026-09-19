'use strict';

const tools = [
  'data',
  'summary',
  'performance',
  'activity',
  'costs',
  'dividends',
  'projections',
  'tax',
  'heatmap',
  'positions'
];

const titles = {
  data: 'Données et imports',
  summary: 'Synthèse du portefeuille',
  performance: 'Analyse de performance',
  activity: 'Activité et flux',
  costs: 'Frais et taux de change',
  dividends: 'Dividendes et revenus',
  projections: 'Projections patrimoniales',
  tax: 'Fiscalité française',
  heatmap: 'Heatmap des performances',
  positions: 'Screener des positions'
};

function selectedTool() {
  const route = location.hash.replace('#', '');
  return tools.includes(route) ? route : 'summary';
}

function activateTool(name, updateHistory = true) {
  document.querySelectorAll('.view').forEach(view => view.classList.toggle('active', view.id === name));
  document.querySelectorAll('.tab').forEach(button => button.classList.toggle('active', button.dataset.view === name));
  document.querySelector('#pageTitle').textContent = titles[name];
  document.title = `${titles[name]} · Portfolio Studio`;
  if (matchMedia('(max-width: 850px)').matches) {
    const sidebar = document.querySelector('.sidebar');
    const activeButton = document.querySelector(`.tab[data-view="${name}"]`);
    const buttonRect = activeButton.getBoundingClientRect();
    const sidebarRect = sidebar.getBoundingClientRect();
    sidebar.scrollTo({
      left: sidebar.scrollLeft + buttonRect.left - sidebarRect.left - sidebar.clientWidth / 2 + buttonRect.width / 2,
      behavior: updateHistory ? 'smooth' : 'auto'
    });
    if (updateHistory) window.scrollTo({ top: 0, behavior: 'auto' });
  }
  if (updateHistory && location.hash !== `#${name}`) history.pushState(null, '', `#${name}`);
}

async function loadTools() {
  const host = document.querySelector('#viewHost');
  const fragments = await Promise.all(tools.map(async name => {
    if (location.protocol === 'file:') {
      if (!window.PORTFOLIO_VIEWS?.[name]) throw new Error(`Vue locale ${name} indisponible`);
      return window.PORTFOLIO_VIEWS[name];
    }
    try {
      const response = await fetch(`views/${name}.html`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    } catch (error) {
      if (window.PORTFOLIO_VIEWS?.[name]) return window.PORTFOLIO_VIEWS[name];
      throw new Error(`Vue ${name} indisponible : ${error.message}`);
    }
  }));
  host.innerHTML = fragments.join('\n');
  activateTool(selectedTool(), false);
  document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => activateTool(button.dataset.view)));
  document.querySelector('#openWindow').addEventListener('click', () => {
    const url = new URL(location.href);
    url.hash = selectedTool();
    window.open(url.href, '_blank', 'noopener');
  });
  window.addEventListener('hashchange', () => activateTool(selectedTool(), false));
  const script = document.createElement('script');
  script.src = 'app.js';
  script.defer = true;
  document.body.appendChild(script);
}

loadTools().catch(error => {
  document.querySelector('#viewHost').innerHTML = `<div class="load-error"><b>Impossible de charger les outils.</b><br>${error.message}<br><small>Vérifiez que index.html et views.bundle.js se trouvent dans le même dossier.</small></div>`;
});
