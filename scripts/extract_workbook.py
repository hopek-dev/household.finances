"""Reads the household workbook and writes the data the importer and reconciliation need.

    python scripts/extract_workbook.py reference/household-finances-v2.xlsx reference/workbook-extract.json

Reads cached values only (data_only=True), so Excel must have saved the file after its last edit.
The output holds personal financial data and is git-ignored (reference/*.json).
"""
import json
import re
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


CELL_REF = re.compile(r"\$?[A-Z]{1,3}\$?\d+|!")


def extract_budget(src: str, wb_values) -> dict:
    """Budget plan (annual per category) and the typed monthly actuals from 'Monthly Household Budget'.

    Columns F:Q are May..Apr (workbook-logic.md section 3.4; the header dates say 25 Apr..25 Mar but every
    other sheet treats them as May..Apr). A month cell counts as a typed actual when it is a number or a
    formula with no cell references (e.g. =160+74). A formula that points at another cell is the
    workbook's "carry the previous month forward" forecast and is NOT an actual (D2).
    """
    ws_f = openpyxl.load_workbook(src)["Monthly Household Budget"]
    ws_v = wb_values["Monthly Household Budget"]
    start_year = ws_v.cell(5, 6).value.year  # F5 = 25 Apr 2026 -> budget year 2026 (May 2026 - Apr 2027)
    months = [f"{start_year + (4 + i) // 12}-{((4 + i) % 12) + 1:02d}" for i in range(12)]
    lines = []
    fixes = []
    for r in list(range(7, 13)) + list(range(18, 53)):
        name = ws_v.cell(r, 1).value
        if not name or not isinstance(ws_v.cell(r, 2).value, (int, float)):
            continue
        if name.endswith("Subtotal") or name == "Wedding Expenses":  # subtotal row; wedding is out of scope
            continue
        if r <= 12 and name == "Other":
            name = "Other Income"  # the seeded income category (expense "Other" keeps its name)
        name = {"TV License": "TV Licence"}.get(name, name)
        actuals = {}
        for i, month in enumerate(months):
            raw = ws_f.cell(r, 6 + i).value
            val = ws_v.cell(r, 6 + i).value
            if not isinstance(val, (int, float)):
                continue
            typed = not isinstance(raw, str) or (raw.startswith("=") and not CELL_REF.search(raw))
            if typed:
                actuals[month] = round(float(val), 4)
        plan_annual = round(float(ws_v.cell(r, 2).value), 4)
        monthly = ws_v.cell(r, 5).value
        # D14: a plan annual cell hard-coded to 0 beside a non-zero monthly plan (TV Licence: 0 vs 11/month).
        if r > 12 and plan_annual == 0 and isinstance(monthly, (int, float)) and monthly > 0:
            fixes.append({"category": name, "workbook_annual": plan_annual, "annual": round(float(monthly) * 12, 4)})
            plan_annual = round(float(monthly) * 12, 4)
        lines.append(
            {
                "category": name,
                "kind": "income" if r <= 12 else "expense",
                "plan_annual": plan_annual,
                "actuals": actuals,
            }
        )
    return {"budget_year": start_year, "lines": lines, "plan_fixes": fixes}


def extract_loans(wb) -> tuple[list, list]:
    """The two UAS loans (name, open date, opening balance) and every line of the Loan Transactions tab."""
    loans = []
    la = wb["Loan Actuals"]
    for loan_id, name_cell, open_cell, bal_cell in (("Loan 1", "B4", "B6", "B5"), ("Loan 2", "B7", "B9", "B8")):
        loans.append({"loan_id": loan_id, "name": la[name_cell].value, "open_date": la[open_cell].value.strftime("%Y-%m-%d"),
                      "opening_balance": float(la[bal_cell].value or 0)})
    lt = wb["Loan Transactions"]
    txns = []
    for r in range(2, lt.max_row + 1):
        d = lt.cell(r, 1).value
        if not d:
            continue
        txns.append({"date": d.strftime("%Y-%m-%d"), "loan_id": lt.cell(r, 2).value, "description": lt.cell(r, 3).value,
                     "principal": round(float(lt.cell(r, 4).value or 0), 4), "interest": round(float(lt.cell(r, 5).value or 0), 4),
                     "fees": round(float(lt.cell(r, 6).value or 0), 4)})
    return loans, txns


