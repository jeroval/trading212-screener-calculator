import importlib.util
import sys
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SPEC = importlib.util.spec_from_file_location("audit_portfolio_data", ROOT / "scripts" / "audit_portfolio_data.py")
AUDIT = importlib.util.module_from_spec(SPEC)
sys.modules[SPEC.name] = AUDIT
SPEC.loader.exec_module(AUDIT)


def row(action, date, ticker="TEST", quantity="", total="", result="", currency="EUR", rate="1", identifier=""):
    return {
        "Action": action,
        "Time (UTC)": date,
        "Ticker": ticker,
        "ISIN": "",
        "ID": identifier,
        "No. of shares": quantity,
        "Total": total,
        "Currency (Total)": currency,
        "Result": result,
        "Currency (Result)": currency if result else "",
        "Exchange rate": rate,
    }


class DataQualityAuditTests(unittest.TestCase):
    def test_complete_eur_history_has_no_blocking_issue(self):
        rows = [
            row("Deposit", "2024-01-01 10:00:00+00:00", ticker="", total="1000", identifier="d1"),
            row("Market buy", "2024-01-02 10:00:00+00:00", quantity="10", total="100", identifier="b1"),
            row("Market sell", "2024-02-02 10:00:00+00:00", quantity="10", total="120", result="20", identifier="s1"),
        ]
        report = AUDIT.audit_rows(rows)
        self.assertTrue(report.starts_with_deposit)
        self.assertEqual(report.blocking_issues, 0)
        self.assertEqual(report.unconvertible_monetary_rows, 0)

    def test_sale_without_prior_quantity_is_blocking(self):
        report = AUDIT.audit_rows([row("Market sell", "2024-06-01 10:00:00+00:00", quantity="2", total="50", result="5")])
        self.assertEqual(report.insufficient_history_sales, 1)
        self.assertGreater(report.blocking_issues, 0)

    def test_foreign_amount_without_real_rate_is_not_converted(self):
        rows = [row("Deposit", "2024-01-01 10:00:00+00:00", ticker="", total="100", currency="EUR"),
                row("Market buy", "2024-01-02 10:00:00+00:00", total="10", currency="USD", rate="1", quantity="1")]
        report = AUDIT.audit_rows(rows)
        self.assertEqual(report.base_currency, "EUR")
        self.assertEqual(report.unconvertible_monetary_rows, 1)

    def test_matching_exported_basis_marks_implicit_split_not_missing_history(self):
        rows = [row("Market buy", "2024-01-01 10:00:00+00:00", quantity="1", total="100"),
                row("Market sell", "2024-02-01 10:00:00+00:00", quantity="10", total="120", result="20")]
        report = AUDIT.audit_rows(rows)
        self.assertEqual(report.implicit_quantity_adjustments, 1)
        self.assertEqual(report.insufficient_history_sales, 0)

    def test_stock_distribution_can_legitimately_have_zero_cost(self):
        rows = [row("Stock distribution", "2024-01-01 10:00:00+00:00", quantity="3", total=""),
                row("Market sell", "2024-02-01 10:00:00+00:00", quantity="3", total="10", result="10")]
        report = AUDIT.audit_rows(rows)
        self.assertEqual(report.zero_cost_disposals, 1)
        self.assertEqual(report.zero_basis_unexplained_sales, 0)

    def test_duplicate_ids_and_idless_fingerprints_are_separate_controls(self):
        identified = row("Deposit", "2024-01-01 10:00:00+00:00", ticker="", total="10", identifier="same")
        idless = row("Dividend", "2024-02-01 10:00:00+00:00", total="1")
        report = AUDIT.audit_rows([identified, dict(identified), idless, dict(idless)])
        self.assertEqual(report.duplicate_ids, 1)
        self.assertEqual(report.duplicate_fingerprints_without_id, 1)


if __name__ == "__main__":
    unittest.main()
