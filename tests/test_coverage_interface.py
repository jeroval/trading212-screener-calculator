import json
import os
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "views"
VIEW_FILES = {path.stem: path for path in VIEWS.rglob("*.html")}
APPLICATION_DIRECTORY = ROOT / "assets" / "js" / "app"
DOMAIN_DIRECTORY = ROOT / "assets" / "js" / "domain"
DOMAIN_MODULES = ("financial-calculations.js",)
APPLICATION_MODULES = (
    "core.js",
    "table-tools.js",
    "account-core.js",
    "trading212-api.js",
    "portfolio-data.js",
    "quality-dashboard.js",
    "chart-primitives.js",
    "dashboard-charts.js",
    "activity-card.js",
    "income-tax.js",
    "planning.js",
    "investor-profile.js",
    "bootstrap.js",
)
STYLESHEETS = (
    "base.css",
    "features.css",
    "data-imports.css",
    "shell.css",
    "responsive.css",
    "card.css",
)
SHELL = ROOT / "assets" / "js" / "shell.js"
I18N = ROOT / "assets" / "js" / "i18n.js"
EN_GB_TRANSLATIONS = ROOT / "assets" / "js" / "translations" / "en-gb.js"
BUNDLE = ROOT / "assets" / "js" / "generated" / "views-bundle.js"
CONNECTOR = ROOT / "server" / "trading212_connector.py"
ECS_LOGGING = ROOT / "server" / "ecs_logging.py"
WINDOWS_LAUNCHER = ROOT / "ouvrir-portfolio-studio-windows.cmd"
LINUX_LAUNCHER = ROOT / "ouvrir-portfolio-studio-linux.desktop"


class CombinedJavaScriptSource:
    """Expose les modules applicatifs comme une source unique pour les assertions."""

    def __init__(self, directory):
        self.directory = directory

    def read_text(self, encoding="utf-8"):
        domain = [
            (DOMAIN_DIRECTORY / name).read_text(encoding=encoding)
            for name in DOMAIN_MODULES
        ]
        application = [
            (self.directory / name).read_text(encoding=encoding)
            for name in APPLICATION_MODULES
        ]
        return "\n".join(domain + application)


APPLICATION = CombinedJavaScriptSource(APPLICATION_DIRECTORY)


def view_source(name):
    return VIEW_FILES[name].read_text(encoding="utf-8")


def translation_source():
    return EN_GB_TRANSLATIONS.read_text(encoding="utf-8")


class VisibleTextParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hidden_depth = 0
        self.values = []

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style"}:
            self.hidden_depth += 1
        for name, value in attrs:
            if name in {"title", "placeholder", "aria-label", "data-info"} and value:
                self.values.append(" ".join(value.split()))

    def handle_endtag(self, tag):
        if tag in {"script", "style"}:
            self.hidden_depth -= 1

    def handle_data(self, data):
        value = " ".join(data.split())
        if not self.hidden_depth and value and any(character.isalpha() for character in value):
            self.values.append(value)


