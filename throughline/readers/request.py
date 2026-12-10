"""Read a feasibility request from pasted or dropped text: the study's details and numbers by simple patterns (Throughline's own),
the eligibility criteria by the criteria reader (readers/criteria.py). Everything comes back marked as read, for the person to check; nothing is stored."""
import re
from datetime import date

from . import criteria as C
from . import protocol_section as P

ROMAN = {"i": "1", "ii": "2", "iii": "3", "iv": "4"}
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
NUM = r"(\d{1,3}(?:\.\d+)?)"


def _date(s):
    s = s.strip()
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", s)
    if m:
        y, mo, d = map(int, m.groups())
    else:
        m = re.search(r"(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})", s) or re.search(r"([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})", s)
        if not m:
            m = re.search(r"(\d{1,2})[/.](\d{1,2})[/.](\d{4})", s)          # day first, as in most of the world
            if not m:
                return None
            d, mo, y = map(int, m.groups())
        else:
            a, b, y = m.groups()
            if a.isdigit():
                d, mon = int(a), b
            else:
                mon, d = a, int(b)
            mo = MONTHS.get(mon[:3].lower())
            y = int(y)
            if not mo:
                return None
    try:
        return date(y, mo, d).isoformat()
    except ValueError:
        return None


def _find(rx, text, flags=re.I):
    m = re.search(rx, text, flags)
    return m


