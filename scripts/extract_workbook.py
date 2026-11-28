"""Reads the household workbook and writes the data the importer and reconciliation need.

    python scripts/extract_workbook.py reference/household-finances-v2.xlsx reference/workbook-extract.json

Reads cached values only (data_only=True), so Excel must have saved the file after its last edit.
The output holds personal financial data and is git-ignored (reference/*.json).
"""
import json
import sys

import openpyxl

TYPES = {
    "Cash": "cash",
    "Stocks and Shares": "stocks_shares",
    "Pension": "pension",
    "Property": "property",
    "Other Property": "other_property",
    "Liability": "liability",
}
OWNERS = {"Hope": "Hope", "Vanessa": "Vanessa", "Joint": "Joint", "Both": "Joint"}  # D9: Both -> Joint


def source_for(name: str, kind: str) -> str:
    if name == "Hope Student Loan":
        return "uas_loan"
    if kind == "cash":
        return "monzo"
    if "ISA" in name:
        return "trading212"
    return "manual"


def main(src: str, dst: str) -> None:
    wb = openpyxl.load_workbook(src, data_only=True)

    accounts = []
    inputs = wb["Inputs"]
    for r in range(46, 62):  # Inputs!A46:G61, the 16-account register
        name = inputs.cell(r, 1).value
        if not name:
            continue
        kind = TYPES[inputs.cell(r, 3).value]
        accounts.append(
            {
                "name": name,
                "owner": OWNERS[inputs.cell(r, 2).value],
                "type": kind,
                "currency": inputs.cell(r, 4).value,
                "native": round(float(inputs.cell(r, 5).value), 4),
                "gbp": float(inputs.cell(r, 6).value),
                "source": source_for(name, kind),
                "notes": inputs.cell(r, 7).value,
            }
        )

    fx = []
    ws = wb["FX"]
    for r in range(5, 15):  # FX!A5:E14 (tFX)
        ccy = ws.cell(r, 1).value
        if not ccy:
            continue
        updated = ws.cell(r, 4).value
        fx.append(
            {
                "currency": ccy,
                "rate_to_gbp": float(ws.cell(r, 2).value),
                "as_of": updated.strftime("%Y-%m-%d") if updated else None,
                "source": ws.cell(r, 3).value,
            }
        )

    d = wb["Dashboard"]
    golden = {
        "net_worth": d["A5"].value,
        "investable": d["B5"].value,
        "illiquid": d["C5"].value,
        "assets": d["D5"].value,
        "liabilities": d["E5"].value,
        # Dashboard!B41:D43,45 (owner rows). Hope's NW here is 137,606.06; the workbook's by-owner
        # total is 740 short because the CFD owner "Both" matched no row (D9).
        "by_owner": {
            owner: {"assets": d.cell(row, 2).value, "liabilities": d.cell(row, 3).value}
            for owner, row in (("Hope", 41), ("Vanessa", 43), ("Joint", 45))
        },
    }

    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"accounts": accounts, "fx": fx, "golden": golden}, f, indent=2, ensure_ascii=False)
    print(f"{len(accounts)} accounts, {len(fx)} FX rows -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