class CoverageInterfaceTests(unittest.TestCase):
    def test_browser_imports_have_explicit_resource_limits(self):
        core = (APPLICATION_DIRECTORY / "core.js").read_text(encoding="utf-8")
        portfolio = (APPLICATION_DIRECTORY / "portfolio-data.js").read_text(encoding="utf-8")
        api = (APPLICATION_DIRECTORY / "trading212-api.js").read_text(encoding="utf-8")
        self.assertIn("const IMPORT_LIMITS = Object.freeze", core)
        self.assertIn("fileBytes: 25 * 1024 * 1024", core)
        self.assertIn("rows: 250000", core)
        self.assertIn("files.length > IMPORT_LIMITS.files", portfolio)
        self.assertIn("S.datasets.api.length + rows.length > IMPORT_LIMITS.rows", api)

    def test_csv_parsing_uses_a_bounded_web_worker(self):
        core = (APPLICATION_DIRECTORY / "core.js").read_text(encoding="utf-8")
        portfolio = (APPLICATION_DIRECTORY / "portfolio-data.js").read_text(encoding="utf-8")
        worker = (ROOT / "assets" / "js" / "workers" / "csv-worker.js").read_text(encoding="utf-8")
        self.assertIn("new Worker(`assets/js/workers/csv-worker.js?v=${ASSET_VERSION}`)", core)
        self.assertIn("worker.postMessage({ buffer }, [buffer])", core)
        self.assertIn("worker.terminate()", core)
        self.assertIn("await parseCsvFile(file)", portfolio)
        self.assertIn("rows: 250000", worker)
        self.assertIn("if (quoted) throw new Error", worker)

    def test_only_one_launcher_per_platform_is_exposed_at_project_root(self):
        launcher_names = {
            path.name
            for path in ROOT.iterdir()
            if path.is_file() and (path.name.startswith("ouvrir-portfolio-studio-") or path.name.startswith("start-connected"))
        }
        self.assertEqual(launcher_names, {WINDOWS_LAUNCHER.name, LINUX_LAUNCHER.name})
        self.assertFalse((ROOT / "launchers").exists())

        windows_source = WINDOWS_LAUNCHER.read_text(encoding="utf-8")
        desktop_source = LINUX_LAUNCHER.read_text(encoding="utf-8")
        self.assertIn("server", windows_source)
        self.assertIn("-m server.trading212_connector", windows_source)
        self.assertIn("/api/trading212/status", windows_source)
        self.assertIn("where py", windows_source)
        if os.name != "nt":
            self.assertTrue(LINUX_LAUNCHER.stat().st_mode & 0o111)
        self.assertIn("[Desktop Entry]", desktop_source)
        self.assertIn("Exec=python3 -c", desktop_source)
        self.assertIn("runpy.run_module('server.trading212_connector'", desktop_source)
        self.assertIn("socket", desktop_source)
        self.assertIn("Terminal=false", desktop_source)
        self.assertIn("Actions=Stop;", desktop_source)
        self.assertIn("Exec=pkill -f server.trading212_connector", desktop_source)
        self.assertIn("Path=/home/jeroval/Github/trading212-calculator", desktop_source)
        self.assertFalse((ROOT / "ouvrir-portfolio-studio-linux.sh").exists())

    def test_project_layout_and_javascript_module_order_are_explicit(self):
        shell = SHELL.read_text(encoding="utf-8")
        actual_modules = {path.name for path in APPLICATION_DIRECTORY.glob("*.js")}
        self.assertEqual(actual_modules, set(APPLICATION_MODULES))
        offsets = [shell.index(f"'assets/js/app/{name}'") for name in APPLICATION_MODULES]
        self.assertEqual(offsets, sorted(offsets))
        domain_offsets = [shell.index(f"'assets/js/domain/{name}'") for name in DOMAIN_MODULES]
        self.assertLess(shell.index("'assets/js/app/core.js'"), min(domain_offsets))
        self.assertLess(max(domain_offsets), shell.index("'assets/js/app/account-core.js'"))
        for name in APPLICATION_MODULES:
            source = (APPLICATION_DIRECTORY / name).read_text(encoding="utf-8")
            self.assertTrue(source.startswith("'use strict';"), name)
        for obsolete in ("app.js", "shell.js", "i18n.js", "styles.css", "views.bundle.js"):
            self.assertFalse((ROOT / obsolete).exists(), obsolete)
        self.assertFalse((ROOT / "assets" / "js" / "generated" / "views.bundle.js").exists())
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        style_offsets = [index.index(f"assets/css/{name}") for name in STYLESHEETS]
        self.assertEqual(style_offsets, sorted(style_offsets))
        self.assertEqual({path.name for path in (ROOT / "assets" / "css").glob("*.css")}, set(STYLESHEETS))

    def test_source_files_follow_the_documented_naming_conventions(self):
        source_roots = (ROOT / "assets", ROOT / "src", ROOT / "server", ROOT / "tools", ROOT / "tests")
        kebab_case = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
        snake_case = re.compile(r"^(?:test_)?[a-z0-9]+(?:_[a-z0-9]+)*$")
        for source_root in source_roots:
            for path in source_root.rglob("*"):
                if path.is_dir() and path.name != "__pycache__":
                    self.assertRegex(path.name, kebab_case, str(path.relative_to(ROOT)))
                    continue
                if not path.is_file() or "__pycache__" in path.parts or path.suffix == ".pyc" or path.name == "__init__.py":
                    continue
                expected = snake_case if path.suffix == ".py" else kebab_case
                self.assertRegex(path.stem, expected, str(path.relative_to(ROOT)))

        self.assertEqual(len(VIEW_FILES), len(tuple(VIEWS.rglob("*.html"))))

    def test_coverage_and_reconciliation_controls_exist_once(self):
        summary = view_source("summary")
        data_view = view_source("data")
        coverage_controls = {
            "coverageStatus", "coverageTimeline", "coverageFirst", "coverageLast",
            "coverageSnapshot", "coverageMode", "historyComplete", "openingDate",
            "openingValue", "applyOpeningBalance",
        }
        reconciliation_controls = {"accountReconciliation", "reconciliationBridge"}
        data_identifiers = re.findall(r'id="([^"]+)"', data_view)
        summary_identifiers = re.findall(r'id="([^"]+)"', summary)
        self.assertTrue(coverage_controls.issubset(data_identifiers))
        self.assertTrue(reconciliation_controls.issubset(summary_identifiers))
        self.assertIn("reconciliationStatusInfo", summary_identifiers)
        self.assertIn('class="metric-info-trigger" id="reconciliationStatusInfo"', summary)
        self.assertNotIn('id="reconciliationNotice"', summary)
        self.assertFalse(coverage_controls.intersection(summary_identifiers))
        all_identifiers = data_identifiers + summary_identifiers
        self.assertEqual(len(all_identifiers), len(set(all_identifiers)))

    def test_import_defaults_to_zero_at_the_earliest_available_date(self):
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn("openingBalanceMode: 'uninitialized'", application)
        self.assertIn("const firstImportedDate = rows.map", application)
        self.assertIn("S.openingBalance = { date: firstImportedDate, value: 0 }", application)
        self.assertIn("S.openingBalanceMode = 'automatic'", application)
        self.assertIn("S.openingBalanceMode = 'manual'", application)
        self.assertIn("S.openingBalanceMode = 'cleared'", application)
        self.assertIn("première date détectée avec un capital initial de 0 €", application)

    def test_translation_does_not_retranslate_text_already_in_target_language(self):
        i18n = I18N.read_text(encoding="utf-8")
        self.assertIn("const alreadyTranslated", i18n)
        self.assertIn("Object.prototype.hasOwnProperty.call(EN, source)", i18n)
        self.assertIn("Object.prototype.hasOwnProperty.call(REVERSE, source)", i18n)
        self.assertIn("if (alreadyTranslated) return value", i18n)

    def test_source_import_page_is_compact_and_shows_only_actionable_issues(self):
        data_view = view_source("data")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "data-imports.css").read_text(encoding="utf-8")
        self.assertIn('id="importOverview" hidden', data_view)
        self.assertNotIn('id="qualityPanel"', data_view + application)
        self.assertIn('<aside class="source-alert source-import-error" id="importErrorPanel" hidden role="alert"', data_view)
        self.assertIn('id="coverageMessage" hidden', data_view)
        self.assertIn('class="coverage-options"', data_view)
        self.assertIn('Valider la date de départ', data_view)
        self.assertIn('Renseigner une autre date de début', data_view)
        self.assertIn('class="coverage-confirm-bubble"', data_view)
        self.assertIn('border-left: 1px solid rgba(255, 255, 255, .78)', styles)
        responsive = (ROOT / "assets" / "css" / "responsive.css").read_text(encoding="utf-8")
        self.assertIn('@media(max-width:700px)', responsive)
        self.assertIn('Confirmer l’import complet', application)
        self.assertIn('L’export commence à la première opération détectée', application)
        self.assertIn('les apports, retraits et performances antérieurs ne sont pas comptés', application)
        self.assertIn('capital initial de 0 €', application)
        self.assertIn('id="coveragePanel" hidden', data_view)
        self.assertIn('id="importHistoryPanel" hidden', data_view)
        self.assertIn('id="sourceDetails" hidden', data_view)
        self.assertEqual(data_view.count("<details"), 0)
        self.assertNotIn("api-diagnostics-details", data_view)
        self.assertIn('id="apiHistorySync"', data_view)
        self.assertIn('id="historyComplete"', data_view)
        self.assertIn('class="coverage-actions"', data_view)
        self.assertNotIn("Contrôles automatiques réussis", data_view + application)
        source_app = (APPLICATION_DIRECTORY / "account-core.js").read_text(encoding="utf-8") + (APPLICATION_DIRECTORY / "portfolio-data.js").read_text(encoding="utf-8")
        self.assertNotIn("En attente de données", data_view + source_app)
        self.assertIn("dataQuality(S.data, { includeRows: false }).checks", application)
        self.assertIn("panel.hidden = !importFailures.length", application)
        self.assertIn("summary.textContent = importFailures.length === 1", application)
        self.assertIn("target.hidden = !error", application)
        self.assertIn("status.hidden = true", application)
        self.assertIn('role="list"', data_view)
        self.assertIn('role="listitem"', application)
        self.assertIn(".source-alert", styles)
        self.assertIn("@media(min-width:1101px) and (min-height:760px)", styles)
        self.assertIn("main.workspace:has(#data.active)", styles)
        self.assertIn("height: 100dvh", styles)
        self.assertIn("@media(max-width:1100px)", styles)
        self.assertIn("#data.active:has(#sourceDetails:not([hidden]))", styles)
        self.assertIn("grid-template-rows: auto auto minmax(0, 1fr)", styles)
        self.assertIn(".coverage-actions", styles)

    def test_ambiguous_metrics_have_hover_and_touch_explanations(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        self.assertGreaterEqual(summary.count('class="metric-info-trigger"'), 1)
        self.assertIn("function metricInfoButton", application)
        self.assertIn("metricInfoButton(item.label, item.help)", application)
        self.assertIn("function initializeMetricInfo", application)
        self.assertIn("document.addEventListener('mouseover'", application)
        self.assertIn(".metric-info-trigger::before", styles)
        self.assertIn("inset: -5px", styles)

    def test_all_panels_can_be_expanded_accessibly(self):
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        translations = translation_source()
        self.assertIn("function initializePanelExpansion", application)
        self.assertIn("initializePanelExpansion();", application)
        self.assertIn("root?.querySelectorAll?.('.panel')", application)
        self.assertIn("backdrop.addEventListener('click', close)", application)
        self.assertIn("event.key === 'Escape'", application)
        self.assertIn("floatingControls.className = 'panel-focus-controls'", application)
        self.assertIn("floatingControls.appendChild(element)", application)
        self.assertIn("controls.push(document.querySelector('#privacyToggle'))", application)
        self.assertIn("restoreControls();", application)
        self.assertIn(".panel.panel-expanded", styles)
        self.assertIn(".panel-focus-backdrop", styles)
        self.assertIn(".panel-focus-controls", styles)
        self.assertIn("box-shadow: 0 18px 48px", styles)
        self.assertRegex(styles, r"(?s)\.chart-tooltip\s*\{.*?z-index:\s*1250")
        self.assertRegex(styles, r"(?s)\.allocation-tooltip\s*\{.*?z-index:\s*1250")
        self.assertIn("'Agrandir le panneau': 'Expand panel'", translations)
        self.assertIn("'Rétrécir le panneau': 'Shrink panel'", translations)
        self.assertIn("portfolio:panelresize", application)
        self.assertIn("document.addEventListener('click'", application)
        self.assertIn("event.key === 'Escape'", application)
        self.assertIn("Le latent est exclu", application)
        self.assertIn(".metric-info-popover", styles)

    def test_all_data_grids_have_shared_sort_and_column_filters(self):
        table_tools = (APPLICATION_DIRECTORY / "table-tools.js").read_text(encoding="utf-8")
        dashboard = (APPLICATION_DIRECTORY / "dashboard-charts.js").read_text(encoding="utf-8")
        bootstrap = (APPLICATION_DIRECTORY / "bootstrap.js").read_text(encoding="utf-8")
        core = (APPLICATION_DIRECTORY / "core.js").read_text(encoding="utf-8")
        positions_view = view_source("positions")
        styles = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        translations = translation_source()
        data_grid_views = (
            "tax", "rebalance", "data", "card", "positions", "api-report",
            "dividends", "costs",
        )
        for view_name in data_grid_views:
            self.assertIn('<table class="data', view_source(view_name), view_name)
        self.assertIn("function initializeDataTableTools", table_tools)
        self.assertIn("document.querySelectorAll('table.data')", table_tools)
        self.assertIn("function registerDataTableAdapter", table_tools)
        self.assertIn("function dataTableMatches", table_tools)
        self.assertIn("!document.body.classList.contains('privacy-mode')", table_tools)
        self.assertIn("sortButton.append(label, sortSymbol)", table_tools)
        self.assertIn("sortSymbol.textContent = '▲▼'", table_tools)
        self.assertIn("filterIcon.classList.add('table-filter-icon')", table_tools)
        self.assertIn("search.type = 'search'", table_tools)
        self.assertIn("checkbox.type = 'checkbox'", table_tools)
        self.assertIn("'Mots-clés détectés'", table_tools)
        self.assertIn("new MutationObserver", table_tools)
        self.assertIn("if (sortSymbol.textContent !== symbol) sortSymbol.textContent = symbol", table_tools)
        self.assertIn("const currentRows = dataTableRows(table), sameOrder", table_tools)
        self.assertIn("initializeDataTableTools();", bootstrap)
        self.assertNotIn(".data th[data-sort]", bootstrap)
        self.assertNotIn('id="status"', positions_view)
        self.assertIn('data-sort="status"', positions_view)
        self.assertNotIn("document.querySelector('#status')", bootstrap)
        self.assertNotIn("S.filter", core + dashboard + bootstrap)
        self.assertIn('class="data position-operation-table"', dashboard)
        self.assertIn("registerDataTableAdapter(table", dashboard)
        self.assertIn("dataTableMatches(table, positionTableValues(line))", dashboard)
        self.assertLess(dashboard.index("dataTableMatches(table, positionTableValues(line))"), dashboard.index("lines.slice(start, start + pageSize)"))
        self.assertIn(".table-column-action", styles)
        self.assertIn(".table-filter-popover", styles)
        self.assertIn("'Filtrer par': 'Filter by'", translations)
        self.assertIn("'Mots-clés détectés': 'Detected keywords'", translations)

    def test_expanded_performance_chart_uses_available_panel_space(self):
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        self.assertIn("renderedWidth = Math.round(svg.clientWidth || 980)", application)
        self.assertIn("renderedHeight = Math.round(svg.clientHeight || 300)", application)
        self.assertIn("expanded ? Math.max(980, renderedWidth) : Math.max(640, renderedWidth)", application)
        self.assertIn("expanded ? Math.max(390, renderedHeight) : Math.max(220, renderedHeight)", application)
        self.assertIn(".performance-main-panel.panel-expanded", styles)
        self.assertRegex(styles, r"(?s)\.performance-main-panel\.panel-expanded \.performance-index-chart\s*\{.*?flex:\s*1 1 auto")

    def test_chart_hover_uses_the_rendered_svg_coordinate_system(self):
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn("const matrix = svg.getScreenCTM()", application)
        self.assertIn("const pointer = svg.createSVGPoint()", application)
        self.assertIn("pointer.matrixTransform(matrix.inverse()).x", application)
        self.assertIn("Math.abs(item.x - svgX)", application)

    def test_generated_bundle_matches_every_view(self):
        source = BUNDLE.read_text(encoding="utf-8")
        prefix = "// Fichier généré par tools/build_views.py. Ne pas modifier manuellement.\nwindow.PORTFOLIO_VIEWS = "
        self.assertTrue(source.startswith(prefix))
        views = json.loads(source[len(prefix):-2])
        for path in VIEWS.rglob("*.html"):
            self.assertEqual(views[path.stem], path.read_text(encoding="utf-8"))

    def test_expandable_sections_use_left_chevrons_with_hover_and_keyboard_highlight(self):
        responsive = (ROOT / "assets" / "css" / "responsive.css").read_text(encoding="utf-8")
        features = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        data_styles = (ROOT / "assets" / "css" / "data-imports.css").read_text(encoding="utf-8")
        styles = responsive + features + data_styles

        self.assertIn("#viewHost details > summary::before", responsive)
        self.assertIn("content: '›'", responsive)
        self.assertIn("#viewHost details[open] > summary::before", responsive)
        self.assertIn("details > summary:hover::before", responsive)
        self.assertIn("details > summary:focus-visible::before", responsive)
        self.assertIn(".reconciliation-group > summary", responsive)
        self.assertIn(".coverage-settings > summary", responsive)
        self.assertIn(".tax-audit-details > summary::before", responsive)
        self.assertNotIn("content: '+'", styles)
        self.assertNotIn("content: '−'", styles)
        self.assertIn(".position-line-toggle:hover .position-chevron", responsive)

    def test_projection_calculator_has_four_inputs_two_curves_and_no_tax_or_fees(self):
        view = view_source("projections")
        planning = (APPLICATION_DIRECTORY / "planning.js").read_text(encoding="utf-8")
        bootstrap = (APPLICATION_DIRECTORY / "bootstrap.js").read_text(encoding="utf-8")
        calculations = (ROOT / "assets" / "js" / "domain" / "financial-calculations.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")

        for control in ("projectionInitial", "projectionMonthly", "returnBase", "projectionYears"):
            self.assertEqual(view.count(f'id="{control}"'), 1)
        self.assertEqual(view.count("<input"), 4)
        for obsolete in (
            "projectionFees", "projectionTax", "withdrawalRate", "returnLow", "returnHigh",
            "projectionIncome", "projectionScenarioSpread", "projectionInflation", "projectionTarget",
            "projectionHorizonPresets", "sensitivityTable", "projectionRows",
        ):
            self.assertNotIn(f'id="{obsolete}"', view)

        self.assertIn("finiteApiNumber(accountTotalValue())", planning)
        self.assertIn("performance.xirr * 100", planning)
        self.assertIn("capitalSource: liveCapital !== null ? 'api'", planning)
        self.assertIn("returnSource: performanceReturn === null ? 'fallback'", planning)
        self.assertIn("'performance-capped'", planning)
        self.assertIn("function syncProjectionAutoValues()", planning)
        self.assertIn("returnInput.dataset.projectionSource !== 'manual'", planning)
        self.assertIn("function projectionMonthlyDepositDefaults()", planning)
        self.assertIn("projectionCalendarMonthCount(startDate, coverage.last)", planning)
        self.assertIn("amount > 0) deposits += amount", planning)
        self.assertIn("monthlyInput.dataset.projectionSource !== 'manual'", planning)
        self.assertIn("input.id === 'projectionMonthly') input.dataset.projectionSource = 'manual'", planning)
        self.assertIn('id="projectionMonthlySource"', view)
        self.assertIn("Moyenne partielle des dépôts observés", planning)
        self.assertIn("applyProjectionDefaults(false)", bootstrap)
        self.assertNotIn("afterTax", planning)
        self.assertNotIn("q.fees", planning)
        self.assertNotIn("q.tax", planning)
        self.assertNotIn("q.withdrawal", planning)
        self.assertIn("function projection(initial, monthly, years, annualReturn)", calculations)
        self.assertIn("gains = balance - contributions", calculations)
        self.assertIn("settings = [['contributions', '#6ea2ff'], ['balance', '#35d39e']]", planning)
        self.assertIn("{ label: 'Capital total composé', value: money.format(point.balance)", planning)
        self.assertNotIn("series.low", planning)
        self.assertNotIn("series.high", planning)
        self.assertNotIn("sensitivityTable", planning)

        self.assertIn("height: 100dvh", styles)
        self.assertIn("main.workspace:has(#projections.active)", styles)
        self.assertIn("@media(max-width:850px)", styles)
        self.assertRegex(styles, r"(?s)\.projection-input-grid input\s*\{.*?height:\s*46px")
        self.assertIn("touch-action: pan-y", styles)
        self.assertIn("document.addEventListener('portfolio:viewchange'", bootstrap)

    def test_partial_history_language_does_not_claim_total_performance(self):
        summary = view_source("summary")
        performance = view_source("performance")
        activity = view_source("activity")
        self.assertNotIn("Performance totale", summary)
        self.assertNotIn("Performance réalisée mensuelle", summary)
        self.assertNotIn("Résultats réalisés mois par mois", performance)
        self.assertIn("Résultats réalisés sur les ventes de titres uniquement", activity)
        self.assertIn("Un achat ne produit ni gain ni perte avant sa vente", activity)

    def test_navigation_and_views_do_not_repeat_detailed_analyses(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        summary = view_source("summary")
        positions = view_source("positions")
        activity = view_source("activity")
        profile = view_source("profile")

        self.assertLess(index.index("Tableaux de bord"), index.index("Revenus & dépenses"))
        self.assertLess(index.index("Planification"), index.index("Données & configuration"))
        self.assertNotIn('data-view="heatmap"', index)
        self.assertIn("['heatmap', 'positions']", shell)
        self.assertIn('id="heatTable"', positions)
        self.assertNotIn('id="monthChart"', summary)
        self.assertNotIn('id="livePositionRows"', summary)
        self.assertNotIn("Sources de revenus", activity)
        self.assertNotIn("Détail des coûts", activity)
        self.assertNotIn('id="profileWinRate"', profile)
        self.assertNotIn('id="profilePositiveMonths"', profile)
        self.assertIn("usesPeriodControls", shell)

    def test_workspace_controls_remain_visible_while_scrolling(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell_styles = (ROOT / "assets" / "css" / "shell.css").read_text(encoding="utf-8")
        responsive_styles = (ROOT / "assets" / "css" / "responsive.css").read_text(encoding="utf-8")
        sticky = index.split('<div class="workspace-sticky-bar">', 1)[1].split('<div id="viewHost"', 1)[0]
        self.assertIn('class="workspace-header"', sticky)
        self.assertIn('class="toolbar"', sticky)
        self.assertIn('id="periods"', sticky)
        self.assertIn('id="chartInterval"', sticky)
        self.assertIn(".workspace-sticky-bar", shell_styles)
        self.assertIn("position: sticky", shell_styles)
        self.assertRegex(shell_styles, r"(?s)\.sidebar\s*\{.*?top:\s*0;.*?margin:\s*0;.*?border-right:\s*0;.*?border-radius:\s*0")
        self.assertIn("max-width: none", shell_styles)
        self.assertIn("display: contents", shell_styles)
        self.assertIn("flex-wrap: nowrap", shell_styles)
        self.assertIn("padding: 8px 18px", shell_styles)
        self.assertRegex(shell_styles, r"(?s)\.workspace-sticky-bar\s*\{.*?border-bottom:\s*0;")
        self.assertRegex(shell_styles, r"(?s)\.workspace-sticky-bar \.range-label\s*\{\s*display:\s*inline-block")
        self.assertRegex(shell_styles, r"(?s)\.view-period\s*\{\s*display:\s*none")
        charts = (ROOT / "assets" / "js" / "app" / "dashboard-charts.js").read_text(encoding="utf-8")
        self.assertIn("label.textContent = visiblePeriodLabel()", charts)
        self.assertNotIn("label.textContent = `${visiblePeriodLabel()} ·", charts)
        data_import_styles = (ROOT / "assets" / "css" / "data-imports.css").read_text(encoding="utf-8")
        self.assertIn("height: calc(100dvh - 94px)", data_import_styles)
        self.assertIn("#summary.active:has(#historicalSummaryCards[hidden])", data_import_styles)
        self.assertRegex(data_import_styles, r"(?s)#capitalChart\s*\{.*?height:\s*100%")
        self.assertRegex(data_import_styles, r"(?s)#allocationPanel \.allocation-treemap\s*\{.*?flex:\s*1 1 auto")
        self.assertIn("top: 61px", shell_styles)
        self.assertIn("max-height: calc(100vh - 61px)", responsive_styles)

    def test_reconciliation_period_is_scoped_to_selected_metrics(self):
        summary = view_source("summary")
        account_core = (ROOT / "assets" / "js" / "app" / "account-core.js").read_text(encoding="utf-8")
        chart_side_panel = summary.split('<aside class="capital-side-panel">', 1)[1].split('</aside>', 1)[0]
        self.assertNotIn('id="livePortfolio"', chart_side_panel)
        self.assertIn('class="account-summary-table"', summary)
        self.assertIn('class="account-summary-columns"', summary)
        self.assertEqual(summary.count('class="account-summary-table"'), 2)
        self.assertLess(summary.index('id="accountReconciliation"'), summary.index('id="livePortfolio"'))
        self.assertIn("Depuis l’ouverture", summary)
        self.assertIn('id="historicalSince"', summary)
        self.assertIn("S.openingBalance?.date || lifetime.coverage.first", account_core)
        self.assertIn("Depuis le ${formatDay(historicalStart)}", account_core)
        self.assertIn('Période sélectionnée <span class="badge reconciliation-period-badge" id="reconciliationPeriod">—</span>', summary)
        self.assertIn("Filtre appliqué uniquement aux indicateurs ci-dessous", summary)
        self.assertNotIn('id="reconciliationPeriod">Mouvements', summary)
        self.assertIn("document.querySelector('#reconciliationPeriod').textContent = visiblePeriodLabel()", account_core)
        self.assertNotIn("filtre appliqué à tous les montants ci-dessous", account_core)

    def test_position_screener_expands_daily_trade_history(self):
        positions_view = view_source("positions")
        charts = (ROOT / "assets" / "js" / "app" / "dashboard-charts.js").read_text(encoding="utf-8")
        bootstrap = (ROOT / "assets" / "js" / "app" / "bootstrap.js").read_text(encoding="utf-8")
        core = (ROOT / "assets" / "js" / "app" / "core.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        self.assertIn("achats et ventes regroupés par date", positions_view)
        self.assertIn("expandedPositions: new Set()", core)
        self.assertIn("function positionTradeHistory(line)", charts)
        self.assertIn("const key = `${date}|${action}`", charts)
        self.assertIn("group.priceWeighted += rawPrice * quantity", charts)
        self.assertIn("Montant total", charts)
        self.assertIn("Quantité totale", charts)
        self.assertIn("Prix moyen exécuté", charts)
        self.assertIn("position-detail-row", charts)
        self.assertIn("tr[data-position-key]", bootstrap)
        self.assertIn("S.expandedPositions.add(key)", bootstrap)
        self.assertIn(".position-summary-row.expanded", styles)

    def test_position_screener_has_bounded_pagination(self):
        positions_view = view_source("positions")
        charts = (ROOT / "assets" / "js" / "app" / "dashboard-charts.js").read_text(encoding="utf-8")
        bootstrap = (ROOT / "assets" / "js" / "app" / "bootstrap.js").read_text(encoding="utf-8")
        core = (ROOT / "assets" / "js" / "app" / "core.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        self.assertIn('id="positionPageSize"', positions_view)
        self.assertEqual(positions_view.count('<option value="30">30</option>'), 2)
        self.assertIn('<option value="50">50</option>', positions_view)
        self.assertIn('<option value="100">100</option>', positions_view)
        self.assertIn('id="positionFirstPage"', positions_view)
        self.assertIn('id="positionPreviousPage"', positions_view)
        self.assertIn('id="positionNextPage"', positions_view)
        self.assertIn('id="positionLastPage"', positions_view)
        self.assertIn("positionPage: 1", core)
        self.assertIn("positionPageSize: 30", core)
        self.assertIn("lines.slice(start, start + pageSize)", charts)
        self.assertIn("Math.ceil(lines.length / pageSize)", charts)
        self.assertIn("S.positionPage = 1", bootstrap)
        self.assertIn(".position-pagination", styles)

    def test_currency_conversion_never_falls_back_to_an_artificial_rate(self):
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertNotIn("n(r['Exchange rate']) || 1", application)
        self.assertIn("if (field === 'Withholding tax') return Math.round(value * rate * 100) / 100", application)
        self.assertIn("return value / rate", application)
        self.assertIn("exclues des agrégats", application)

    def test_versioned_views_cannot_mix_with_a_newer_application(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        application = APPLICATION.read_text(encoding="utf-8")
        version = re.search(r"const ASSET_VERSION = '([^']+)'", shell).group(1)
        self.assertIn(f"assets/js/generated/views-bundle.js?v={version}", index)
        self.assertIn(f"assets/js/translations/en-gb.js?v={version}", index)
        self.assertIn(f"assets/js/i18n.js?v={version}", index)
        self.assertIn(f"assets/js/shell.js?v={version}", index)
        self.assertIn("const VIEW_ROOT = 'src/views'", shell)
        self.assertIn("`${VIEW_ROOT}/${view.path}?v=${ASSET_VERSION}`", shell)
        self.assertIn("'assets/js/app/bootstrap.js'", shell)
        self.assertIn("if (subtitle) subtitle.textContent", application)

    def test_language_selector_translates_static_and_dynamic_interface(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        i18n = I18N.read_text(encoding="utf-8")
        translations = translation_source()
        self.assertIn('id="languageSelect"', index)
        self.assertIn('value="fr">🇫🇷 Français', index)
        self.assertIn('value="en-GB">🇬🇧 English (UK)', index)
        self.assertLess(index.index('translations/en-gb.js?v='), index.index('i18n.js?v='))
        self.assertLess(index.index('i18n.js?v='), index.index('shell.js?v='))
        self.assertIn("portfolio-studio-language", i18n)
        self.assertIn("MutationObserver", i18n)
        self.assertIn("document.documentElement.lang = locale", i18n)
        self.assertIn("'Synthèse du portefeuille': 'Portfolio summary'", translations)
        self.assertIn("'Déclaration fiscale': 'Tax return'", translations)
        self.assertIn("window.PORTFOLIO_TRANSLATIONS?.['en-GB']", i18n)
        self.assertIn("window.PortfolioI18n?.translate(view.title)", shell)
        self.assertIn("if (translated !== node.nodeValue) node.nodeValue = translated", i18n)
        self.assertIn("if (translated !== title.textContent) title.textContent = translated", i18n)
        self.assertIn("observer.takeRecords()", i18n)

    def test_dynamic_labels_and_locale_sensitive_values_are_translated(self):
        application = APPLICATION.read_text(encoding="utf-8")
        i18n = I18N.read_text(encoding="utf-8")
        translations = translation_source()
        self.assertNotIn("'fr-FR'", application)
        self.assertIn("const uiLocale", application)
        self.assertIn("const FRAGMENTS", i18n)
        self.assertIn("const REVERSE_FRAGMENTS", i18n)
        self.assertIn("while (cursor < source.length)", i18n)
        self.assertIn("protectedFragments.find", i18n)
        self.assertIn("source.startsWith(from, cursor)", i18n)
        self.assertIn("['title', 'placeholder', 'aria-label', 'data-info']", i18n)
        self.assertIn("'Cashback': 'Cashback'", translations)
        self.assertIn("document.addEventListener('portfolio:languagechange'", application)
        for source in (
            "Données partielles",
            "Période appliquée",
            "filtre appliqué à tous les montants ci-dessous",
            "Valeur comptable reconstituée à la fin de la période affichée : flux externes cumulés depuis l’origine plus résultats documentés. Ce n’est pas une valorisation historique de marché.",
            "Tous les montants de cette section utilisent la période sélectionnée. La situation actuelle affichée près du graphique reste une photographie du compte aujourd’hui.",
            "Données disponibles",
            "Vider toutes les données importées de cette session ?",
            "Baisse depuis le dernier sommet",
            "Capital historique insuffisant pour calculer la performance",
            "Flux externe net",
            "Qualité du point",
            "Cochez au moins une courbe",
            "Aucune valeur calculable dans la période affichée",
            "Non fiable",
            "Chargement de 3 sources…",
            "Réessayer le chargement",
            "Historique confirmé depuis l’ouverture du compte.",
            "Historique partiel : certaines performances globales restent volontairement indisponibles.",
            "Importez un historique pour calculer la performance et le risque.",
        ):
            self.assertIn(f"'{source}':", translations)

    def test_privacy_mode_replaces_amounts_including_svg_and_accessible_text(self):
        application = APPLICATION.read_text(encoding="utf-8")
        css = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        self.assertIn("const roots = [document.body].filter(Boolean)", application)
        self.assertIn("['aria-label', 'privacyAriaLabel']", application)
        self.assertIn("['data-info', 'privacyInfo']", application)
        self.assertIn("element.dataset.privacyText = element.textContent", application)
        self.assertIn("span.dataset.privacyText = match", application)
        self.assertIn("currencyTokenPattern", application)
        self.assertIn("currencyTokenPattern}\\s*${signedCurrencyNumberPattern}", application)
        self.assertIn("signedCurrencyNumberPattern}\\s*${currencyTokenPattern}", application)
        self.assertIn("span.textContent = '••••'", application)
        self.assertIn("element.textContent = element.textContent.replace(currencyPattern, '••••')", application)
        self.assertIn("-webkit-text-security: disc", css)
        privacy_rule = css.split("body.privacy-mode .privacy-value", 1)[1].split("}", 1)[0]
        self.assertNotIn("color: transparent", privacy_rule)
        self.assertNotIn("text-shadow: 0 0", privacy_rule)

    def test_every_static_interface_label_has_an_english_translation(self):
        translated = set(re.findall(r"(?:^|[,{])\s*'([^']+)'\s*:", translation_source(), re.MULTILINE))
        parser = VisibleTextParser()
        parser.feed((ROOT / "index.html").read_text(encoding="utf-8"))
        for path in sorted(VIEWS.rglob("*.html")):
            parser.feed(path.read_text(encoding="utf-8"))
        language_names_and_brands = {
            "P", "Portfolio Studio", "PORTFOLIO STUDIO", "Trading 212 Analytics", "API Trading 212",
            "YTD", "MAX", "1A", "3M", "6M", "🇫🇷 Français", "🇬🇧 English (UK)",
            "Ex. 12500",
        }
        missing = set(parser.values) - translated - language_names_and_brands
        self.assertEqual(missing, set())

    def test_translation_catalog_has_no_conflicting_duplicate_entries(self):
        pairs = re.findall(r"'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'", translation_source())
        values_by_source = {}
        for source, translation in pairs:
            values_by_source.setdefault(source, set()).add(translation)
        conflicts = {source: values for source, values in values_by_source.items() if len(values) > 1}
        self.assertEqual(conflicts, {})

    def test_advanced_api_tables_are_not_embedded_in_sources_and_imports(self):
        data = view_source("data")
        for identifier in (
            "apiQuotaRows", "apiEnrichedPositionRows", "apiPendingRows",
            "apiActivityLoad", "apiHistoryDividends", "apiHistoryTransactions",
            "apiHistoryOrders", "api-diagnostics-details",
        ):
            self.assertNotIn(identifier, data)
        self.assertNotRegex(data, r'Créer|Annuler|Acheter|Vendre')

    def test_quality_dashboard_keeps_api_reconciliation_without_a_data_panel(self):
        data = view_source("data")
        report = view_source("api-report")
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        application = APPLICATION.read_text(encoding="utf-8")
        for identifier in (
            "qualityOverviewTitle", "qualityMetricRows", "qualityIssueList",
            "qualityDetailDialog", "qualityDatasetScope", "qualityRecheck",
        ):
            self.assertIn(f'id="{identifier}"', report)
        self.assertIn('data-quality-filter="runtime"', report)
        self.assertIn("affectedRowCount: affectedIndexes.size", application)
        self.assertIn("detailCheckId: issue.checkId", application)
        self.assertIn("QUALITY_PAGE_SIZE = 40", application)
        self.assertIn("S.rowReferences.set(row", application)
        self.assertIn("sourceRecords", application)
        self.assertIn("Contrôle qualité", index)
        self.assertNotIn(">Diagnostic API</button>", index)
        self.assertIn("title: 'Contrôle qualité'", shell)
        self.assertIn("S.apiReconciliation", application)
        self.assertNotIn("api-diagnostics-details", data)
        self.assertNotIn("api-diagnostics-details", report)
        self.assertEqual(data.count('<details class="panel api-diagnostics-details">'), 0)
        self.assertNotRegex(report, r"score\s*/\s*100|note globale")

    def test_every_hardcoded_id_selector_exists_in_the_assembled_interface(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8") + "\n" + "\n".join(
            path.read_text(encoding="utf-8") for path in sorted(VIEWS.rglob("*.html"))
        )
        identifiers = set(re.findall(r'id="([^"]+)"', html))
        application = APPLICATION.read_text(encoding="utf-8")
        selectors = set(re.findall(r"querySelector\(['\"]#([A-Za-z0-9_-]+)", application))
        # chartTooltip est créé dynamiquement au premier survol d’un graphique.
        self.assertEqual(selectors - identifiers, {"chartTooltip", "allocationTooltip"})

    def test_capital_chart_supports_multiple_series_without_reconstructed_curve(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        apply_snapshot = application.split("function applyApiSnapshot(snapshot)", 1)[1].split("function mergeApiHistory", 1)[0]
        self.assertNotIn('value="capital"', summary)
        self.assertNotIn("Capital reconstitué · fin de période", application)
        self.assertIn('id="lineMetrics"', summary)
        self.assertEqual(summary.count("data-capital-series"), 3)
        self.assertIn('value="interpolated" data-capital-series checked', summary)
        self.assertNotIn("Valeur du portefeuille API", summary)
        self.assertNotIn("key: 'snapshot'", application)
        self.assertNotIn("function snapshotChartPoints", application)
        self.assertNotIn("snapshotChartPoints()", application)
        self.assertIn("function interpolatedCapitalPoints", application)
        self.assertIn("Math.exp(Math.log(previous.value)", application)
        self.assertIn("cash + positionsValue", application)
        self.assertIn("function selectedCapitalSeries", application)
        self.assertIn("series.length > 1", application)
        self.assertIn("lifetimeHistory = S.a ? chartMonths()", application)
        self.assertIn("Flux externes nets · cumul depuis l’origine", application)
        self.assertIn("estimatedValue = observedValue", application)
        self.assertIn("cette valeur est fiable à l’heure indiquée", application)
        self.assertIn("refreshCapitalView();", apply_snapshot)
        self.assertIn("hasHistory = Boolean(S.a?.months?.length)", application)
        self.assertIn("if (S.a) render();\n    else refreshCapitalView()", application)

    def test_personal_manual_data_directory_is_ignored(self):
        ignored = (ROOT / ".gitignore").read_text(encoding="utf-8")
        self.assertIn("manual_data/", ignored)
        self.assertNotIn("manual_data/*.csv", ignored)

    def test_missing_metrics_explain_their_state_without_inventing_values(self):
        summary = view_source("summary")
        performance = view_source("performance")
        activity = view_source("activity")
        quality = view_source("api-report")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertNotIn('id="accountXirr"', summary)
        self.assertNotIn('id="accountResidual"', summary)
        self.assertNotIn("document.querySelector('#accountXirr')", application)
        self.assertNotIn("document.querySelector('#accountResidual')", application)
        self.assertIn('id="capitalMetricLabel"', summary)
        self.assertIn('id="tradingProfitFactorDetail"', activity)
        self.assertNotIn("factor').textContent = l ? (g / l).toFixed(2) : '∞'", application)
        self.assertIn("factor.textContent = metrics.grossGains ? '∞' : '—'", application)
        self.assertIn("Aucune perte sur la période", application)
        self.assertIn("Valeur totale API", application)
        self.assertIn("Résultat réalisé API", application)
        self.assertIn("Aucune donnée à évaluer.", quality)
        self.assertIn("Non évalué · API non connectée", application)
        self.assertIn("Confirmez ensuite que le premier dépôt correspond bien à l’ouverture du compte", application)

    def test_period_filtered_funding_and_results_are_explicit(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        for identifier in ("accountDeposits", "accountWithdrawals", "accountCardPayments", "accountNetFunding", "lineMetrics"):
            self.assertIn(f'id="{identifier}"', summary)
        self.assertNotIn('id="accountTotalGain"', summary)
        self.assertNotIn('id="accountTotalGainPct"', summary)
        self.assertIn("summary.cardPayments += Math.abs(flow)", application)
        self.assertIn("summary.cashWithdrawals += Math.abs(flow)", application)
        self.assertIn("function visibleHistoryRows", application)
        self.assertIn("function periodChartMonths", application)
        self.assertIn("point.contrib - contributionBefore", application)
        self.assertIn("point.pnlDocumentedCum - documentedResultBefore", application)
        self.assertIn("periodMonths = visible()", application)
        self.assertIn("periodRealized = periodMonths.reduce", application)
        self.assertIn("periodIncome = periodMonths.reduce", application)
        self.assertIn("periodReturn = periodComplete", application)
        self.assertIn("realized.gains + realized.losses + components.distributions - components.costs", application)
        self.assertIn("document.querySelector('#reconciliationPeriod').textContent = visiblePeriodLabel()", application)
        self.assertNotIn("filtre appliqué à tous les montants ci-dessous", application)
        self.assertIn("Filtre appliqué uniquement aux indicateurs ci-dessous", summary)
        self.assertIn('class="reconciliation-table" id="reconciliationBridge"', summary)
        self.assertIn('function renderCapitalSeriesLegend', application)
        self.assertIn("row.classList.toggle('selected', selected.has(item.key))", application)
        self.assertEqual(summary.count('data-series-row='), 3)
        self.assertNotIn('class="capital-series-controls"', summary)
        self.assertNotIn('class="bridge-track"', application)
        self.assertIn("function historicalRealizedBreakdown", application)
        self.assertIn("result < 0", application)
        self.assertIn("result > 0", application)
        self.assertIn("Plus-values réalisées", application)
        self.assertIn("Moins-values réalisées", application)
        self.assertIn("label: 'Distributions'", application)
        self.assertIn("label: 'Dividendes'", application)
        self.assertIn("label: 'Intérêts'", application)
        self.assertIn("/^Interest on cash$/i.test(action)", application)
        self.assertIn("/^Lending interest$/i.test(action)", application)
        self.assertIn("components.cashInterest", application)
        self.assertIn("components.lendingInterest", application)
        self.assertIn("components.cashback", application)
        self.assertIn("label: 'Frais'", application)
        self.assertIn("components.conversionFees", application)
        self.assertIn("components.foreignWithholding", application)
        self.assertIn("components.transactionTaxes", application)
        self.assertIn("components.cardAndDepositFees", application)
        self.assertIn("item.children?.length", application)
        self.assertIn('details class="reconciliation-group"', application)
        self.assertIn("Résultat net réalisé", application)
        self.assertIn("function documentedNetResultBreakdown", application)
        self.assertIn("documentedNetResultBreakdown(monthRows, S.baseCurrency).result", application)
        self.assertIn("key: 'pnl', label: 'Résultat net réalisé'", application)
        self.assertIn("total: true", application)

    def test_max_performance_is_independent_from_selected_period(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        for identifier in ("accountLifetimeValue", "accountLifetimeFunding", "accountLifetimeDeposits", "accountLifetimeWithdrawals", "accountLifetimeCardPayments", "accountLifetimePerformance", "accountLifetimePerformancePct"):
            self.assertIn(f'id="{identifier}"', summary)
        self.assertIn("Gain total depuis l’ouverture", summary)
        self.assertIn("utilise toujours la période MAX", summary)
        self.assertIn("n’utilise aucune interpolation", summary)
        self.assertIn("lifetime = profilePerformance(portfolio)", application)
        self.assertIn("lifetime.gain", application)
        self.assertIn("lifetime.simpleReturn", application)
        self.assertIn("lifetimePerformancePct.className", application)
        self.assertIn("Aucune interpolation du capital ni méthode Modified Dietz n’est utilisée dans ce tableau.", application)
        self.assertNotIn("visibleHistoryRows(), lifetime", application)

    def test_investor_profile_uses_observed_metrics_without_inventing_a_risk_score(self):
        profile = view_source("profile")
        performance = view_source("performance")
        application = APPLICATION.read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        base_styles = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        feature_styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', profile))
        required = {
            "profileTradesPerMonth", "profileActiveWeeks", "profileClosedHolding",
            "profileOpenHolding", "profileTurnover", "profileProfitFactor",
            "profileVolatility", "profileMaxDrawdown", "profileTraits",
            "profileRiskBehaviorChart", "profileHoldingDistribution",
            "profilePortfolioMap", "profileTopThree", "profileEffectivePositions",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertIn('id="performanceXirr"', performance)
        self.assertNotIn('id="profileXirr"', profile)
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertIn("'profile'", shell)
        self.assertIn("function profileXirr", application)
        self.assertIn("function renderPerformanceXirr", application)
        self.assertIn("function profileHoldingMetrics", application)
        self.assertIn("rapprochement FIFO", profile)
        self.assertIn("Comportement, décisions et risque observé", profile)
        self.assertIn("Risque observé uniquement", profile)
        self.assertEqual(profile.count('class="profile-kpi-table"'), 1)
        self.assertIn("function profileDecisionTimeline", application)
        self.assertIn("function renderProfileDecisionChart", application)
        self.assertIn("enableChartHover(svg, hover, { left, right: W - right", application)
        self.assertIn("{ label: 'Drawdown', value: P.format(point.drawdown || 0)", application)
        self.assertIn("{ label: 'Achats', value: money.format(point.buyVolume)", application)
        self.assertIn("{ label: 'Ventes', value: money.format(point.sellVolume)", application)
        self.assertRegex(feature_styles, r'(?s)\.investor-profile-view \.panel\[data-expandable-panel="true"\]>\.head:first-child\s*\{[^}]*padding-right:\s*54px')
        self.assertRegex(feature_styles, r'(?s)\.profile-drawdown-panel>svg\s*\{[^}]*min-height:\s*200px')
        self.assertNotRegex(feature_styles, r'\.profile-drawdown-panel\s+svg\s*\{')
        self.assertIn("function renderProfileHoldingDistribution", application)
        self.assertIn("function renderProfilePortfolioMap", application)
        self.assertIn("function profileInstrumentSearchText", application)
        self.assertIn("representsCompanies", application)
        for category in ("ETF – Actions", "ETF – Obligations", "ETF – Métaux précieux", "ETF – Matières premières"):
            self.assertIn(category, application)
        self.assertNotIn('id="profileSimpleReturn"', profile)
        self.assertNotIn('id="profileAverageTradeReturn"', profile)
        self.assertNotIn('id="profileMedianTradeReturn"', profile)
        self.assertNotIn('id="profileMeanPosition"', profile)
        self.assertNotRegex(profile, r'id="profileRiskScore"')
        self.assertRegex(base_styles, r"(?s)\.view:not\(\.active\)\s*\{\s*display:\s*none")
        self.assertRegex(feature_styles, r"(?s)\.investor-profile-view\.active\s*\{[^}]*display:\s*grid")
        self.assertNotRegex(feature_styles, r"(?s)\.investor-profile-view\s*\{[^}]*display:\s*grid")
        self.assertIn("element.hidden = !active", shell)
        self.assertNotIn("document.querySelectorAll('.view').forEach(x => x.classList.toggle", application)

    def test_performance_page_focuses_on_capital_performance_and_risk(self):
        performance = view_source("performance")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        required = {
            "performanceCumulative", "performancePeriodGain",
            "performanceXirr", "performanceChart",
            "performanceChartMode", "performanceCoverageStatus", "performanceCoverageDetail",
            "performanceHeatmapHead", "performanceHeatmapRows", "performanceHeatmapSummary",
            "performanceVolatility",
            "performanceSharpe", "performanceProfitableMonths",
            "performanceDrawdownPeak", "performanceDrawdownTrough", "performanceDrawdownRecovery",
            "performanceDrawdownLoss", "performanceRecoveryRequired", "performanceDrawdownDiagram",
            "performanceDrawdownDuration", "performanceDrawdownTroughLevel",
            "performanceRecoveryDuration",
            "performanceMedianMonth", "performancePositiveStreak", "performanceNegativeStreak",
            "performanceCoverageRatio",
        }
        identifiers = set(re.findall(r'id="([^"]+)"', performance))
        self.assertTrue(required.issubset(identifiers))
        self.assertIn("performancePeriodGain", identifiers)
        self.assertNotIn("performanceActivityChart", identifiers)
        self.assertNotIn("realizedAttribution", identifiers)
        self.assertNotIn('data-performance-chart', performance)
        self.assertIn("function performanceIndexData", application)
        self.assertIn("function performanceRiskMetrics", application)
        self.assertIn("FinancialCalculations.capitalContext(data, risk)", application)
        self.assertIn("function renderPerformanceHeatmap", application)
        self.assertIn("point.monthlyReturn > result.monthlyReturn", application)
        self.assertIn("point.monthlyReturn < result.monthlyReturn", application)
        self.assertIn("maximumFractionDigits: 1", application)
        self.assertIn("right.localeCompare(left)", application)
        self.assertIn("factor * (1 + point.monthlyReturn)", application)
        self.assertIn("heatmap-year-return", application)
        self.assertIn("symbol = isBest ? '★'", application)
        self.assertIn("return `${formattedValue} %`", application)
        self.assertIn("annualSymbol = annualReturn > 0 ? '▲'", application)
        self.assertNotIn("value > 0 ? `+${P.format(value)}`", application)
        self.assertIn("▼ Perte", performance)
        self.assertIn("▲ Gain", performance)
        self.assertIn("★ Meilleur", performance)
        self.assertIn("◆ Pire", performance)
        self.assertIn("weightedFlows += flow * weight", application)
        self.assertIn("(point.estimatedValue - priorCapital - netFlow) / denominator", application)
        self.assertIn("10_000 * cumulativeFactor", application)
        self.assertIn("liveTotal !== null && S.live?.syncedAt", application)
        self.assertIn("profileXirr(cashflows)", application)
        self.assertIn("Math.sqrt(12)", application)
        self.assertIn("mean / monthlyDeviation * Math.sqrt(12)", application)
        self.assertIn("point.baseValue / runningPeak.baseValue - 1", application)
        self.assertIn("valued.length && maximumDrawdown > -1 ? -maximumDrawdown / (1 + maximumDrawdown)", application)
        self.assertIn("function renderPerformanceDashboard", application)
        self.assertIn("renderPerformanceChart(data)", application)
        self.assertIn('data-performance-mode="drawdown"', performance)
        self.assertIn('class="panel performance-indicators-panel"', performance)
        self.assertIn('class="performance-indicator-list"', performance)
        self.assertIn('class="performance-drawdown-diagram"', performance)
        self.assertIn('class="performance-drawdown-fall"', performance)
        self.assertIn('class="performance-drawdown-rise"', performance)
        self.assertIn('class="performance-drawdown-phase fall"', performance)
        self.assertIn('class="performance-drawdown-phase rise"', performance)
        self.assertIn("P.format(1 + risk.maximumDrawdown)", application)
        self.assertNotIn('class="performance-kpis"', performance)
        self.assertNotIn('class="panel performance-drawdown-panel"', performance)
        self.assertNotIn('class="panel performance-advanced"', performance)
        self.assertIn('class="performance-estimation-warning"', performance)
        self.assertIn('class="performance-estimation-message"', performance)
        self.assertIn('id="performanceCoverage"', performance)
        self.assertIn("@media(min-width:851px)", styles)
        self.assertIn("repeat(auto-fit, minmax(min(100%, 500px), 1fr))", styles)
        self.assertNotIn("minmax(570px", styles)
        self.assertIn("@media(min-width:1250px)", styles)
        self.assertIn("grid-template-columns: repeat(3, minmax(0, 1fr))", styles)
        self.assertRegex(styles, r"(?s)#performance\.active \.performance-main-panel\s*\{\s*order:\s*1")
        self.assertRegex(styles, r"(?s)#performance\.active \.performance-indicators-panel\s*\{\s*order:\s*2")
        self.assertRegex(styles, r"(?s)#performance\.active \.performance-heatmap-panel\s*\{\s*order:\s*3")
        self.assertRegex(styles, r"(?s)#performance\.active :is\(\.performance-main-panel, \.performance-heatmap-panel\)\s*\{\s*grid-column:\s*1 / span 2")
        self.assertRegex(styles, r"(?s)#performance\.active \.performance-indicators-panel\s*\{\s*grid-column:\s*3;\s*grid-row:\s*2 / span 2")
        self.assertIn("Performance historique estimée", performance)
        self.assertNotIn("performance-method-note", performance)
        self.assertNotIn("Comprendre la méthode et ses limites", performance)
        self.assertNotIn('id="performanceMaxDrawdown"', performance)
        self.assertNotIn('id="performanceCurrentDrawdown"', performance)
        self.assertNotIn('id="performanceAnnualized"', performance)
        self.assertNotIn('id="performanceDrawdownCapital"', performance)
        self.assertNotIn('id="performanceRecoveryDurationStatus"', performance)
        self.assertIn('class="performance-end-label"', application)
        self.assertIn("p = { l: 64, r: 96", application)
        self.assertIn("renderedWidth = Math.round(svg.clientWidth", application)
        self.assertIn("window.addEventListener('resize'", application)
        self.assertIn("requestAnimationFrame(() => renderPerformanceChart())", application)
        self.assertIn("function performanceDurationLabel", application)
        self.assertIn("style: 'unit', unit, unitDisplay: 'long'", application)
        self.assertIn("drawdownDiagram.classList.toggle('unrecovered'", application)
        self.assertNotIn("performance-risk-section", performance)
        self.assertIn("point.baseValue / runningPeak - 1", application)
        self.assertNotIn('id="performanceBestMonth"', performance)
        self.assertNotIn('id="performanceWorstMonth"', performance)
        self.assertNotIn('id="performanceDrawdownBar"', performance)
        self.assertNotIn("performanceDrawdownBar", application)
        self.assertIn("main.workspace:has(#performance.active)", styles)
        self.assertIn("calc(100dvh - 510px)", styles)

    def test_gains_losses_page_is_limited_to_security_trades(self):
        activity = view_source("activity")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', activity))
        required = {
            "tradingNetResult", "tradingWeightedReturn", "tradingWinRate", "tradingProfitFactor",
            "tradingChart", "tradingChartMode", "tradingGrossGains", "tradingGrossLosses",
            "tradingAverageWin", "tradingAverageLoss", "tradingExpectancy",
            "realizedAttribution", "tradeDistribution", "bestTrade", "worstTrade",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertNotIn("flowChart", identifiers)
        self.assertNotIn("performanceActivityChart", identifiers)
        self.assertNotIn("actionsBreakdown", identifiers)
        self.assertNotIn("trading-kpis", activity)
        self.assertIn('class="trading-metrics-table"', activity)
        self.assertEqual(len(re.findall(r"<tr\b", activity)), 7)
        self.assertEqual(activity.count('class="trading-metric-pair"'), 2)
        self.assertNotIn('id="tradingPayoff"', activity)
        self.assertNotIn("querySelector('#tradingPayoff')", application)
        self.assertNotIn("Dépôts", activity)
        self.assertNotIn("Dividendes", activity)
        self.assertIn("function tradingActivityData", application)
        self.assertIn("action !== 'Market buy' && action !== 'Market sell'", application)
        self.assertIn("FinancialCalculations.realizedTradingMetrics(trades)", application)
        self.assertIn("function renderTradingChart", application)
        self.assertIn("function renderTradingAttribution", application)
        self.assertIn("function renderTradeDistribution", application)
        self.assertIn("main.workspace:has(#activity.active)", styles)
        self.assertIn("grid-template-rows: auto minmax(195px, 1.7fr) minmax(175px, .7fr)", styles)
        self.assertIn("#activity.active #tradingChart", styles)
        self.assertNotIn("function activityBars", application)
        self.assertNotIn("function realizedInsights", application)

    def test_costs_page_separates_trading_friction_from_income_withholding(self):
        costs = view_source("costs")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        for identifier in (
            "costPeriod", "costQualityStatus", "costChart", "allCosts",
            "taxCosts", "withholdingCosts", "transactionTaxCosts", "fxCosts", "otherCosts", "totalCostRate", "peakCostPeriod",
            "currencyCount", "currencyRows",
        ):
            self.assertIn(f'id="{identifier}"', costs)
        self.assertNotIn('id="costMetric"', costs)
        self.assertNotIn('id="costTypes"', costs)
        self.assertNotIn('class="realized-cards"', costs)
        self.assertNotIn("all / volume", application)
        self.assertIn("tradingCosts / volume", application)
        self.assertIn("class=\"cost-stack-segment\"", application)
        self.assertIn("componentRows.forEach", application)
        self.assertIn('id="costComponentRows"', costs)
        self.assertEqual(costs.count('data-cost-component="'), 4)
        self.assertEqual(costs.count('data-cost-series'), 4)
        self.assertIn("[data-cost-series]", application)
        self.assertNotIn('id="costChartLegend"', costs)
        self.assertNotIn('cost-fx-fill', application)
        self.assertIn("labelCount = Math.min(8, buckets.length)", application)
        self.assertIn("main.workspace:has(#costs.active)", styles)
        self.assertIn("grid-template-rows: auto minmax(275px, 1.6fr) minmax(155px, .72fr)", styles)

    def test_dividends_page_separates_cash_and_lending_interest(self):
        dividends = view_source("dividends")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        for identifier in (
            "incomePeriod", "incomeChart", "incomeCoverageStatus", "incomeReceivedTotal",
            "dividendTotal", "netDividendTotal", "netDividendDetail", "interestTotal", "cashInterestTotal", "lendingInterestTotal",
            "dividendTax", "dividendCapitalYield", "dividendCapitalYieldDetail", "annualizedDividendYield",
            "annualizedDividendYieldDetail", "monthlyIncomeAvg", "dividendPayers",
            "withholdingCountryCount", "withholdingCountries", "incomePaymentType", "incomePaymentRows",
        ):
            self.assertIn(f'id="{identifier}"', dividends)
        self.assertEqual(dividends.count('class="income-metrics-table"'), 1)
        self.assertEqual(len(re.findall(r"<tr\b", dividends)), 9)
        self.assertEqual(dividends.count('class="income-calculation-row'), 4)
        self.assertIn('class="income-calculation-row income-negative-row"', dividends)
        self.assertIn('class="income-total-row income-primary-metric"', dividends)
        self.assertLess(dividends.index('id="incomeReceivedTotal"'), dividends.index('id="dividendTotal"'))
        self.assertIn(".income-metrics-table .income-calculation-row th::before", styles)
        self.assertIn("padding-left: 30px", styles)
        self.assertIn("cashback exclu", dividends)
        self.assertNotIn('class="realized-cards"', dividends)
        self.assertNotIn('id="interestChart"', dividends)
        self.assertNotIn('id="dividendChart"', dividends)
        self.assertNotIn('id="dividendRows"', dividends)
        self.assertIn("/^Interest on cash$/i.test(action)", application)
        self.assertIn("/^Lending interest$/i.test(action)", application)
        self.assertIn("/cashback/i.test(action)", application)
        self.assertIn("interestEvents", application)
        self.assertIn("function renderIncomeTimeline", application)
        self.assertIn("enableChartHover(svg, hover", application)
        self.assertIn("receivedTotal = netDividends + interestTotal", application)
        self.assertIn("grid-template-rows: auto minmax(280px, 1.55fr) minmax(175px, .72fr)", styles)
        self.assertNotIn('data-tax=', dividends)
        self.assertNotIn('id="taxMode"', dividends)
        self.assertNotIn('id="taxRate"', dividends)
        self.assertNotIn('id="incomeTaxNotice"', dividends)
        self.assertNotIn("S.taxMode", application)
        self.assertIn("gross = net + tax", application)
        self.assertNotIn("flat: gross *", application)
        self.assertIn("function dividendCountryFromIsin", application)
        self.assertIn("function timeWeightedInvestedCapital", application)
        self.assertIn("function annualizeDividendYield", application)
        self.assertIn("exposure += capital * (item.timestamp - cursor)", application)
        self.assertNotIn("grossDividends / openCost", application)
        self.assertIn("months[event.month].dividends += event.gross", application)
        self.assertIn("country.tax / country.gross", application)
        self.assertIn("grid-template-columns: minmax(0, .8fr) minmax(0, .7fr) minmax(0, 1.25fr)", styles)
        self.assertIn("main.workspace:has(#dividends.active)", styles)

    def test_summary_current_value_is_not_duplicated_and_allocation_uses_names(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertNotIn('id="accountCurrentValue"', summary)
        self.assertNotIn('id="liveTotalValue"', summary)
        self.assertNotIn("querySelector('#liveTotalValue')", application)
        self.assertNotIn("querySelector('#accountCurrentValue')", application)
        self.assertIn("Valeur totale du compte", summary)
        self.assertIn('id="liveUnrealizedSummary"', summary)
        self.assertIn("Valeur de marché des positions", summary)
        self.assertIn("Prix de revient des positions", summary)
        self.assertLess(summary.index('id="liveCurrentValue"'), summary.index('id="liveTotalCost"'))
        self.assertLess(summary.index('id="liveTotalCost"'), summary.index('id="liveUnrealized"'))
        self.assertIn("unrealized < 0 ? 'Perte latente' : 'Gain latent'", application)
        self.assertIn("details.name || instrument.name || rawTicker", application)
        self.assertIn('id="allocationTreemap"', summary)
        self.assertNotIn('id="donut"', summary)
        self.assertNotIn('id="alloc"', summary)
        self.assertIn("function treemapLayout", application)
        self.assertIn("function allocationDisplayTicker", application)
        self.assertIn("replace(/_EQ$/u, '')", application)
        self.assertIn("function allocationPerformanceColor", application)
        self.assertIn("function allocationPerformanceScale", application)
        self.assertIn("'allocation-gain' : 'allocation-loss'", application)
        self.assertIn("position.walletImpact?.totalCost", application)
        self.assertIn("position.walletImpact?.unrealizedProfitLoss", application)
        self.assertIn("position.currentPrice", application)
        self.assertIn("showAllocationTooltip", application)
        self.assertIn("Montant investi", application)
        self.assertIn("Dernier prix connu", application)
        self.assertIn("position.walletImpact?.currentValue", application)
        self.assertNotIn("d.dataset.total", application)

    def test_card_dashboard_prioritizes_exported_categories_and_avoids_redundant_metrics(self):
        card = view_source("card")
        application = APPLICATION.read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "card.css").read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', card))
        required = {
            "cardSpend", "cardCashback", "cardNetCost", "cardCashbackRate",
            "cardAverageSpend", "cardFees", "cardPeakPeriod", "cardMonthlyChart",
            "cardCategories", "cardCategoryStatus", "cardTransactionRows",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertIn("'card'", shell)
        self.assertIn('class="view card-dashboard"', card)
        self.assertIn('class="card-main-grid"', card)
        self.assertNotIn('id="cardMerchants"', card)
        self.assertNotIn('id="cardActiveDays"', card)
        self.assertIn("function renderCardDashboard", application)
        self.assertIn("function renderCardTimeline", application)
        self.assertIn("row.Action === 'Card debit'", application)
        self.assertIn("/cashback/i.test", application)
        self.assertIn("function cardCategory", application)
        self.assertIn("row['Merchant category']", application)
        self.assertIn("Catégorie exportée en priorité, estimation locale en repli", card)
        self.assertIn("main.workspace:has(#card.active)", styles)
        self.assertIn("height: 100dvh", styles)

    def test_api_only_mode_hides_csv_summary_indicators(self):
        summary = view_source("summary")
        performance = view_source("performance")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn('id="historicalSummaryCards"', summary)
        self.assertIn('id="lineMetrics"', summary)
        self.assertNotIn('id="capitalHistoryOption"', summary)
        self.assertIn('id="capitalEvolutionPanel"', summary)
        self.assertIn('id="allocationPanel"', summary)
        self.assertNotIn('id="performanceSourceDescription"', performance)
        self.assertIn("apiOnly: S.activeSource === 'api'", application)
        self.assertIn("summaryCards.hidden = profile.apiOnly", application)
        self.assertNotIn("activateView('summary')", application)
        self.assertNotIn("Capital reconstitué (historique API)", application)

    def test_csv_and_api_datasets_are_never_silently_merged(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn('id="activeDataSource"', index)
        self.assertIn("datasets: { csv: [], api: [] }", application)
        self.assertIn("const merged = [...S.datasets.api]", application)
        self.assertIn("const merged = [...S.datasets.csv]", application)
        self.assertIn("S.datasets.api = merged", application)
        self.assertIn("S.datasets.csv = merged", application)
        self.assertNotIn("const merged = [...S.data]", application)
        self.assertIn("activateDataSource('api'", application)
        self.assertIn("activateDataSource('csv'", application)
        self.assertIn("S.activeSource === 'api' && S.live?.connected", application)
        self.assertIn("S.activeSource !== 'api' || !S.live?.connected", application)

    def test_dashboard_errors_are_isolated_and_partial_capital_is_explicit(self):
        application = APPLICATION.read_text(encoding="utf-8")
        ecs_logging = ECS_LOGGING.read_text(encoding="utf-8")
        self.assertIn("function runPanelRender", application)
        self.assertIn("panel_render_error", application)
        self.assertIn("validateDashboardRender", application)
        self.assertIn("capitalDocumented", application)
        self.assertIn("pnlDocumentedCum", application)
        self.assertIn("dash: '7 5'", application)
        self.assertIn("item.key === 'pnl'", application)
        self.assertIn("item.dash || '4 4'", application)
        self.assertIn("Math.ceil(domain.length / 12)", application)
        self.assertIn('log_directory / "dashboard.ndjson"', ecs_logging)

    def test_chart_tooltip_wraps_long_values_without_overlapping_labels(self):
        charts = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "base.css").read_text(encoding="utf-8")
        self.assertIn("value.length > 26", charts)
        self.assertIn("class=\"long-value\"", charts)
        self.assertIn(".chart-tooltip span.long-value", styles)
        self.assertIn("white-space: normal", styles)
        self.assertIn("overflow-wrap: anywhere", styles)

    def test_rebalance_tool_is_complete_and_never_places_orders(self):
        view = view_source("rebalance")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', view))
        required = {
            "rebalanceMode", "rebalanceContribution", "rebalanceMinimum",
            "rebalanceUseCash", "rebalanceRows", "rebalanceTargetTotal",
            "rebalanceCurrent", "rebalanceCashAmount",
            "rebalanceDriftBefore", "rebalanceDriftAfter",
            "rebalanceDriftBeforeBar", "rebalanceDriftAfterBar",
            "rebalanceScoreBefore", "rebalanceScoreAfter",
            "rebalanceBalanceStatusBefore", "rebalanceBalanceStatusAfter",
            "rebalanceProjectedValue", "rebalanceActionValue", "rebalanceBalanceValue",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(view.count("<th>"), 5)
        self.assertIn("Rééquilibrer simplement", view)
        self.assertIn("Modifiez uniquement la colonne « Cible ».", view)
        self.assertIn("function calculateRebalancePlan", application)
        self.assertIn("function rebalanceDisplayTicker", application)
        self.assertIn("replace(/_EQ$/u, '')", application)
        self.assertIn("details.name || details.shortName || instrument.name", application)
        self.assertIn('<td class="rebalance-instrument"><b>${e(line.name)}</b>', application)
        self.assertIn("mode === 'full'", application)
        self.assertIn("mode === 'buy'", application)
        self.assertIn("mode === 'sell'", application)
        self.assertIn('<option value="sell">Retirer uniquement</option>', view)
        self.assertIn("unfundedWithdrawal", application)
        self.assertIn("surpluses.forEach(item => trades.set(item.key, -item.value * scale))", application)
        self.assertIn("buys > funds", application)
        self.assertNotRegex(application, r"connectorRequest\(['\"]orders")
        self.assertNotIn("rebalanceStrategic", view)
        self.assertNotIn("strategicTargets", application)
        self.assertNotIn("Sens de l’écart", view)
        self.assertIn("Aucun ordre n’est envoyé", application)
        self.assertIn(".rebalance-hero-meta", styles)
        self.assertIn('<div class="rebalance-layout">', view)
        self.assertIn('<div class="rebalance-main-column">', view)
        self.assertIn("Simulation de rééquilibrage", view)
        self.assertNotIn("Définir l’opération", view)
        self.assertNotIn("Lire le résultat", view)
        self.assertEqual(view.count('class="rebalance-section-title"'), 3)
        self.assertIn("Ajuster le portefeuille", view)
        self.assertIn('aria-describedby="rebalanceAmountHelp"', view)
        self.assertIn('class="rebalance-control-actions"', view)
        self.assertIn('class="rebalance-cash-amount" id="rebalanceCashAmount"', view)
        self.assertIn("portfolio.source === 'api' ? apiCurrency(portfolio.cash, portfolio.currency) : '—'", application)
        self.assertIn("Positions renforcées", view)
        self.assertIn("Reste non alloué", view)
        self.assertGreaterEqual(view.count('class="metric-info-trigger"'), 7)
        self.assertIn('id="rebalanceProjectedInfo"', view)
        self.assertIn("function updateRebalanceInfo", application)
        self.assertIn("boughtPositions", application)
        self.assertIn("plan.currentTotal + plan.buys - plan.sells", application)
        self.assertIn("function rebalanceBalanceReading", application)
        self.assertIn("Très bien équilibré", application)
        self.assertIn("pas la diversification ni le risque", view)
        self.assertLess(view.index('class="rebalance-main-column"'), view.index('class="panel rebalance-plan"'))
        self.assertGreater(view.index('id="rebalanceCurrent"'), view.index('class="panel rebalance-plan"'))
        self.assertLess(view.index('id="rebalanceCurrent"'), view.index('id="rebalanceTargetTotal"'))
        self.assertRegex(styles, r"(?s)\.rebalance-layout\s*\{.*?grid-template-columns:\s*minmax\(410px, 1fr\) minmax\(600px, 1fr\)")
        self.assertRegex(styles, r"(?s)\.rebalance-main-column\s*\{.*?grid-template-rows:\s*auto minmax\(0, 1fr\).*?border:\s*1px solid var\(--line\).*?overflow-y:\s*auto")
        self.assertRegex(styles, r"(?s)\.rebalance-section-title h2\s*\{.*?color:\s*var\(--text\)")
        self.assertRegex(styles, r"(?s)\.rebalance-control-card,\s*\.rebalance-overview\s*\{.*?border:\s*0.*?background:\s*transparent.*?box-shadow:\s*none")
        self.assertRegex(styles, r"(?s)\.rebalance-control-grid\s*\{.*?grid-template-columns:\s*1fr")
        self.assertRegex(styles, r'grid-template-areas:\s*"label control"')
        self.assertRegex(styles, r"(?s)\.rebalance-summary-grid\s*\{.*?grid-template-columns:\s*1fr")
        self.assertRegex(styles, r'grid-template-areas:\s*"label value"')
        self.assertRegex(styles, r"(?s)\.rebalance-summary-grid article>strong\s*\{.*?font-size:\s*clamp\(15px, 1\.2vw, 19px\)")
        self.assertRegex(styles, r"(?s)\.rebalance-balance-grid\s*\{.*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)")
        self.assertIn('.rebalance-balance-reading[data-level="critical"]', styles)
        self.assertRegex(styles, r"(?s)\.rebalance-overview\s*\{.*?height:\s*100%.*?grid-template-rows:\s*auto minmax\(0, 1fr\)")
        self.assertRegex(styles, r"(?s)\.rebalance-plan\s*\{.*?height:\s*100%.*?flex-direction:\s*column")
        self.assertRegex(styles, r"(?s)\.rebalance-plan \.rebalance-reset\s*\{.*?width:\s*auto.*?min-height:\s*32px")
        self.assertRegex(styles, r"(?s)\.rebalance-scroll\s*\{.*?max-height:\s*none.*?flex:\s*1 1 auto.*?overflow-x:\s*hidden")
        self.assertRegex(styles, r"(?s)\.rebalance-table\s*\{.*?width:\s*100%.*?min-width:\s*0.*?table-layout:\s*fixed")
        self.assertRegex(styles, r"(?s)\.rebalance-instrument b\s*\{.*?max-width:\s*100%.*?overflow-wrap:\s*anywhere.*?-webkit-line-clamp:\s*2")
        self.assertRegex(styles, r"(?s)\.rebalance-adjustment\s*\{.*?min-width:\s*0")
        self.assertIn("#rebalance.active .rebalance-layout", styles)

    def test_legal_trust_center_explains_data_methods_and_limitations(self):
        legal = view_source("legal")
        shell = SHELL.read_text(encoding="utf-8")
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        security = (ROOT / ".well-known" / "security.txt").read_text(encoding="utf-8")
        license_text = (ROOT / "LICENSE").read_text(encoding="utf-8")
        legal_notice = (ROOT / "LEGAL.md").read_text(encoding="utf-8")
        privacy = (ROOT / "PRIVACY.md").read_text(encoding="utf-8")
        third_party = (ROOT / "THIRD_PARTY_NOTICES.md").read_text(encoding="utf-8")
        contributing = (ROOT / "CONTRIBUTING.md").read_text(encoding="utf-8")
        support = (ROOT / "SUPPORT.md").read_text(encoding="utf-8")
        release_checklist = (ROOT / "docs" / "release-checklist.md").read_text(encoding="utf-8")
        self.assertIn("path: 'legal/legal.html'", shell)
        self.assertIn('data-view="legal"', index)
        self.assertIn('href="#legal-method"', index)
        self.assertIn("Aucune donnée financière envoyée à Portfolio Studio", index)
        self.assertIn("MIT License", license_text)
        self.assertIn("développé par son auteur pour analyser ses propres données", legal_notice)
        self.assertIn("n'exploite aucun serveur applicatif", privacy)
        self.assertIn("projet indépendant et non officiel", third_party)
        self.assertIn("aucun endpoint de passage, modification ou annulation d'ordre", contributing)
        self.assertIn("Aucun service d'assistance", support)
        self.assertIn("La publication GitHub reste une action manuelle", release_checklist)
        self.assertIn("ne crée aucun mandat", legal)
        for disclosure in (
            "projet indépendant",
            "Protection des données financières",
            "Cookies et stockage local",
            "interpolation géométrique",
            "Rendement Modified Dietz",
            "Performance cumulée",
            "ne fournit ni conseil en investissement",
            "Droits et informations à compléter",
            "Propriété intellectuelle et licences",
        ):
            self.assertIn(disclosure, legal)
        self.assertIn("security/advisories/new", security)

    def test_tax_report_is_preparatory_explicit_about_limits_and_uses_official_references(self):
        tax = view_source("tax")
        application = APPLICATION.read_text(encoding="utf-8")
        tax_logic = (ROOT / "assets" / "js" / "app" / "income-tax.js").read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        self.assertIn('id="taxYear"', tax)
        self.assertIn('id="taxCampaignLabel"', tax)
        self.assertIn('id="taxCurrencyWarning"', tax)
        self.assertIn('CTO Trading 212', tax)
        self.assertIn('Déclarer en 3 étapes', tax)
        self.assertNotIn('id="taxInterpretation"', tax)
        self.assertNotIn('taxGuideDividendAmount', tax + tax_logic)
        for identifier in (
            "taxDividendGross", "taxCashInterest", "taxCase3VG", "taxCase3VH", "taxWithholdingTotal",
            "taxLendingRow", "taxLendingInterest", "taxLendingStatus", "taxCountryTaxRows",
            "taxCountryTaxTotals", "taxCountryTaxesStatus", "taxWithholdingDetail",
        ):
            self.assertIn(f'id="{identifier}"', tax)
        for case in ("2DC", "2TS", "2TR", "3VG", "3VH", "2047", "2074-CMV"):
            self.assertIn(case, tax)
        self.assertEqual(tax.count('class="tax-statement-line"'), 5)
        for safeguard in (
            "Document de travail non officiel",
            "À vérifier sur le relevé annuel",
            "pas les taux conventionnels",
            "Taxes et retenues observées par pays",
            "Le crédit 8VL se calcule selon la convention",
            "avant de reporter en 3VG ou 3VH",
        ):
            self.assertIn(safeguard, tax)
        for removed_detail in ("taxCountryRates", "taxWithholdingByInstrument", "taxCaseReference", "taxSales"):
            self.assertNotIn(removed_detail, tax + application)
        self.assertIn('class="panel tax-section tax-audit-details"', tax)
        self.assertNotIn("tax-property-guide", tax)
        self.assertNotIn("tax-property-grid", styles)
        for out_of_scope_reference in ("4BE", "4BA", "4BB", "4BC", "4BD", "5NG", "5NH", "5NI", "2048-IMM", "3VZ"):
            self.assertNotIn(out_of_scope_reference, tax)
        self.assertIn("lending.operations", tax_logic)
        for column in (
            "Taxes de transaction", "Taxes sur dividendes", "Total taxes", "Pays estimé*",
        ):
            self.assertIn(column, tax)
        self.assertNotIn("TAX_COUNTRY_RATES_2026", application)
        self.assertNotIn("Mon IFU personnel", tax)
        self.assertNotIn("priorLossesApplied", application)
        self.assertNotIn("taxForeignInputBook", application)
        self.assertNotIn("taxPriorLossBook", application)
        self.assertNotIn("<input", tax)
        self.assertNotIn('type="checkbox"', tax)
        self.assertIn("case3VG: Math.max(0, net)", application)
        self.assertIn("case3VH: Math.max(0, -net)", application)
        self.assertIn("knownDividendGross = dividends.complete > 0 ? dividends.gross : null", tax_logic)
        self.assertIn("output.textContent = divIncomplete ? 'Incomplet' : 'Non détecté'", tax_logic)
        self.assertIn("Estimations à vérifier sur le relevé annuel Trading 212.", tax_logic)
        self.assertIn("Stamp duty reserve tax", tax_logic)
        self.assertIn("French transaction tax", tax_logic)
        self.assertIn("renderTaxCountryTaxes", tax_logic)
        self.assertIn("group.transactionTax / group.transactionBase", tax_logic)
        self.assertIn("group.dividendTax / group.dividendGross", tax_logic)
        self.assertIn("group.transactionOperations > 0", tax_logic)
        self.assertIn("taxReturnFlow", tax)
        self.assertIn("tax-return-flow", styles)
        self.assertIn("Lending interest", application)
        self.assertIn("/Lending interest/i.test(action) ? 'lending'", application)
        self.assertIn("document.querySelector('#taxYear').onchange = taxView", application)
        self.assertIn("Math.abs(tax)", application)
        self.assertNotIn("taxForeignCountryRows", application)
        self.assertNotIn("data-tax-foreign-field", application)
        self.assertIn("www.impots.gouv.fr/formulaire/2047/", tax)
        self.assertIn("www.impots.gouv.fr/formulaire/2074-cmv/", tax)
        self.assertIn("d.totalWithholding", tax_logic)
        self.assertIn("d.totalTransactionTaxes", tax_logic)
        self.assertIn("taxCountryTaxRows", tax)
        self.assertIn("tax-audit-details", tax)
        for column in ("Taxes de transaction", "Taxes sur dividendes", "Total taxes", "Pays estimé*"):
            self.assertIn(column, tax)
        self.assertIn("P.format(rate)", tax_logic)
        self.assertIn("Taux —", tax_logic)
        self.assertEqual(tax.count("<details"), 2)
        self.assertIn("tax-dashboard.tax-v2", styles)
        self.assertIn("@media(max-width:500px)", styles)

    def test_tax_report_can_be_printed_to_an_ink_saving_pdf(self):
        tax = view_source("tax")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "features.css").read_text(encoding="utf-8")
        self.assertIn('id="exportTaxPdf"', tax)
        self.assertIn("window.print()", application)
        self.assertIn("body.classList.add('tax-pdf-print')", application)
        self.assertIn("window.addEventListener('afterprint'", application)
        self.assertIn("document.title = `synthese-fiscale-personnelle-revenus-${year}`", application)
        self.assertIn('id="exportTaxPdf"', tax)
        self.assertIn("Exporter le relevé en PDF", tax)
        self.assertIn("reportDetails.forEach(item => { item.open = true })", application)
        self.assertIn("document.querySelectorAll('#tax details')", application)
        self.assertIn("@page tax-report", styles)
        self.assertIn("size: A4 portrait", styles)
        self.assertIn("body.tax-pdf-print #viewHost > .view:not(#tax)", styles)
        self.assertIn("background-color: transparent !important", styles)
        self.assertNotIn("details:not([open]) > :not(summary)", styles)
        methodology = (ROOT / "docs" / "fiscal-dashboard-methodology.md").read_text(encoding="utf-8")
        self.assertIn("fond blanc, texte sombre et traits légers", methodology)

    def test_tax_report_exports_pdf_only_and_has_no_detailed_csv_download(self):
        tax = view_source("tax")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn('id="exportTaxPdf"', tax)
        self.assertNotIn('id="exportTax"', tax)
        self.assertNotIn('id="exportSales"', tax)
        self.assertNotIn("csvDownload(", application)


if __name__ == "__main__":
    unittest.main()