def extract_planning(wb) -> dict:
    """Income, pensions, loans (with the full UAS ledger), GBPUSD curve inputs, asset sales, planned investments."""
    tax = wb["Tax Calculator"]
    income = []
    for person, col in (("Hope", 7), ("Vanessa", 11)):
        salary, bonus = float(tax.cell(6, col).value or 0), float(tax.cell(7, col).value or 0)
        income.append({"person": person, "source": "Salary", "type": "salary", "gross_annual": salary,
                       "salary_sacrifice_monthly": float(tax.cell(8, col).value or 0), "bonus_sacrifice_annual": 0, "pay_month": None})
        income.append({"person": person, "source": "Bonus", "type": "bonus", "gross_annual": bonus,
                       "salary_sacrifice_monthly": 0, "bonus_sacrifice_annual": float(tax.cell(9, col).value or 0),
                       "pay_month": 6 if person == "Hope" and bonus else None})

    inputs, pens = wb["Inputs"], wb["Pensions"]
    pct = {"Hope": inputs["B36"].value, "Vanessa": inputs["B38"].value}
    years = {"Hope": inputs["B40"].value, "Vanessa": inputs["B41"].value}
    pensions = []
    for r in range(5, 8):
        name = pens.cell(r, 1).value
        if not name:
            continue
        owner = pens.cell(r, 2).value
        employer = float(pens.cell(r, 6).value or 0)
        pensions.append({
            "account": name, "owner": owner, "provider": pens.cell(r, 3).value,
            "your_monthly": float(pens.cell(r, 5).value or 0), "employer_monthly": employer,
            # D8: store the employer percentage and derive the monthly figure from base salary. Only the pot with an employer contribution carries it.
            "employer_pct_of_base": float(pct[owner]) if employer > 0 else None,
            "years_to_retirement": int(years[owner]),
        })

    loans, txns = extract_loans(wb)

    g = wb["GBPUSD Curve"]
    curve = {"spot": float(g["B4"].value), "valuation_date": g["B5"].value.strftime("%Y-%m-%d"),
             "direction": "GBP->USD" if "GBP" in str(g["B9"].value)[:3] else "USD->GBP",
             "amount_per_month": float(g["B10"].value), "first_month": int(g["B11"].value), "last_month": int(g["B12"].value)}
    zero = [{"tenor": g.cell(r, 1).value, "years": float(g.cell(r, 2).value), "gbp_rate": float(g.cell(r, 3).value),
             "usd_rate": float(g.cell(r, 4).value), "notes": g.cell(r, 5).value} for r in range(16, 23)]

    sales = []
    for r, account in ((94, "Sojourn Cabins"), (95, "Ghana Land")):
        sales.append({"asset": account, "account": account, "proceeds": round(float(inputs.cell(r, 2).value or 0), 4),
                      "sale_month": int(inputs.cell(r, 3).value),
                      "allocation": "debt_paydown" if "Debt" in str(inputs.cell(r, 5).value) else "stocks_shares"})

    budget = wb["Monthly Household Budget"]
    start_year = budget.cell(5, 6).value.year
    planned = [{"month": f"{start_year + (4 + i) // 12}-{((4 + i) % 12) + 1:02d}-01", "amount": round(float(budget.cell(63, 6 + i).value or 0), 4)}
               for i in range(12)]
    # The workbook's pasted baseline (Dashboard!B36:I36), under the same year columns as the live net-worth row 34:
    # Current, Y2, Y3, Y5, Y10, Y20, Y25, Y30 (workbook-logic.md section 3.6, "Dashboard picks").
    dash = wb["Dashboard"]
    years = [0, 2, 3, 5, 10, 20, 25, 30]
    baseline = {str(y): round(float(dash.cell(36, 2 + i).value), 2) for i, y in enumerate(years) if isinstance(dash.cell(36, 2 + i).value, (int, float))}
    return {"baseline_scenario": baseline, "income_sources": income, "pensions": pensions, "loans": loans, "loan_transactions": txns, "fx_curve": curve,
            "zero_rates": zero, "asset_sales": sales, "planned_investments": planned}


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

    budget = extract_budget(src, wb)
    golden["budget_plan_income"] = wb["Monthly Household Budget"]["B13"].value
    # Budget!B55 plus any plan cell corrected under D14.
    golden["budget_plan_expenses"] = wb["Monthly Household Budget"]["B55"].value + sum(f["annual"] - f["workbook_annual"] for f in budget["plan_fixes"])
    golden["loan_balances_usd"] = {"Loan 1": wb["Loan Actuals"]["E5"].value, "Loan 2": wb["Loan Actuals"]["E6"].value}
    planning = extract_planning(wb)
    golden["planned_investments_total"] = wb["Monthly Household Budget"]["B63"].value

    with open(dst, "w", encoding="utf-8") as f:
        json.dump({"accounts": accounts, "fx": fx, "budget": budget, "planning": planning, "golden": golden}, f, indent=2, ensure_ascii=False)
    print(f"{len(accounts)} accounts, {len(fx)} FX rows -> {dst}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
