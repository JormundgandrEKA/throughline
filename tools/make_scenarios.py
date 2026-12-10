"""Write Throughline's fictional scenarios to throughline/scenarios/*.json. All names, sites and trials are invented."""
import datetime as dt
import json
import random
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "throughline" / "scenarios"
TODAY = dt.date(2026, 12, 10)


def monday(d):
    return d - dt.timedelta(days=d.weekday())


def weekly_log(rng, start, per_month, screen_fail, until=TODAY, slump=None):
    """Weekly screened / failed / enrolled from the trial's start to today. slump=(from, factor) slows enrollment after a date."""
    log, d = [], monday(start)
    while d <= until:
        rate = per_month / 4.33
        if slump and d >= slump[0]:
            rate *= slump[1]
        enrolled = sum(rng.random() < rate / 3 for _ in range(3)) if rate < 3 else round(rng.gauss(rate, rate ** 0.5))
        enrolled = max(0, enrolled)
        g = rng.gauss(0, 0.6)                                     # drawn every week, so the enrolled numbers stay as they were
        failed = max(0, round(enrolled * screen_fail / (1 - screen_fail) + g)) if enrolled else (1 if g > 0.9 else 0)
        screened = enrolled + failed
        if screened:
            log.append({"week": d.isoformat(), "screened": screened, "failed": failed, "enrolled": enrolled})
        d += dt.timedelta(days=7)
    return log


def trial(rng, tid, name, title, sponsor, phase, condition, start, months, target, visits, coord_h, pi_h, coord, pi,
          status="Enrolling", sf=0.35, pace=1.0, slump=None, treat_months=12):
    start = dt.date.fromisoformat(start)
    end = start + dt.timedelta(days=round(months * 30.4))
    promised = target / months
    log = weekly_log(rng, start, promised * pace, sf, min(TODAY, end), slump) if start <= TODAY else []
    total = sum(w["enrolled"] for w in log)
    if total > target:                                            # trim to the target, from the end
        extra = total - target
        for w in reversed(log):
            cut = min(extra, w["enrolled"])
            w["enrolled"] -= cut
            extra -= cut
            if not extra:
                break
    return {"id": tid, "name": name, "title": title, "sponsor": sponsor, "phase": phase, "condition": condition,
            "status": status, "start": start.isoformat(), "enroll_end": end.isoformat(), "target": target,
            "visits_per_month": visits, "coord_hours_per_visit": coord_h, "pi_hours_per_visit": pi_h,
            "treatment_months": treat_months, "coordinator": coord, "investigator": pi, "log": log}


def crit(text, kind, rate=None):
    c = {"text": text, "kind": kind}
    if rate is not None:
        c["rate"] = rate
    return c