FIELDS = [   # (field, pattern, how to turn the match into a value)
    ("name", r"(?:study|protocol|trial)\s+(?:acronym|short name|name|code|number|id)\s*[:\-–]\s*([A-Z0-9][\w\-/]{1,24})", lambda m: m.group(1)),
    ("title", r"(?:full |official |study |protocol )?title\s*[:\-–]\s*(.{10,220})", lambda m: m.group(1).strip().rstrip(".")),
    ("sponsor", r"\bsponsor(?:\s+name)?\s*[:\-–]\s*([^\n;|]{2,80})", lambda m: m.group(1).strip().rstrip(".")),
    ("cro", r"\bCRO(?:\s+name)?\s*[:\-–]\s*([^\n;|]{2,80})", lambda m: m.group(1).strip().rstrip(".")),
    ("phase", r"\bphase\s*[:\-–]?\s*(iv|iii|ii|i|[1-4])\b(?:\s*[/\-]\s*(?:iv|iii|ii|i|[1-4])\b)?", lambda m: ROMAN.get(m.group(1).lower(), m.group(1))),
    ("ask", r"(?:(?:target|planned|expected|estimated|requested)\s+(?:number of\s+)?(?:enrol+ment|patients|subjects|participants|recruitment)\s+(?:per|at each|at your|for (?:your|each|this))\s+site|"
            r"(?:per|each)[- ]site\s+(?:target|goal|enrol+ment(?: target)?)|site (?:enrol+ment )?target|patients (?:requested|expected) (?:from|at) (?:your|this|each) site)[^\d\n]{0,25}" + NUM,
     lambda m: int(float(m.group(1)))),
    ("ask", r"\b" + NUM + r"\s+(?:patients|subjects|participants)\s+(?:per|at each|at your|from your|from each|at this)\s+site", lambda m: int(float(m.group(1)))),
    ("months", r"(?:enrol+ment|recruitment|accrual)\s+(?:period|duration|window|time|will last|is expected to last)[^\d\n]{0,25}" + NUM + r"\s*(months?|weeks?)",
     lambda m: round(float(m.group(1)) / (4.33 if m.group(2).lower().startswith("w") else 1), 1)),
    ("months", r"(?:enrol+|recruit)\w*\s+over\s+" + NUM + r"\s*(months?|weeks?)", lambda m: round(float(m.group(1)) / (4.33 if m.group(2).lower().startswith("w") else 1), 1)),
    ("treatment_months", r"(?:treatment|dosing|intervention)\s+(?:period|duration|phase)[^\d\n]{0,25}" + NUM + r"\s*(months?|weeks?|years?)",
     lambda m: round(float(m.group(1)) * (12 if m.group(2).lower().startswith("y") else 1 / 4.33 if m.group(2).lower().startswith("w") else 1), 1)),
    ("visits_per_month", r"visits?\s+(?:every|each)\s+" + NUM + r"\s*(weeks?|months?)", lambda m: round((4.33 if m.group(2).lower().startswith("w") else 1) / float(m.group(1)), 2)),
    ("visits_per_month", r"\b(weekly|every week|fortnightly|every two weeks|monthly|every month|every 3 months|quarterly)\b\s+(?:study\s+|clinic\s+|site\s+)?visits?",
     lambda m: {"weekly": 4.33, "every week": 4.33, "fortnightly": 2.17, "every two weeks": 2.17, "monthly": 1, "every month": 1, "every 3 months": 0.33, "quarterly": 0.33}[m.group(1).lower()]),
    ("visits_total", NUM + r"\s+(?:on-site |site |clinic |study )?visits?\s+(?:over|across|during|in)\s+" + NUM + r"\s*(months?|weeks?)",
     lambda m: (float(m.group(1)), float(m.group(2)) / (4.33 if m.group(3).lower().startswith("w") else 1))),
    ("coord_hours_per_visit", r"(?:coordinator|crc|site staff)\s+(?:time|hours|effort)[^\d\n]{0,30}" + NUM + r"\s*(?:hours?|h)\b", lambda m: float(m.group(1))),
    ("pi_hours_per_visit", r"(?:investigator|\bpi\b|physician)\s+(?:time|hours|effort)[^\d\n]{0,30}" + NUM + r"\s*(?:hours?|h|minutes?|min)\b",
     lambda m: float(m.group(1)) / (60 if re.search(r"min", m.group(0)[-10:], re.I) else 1)),
    ("due", r"(?:respon[sd]\w*|return|reply|answer|submi\w+|complet\w+|feasibility)\b[^\n.:]{0,30}?\b(?:due|by|before|deadline)\s*(?:date)?\s*[:\-–]?\s*([^\n]{6,30})", lambda m: _date(m.group(1))),
    ("start", r"(?:first patient in|fpi|site activation|enrol+ment (?:start|opens?)|start of enrol+ment|planned start|study start)\w*\s*(?:date)?\s*[:\-–]?\s*(?:is\s+|planned for\s+|expected\s+)?([^\n]{6,30})",
     lambda m: _date(m.group(1))),
]

KIND_OF = {"age": "age", "sex": "age", "healthy": "other", "condition": "diagnosis", "disease_characteristics": "diagnosis", "prior_treatment": "medication",
           "concomitant_medication": "medication", "measurement": "labs", "vital_body": "labs", "performance_status": "function", "life_expectancy": "function",
           "reproductive": "other", "infection": "comorbidity", "malignancy_history": "history", "cardiovascular": "comorbidity", "hepatic_renal": "comorbidity",
           "psychiatric_cognitive": "comorbidity", "substance_use": "history", "allergy": "other", "surgery_procedure": "history", "consent_capacity": "other",
           "language_literacy": "other", "logistics_access": "other", "other_study": "other", "investigator_judgement": "other", "vulnerable_legal": "other"}
GROUP_KINDS = {"who": "age", "condition": "diagnosis", "treatment": "medication", "measure": "labs", "reproductive": "other", "substance": "history",
               "allergy": "other", "procedure": "history", "consent": "other", "other_study": "other"}
BIOMARKER = re.compile(r"mutation|mutant|positive for|express(?:ion|ing)|\bpd-?l1\b|\bher2\b|\begfr\b|\balk\b|\bbraf\b|\bkras\b|\bros1\b|\bbrca|amplif|biomarker|genotyp|"
                       r"eosinophil|\bfeno\b|amyloid|\btau\b|anti-?ccp|rheumatoid factor|anti-?dsdna|ctdna|gene (?:variant|alteration)", re.I)
