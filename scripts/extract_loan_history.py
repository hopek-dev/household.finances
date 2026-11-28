"""Reads the student-loan history out of a household workbook (any version with the Loan Transactions and
Loan Actuals tabs) for scripts/import_loan_history.ts.

    python scripts/extract_loan_history.py "<workbook.xlsx>" reference/loan-history.json

Reads cached values only, so Excel must have saved the file after its last edit. The output contains
personal financial data and is git-ignored (reference/*.json).
"""
import hashlib
import json
import os
import sys

import openpyxl

from extract_workbook import extract_loans


def main(src: str, dst: str) -> None:
    wb = openpyxl.load_workbook(src, data_only=True)
    for tab in ("Loan Transactions", "Loan Actuals"):
        if tab not in wb.sheetnames:
            sys.exit(f"{os.path.basename(src)} has no '{tab}' tab; is this the right workbook?")
    loans, txns = extract_loans(wb)
    la = wb["Loan Actuals"]
    as_of = la["E4"].value  # "As-of Date" in the current snapshot block
    stated = {"Loan 1": la["E5"].value, "Loan 2": la["E6"].value}  # balances the workbook itself reports, in USD
    if not hasattr(as_of, "strftime") or not all(isinstance(v, (int, float)) for v in stated.values()):
        sys.exit("Could not read the workbook's own balance snapshot (Loan Actuals E4:E6), so the import cannot check itself.")
    with open(src, "rb") as f:
        digest = hashlib.sha256(f.read()).hexdigest()
    out = {
        "source_file": os.path.basename(src),
        "source_sha256": digest,
        "as_of": as_of.strftime("%Y-%m-%d"),
        "stated_balances_usd": {k: round(float(v), 2) for k, v in stated.items()},
        "loans": loans,
        "loan_transactions": txns,
    }
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=2, ensure_ascii=False)
    dates = sorted(t["date"] for t in txns)
    print(f"{len(txns)} ledger lines ({dates[0]} to {dates[-1]}), snapshot as of {out['as_of']} -> {dst}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