def harbourview():
    rng = random.Random(11)
    staff = [
        {"id": "s1", "name": "Priya Raman", "role": "Investigator", "hours": 40, "research_share": 0.3},
        {"id": "s2", "name": "Tomasz Weller", "role": "Investigator", "hours": 40, "research_share": 0.25},
        {"id": "s3", "name": "Grace Okafor", "role": "Coordinator", "hours": 37.5, "research_share": 0.7},
        {"id": "s4", "name": "Luis Navarro", "role": "Coordinator", "hours": 37.5, "research_share": 0.75},
        {"id": "s5", "name": "Hannah Lind", "role": "Coordinator", "hours": 30, "research_share": 0.6},
        {"id": "s6", "name": "Mei Tanaka", "role": "Research nurse", "hours": 37.5, "research_share": 0.8},
        {"id": "s7", "name": "Owen Brady", "role": "Regulatory", "hours": 37.5, "research_share": 1.0},
    ]
    trials = [
        trial(rng, "t1", "BRIGHT-7", "Adjuvant CDK4/6 inhibitor in HR+ early breast cancer", "Halden Oncology", "3", "Breast cancer",
              "2025-09-01", 18, 14, 1.0, 6.0, 1.0, "s3", "s1", pace=1.15, treat_months=24),
        trial(rng, "t2", "LUMEN-2", "Second-line ADC in metastatic NSCLC", "Corvane Bio", "2", "Lung cancer",
              "2026-02-01", 12, 8, 2.0, 7.0, 1.5, "s4", "s2", sf=0.45, pace=0.7, treat_months=10),
        trial(rng, "t3", "ARC-CRC", "Maintenance therapy after first-line colorectal chemotherapy", "Pelham Therapeutics", "3", "Colorectal cancer",
              "2025-05-01", 20, 10, 1.0, 5.0, 0.75, "s5", "s1", pace=1.15, treat_months=18),
        trial(rng, "t4", "PRISM-H", "Bispecific in relapsed myeloma", "Corvane Bio", "1b", "Multiple myeloma",
              "2026-06-15", 10, 6, 4.0, 6.0, 2.0, "s4", "s2", sf=0.5, treat_months=8),
        trial(rng, "t5", "OAK-OBS", "Registry of long-term survivors", "Harbourview (own)", "Obs.", "Breast cancer",
              "2024-03-01", 24, 40, 0.25, 2.0, 0.1, "s5", "s1", status="Follow-up", sf=0.05, treat_months=36),
        trial(rng, "t6", "TIDE-P", "Neoadjuvant immunotherapy in resectable pancreatic cancer", "Meridian Pharma", "2", "Pancreatic cancer",
              "2027-01-15", 12, 5, 3.0, 6.0, 1.5, "s3", "s2", status="Start-up", treat_months=6),
    ]
    requests = [{
        "id": "r1", "name": "NORTHSTAR-L", "title": "First-line PD-1 plus novel TIGIT antibody vs PD-1 alone in PD-L1-high metastatic NSCLC",
        "sponsor": "Ostrava Biologics", "cro": "Kestrel Clinical", "phase": "3", "condition": "Lung cancer",
        "ask": 12, "months": 14, "start": "2027-03-01", "due": "2026-12-19",
        "visits_per_month": 2.0, "coord_hours_per_visit": 7.0, "pi_hours_per_visit": 1.5, "startup_hours": 120,
        "criteria": [
            crit("Age 18 or older", "age", 0.99),
            crit("Histologically confirmed stage IV non-small cell lung cancer, no prior systemic therapy for metastatic disease", "diagnosis", 0.22),
            crit("PD-L1 tumour proportion score 50% or more (central lab)", "biomarker", 0.3),
            crit("No EGFR, ALK or ROS1 alterations", "biomarker", 0.8),
            crit("ECOG performance status 0 or 1", "function", 0.7),
            crit("Adequate organ function: ANC, platelets, creatinine clearance, liver tests within limits", "labs", 0.85),
            crit("No active autoimmune disease needing systemic treatment in the past 2 years", "comorbidity", 0.9),
            crit("No untreated or symptomatic brain metastases", "comorbidity", 0.8),
            crit("No chronic systemic corticosteroids above 10 mg prednisone a day", "medication", 0.9),
        ]}]
    return {"id": "harbourview", "name": "Harbourview Cancer Research Unit", "short": "Harbourview",
            "kind": "Academic oncology unit", "place": "Harbourview, a coastal city of 600,000",
            "story": "A busy oncology research unit inside a teaching hospital. Three coordinators, who also cover clinic work, carry six trials; the investigators are clinicians first. A CRO wants an answer on a strict lung-cancer immunotherapy trial by the 19th.",
            "today": TODAY.isoformat(), "staff": staff, "trials": trials, "requests": requests,
            "population": {"Breast cancer": 1400, "Lung cancer": 900, "Colorectal cancer": 650, "Multiple myeloma": 180, "Pancreatic cancer": 210, "Prostate cancer": 1000}}


