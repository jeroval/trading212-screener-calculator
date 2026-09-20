import json
import re
import unittest
from html.parser import HTMLParser
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent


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
    def test_coverage_and_reconciliation_controls_exist_once(self):
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        required = {
            "coverageStatus", "coverageTimeline", "coverageFirst", "coverageLast",
            "coverageSnapshot", "coverageMode", "historyComplete", "openingDate",
            "openingValue", "applyOpeningBalance", "accountReconciliation",
            "accountTotalGain", "reconciliationBridge",
        }
        identifiers = re.findall(r'id="([^"]+)"', summary)
        self.assertTrue(required.issubset(identifiers))
        self.assertEqual(len(identifiers), len(set(identifiers)))

    def test_generated_bundle_matches_every_view(self):
        source = (ROOT / "views.bundle.js").read_text(encoding="utf-8")
        prefix = "// Fichier généré par scripts/build-views.py. Ne pas modifier manuellement.\nwindow.PORTFOLIO_VIEWS = "
        self.assertTrue(source.startswith(prefix))
        views = json.loads(source[len(prefix):-2])
        for path in (ROOT / "views").glob("*.html"):
            self.assertEqual(views[path.stem], path.read_text(encoding="utf-8"))

    def test_partial_history_language_does_not_claim_total_performance(self):
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        performance = (ROOT / "views" / "performance.html").read_text(encoding="utf-8")
        self.assertNotIn("Performance totale", summary)
        self.assertIn("Performance réalisée mensuelle", summary)
        self.assertIn("Activité documentée", performance)

    def test_currency_conversion_never_falls_back_to_an_artificial_rate(self):
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertNotIn("n(r['Exchange rate']) || 1", application)
        self.assertIn("return rate > 0 && Math.abs(rate - 1) > 1e-8 ? value / rate : null", application)
        self.assertIn("exclues des agrégats", application)

    def test_versioned_views_cannot_mix_with_a_newer_application(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = (ROOT / "shell.js").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn("views.bundle.js?v=20260920-card1", index)
        self.assertIn("i18n.js?v=20260920-card1", index)
        self.assertIn("shell.js?v=20260920-card1", index)
        self.assertIn("views/${name}.html?v=20260920-card1", shell)
        self.assertIn("app.js?v=20260920-card1", shell)
        self.assertIn("if (subtitle) subtitle.textContent", application)

    def test_language_selector_translates_static_and_dynamic_interface(self):
        index = (ROOT / "index.html").read_text(encoding="utf-8")
        shell = (ROOT / "shell.js").read_text(encoding="utf-8")
        i18n = (ROOT / "i18n.js").read_text(encoding="utf-8")
        self.assertIn('id="languageSelect"', index)
        self.assertIn('value="fr">🇫🇷 Français', index)
        self.assertIn('value="en-GB">🇬🇧 English (UK)', index)
        self.assertLess(index.index('i18n.js?v='), index.index('shell.js?v='))
        self.assertIn("portfolio-studio-language", i18n)
        self.assertIn("MutationObserver", i18n)
        self.assertIn("document.documentElement.lang = locale", i18n)
        self.assertIn("'Synthèse du portefeuille': 'Portfolio summary'", i18n)
        self.assertIn("'Déclaration fiscale': 'Tax return'", i18n)
        self.assertIn("window.PortfolioI18n?.translate(titles[name])", shell)
        self.assertIn("if (translated !== node.nodeValue) node.nodeValue = translated", i18n)
        self.assertIn("if (translated !== title.textContent) title.textContent = translated", i18n)
        self.assertIn("observer.takeRecords()", i18n)

    def test_every_static_interface_label_has_an_english_translation(self):
        i18n = (ROOT / "i18n.js").read_text(encoding="utf-8")
        translated = set(re.findall(r"(?:^|[,{])\s*'([^']+)'\s*:", i18n, re.MULTILINE))
        parser = VisibleTextParser()
        parser.feed((ROOT / "index.html").read_text(encoding="utf-8"))
        for path in sorted((ROOT / "views").glob("*.html")):
            parser.feed(path.read_text(encoding="utf-8"))
        language_names_and_brands = {
            "P", "Portfolio Studio", "Trading 212 Analytics", "API Trading 212",
            "YTD", "MAX", "1A", "3M", "6M", "🇫🇷 Français", "🇬🇧 English (UK)",
            "Ex. 12500",
        }
        missing = set(parser.values) - translated - language_names_and_brands
        self.assertEqual(missing, set())

    def test_maintained_api_report_controls_are_unique_and_read_only(self):
        report = (ROOT / "views" / "api-report.html").read_text(encoding="utf-8")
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
            path.read_text(encoding="utf-8") for path in sorted((ROOT / "views").glob("*.html"))
        )
        identifiers = set(re.findall(r'id="([^"]+)"', html))
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        selectors = set(re.findall(r"querySelector\(['\"]#([A-Za-z0-9_-]+)", application))
        # chartTooltip est créé dynamiquement au premier survol d’un graphique.
        self.assertEqual(selectors - identifiers, {"chartTooltip"})

    def test_capital_chart_has_independent_api_and_csv_sources(self):
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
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
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        performance = (ROOT / "views" / "performance.html").read_text(encoding="utf-8")
        report = (ROOT / "views" / "api-report.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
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
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        for identifier in ("accountDeposits", "accountWithdrawals", "accountNetFunding", "accountCurrentValue", "accountTotalGain", "accountTotalGainPct"):
            self.assertIn(f'id="{identifier}"', summary)
        self.assertIn("Positions ouvertes + liquidités", summary)
        self.assertIn("currentValue - opening - flows.net", application)
        self.assertIn("gain / fundingBase", application)
        self.assertIn("Gain sur flux observés", application)
        self.assertIn("Boolean(S.data.length && flows.flows.length)", application)

    def test_investor_profile_uses_observed_metrics_without_inventing_a_risk_score(self):
        profile = (ROOT / "views" / "profile.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        shell = (ROOT / "shell.js").read_text(encoding="utf-8")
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
        card = (ROOT / "views" / "card.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        shell = (ROOT / "shell.js").read_text(encoding="utf-8")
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
        summary = (ROOT / "views" / "summary.html").read_text(encoding="utf-8")
        performance = (ROOT / "views" / "performance.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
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
        application = (ROOT / "app.js").read_text(encoding="utf-8")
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
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        connector = (ROOT / "scripts" / "trading212_connector.py").read_text(encoding="utf-8")
        self.assertIn("function runPanelRender", application)
        self.assertIn("panel_render_error", application)
        self.assertIn("validateDashboardRender", application)
        self.assertIn("capitalDocumented", application)
        self.assertIn("pnlDocumentedCum", application)
        self.assertIn('stroke-dasharray="7 5"', application)
        self.assertIn("Courbe partielle", application)
        self.assertIn("Math.ceil(a.length / 12)", application)
        self.assertIn('LOG_DIR / "dashboard.log"', connector)

    def test_rebalance_tool_is_complete_and_never_places_orders(self):
        view = (ROOT / "views" / "rebalance.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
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
        tax = (ROOT / "views" / "tax.html").read_text(encoding="utf-8")
        application = (ROOT / "app.js").read_text(encoding="utf-8")
        self.assertIn('id="taxYear"', tax)
        self.assertIn('id="taxCampaignLabel"', tax)
        for obsolete in ("accountType", "taxRegime", "priorLosses", "eligibleCredit"):
            self.assertNotIn(obsolete, tax)
        self.assertIn("Déclaration ${Number(y)+1} — revenus ${y}", application)
        self.assertIn("document.querySelector('#taxYear').onchange = taxView", application)


if __name__ == "__main__":
    unittest.main()
