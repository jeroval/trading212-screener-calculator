'use strict';

  const ASSET_VERSION = 'asset-49da608165f2';
const VIEW_ROOT = 'src/views';
const APPLICATION_SCRIPTS = [
  'assets/js/app/core.js',
  'assets/js/app/table-tools.js',
  'assets/js/domain/financial-calculations.js',
  'assets/js/app/account-core.js',
  'assets/js/app/trading212-api.js',
  'assets/js/app/portfolio-data.js',
  'assets/js/app/quality-dashboard.js',
  'assets/js/app/chart-primitives.js',
  'assets/js/app/dashboard-charts.js',
  'assets/js/app/activity-card.js',
  'assets/js/app/income-tax.js',
  'assets/js/app/planning.js',
  'assets/js/app/investor-profile.js',
  'assets/js/app/bootstrap.js'
];

const VIEW_DEFINITIONS = [
  { id: 'summary', path: 'dashboard/summary.html', title: 'Tableau de bord', usesPeriodControls: true },
  { id: 'performance', path: 'dashboard/performance.html', title: 'Performance estimée', usesPeriodControls: true },
  { id: 'positions', path: 'dashboard/positions.html', title: 'Détails par lignes', usesPeriodControls: true },
  { id: 'activity', path: 'analytics/activity.html', title: 'Plus / Moins-values', usesPeriodControls: true },
  { id: 'profile', path: 'dashboard/profile.html', title: 'Profil investisseur' },
  { id: 'dividends', path: 'analytics/dividends.html', title: 'Dividendes et intérêts', usesPeriodControls: true },
  { id: 'costs', path: 'analytics/costs.html', title: 'Frais et taux de change', usesPeriodControls: true },
  { id: 'card', path: 'analytics/card.html', title: 'Carte Trading 212', usesPeriodControls: true },
  { id: 'projections', path: 'planning/projections.html', title: 'Projections patrimoniales' },
  { id: 'rebalance', path: 'planning/rebalance.html', title: 'Calculatrice de rééquilibrage' },
  { id: 'tax', path: 'planning/tax.html', title: 'Assistant de déclaration' },
  { id: 'data', path: 'data/data.html', title: 'Sources et imports' },
  { id: 'api-report', path: 'data/api-report.html', title: 'Contrôle qualité' },
  { id: 'legal', path: 'legal/legal.html', title: 'Informations légales' }
];
const VIEW_BY_ID = new Map(VIEW_DEFINITIONS.map(view => [view.id, view]));
const LEGACY_VIEW_ALIASES = new Map([
  ['heatmap', 'positions'],
  ['legal-method', 'legal'],
  ['legal-storage', 'legal'],
  ['legal-security', 'legal']
]);

function selectedViewId() {
  const route = location.hash.replace('#', '');
  const resolvedRoute = LEGACY_VIEW_ALIASES.get(route) || route;
  return VIEW_BY_ID.has(resolvedRoute) ? resolvedRoute : 'summary';
}

function activateView(viewId, updateHistory = true) {
  const view = VIEW_BY_ID.get(viewId) || VIEW_BY_ID.get('summary');
  const localizedTitle = window.PortfolioI18n?.translate(view.title) || view.title;
  document.querySelectorAll('.view').forEach(element => {
    const active = element.id === view.id;
    element.classList.toggle('active', active);
    element.hidden = !active;
  });
  document.querySelectorAll('.tool-nav .tab').forEach(button => {
    const active = button.dataset.view === view.id;
    button.classList.toggle('active', active);
    button.setAttribute('aria-current', active ? 'page' : 'false');
  });
  document.querySelector('#pageTitle').textContent = localizedTitle;
  document.title = `${localizedTitle} · Portfolio Studio`;
  document.querySelector('.toolbar').hidden = !view.usesPeriodControls;
  document.dispatchEvent(new CustomEvent('portfolio:viewchange', { detail: { id: view.id } }));
  if (matchMedia('(max-width: 850px)').matches) {
    const sidebar = document.querySelector('.sidebar');
    const activeButton = document.querySelector(`.tab[data-view="${view.id}"]`);
    const buttonRect = activeButton.getBoundingClientRect();
    const sidebarRect = sidebar.getBoundingClientRect();
    sidebar.scrollTo({
      left: sidebar.scrollLeft + buttonRect.left - sidebarRect.left - sidebar.clientWidth / 2 + buttonRect.width / 2,
      behavior: updateHistory ? 'smooth' : 'auto'
    });
    if (updateHistory) window.scrollTo({ top: 0, behavior: 'auto' });
  }
  if (updateHistory && location.hash !== `#${view.id}`) history.pushState(null, '', `#${view.id}`);
}

async function loadApplication() {
  const host = document.querySelector('#viewHost');
  const fragments = await Promise.all(VIEW_DEFINITIONS.map(async view => {
    if (location.protocol === 'file:') {
      if (!window.PORTFOLIO_VIEWS?.[view.id]) throw new Error(`Vue locale ${view.id} indisponible`);
      return window.PORTFOLIO_VIEWS[view.id];
    }
    try {
      const response = await fetch(`${VIEW_ROOT}/${view.path}?v=${ASSET_VERSION}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    } catch (error) {
      if (window.PORTFOLIO_VIEWS?.[view.id]) return window.PORTFOLIO_VIEWS[view.id];
      throw new Error(`Vue ${view.id} indisponible : ${error.message}`);
    }
  }));
  host.innerHTML = fragments.join('\n');
  window.PortfolioI18n?.refresh(host);
  activateView(selectedViewId(), false);
  document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => activateView(button.dataset.view)));
  document.querySelector('#openWindow').addEventListener('click', () => {
    const url = new URL(location.href);
    url.hash = selectedViewId();
    window.open(url.href, '_blank', 'noopener');
  });
  window.addEventListener('hashchange', () => activateView(selectedViewId(), false));
  for (const path of APPLICATION_SCRIPTS) {
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = `${path}?v=${ASSET_VERSION}`;
      script.async = false;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Script indisponible : ${path}`));
      document.body.appendChild(script);
    });
  }
}

loadApplication().catch(error => {
  document.querySelector('#viewHost').innerHTML = `<div class="load-error"><b>Impossible de charger les outils.</b><br>${error.message}<br><small>Vérifiez les ressources de assets/js et les vues de src/views.</small></div>`;
  window.PortfolioI18n?.refresh(document.querySelector('#viewHost'));
});

document.addEventListener('portfolio:languagechange', () => activateView(selectedViewId(), false));