def millbrook():
    rng = random.Random(22)
    staff = [
        {"id": "s1", "name": "Dr. Alan Whitcombe", "role": "Investigator", "hours": 40, "research_share": 0.15},
        {"id": "s2", "name": "Rosa Delgado", "role": "Coordinator", "hours": 37.5, "research_share": 1.0},
        {"id": "s3", "name": "Kevin Marsh", "role": "Coordinator", "hours": 20, "research_share": 1.0},
        {"id": "s4", "name": "Ingrid Solberg", "role": "Research nurse", "hours": 37.5, "research_share": 0.3},
    ]
    trials = [
        trial(rng, "t1", "GLYDE-3", "Once-weekly basal insulin in type 2 diabetes", "Nordlake Pharma", "3", "Type 2 diabetes",
              "2026-03-01", 10, 12, 1.0, 3.5, 0.5, "s2", "s1", sf=0.3, treat_months=12),
        trial(rng, "t2", "CALM-BP", "Triple single-pill combination in uncontrolled hypertension", "Asterion Health", "3", "Hypertension",
              "2026-07-01", 8, 10, 1.5, 3.0, 0.4, "s3", "s1", sf=0.4, pace=0.85, treat_months=6),
    ]
    requests = [{
        "id": "r1", "name": "SLENDER-4", "title": "Weekly dual incretin agonist for weight management in adults with obesity and prediabetes",
        "sponsor": "Nordlake Pharma", "cro": "", "phase": "3", "condition": "Obesity",
        "ask": 25, "months": 9, "start": "2027-02-01", "due": "2027-01-08",
        "visits_per_month": 1.5, "coord_hours_per_visit": 3.0, "pi_hours_per_visit": 0.5, "startup_hours": 60,
        "criteria": [
            crit("Age 18 to 75", "age", 0.9),
            crit("BMI 30 or more, or 27 or more with a weight-related condition", "diagnosis", 0.85),
            crit("HbA1c 5.7% to 6.4% (prediabetes)", "labs", 0.35),
            crit("No diabetes diagnosis and no glucose-lowering medicine", "medication", 0.8),
            crit("No GLP-1 receptor agonist in the past 3 months", "medication", 0.8),
            crit("No history of pancreatitis or medullary thyroid cancer", "comorbidity", 0.97),
            crit("Stable body weight (within 5 kg) for 3 months", "history", 0.75),
        ]}]
    return {"id": "millbrook", "name": "Millbrook Family Medicine Research", "short": "Millbrook",
            "kind": "Community practice", "place": "Millbrook, a market town of 40,000",
            "story": "A family practice that runs a few industry trials on the side. Its patients suit metabolic trials well; its staff is one full-time coordinator, one part-time and a GP who gives research a morning a week. Its regular sponsor is asking for 25 patients in a big obesity trial.",
            "today": TODAY.isoformat(), "staff": staff, "trials": trials, "requests": requests,
            "population": {"Type 2 diabetes": 1450, "Hypertension": 3900, "Obesity": 5200, "COPD": 610, "Asthma": 1300}}