FIELD_WORDS = {"age": "Age", "sex": "Sex", "bmi": "BMI", "ecog": "ECOG", "karnofsky": "Karnofsky", "life_expectancy": "Life expectancy", "systolic_bp": "Systolic BP",
               "diastolic_bp": "Diastolic BP"}
OPS = {">=": "≥", "<=": "≤", ">": ">", "<": "<", "==": "=", "=": "="}


def _kind(text, sec, lab):
    if BIOMARKER.search(text) and "age" not in lab["categories"]:
        return "biomarker"
    topics = C.main_topics(text, sec, lab)
    if topics:
        k = GROUP_KINDS.get(topics[0], "other")
        if topics[0] == "measure" and any(c in lab["categories"] for c in ("performance_status", "life_expectancy")):
            k = "function"
        if topics[0] == "condition" and lab["direction"] == "excludes":
            k = "history" if "malignancy_history" in lab["categories"] else "comorbidity"
        if topics[0] == "treatment" and lab["direction"] == "excludes" and "surgery_procedure" in lab["categories"]:
            k = "history"
        return k
    for c in lab["categories"]:
        if c in KIND_OF:
            return KIND_OF[c]
    return "other"


def _limit(c):
    f = FIELD_WORDS.get(c["field"]) or (c["field"].upper() if len(c["field"]) <= 4 else c["field"].replace("_", " ").capitalize())
    unit = c.get("unit") or ""
    unit = "" if unit in ("years", "points") else " " + unit
    if c["op"] == "between":
        s = f"{f} {c['value']:g}–{c['value2']:g}{unit}"
    elif c["field"] == "sex":
        s = f"Sex: {c['value']}"
    else:
        v = c["value"]
        s = f"{f} {OPS.get(c['op'], c['op'])} {v:g}{unit}" if isinstance(v, (int, float)) else f"{f} {OPS.get(c['op'], c['op'])} {v}{unit}"
    return ("excludes " if c.get("applies") == "excludes" else "") + " ".join(s.split())


def read(text):
    text = str(text or "")[:400000]
    out = {"fields": {}, "criteria": [], "section": None}
    for field, rx, val in FIELDS:
        if field in out["fields"]:
            continue
        m = re.search(rx, text, re.I)
        if not m:
            continue
        try:
            v = val(m)
        except (ValueError, KeyError, ZeroDivisionError):
            continue
        if v is None:
            continue
        out["fields"][field] = {"value": v, "from": " ".join(m.group(0).split())[:160]}
    vt = out["fields"].pop("visits_total", None)
    if vt and "visits_per_month" not in out["fields"] and vt["value"][1] > 0:
        out["fields"]["visits_per_month"] = {"value": round(vt["value"][0] / vt["value"][1], 2), "from": vt["from"]}
    if "months" in out["fields"] and out["fields"]["months"]["value"] <= 0:
        del out["fields"]["months"]
    span = P.find(text)                                    # a whole document: just its eligibility section
    elig = text
    if span:
        elig = span["text"]
        out["section"] = {"how": span.get("how"), "chars": len(elig), "of": len(text)}
    for row in C.label_text(elig, registry=False):
        lab = {k: row[k] for k in ("direction", "categories", "constraints")}
        checks = [{k: c[k] for k in ("field", "op", "value", "value2", "unit", "applies") if k in c} for c in row["constraints"]]
        out["criteria"].append({"text": row["text"], "excl": row["section"] == "exclusion", "direction": row["direction"], "kind": _kind(row["text"], row["section"], lab),
                                "limits": [_limit(c) for c in row["constraints"]][:4], "vague": row.get("vague", False), "heading": row.get("heading") or "",
                                "checks": checks, "flags": row.get("flags", [])})
    return out
