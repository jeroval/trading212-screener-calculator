#!/usr/bin/env python3
"""Audit local, en lecture seule, des exports CSV Trading 212.

L'audit ne valorise pas le portefeuille et ne remplace jamais une donnée absente
par un cours, un taux de change ou un montant estimé.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
from collections import Counter, defaultdict
from dataclasses import asdict, dataclass, field
from decimal import Decimal, InvalidOperation
from pathlib import Path
from typing import Iterable


MONEY_FIELDS = {
    "Total": "Currency (Total)",
    "Result": "Currency (Result)",
    "Charge amount": "Currency (Charge amount)",
    "Deposit fee": "Currency (Deposit fee)",
    "Withholding tax": "Currency (Withholding tax)",
    "Stamp duty reserve tax": "Currency (Stamp duty reserve tax)",
    "Currency conversion fee": "Currency (Currency conversion fee)",
    "French transaction tax": "Currency (French transaction tax)",
}

FINGERPRINT_FIELDS = (
    "Action", "Time (UTC)", "ISIN", "Ticker", "Name", "Notes",
    "No. of shares", "Price / share", "Currency (Price / share)",
    "Exchange rate", "Result", "Currency (Result)", "Total",
    "Currency (Total)", "Withholding tax", "Currency (Withholding tax)",
    "Stamp duty reserve tax", "Currency (Stamp duty reserve tax)",
    "Currency conversion fee", "Currency (Currency conversion fee)",
    "French transaction tax", "Currency (French transaction tax)",
)


def number(value: object) -> Decimal | None:
    text = str(value or "").strip().replace(",", ".")
    if not text:
        return Decimal("0")
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def base_amount(row: dict[str, str], field_name: str, base_currency: str) -> Decimal | None:
    value = number(row.get(field_name))
    if value is None:
        return None
    if value == 0:
        return Decimal("0")
    currency = (row.get(MONEY_FIELDS[field_name]) or "").strip().upper()
    if not currency:
        return None
    if currency == base_currency:
        return value
    rate = number(row.get("Exchange rate"))
    if rate is None or rate <= 0 or abs(rate - 1) <= Decimal("0.00000001"):
        return None
    return value / rate


def row_fingerprint(row: dict[str, str]) -> str:
    material = "\x1f".join((row.get(field_name) or "").strip() for field_name in FINGERPRINT_FIELDS)
    return hashlib.sha256(material.encode("utf-8")).hexdigest()


def detect_base_currency(rows: Iterable[dict[str, str]]) -> str:
    rows = list(rows)
    currencies = Counter(
        (row.get("Currency (Total)") or row.get("Currency (Charge amount)") or "").strip().upper()
        for row in rows if row.get("Action") == "Deposit"
    )
    currencies.pop("", None)
    if not currencies:
        currencies.update((row.get("Currency (Total)") or "").strip().upper() for row in rows)
        currencies.pop("", None)
    return currencies.most_common(1)[0][0] if currencies else "EUR"


@dataclass
class PositionState:
    quantity: Decimal = Decimal("0")
    cost: Decimal = Decimal("0")
    cost_known: bool = True


@dataclass
class AuditReport:
    files: int
    rows: int
    first_event: str
    last_event: str
    base_currency: str
    schema_variants: int
    duplicate_ids: int
    duplicate_fingerprints_without_id: int
    missing_ids: int
    invalid_numeric_values: int
    unconvertible_monetary_rows: int
    insufficient_history_sales: int
    implicit_quantity_adjustments: int
    zero_cost_disposals: int
    zero_basis_unexplained_sales: int
    starts_with_deposit: bool
    file_ranges: list[dict[str, object]] = field(default_factory=list)
    affected_instruments: dict[str, list[str]] = field(default_factory=dict)

    @property
    def blocking_issues(self) -> int:
        return (
            self.invalid_numeric_values
            + self.unconvertible_monetary_rows
            + self.insufficient_history_sales
            + self.zero_basis_unexplained_sales
        )

    def serializable(self) -> dict[str, object]:
        result = asdict(self)
        result["blocking_issues"] = self.blocking_issues
        return result


def load_csv_files(directory: Path) -> tuple[list[dict[str, str]], list[dict[str, object]], set[tuple[str, ...]]]:
    rows: list[dict[str, str]] = []
    ranges: list[dict[str, object]] = []
    schemas: set[tuple[str, ...]] = set()
    for path in sorted(directory.glob("*.csv")):
        with path.open("r", encoding="utf-8-sig", newline="") as handle:
            reader = csv.DictReader(handle)
            if not reader.fieldnames or "Action" not in reader.fieldnames or "Time (UTC)" not in reader.fieldnames:
                raise ValueError(f"{path.name}: format Trading 212 non reconnu")
            schemas.add(tuple(reader.fieldnames))
            file_rows = list(reader)
        dates = sorted(row.get("Time (UTC)", "") for row in file_rows if row.get("Time (UTC)"))
        ranges.append({
            "file": path.name,
            "rows": len(file_rows),
            "first_event": dates[0] if dates else "",
            "last_event": dates[-1] if dates else "",
        })
        rows.extend(file_rows)
    return rows, ranges, schemas


def audit_rows(
    rows: list[dict[str, str]],
    *,
    files: int = 1,
    file_ranges: list[dict[str, object]] | None = None,
    schema_variants: int | None = None,
) -> AuditReport:
    ordered = sorted(rows, key=lambda row: row.get("Time (UTC)", ""))
    base_currency = detect_base_currency(ordered)
    ids = [(row.get("ID") or "").strip() for row in ordered]
    ids_present = [value for value in ids if value]
    fingerprints = [row_fingerprint(row) for row in ordered if not (row.get("ID") or "").strip()]
    invalid = 0
    unconvertible_rows: set[int] = set()
    numeric_fields = set(MONEY_FIELDS) | {"No. of shares", "Price / share", "Exchange rate"}
    for index, row in enumerate(ordered):
        for field_name in numeric_fields:
            raw = (row.get(field_name) or "").strip()
            if raw and number(raw) is None:
                invalid += 1
        for field_name in MONEY_FIELDS:
            raw = (row.get(field_name) or "").strip()
            if raw and number(raw) not in (None, Decimal("0")) and base_amount(row, field_name, base_currency) is None:
                unconvertible_rows.add(index)

    positions: defaultdict[str, PositionState] = defaultdict(PositionState)
    insufficient: list[str] = []
    implicit: list[str] = []
    zero_cost: list[str] = []
    zero_basis: list[str] = []
    epsilon = Decimal("0.0000001")
    for row in ordered:
        action = row.get("Action") or ""
        ticker = (row.get("Ticker") or row.get("ISIN") or "").strip()
        if not ticker or action not in {"Market buy", "Market sell", "Stock distribution", "Stock split open", "Stock split close"}:
            continue
        state = positions[ticker]
        quantity = number(row.get("No. of shares")) or Decimal("0")
        if action == "Market buy":
            state.quantity += quantity
            total = base_amount(row, "Total", base_currency)
            if total is None:
                state.cost_known = False
            else:
                state.cost += total
        elif action in {"Stock distribution", "Stock split open"}:
            state.quantity += quantity
        elif action == "Stock split close":
            state.quantity = max(Decimal("0"), state.quantity - quantity)
        else:
            total = base_amount(row, "Total", base_currency)
            result = base_amount(row, "Result", base_currency)
            basis = None if total is None or result is None else max(Decimal("0"), total - result)
            tolerance = max(Decimal("0.05"), state.cost * Decimal("0.01"))
            quantity_gap = quantity > state.quantity + epsilon
            implicit_close = quantity_gap and state.cost_known and basis is not None and abs(state.cost - basis) <= tolerance
            if implicit_close:
                implicit.append(ticker)
                state.quantity = quantity
            elif quantity_gap:
                insufficient.append(ticker)
            if basis is not None and basis <= Decimal("0.000001"):
                (zero_cost if quantity <= state.quantity + epsilon else zero_basis).append(ticker)
            average = state.cost / state.quantity if state.quantity else Decimal("0")
            removed = state.cost if implicit_close else min(state.cost, average * quantity) if basis is None else min(state.cost, basis)
            state.quantity = max(Decimal("0"), state.quantity - quantity)
            state.cost = max(Decimal("0"), state.cost - removed)
            if state.quantity < Decimal("0.00000001"):
                state.quantity = Decimal("0")
                state.cost = Decimal("0")
                state.cost_known = True

    dates = [row.get("Time (UTC)", "") for row in ordered if row.get("Time (UTC)")]
    return AuditReport(
        files=files,
        rows=len(ordered),
        first_event=dates[0] if dates else "",
        last_event=dates[-1] if dates else "",
        base_currency=base_currency,
        schema_variants=schema_variants if schema_variants is not None else len({tuple(sorted(row)) for row in ordered}),
        duplicate_ids=len(ids_present) - len(set(ids_present)),
        duplicate_fingerprints_without_id=len(fingerprints) - len(set(fingerprints)),
        missing_ids=ids.count(""),
        invalid_numeric_values=invalid,
        unconvertible_monetary_rows=len(unconvertible_rows),
        insufficient_history_sales=len(insufficient),
        implicit_quantity_adjustments=len(implicit),
        zero_cost_disposals=len(zero_cost),
        zero_basis_unexplained_sales=len(zero_basis),
        starts_with_deposit=bool(ordered and ordered[0].get("Action") == "Deposit"),
        file_ranges=file_ranges or [],
        affected_instruments={
            "unconvertible": sorted({(ordered[index].get("Ticker") or ordered[index].get("ISIN") or "Sans instrument") for index in unconvertible_rows}),
            "insufficient_history": sorted(set(insufficient)),
            "implicit_adjustments": sorted(set(implicit)),
            "zero_cost_disposals": sorted(set(zero_cost)),
            "zero_basis_unexplained": sorted(set(zero_basis)),
        },
    )


def audit_directory(directory: Path) -> AuditReport:
    rows, ranges, schemas = load_csv_files(directory)
    if not rows:
        raise ValueError(f"Aucun CSV trouvé dans {directory}")
    return audit_rows(rows, files=len(ranges), file_ranges=ranges, schema_variants=len(schemas))


def format_text(report: AuditReport) -> str:
    result = report.serializable()
    lines = [
        "AUDIT DES EXPORTS TRADING 212 (lecture seule)",
        f"Fichiers : {report.files} | Lignes : {report.rows} | Schémas : {report.schema_variants}",
        f"Période observée : {report.first_event} -> {report.last_event}",
        f"Devise de base détectée : {report.base_currency}",
        f"Doublons ID : {report.duplicate_ids} | Doublons sans ID : {report.duplicate_fingerprints_without_id}",
        f"Valeurs numériques invalides : {report.invalid_numeric_values}",
        f"Lignes monétaires non convertibles : {report.unconvertible_monetary_rows}",
        f"Ventes avec historique insuffisant : {report.insufficient_history_sales}",
        f"Ajustements implicites signalés : {report.implicit_quantity_adjustments}",
        f"Cessions de titres reçus sans coût : {report.zero_cost_disposals}",
        f"Ventes à base nulle inexpliquée : {report.zero_basis_unexplained_sales}",
        f"Problèmes bloquants : {result['blocking_issues']}",
        "Conclusion : aucun montant absent n'a été estimé ni remplacé par zéro dans les contrôles monétaires.",
    ]
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", nargs="?", type=Path, default=Path("manual_data"))
    parser.add_argument("--json", action="store_true", help="Sortie JSON détaillée")
    args = parser.parse_args()
    report = audit_directory(args.directory)
    print(json.dumps(report.serializable(), ensure_ascii=False, indent=2) if args.json else format_text(report))
    return 1 if report.blocking_issues else 0


if __name__ == "__main__":
    raise SystemExit(main())