def northgate():
    rng = random.Random(33)
    staff = [
        {"id": "s1", "name": "Dr. Fiona Achterberg", "role": "Investigator", "hours": 40, "research_share": 0.3},
        {"id": "s2", "name": "Dr. Samuel Osei", "role": "Investigator", "hours": 40, "research_share": 0.2},
        {"id": "s3", "name": "Beth Carrow", "role": "Coordinator", "hours": 37.5, "research_share": 1.0},
        {"id": "s4", "name": "Jonah Petrakis", "role": "Coordinator", "hours": 37.5, "research_share": 1.0},
        {"id": "s5", "name": "Amira Haddad", "role": "Research nurse", "hours": 37.5, "research_share": 0.6},
        {"id": "s6", "name": "Claire Dubois", "role": "Regulatory", "hours": 20, "research_share": 1.0},
    ]
    trials = [
        trial(rng, "t1", "EXHALE-C", "Triple inhaler versus dual in COPD with frequent exacerbations", "Brightwater Respiratory", "3", "COPD",
              "2026-01-15", 12, 20, 1.0, 4.5, 0.5, "s3", "s1", sf=0.45, slump=(dt.date(2026, 7, 1), 0.3), treat_months=12),
        trial(rng, "t2", "DREAMWELL", "Hypoglossal nerve device follow-up in sleep apnea", "Somnex Medical", "Device", "Sleep apnea",
              "2025-04-01", 14, 15, 0.5, 2.5, 0.5, "s4", "s2", status="Follow-up", sf=0.3, treat_months=24),
        trial(rng, "t3", "ZEPHYR-A", "Inhaled anti-TSLP in moderate asthma", "Brightwater Respiratory", "2", "Asthma",
              "2026-05-01", 9, 12, 1.5, 4.0, 0.5, "s4", "s1", sf=0.4, pace=1.15, treat_months=6),
        trial(rng, "t4", "IPF-STEP", "Antifibrotic add-on in idiopathic pulmonary fibrosis", "Halcyon Therapeutics", "2", "Pulmonary fibrosis",
              "2026-09-01", 12, 6, 1.0, 5.0, 1.0, "s3", "s2", sf=0.5, pace=0.9, treat_months=12),
    ]
    requests = [{
        "id": "r1", "name": "SUMMIT-SA", "title": "Every-8-week biologic versus placebo in severe eosinophilic asthma",
        "sponsor": "Arlo Biotherapeutics", "cro": "Kestrel Clinical", "phase": "3", "condition": "Asthma",
        "ask": 10, "months": 12, "start": "2027-02-15", "due": "2026-12-23",
        "visits_per_month": 1.0, "coord_hours_per_visit": 4.5, "pi_hours_per_visit": 0.75, "startup_hours": 80,
        "criteria": [
            crit("Age 18 to 70", "age", 0.85),
            crit("Severe asthma on high-dose inhaled corticosteroid plus a second controller for 12 months", "diagnosis", 0.12),
            crit("Two or more exacerbations needing systemic steroids in the past year", "history", 0.45),
            crit("Blood eosinophils 300 cells per microlitre or more at screening", "biomarker", 0.4),
            crit("No biologic for asthma in the past 4 months", "medication", 0.75),
            crit("Never smoker or ex-smoker with under 10 pack-years", "history", 0.8),
            crit("No other significant lung disease", "comorbidity", 0.9),
        ]}]
    return {"id": "northgate", "name": "Northgate Lung & Sleep Center", "short": "Northgate",
            "kind": "Specialty clinic", "place": "Northgate, a suburb of a large city",
            "story": "A respiratory and sleep clinic with a steady research arm. Its COPD trial has stalled since the summer and the sponsor has noticed. A new severe-asthma trial from the same CRO wants an answer before Christmas.",
            "today": TODAY.isoformat(), "staff": staff, "trials": trials, "requests": requests,
            "population": {"Asthma": 2600, "COPD": 1650, "Sleep apnea": 2400, "Pulmonary fibrosis": 140, "Bronchiectasis": 210}}


