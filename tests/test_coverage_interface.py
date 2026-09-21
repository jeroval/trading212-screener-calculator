import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
VIEWS = ROOT / "src" / "views"
VIEW_FILES = {path.stem: path for path in VIEWS.rglob("*.html")}
APPLICATION_DIRECTORY = ROOT / "assets" / "js" / "app"
APPLICATION_MODULES = (
    "core.js",
    "account-core.js",
    "trading212-api.js",
    "portfolio-data.js",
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
LINUX_LAUNCHER = ROOT / "ouvrir-portfolio-studio-linux.sh"


class CombinedJavaScriptSource:
    """Expose les modules applicatifs comme une source unique pour les assertions."""

    def __init__(self, directory):
        self.directory = directory

    def read_text(self, encoding="utf-8"):
        return "\n".join(
            (self.directory / name).read_text(encoding=encoding)
            for name in APPLICATION_MODULES
        )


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
            if name in {"title", "placeholder", "aria-label"} and value:
                self.values.append(" ".join(value.split()))

    def handle_endtag(self, tag):
        if tag in {"script", "style"}:
            self.hidden_depth -= 1

    def handle_data(self, data):
        value = " ".join(data.split())
        if not self.hidden_depth and value and any(character.isalpha() for character in value):
            self.values.append(value)


class CoverageInterfaceTests(unittest.TestCase):
    def test_only_the_two_platform_launchers_are_exposed_at_project_root(self):
        launcher_names = {
            path.name
            for path in ROOT.iterdir()
            if path.is_file() and (path.name.startswith("ouvrir-portfolio-studio-") or path.name.startswith("start-connected"))
        }
        self.assertEqual(launcher_names, {WINDOWS_LAUNCHER.name, LINUX_LAUNCHER.name})
        self.assertFalse((ROOT / "launchers").exists())

        windows_source = WINDOWS_LAUNCHER.read_text(encoding="utf-8")
        linux_source = LINUX_LAUNCHER.read_text(encoding="utf-8")
        for source in (windows_source, linux_source):
            self.assertIn("server", source)
            self.assertIn("-m server.trading212_connector", source)
            self.assertIn("/api/trading212/status", source)
        self.assertIn("where py", windows_source)
        self.assertTrue(linux_source.startswith("#!/bin/sh"))

    def test_project_layout_and_javascript_module_order_are_explicit(self):
        shell = SHELL.read_text(encoding="utf-8")
        actual_modules = {path.name for path in APPLICATION_DIRECTORY.glob("*.js")}
        self.assertEqual(actual_modules, set(APPLICATION_MODULES))
        offsets = [shell.index(f"'assets/js/app/{name}'") for name in APPLICATION_MODULES]
        self.assertEqual(offsets, sorted(offsets))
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
        required = {
            "coverageStatus", "coverageTimeline", "coverageFirst", "coverageLast",
            "coverageSnapshot", "coverageMode", "historyComplete", "openingDate",
            "openingValue", "applyOpeningBalance", "accountReconciliation",
            "accountTotalGain", "reconciliationBridge",
        }
        identifiers = re.findall(r'id="([^"]+)"', summary)
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))

    def test_data_quality_states_do_not_rely_on_colour_alone(self):
        data_view = view_source("data")
        application = APPLICATION.read_text(encoding="utf-8")
        styles = (ROOT / "assets" / "css" / "data-imports.css").read_text(encoding="utf-8")
        for symbol, label in (("✔", "Conforme"), ("⚠", "À vérifier"), ("✖", "Bloquant"), ("ℹ", "Information")):
            self.assertIn(symbol, data_view + application)
            self.assertIn(label, data_view + application)
        self.assertIn('role="status"', data_view)
        self.assertIn('role="list"', data_view)
        self.assertIn('role="listitem"', application)
        self.assertIn(".quality-icon", styles)
        self.assertNotIn('<i aria-hidden="true"></i>', application)

    def test_generated_bundle_matches_every_view(self):
        source = BUNDLE.read_text(encoding="utf-8")
        prefix = "// Fichier généré par tools/build_views.py. Ne pas modifier manuellement.\nwindow.PORTFOLIO_VIEWS = "
        self.assertTrue(source.startswith(prefix))
        views = json.loads(source[len(prefix):-2])
        for path in VIEWS.rglob("*.html"):
            self.assertEqual(views[path.stem], path.read_text(encoding="utf-8"))

    def test_partial_history_language_does_not_claim_total_performance(self):
        summary = view_source("summary")
        performance = view_source("performance")
        self.assertNotIn("Performance totale", summary)
        self.assertIn("Performance réalisée mensuelle", summary)
        self.assertIn("Activité documentée", performance)

    def test_currency_conversion_never_falls_back_to_an_artificial_rate(self):
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertNotIn("n(r['Exchange rate']) || 1", application)
        self.assertIn("return rate > 0 && Math.abs(rate - 1) > 1e-8 ? value / rate : null", application)
        self.assertIn("exclues des agrégats", application)

    def test_versioned_views_cannot_mix_with_a_newer_application(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn("assets/js/generated/views-bundle.js?v=20260921-structure7", index)
        self.assertIn("assets/js/translations/en-gb.js?v=20260921-structure7", index)
        self.assertIn("assets/js/i18n.js?v=20260921-structure7", index)
        self.assertIn("assets/js/shell.js?v=20260921-structure7", index)
        self.assertIn("const ASSET_VERSION = '20260921-structure7'", shell)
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

    def test_every_static_interface_label_has_an_english_translation(self):
        translated = set(re.findall(r"(?:^|[,{])\s*'([^']+)'\s*:", translation_source(), re.MULTILINE))
        parser = VisibleTextParser()
        parser.feed((ROOT / "index.html").read_text(encoding="utf-8"))
        for path in sorted(VIEWS.rglob("*.html")):
            parser.feed(path.read_text(encoding="utf-8"))
        language_names_and_brands = {
            "P", "Portfolio Studio", "Trading 212 Analytics", "API Trading 212",
            "YTD", "MAX", "1A", "3M", "6M", "🇫🇷 Français", "🇬🇧 English (UK)",
            "Ex. 12500",
        }
        missing = set(parser.values) - translated - language_names_and_brands
        self.assertEqual(missing, set())

    def test_maintained_api_report_controls_are_unique_and_read_only(self):
        report = view_source("api-report")
        identifiers = re.findall(r'id="([^"]+)"', report)
        required = {
            "apiQuotaRows", "apiEnrichedPositionRows", "apiPendingRows",
            "apiReconciliationRows", "apiActivityLoad", "apiHistoryDividends",
            "apiHistoryTransactions", "apiHistoryOrders",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertNotRegex(report, r'Créer|Annuler|Acheter|Vendre')

    def test_every_hardcoded_id_selector_exists_in_the_assembled_interface(self):
        html = (ROOT / "index.html").read_text(encoding="utf-8") + "\n" + "\n".join(
            path.read_text(encoding="utf-8") for path in sorted(VIEWS.rglob("*.html"))
        )
        identifiers = set(re.findall(r'id="([^"]+)"', html))
        application = APPLICATION.read_text(encoding="utf-8")
        selectors = set(re.findall(r"querySelector\(['\"]#([A-Za-z0-9_-]+)", application))
        # chartTooltip est créé dynamiquement au premier survol d’un graphique.
        self.assertEqual(selectors - identifiers, {"chartTooltip"})

    def test_capital_chart_has_independent_api_and_csv_sources(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        snapshot_function = application.split("function snapshotChartPoints()", 1)[1].split("function renderCapitalChartForAvailableSource()", 1)[0]
        apply_snapshot = application.split("function applyApiSnapshot(snapshot)", 1)[1].split("function mergeApiHistory", 1)[0]
        self.assertIn("Capital reconstitué (CSV)", summary)
        self.assertIn("Valeur du portefeuille (API)", summary)
        self.assertNotIn("visible()", snapshot_function)
        self.assertIn("rawSnapshotPoints()", snapshot_function)
        self.assertIn("refreshCapitalView();", apply_snapshot)
        self.assertIn("const hasCsv = Boolean(S.a?.months?.length), hasApi = rawSnapshotPoints().length > 0", application)
        self.assertIn("if (S.a) render();\n    else refreshCapitalView()", application)

    def test_missing_metrics_explain_their_state_without_inventing_values(self):
        summary = view_source("summary")
        performance = view_source("performance")
        report = view_source("api-report")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertNotIn('id="accountXirr"', summary)
        self.assertNotIn('id="accountResidual"', summary)
        self.assertNotIn("document.querySelector('#accountXirr')", application)
        self.assertNotIn("document.querySelector('#accountResidual')", application)
        self.assertIn('id="capitalMetricLabel"', summary)
        self.assertIn('id="factorDetail"', performance)
        self.assertNotIn("factor').textContent = l ? (g / l).toFixed(2) : '∞'", application)
        self.assertIn("factor.textContent = 'Non borné'", application)
        self.assertIn("Valeur totale API", application)
        self.assertIn("Résultat réalisé API", application)
        self.assertIn("Sur demande", report)
        self.assertIn("1 requête API", report)
        self.assertIn("Confirmez ensuite que le premier dépôt correspond bien à l’ouverture du compte", application)

    def test_net_funding_current_value_and_total_gain_are_explicit(self):
        summary = view_source("summary")
        application = APPLICATION.read_text(encoding="utf-8")
        for identifier in ("accountDeposits", "accountWithdrawals", "accountNetFunding", "accountCurrentValue", "accountTotalGain", "accountTotalGainPct"):
            self.assertIn(f'id="{identifier}"', summary)
        self.assertIn("Positions ouvertes + liquidités", summary)
        self.assertIn("currentValue - opening - flows.net", application)
        self.assertIn("gain / fundingBase", application)
        self.assertIn("Gain sur flux observés", application)
        self.assertIn("Boolean(S.data.length && flows.flows.length)", application)

    def test_investor_profile_uses_observed_metrics_without_inventing_a_risk_score(self):
        profile = view_source("profile")
        application = APPLICATION.read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', profile))
        required = {
            "profileSimpleReturn", "profileXirr", "profileTradesPerMonth",
            "profileActiveWeeks", "profileClosedHolding", "profileOpenHolding",
            "profileWinRate", "profilePositiveMonths", "profileAverageTradeReturn",
            "profileMedianTradeReturn", "profileLargestPosition", "profileTopThree",
            "profileEffectivePositions", "profileAllocation", "profileRiskChecks",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertIn("'profile'", shell)
        self.assertIn("function profileXirr", application)
        self.assertIn("function profileHoldingMetrics", application)
        self.assertIn("Estimation FIFO", profile)
        self.assertIn("Aucun score global", profile)
        self.assertNotRegex(profile, r'id="profileRiskScore"')

    def test_card_dashboard_separates_spending_cashback_and_estimated_categories(self):
        card = view_source("card")
        application = APPLICATION.read_text(encoding="utf-8")
        shell = SHELL.read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', card))
        required = {
            "cardSpend", "cardCashback", "cardNetCost", "cardCashbackRate",
            "cardAverageSpend", "cardActiveDays", "cardMonthlyChart",
            "cardCategories", "cardMerchants", "cardTransactionRows",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))
        self.assertIn("'card'", shell)
        self.assertIn("function renderCardDashboard", application)
        self.assertIn("row.Action === 'Card debit'", application)
        self.assertIn("/cashback/i.test", application)
        self.assertIn("function cardCategory", application)
        self.assertIn("estimations calculées dans le navigateur", card)

    def test_api_only_mode_hides_csv_summary_indicators(self):
        summary = view_source("summary")
        performance = view_source("performance")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn('id="historicalSummaryCards"', summary)
        self.assertIn('id="capitalHistoryOption"', summary)
        self.assertIn('id="capitalEvolutionPanel"', summary)
        self.assertIn('id="allocationPanel"', summary)
        self.assertIn('id="performanceSourceDescription"', performance)
        self.assertIn("apiOnly: S.activeSource === 'api'", application)
        self.assertIn("summaryCards.hidden = profile.apiOnly", application)
        self.assertIn("Capital reconstitué (historique API)", application)
        self.assertIn("Activité documentée par l’historique API", application)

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
        self.assertIn('stroke-dasharray="7 5"', application)
        self.assertIn("Courbe partielle", application)
        self.assertIn("Math.ceil(a.length / 12)", application)
        self.assertIn('log_directory / "dashboard.ndjson"', ecs_logging)

    def test_rebalance_tool_is_complete_and_never_places_orders(self):
        view = view_source("rebalance")
        application = APPLICATION.read_text(encoding="utf-8")
        identifiers = set(re.findall(r'id="([^"]+)"', view))
        required = {
            "rebalanceMode", "rebalanceContribution", "rebalanceMinimum",
            "rebalanceUseCash", "rebalanceRows", "rebalanceTargetTotal",
            "rebalanceCurrent", "rebalanceEqual", "rebalanceStrategic",
            "rebalanceDriftBefore", "rebalanceDriftAfter",
        }
        self.assertTrue(required.issubset(identifiers))
        self.assertIn("function calculateRebalancePlan", application)
        self.assertIn("mode === 'full'", application)
        self.assertIn("mode === 'buy'", application)
        self.assertIn("buys > funds", application)
        self.assertNotRegex(application, r"connectorRequest\(['\"]orders")

    def test_tax_page_uses_declaration_year_and_has_no_fake_ifu_inputs(self):
        tax = view_source("tax")
        application = APPLICATION.read_text(encoding="utf-8")
        self.assertIn('id="taxYear"', tax)
        self.assertIn('id="taxCampaignLabel"', tax)
        for obsolete in ("accountType", "taxRegime", "priorLosses", "eligibleCredit"):
            self.assertNotIn(obsolete, tax)
        self.assertIn("Déclaration ${Number(y)+1} — revenus ${y}", application)
        self.assertIn("document.querySelector('#taxYear').onchange = taxView", application)


if __name__ == "__main__":
    unittest.main()