WK = ["Mon", "Tue", "Wed", "Thu", "Fri"]
# Who works which days, holds which certifications; what each site has; what each request needs. Each site has a gap worth finding.
EXTRA = {
    "harbourview": {
        "staff": {"s1": (["Mon", "Wed", "Thu"], ["GCP", "Consent"]), "s2": (["Tue", "Fri"], ["GCP", "Consent"]),
                  "s3": (WK, ["GCP", "Consent", "Phlebotomy", "IATA shipping"]), "s4": (WK, ["GCP", "Consent", "Phlebotomy"]),
                  "s5": (["Mon", "Tue", "Wed", "Thu"], ["GCP", "Consent"]), "s6": (WK, ["GCP", "Phlebotomy", "Chemo infusion", "ECG"]),
                  "s7": (WK, ["GCP"])},
        "facilities": {"Exam rooms": 4, "Infusion chairs": 6, "-80 \u00b0C freezer": 1, "Centrifuge": 1, "Investigational pharmacy": 1, "CT/MRI access": 1, "Overnight beds": 0, "Spirometry lab": 0, "Sleep lab": 0},
        "needs": {"r1": {"certs": ["GCP", "Consent", "Chemo infusion", "IATA shipping"], "facilities": ["Infusion chairs", "-80 \u00b0C freezer", "CT/MRI access", "Investigational pharmacy"]}},
    },
    "millbrook": {
        "staff": {"s1": (["Wed"], ["GCP", "Consent"]), "s2": (WK, ["GCP", "Consent", "Phlebotomy"]),
                  "s3": (["Mon", "Tue", "Thu"], ["GCP", "Consent"]), "s4": (["Mon", "Wed", "Fri"], ["Phlebotomy", "ECG"])},
        "facilities": {"Exam rooms": 2, "Infusion chairs": 0, "-80 \u00b0C freezer": 0, "Centrifuge": 1, "Investigational pharmacy": 0, "CT/MRI access": 0, "Overnight beds": 0, "Spirometry lab": 0, "Sleep lab": 0},
        "needs": {"r1": {"certs": ["GCP", "Consent", "Phlebotomy", "IATA shipping"], "facilities": ["Centrifuge", "-80 \u00b0C freezer"]}},
    },
    "northgate": {
        "staff": {"s1": (["Mon", "Tue", "Thu"], ["GCP", "Consent"]), "s2": (["Wed", "Fri"], ["GCP", "Consent"]),
                  "s3": (WK, ["GCP", "Consent", "Phlebotomy", "Spirometry"]), "s4": (WK, ["GCP", "Consent", "Spirometry", "IATA shipping"]),
                  "s5": (["Mon", "Tue", "Wed"], ["GCP", "Phlebotomy", "ECG", "Spirometry"]), "s6": (["Tue", "Thu"], ["GCP"])},
        "facilities": {"Exam rooms": 3, "Infusion chairs": 2, "-80 \u00b0C freezer": 1, "Centrifuge": 1, "Investigational pharmacy": 0, "CT/MRI access": 1, "Overnight beds": 0, "Spirometry lab": 1, "Sleep lab": 1},
        "needs": {"r1": {"certs": ["GCP", "Consent", "Spirometry", "Phlebotomy"], "facilities": ["Spirometry lab", "-80 \u00b0C freezer", "Investigational pharmacy"]}},
    },
}


def enrich(s):
    x = EXTRA[s["id"]]
    for p in s["staff"]:
        p["days"], p["certs"] = x["staff"][p["id"]]
    s["facilities"] = x["facilities"]
    for r in s["requests"]:
        r["needs"] = x["needs"].get(r["id"], {"certs": [], "facilities": []})
    s["setup_done"] = True
    funnel(s)
    return s


AGREE = {"harbourview": 0.34, "millbrook": 0.55, "northgate": 0.42}   # each site's own (invented) consent rate, for "learn from your numbers"
REASONS = {"harbourview": [("Labs", 4), ("Biomarker", 3), ("Other illness", 2), ("Function", 2), ("Other", 1)],
           "millbrook": [("Labs", 5), ("Medicine", 2), ("Other illness", 2), ("Other", 1)],
           "northgate": [("Function", 3), ("Labs", 2), ("Medicine", 2), ("Other illness", 2), ("Other", 1)]}


def funnel(s):
    """Approached, agreed, withdrew and reasons for each logged week (a separate generator, so the enrolled numbers stay as they were)."""
    rng = random.Random("funnel-" + s["id"])
    ag, reasons = AGREE[s["id"]], REASONS[s["id"]]
    keys = [k for k, w in reasons for _ in range(w)]
    for t in s["trials"]:
        for w in t["log"]:
            w["agreed"] = w["screened"]
            w["approached"] = max(w["agreed"], round(w["agreed"] / ag + rng.gauss(0, 0.7)))
            w["withdrew"] = sum(rng.random() < 0.04 for _ in range(w["enrolled"]))
            r = {}
            for _ in range(w["failed"]):
                k = rng.choice(keys)
                r[k] = r.get(k, 0) + 1
            if r:
                w["reasons"] = r


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for make in (harbourview, millbrook, northgate):
        s = enrich(make())
        (OUT / f"{s['id']}.json").write_text(json.dumps(s, indent=1), encoding="utf-8")
        print(s["id"], len(s["trials"]), "trials,", sum(sum(w["enrolled"] for w in t["log"]) for t in s["trials"]), "enrolled")
