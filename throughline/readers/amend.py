"""Amend: two versions of an eligibility section compared criterion by criterion.

  to_text(raw)                      HTML (registry history) or Markdown or plain text -> lines
  units(text)                       criteria with their section, as the criteria reader splits them
  align(old, new, tau)              same / moved / matched (similar) / removed / added, by the rules fixed before any pair was compared:
                                      1. identical once normalised, within a section -> same
                                      2. identical once normalised, across sections   -> moved (checked before step 3, so a move is never
                                         claimed by a similar criterion)
                                      3. most similar remaining pair within a section, greedily from the highest, if the word-sequence
                                         ratio is at least tau -> matched
                                      4. the rest -> removed (old) or added (new)
  classify(old_item, new_item)      reworded (the reading is identical) or changed, with each difference; a numeric limit on the same
                                    field and operator is tightened or loosened by direction
  compare(old_text, new_text, tau)  all of the above, with the readings
  effects(old_rows, new_rows, cmp, pools)  eligible share per pool for both versions and for each change applied alone to the old version
                                    (one-at-a-time effects do not add up when criteria overlap)
  summary(cmp)                      a plain summary of changes for an amendment document

Readers only: nothing is saved. TAU and TAU2 are fixed thresholds chosen on an earlier tuning set; this comparison has no
current held-out accuracy figure, so every pairing is shown for review.
  R1 a limit is a bound (lower / upper) with a value and a strictness, so "> 40" and ">= 40" are one bound; R2 numbers or signs that
  differ make a pair "changed"; R3 generic "name, sign, number, unit" limits when the reader reads none on the pair; R4 durations in days;
  R5 a bound dropped or added has a direction; R6 "Reworded. Check for validity." when only content words the reader cannot see differ,
  with those words shown; R7 criteria still unpaired that share a measure are paired at a word ratio of at least TAU2.
"""
import difflib
import html
import re

from . import criteria as C
from . import reworded as RW

TAU = 0.5
TAU2 = 0.2                  # R7's threshold; None leaves R7 off
_TAGS = re.compile(r"<[^>]+>")
_NORM = re.compile(r"[^a-z0-9]+")


def to_text(raw):
    """Registry versions are HTML (<p>, <ul><li>) or Markdown (escaped '\\>'); list items and paragraphs become lines."""
    t = str(raw or "")
    if "~" in t and "\n" not in t:                                         # AACT text: "~" is a line break
        t = t.replace("~", "\n")
    if "<" in t and re.search(r"</?(?:p|li|ul|ol|br|div)\b", t, re.I):
        t = re.sub(r"(?i)<\s*br\s*/?>|</\s*(?:p|li|div|h\d)\s*>", "\n", t)
        t = re.sub(r"(?i)<\s*li[^>]*>", "\n- ", t)
        t = _TAGS.sub("", t)
        t = html.unescape(t)
    t = re.sub(r"\\([<>*_\[\]()#+\-.!~`|])", r"\1", t)                     # Markdown escapes: "\>= 18" -> ">= 18"
    t = re.sub(r"(?m)^\s*\*\s+", "- ", t)
    return "\n".join(x.rstrip() for x in t.splitlines() if x.strip())


_TOKEN = re.compile(r"\d+(?:\.\d+)?|[a-z0-9]+|[<>]=?|=")


def norm(s):
    """Case, spacing and punctuation set aside, but comparison signs and decimal points kept: "bilirubin 1.5xULN" and
    "bilirubin > 1.5xULN" are different criteria."""
    t = (s or "").lower().replace("≥", ">=").replace("≤", "<=").replace("=<", "<=").replace("=>", ">=")
    return " ".join(_TOKEN.findall(t))


def units(text):
    """[{"i", "section", "text", "norm"}] for one version. Sub-headings are context, not criteria."""
    out = []
    for sec, depth, body in C.split(to_text(text), registry=False):
        if depth == -1:
            continue
        out.append({"i": len(out), "section": sec, "text": body, "norm": norm(body)})
    return out


def _ratio(a, b):
    return difflib.SequenceMatcher(None, a.split(), b.split(), autojunk=False).ratio()


def align(old, new, tau=None, tau2=None):
    """[{"kind": same|moved|matched|removed|added, "old": i or None, "new": j or None, "ratio"}], in the order of the new version then
    the removed ones. With tau2 (R7), criteria still unpaired after step 3 that share a measure ("fields", set by compare) and have a
    word ratio of at least tau2 are paired as well, greedily from the highest ratio ("by": "measure")."""
    tau = TAU if tau is None else tau
    used_o, used_n, out = set(), set(), []
    # 1. identical within a section
    by = {}
    for u in new:
        by.setdefault((u["section"], u["norm"]), []).append(u["i"])
    for o in old:
        js = [j for j in by.get((o["section"], o["norm"]), []) if j not in used_n]
        if js:
            used_o.add(o["i"]); used_n.add(js[0])
            out.append({"kind": "same", "old": o["i"], "new": js[0], "ratio": 1.0})
    # 2. identical across sections: a move
    by2 = {}
    for u in new:
        if u["i"] not in used_n:
            by2.setdefault(u["norm"], []).append(u["i"])
    for o in old:
        if o["i"] in used_o:
            continue
        js = [j for j in by2.get(o["norm"], []) if j not in used_n and new[j]["section"] != o["section"]]
        if js:
            used_o.add(o["i"]); used_n.add(js[0])
            out.append({"kind": "moved", "old": o["i"], "new": js[0], "ratio": 1.0})
    # 3. most similar remaining pairs within a section, greedily
    cand = []
    for o in old:
        if o["i"] in used_o:
            continue
        for u in new:
            if u["i"] in used_n or u["section"] != o["section"]:
                continue
            r = _ratio(o["norm"], u["norm"])
            if r >= tau:
                cand.append((r, o["i"], u["i"]))
    for r, i, j in sorted(cand, key=lambda x: (-x[0], x[1], x[2])):
        if i in used_o or j in used_n:
            continue
        used_o.add(i); used_n.add(j)
        out.append({"kind": "matched", "old": i, "new": j, "ratio": round(r, 3)})
    # 3b. R7: pairing by a shared measure
    if tau2 is not None:
        cand = []
        for o in old:
            if o["i"] in used_o or not o.get("fields"):
                continue
            for u in new:
                if u["i"] in used_n or u["section"] != o["section"] or not (o["fields"] & (u.get("fields") or set())):
                    continue
                r = _ratio(o["norm"], u["norm"])
                if r >= tau2:
                    cand.append((r, o["i"], u["i"]))
        for r, i, j in sorted(cand, key=lambda x: (-x[0], x[1], x[2])):
            if i in used_o or j in used_n:
                continue
            used_o.add(i); used_n.add(j)
            out.append({"kind": "matched", "old": i, "new": j, "ratio": round(r, 3), "by": "measure"})
    # 4. the rest
    out += [{"kind": "added", "old": None, "new": u["i"], "ratio": None} for u in new if u["i"] not in used_n]
    out += [{"kind": "removed", "old": o["i"], "new": None, "ratio": None} for o in old if o["i"] not in used_o]
    return sorted(out, key=lambda x: (x["new"] is None, x["new"] if x["new"] is not None else x["old"]))


def reading(text, section):
    """What a criterion requires or excludes, as the shared reader labels it."""
    return C.label(text, section)


def _direction_word(d):
    return "excludes" if d == "excludes" else "requires"


# ---- Limit rules R1-R7 (inside Amend only; the criteria reader is untouched) ------------------------------------------------------------

_WORDNUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
            "twelve": 12, "twenty": 20, "thirty": 30}
_TIME = {"hour": 1 / 24, "hours": 1 / 24, "hr": 1 / 24, "hrs": 1 / 24, "h": 1 / 24, "day": 1, "days": 1, "d": 1, "week": 7, "weeks": 7,
         "wk": 7, "wks": 7, "month": 30, "months": 30, "mo": 30, "mos": 30, "year": 365, "years": 365, "yr": 365, "yrs": 365}
_NUM = r"\d+(?:\.\d+)?"
_UNIT = r"(?:hours?|hrs?|h|days?|d|weeks?|wks?|months?|mos?|years?|yrs?)"
_WN = "|".join(_WORDNUM)
_PHRASES = [                                                                  # R3: spelled-out signs, longest first, only before a number
    (r"(?:greater|more|higher) than or equal to|equal to or (?:greater|more|higher) than|no less than|not less than|at least|a minimum of|minimum of", ">="),
    (r"less than or equal to|equal to or less than|no more than|not more than|not exceeding|at most|up to|a maximum of|maximum of", "<="),
    (r"greater than|more than|higher than|in excess of|exceeding|above|over", ">"),
    (r"less than|lower than|fewer than|below|under", "<"),
]
_STOP = set("a an the of is are was were be been being must should will shall can may have has had having with without and or to in at on "
            "for by as that this these those who which than their its his her them they he she it shows show showing defined documented "
            "patient patients participant participants subject subjects individual individuals value values level levels".split())
_SAME_WORDS = {"subject", "subjects", "participant", "participants", "patient", "patients"}


def _signs(text):
    """Lower case, with every comparison written as one of < <= > >= and decimal commas made points (R1, R3)."""
    t = " " + (text or "").lower() + " "
    t = re.sub(r"(\d{1,3}),(\d{3})(?!\d)", r"\1\2", t)                      # 100,000 -> 100000
    t = re.sub(r"(\d),(\d{1,2})(?!\d)", r"\1.\2", t)                        # 8,07 -> 8.07
    t = t.replace("≥", " >= ").replace("≤", " <= ").replace("&gt;", ">").replace("&lt;", "<")
    t = re.sub(r">\s*/\s*=|=\s*>|>\s*=|>\s*or\s*=", " >= ", t)
    t = re.sub(r"<\s*/\s*=|=\s*<|<\s*=|<\s*or\s*=", " <= ", t)
    t = re.sub(r"\[\s*([<>]=?)\s*\]", r" \1 ", t)                          # "less than [<] 6" keeps one sign
    for pat, sign in _PHRASES:                                              # "greater than or equal to (>=) 18" says it twice
        t = re.sub(rf"\b(?:{pat})\s*\(\s*([<>]=?)\s*\)", r" \1 ", t)
        t = re.sub(rf"\b(?:{pat})\b\s*(?=[-+]?\d|(?:{_WN})\b)", f" {sign} ", t)
    t = re.sub(r"([<>]=?)\s+([<>]=?)\s*(?=\d)", r"\2 ", t)                  # a phrase and a sign together: keep the sign
    t = re.sub(rf"\b({_WN})\b(?=\s*(?:\(\d+\)\s*)?{_UNIT}\b)", lambda m: str(_WORDNUM[m.group(1)]), t)
    t = re.sub(rf"({_NUM})(\s*(?:[a-z%/²³^0-9.µμ]+\s+){{0,3}}?)or\s+(?:more|greater|higher|above|older|longer|better)\b", r">= \1\2", t)
    t = re.sub(rf"({_NUM})(\s*(?:[a-z%/²³^0-9.µμ]+\s+){{0,3}}?)or\s+(?:less|fewer|lower|below|younger|shorter)\b", r"<= \1\2", t)
    t = re.sub(rf"\bbetween\s+({_NUM})\s*([a-z%/]*)\s+(?:and|to|-)\s+({_NUM})", r">= \1 \2 and <= \3", t)
    t = re.sub(rf"(?<![\d.<>=/-])({_NUM})\s*(?:-|–|to)\s*({_NUM})(?![\d.])",
               lambda m: f">= {m.group(1)} and <= {m.group(2)}" if float(m.group(1)) < float(m.group(2)) else m.group(0), t)
    return t


def _unit(rest):
    m = re.match(r"\s*(?:x|×)\s*(?:the\s+)?(uln|upper limit of normal|lln|normal)", rest)
    if m:
        return "xuln" if m.group(1) != "lln" else "xlln"
    m = re.match(r"\s*([a-z%µμ][a-z%/²³^0-9.µμ]*)", rest)
    u = m.group(1).rstrip(".") if m else ""
    return u if u not in ("and", "or", "of", "in", "at", "on", "for", "with", "if", "the", "a") else ""


def _field(before, last):
    seg = re.split(r"[;:()\[\],]|\band\b|\bor\b|\bif\b|\bwith\b|\bthen\b", before)[-1]
    words = [w for w in re.findall(r"[a-z][a-z0-9]*(?:/[a-z0-9]+)?|\d+[a-z]+[a-z0-9]*", seg) if w not in _STOP]
    return " ".join(words[-3:]) if words else last


def text_bounds(text):
    """R3 and R4: every "name, sign, number, unit" bound in one criterion, durations in days. Each bound:
    {"field", "side": lower|upper|window, "value", "strict", "unit", "rule"}."""
    t = _signs(text)
    out, last = [], None
    for m in re.finditer(rf"(>=|<=|<|>)\s*([-+]?{_NUM})", t):
        sign, v = m.group(1), float(m.group(2))
        unit = _unit(t[m.end():])
        f = _field(t[:m.start()], last)
        if not f:
            continue
        last = f
        rule = "R3"
        if unit in _TIME:
            v, unit, rule = round(v * _TIME[unit], 3), "days", "R4"
        out.append({"field": f, "side": "lower" if sign[0] == ">" else "upper", "value": v, "strict": len(sign) == 1, "unit": unit, "rule": rule})
    k = 0
    for m in re.finditer(rf"(?:\b(?:within|in|during|over)\s+(?:the\s+)?(?:last|past|previous|prior|preceding|recent)?\s*|"
                         rf"\b(?:last|past|previous|prior|preceding)\s+)(?:<=?\s*)?({_NUM})\s*({_UNIT})\b|"
                         rf"(?<![<>=])(?<![<>=]\s)\b({_NUM})\s*({_UNIT})\s+(?:prior|before|preceding)\b", t):
        n, u = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        out.append({"field": f"window {k}", "side": "window", "value": round(float(n) * _TIME[u], 3), "strict": False, "unit": "days", "rule": "R4"})
        k += 1
    return out


def reader_bounds(reading):
    """R1: the shared reader's limits as bounds, so "> 40" and ">= 40" are the same bound on the same field."""
    out = []
    for c in reading.get("constraints") or []:
        op, v = c.get("op"), c.get("value")
        if v is None:
            continue
        base = {"field": c["field"], "unit": (c.get("unit") or "").lower(), "rule": "R1", "applies": c.get("applies")}
        if op in (">=", ">"):
            out.append({**base, "side": "lower", "value": float(v), "strict": op == ">"})
        elif op in ("<=", "<"):
            out.append({**base, "side": "upper", "value": float(v), "strict": op == "<"})
        elif op == "between" and c.get("value2") is not None:
            out += [{**base, "side": "lower", "value": float(v), "strict": False}, {**base, "side": "upper", "value": float(c["value2"]), "strict": False}]
    return out


def _pair_bounds(bo, bn):
    """Pairs old and new bounds: same field and side first, then (a measure renamed) the rest of the same side and unit in order."""
    pairs, uo, un = [], set(), set()
    for i, a in enumerate(bo):
        for j, b in enumerate(bn):
            if j not in un and a["field"] == b["field"] and a["side"] == b["side"]:
                pairs.append((a, b)); uo.add(i); un.add(j)
                break
    for i, a in enumerate(bo):
        if i in uo:
            continue
        for j, b in enumerate(bn):
            if j not in un and a["side"] == b["side"] and (a["unit"] == b["unit"] or not a["unit"] or not b["unit"]):
                pairs.append((a, b)); uo.add(i); un.add(j)
                break
    return pairs, [a for i, a in enumerate(bo) if i not in uo], [b for j, b in enumerate(bn) if j not in un]


def _effect(a, b, excludes):
    """R1 (and R4 for windows): the direction of one bound moved; None when nothing moved or the units differ."""
    if a["unit"] and b["unit"] and a["unit"] != b["unit"]:
        return None
    va, vb = a["value"], b["value"]
    if a["side"] == "lower":
        tight = vb > va or (vb == va and b["strict"] and not a["strict"])
        loose = vb < va or (vb == va and a["strict"] and not b["strict"])
    elif a["side"] == "upper":
        tight = vb < va or (vb == va and b["strict"] and not a["strict"])
        loose = vb > va or (vb == va and a["strict"] and not b["strict"])
    else:                                                                     # a "within the last N" window: a longer one reaches more people
        tight, loose = vb < va, vb > va
    if not (tight or loose):
        return None
    if excludes:
        tight = not tight
    return "tightened" if tight else "loosened"


def _sign(bd):
    return {"lower": ">" if bd["strict"] else "≥", "upper": "<" if bd["strict"] else "≤", "window": "within"}[bd["side"]]


def _show(bd):
    v = bd["value"]
    v = int(v) if float(v).is_integer() else v
    u = f" {bd['unit']}" if bd["unit"] else ""
    return f"{_sign(bd)} {v}{u}"


def _name(bd):
    return "time window" if bd["side"] == "window" else bd["field"].replace("_", " ")


def _val(bd):
    return _show(bd).replace("within ", "") if bd["side"] == "window" else _show(bd)


def bound_limits(o, n):
    """R1, R3, R4 and R5 for one matched pair: [{"field", "from", "to", "effect", "rule", "phrase"}]. The shared reader's limits are used
    when it reads any on the pair; otherwise the generic ones (R3). Durations (R4) are always read."""
    ro, rn = o["reading"], n["reading"]
    rbo, rbn = reader_bounds(ro), reader_bounds(rn)
    tbo, tbn = text_bounds(o["text"]), text_bounds(n["text"])
    if rbo or rbn:
        bo = rbo + [b for b in tbo if b["side"] == "window"]
        bn = rbn + [b for b in tbn if b["side"] == "window"]
    else:
        bo, bn = tbo, tbn
    excl = rn["direction"] == "excludes"
    verb = "excludes" if excl else "requires"
    pairs, dropped, added = _pair_bounds(bo, bn)
    out = []
    for a, b in pairs:
        e = _effect(a, b, (b.get("applies") or rn["direction"]) == "excludes")
        if e:
            out.append({"field": b["field"], "from": _show(a), "to": _show(b), "effect": e, "rule": b["rule"] if a["value"] != b["value"] else "R1",
                        "phrase": ("" if b["side"] == "window" else verb + " ") + f"{_name(b)} {_val(b)} (was {_val(a)}): {e}"})
    for a in dropped:                                                         # R5: a bound gone; requirement loosens, exclusion tightens
        e = "tightened" if excl else "loosened"
        out.append({"field": a["field"], "from": _show(a), "to": None, "effect": e, "rule": "R5",
                    "phrase": f"limit removed ({_name(a)} {_val(a)}): {e}"})
    # a limit added with a topic the old criterion did not have is a new clause; in an exclusion it excludes more
    new_topic = bool(set(rn["categories"]) - set(ro["categories"]))
    for b in added:
        e = "loosened" if excl and not new_topic else "tightened"
        out.append({"field": b["field"], "from": None, "to": _show(b), "effect": e, "rule": "R5",
                    "phrase": f"limit added ({_name(b)} {_val(b)}): {e}"})
    return out


def _strip_refs(text):
    t = re.sub(r"^\s*(?:\(?\d{1,2}[.)]\s*)+", "", text or "")                 # list numbers: "2.", "6. 6."
    t = re.sub(r"\[\s*\d+(?:\s*[,\-–]\s*\d+)*\s*\]", " ", t)            # reference brackets "[1]"
    return re.sub(r"(?<=[A-Za-z]\.)\d+(?:,\d+)*", " ", t)                     # superscript references "ADLs.100,101"


def numbers_signs(text):
    """R2: the numbers and comparison signs of one criterion, list numbers and references set aside."""
    toks = _TOKEN.findall(_signs(_strip_refs(text)))
    return sorted(x for x in toks if re.match(r"^\d|^[<>=]", x))


def _abbrevs(text):
    """Abbreviations spelled out in a text: "forced expiratory volume (FEV)" -> {"fev": {"forced", "expiratory", "volume"}}."""
    out = {}
    for m in re.finditer(r"((?:[A-Za-z][\w'-]*\s+){1,8})\(\s*([A-Za-z][A-Za-z0-9-]{1,9})\s*\)", text or ""):
        ab = re.sub(r"[^a-z]", "", m.group(2).lower())
        words = re.findall(r"[a-z0-9]+", m.group(1).lower())
        if ab and len(words) >= len(ab) and "".join(w[0] for w in words[-len(ab):]) == ab:
            out[m.group(2).lower()] = set(words[-len(ab):])
    return out


def content_diff(old_text, new_text):
    """R6: words removed and added between two versions of a criterion, case, spacing, punctuation, subject/participant/patient and
    spelled-out abbreviations set aside. ([], []) when only those differ."""
    a, b = re.findall(r"[a-z0-9]+", (old_text or "").lower()), re.findall(r"[a-z0-9]+", (new_text or "").lower())
    skip = set(_SAME_WORDS)
    for k, ws in {**_abbrevs(old_text), **_abbrevs(new_text)}.items():
        skip.add(re.sub(r"[^a-z0-9]", "", k))
        skip |= ws
    rem, add = [], []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        rem += [w for w in a[i1:i2] if w not in skip]
        add += [w for w in b[j1:j2] if w not in skip]
    return rem, add


def _word_change(rem, add):
    def q(ws):
        return "“" + " ".join(ws[:8]) + ("…" if len(ws) > 8 else "") + "”"
    if rem and add:
        return f"{q(rem)} → {q(add)}"
    return ("removed " + q(rem)) if rem else ("added " + q(add))


def classify(o, n, tags=None):
    """o, n: {"section", "text"} with their readings under "reading". Returns {"type": reworded|changed, "check": False, "words", "same_as",
    "differences": [...], "limits": [{"field", "from", "to", "effect": tightened|loosened, "rule", "phrase"}]}.
    The type is reworded.verdict, what still differs once equivalent wording is set aside. Limits are given only for a change."""
    ro, rn = o["reading"], n["reading"]
    v = RW.verdict(o["text"], n["text"], tags)
    turned = o.get("section") != n.get("section") and ro["direction"] != rn["direction"]
    if v["type"] == "reworded" and not turned:
        return {"type": "reworded", "check": False, "differences": [], "limits": [], "words": {"removed": [], "added": []}, "same_as": v["same_as"]}
    diffs = []
    if ro["direction"] != rn["direction"] and (turned or "no" in v["removed"] + v["added"]):
        diffs.append(f"now {_direction_word(rn['direction'])} where it {_direction_word(ro['direction'])}")
    limits = bound_limits(o, n)
    diffs += [x["phrase"] for x in limits]
    rem, add = content_diff(o["text"], n["text"])
    if not (rem or add):
        rem, add = v["removed"], v["added"]
    if v["type"] == "changed" and (rem or add) and not (limits and all(re.match(r"\d", w) for w in rem + add)):     # the limit line says it already
        diffs.append(_word_change(rem, add))
    return {"type": "changed", "check": False, "differences": diffs, "limits": limits, "words": {"removed": rem[:12], "added": add[:12]},
            "same_as": v["same_as"], "_left": (v["removed"], v["added"])}


def _split_off(al, old, new):
    """A changed pair whose missing words now stand in an added criterion (or whose new words came from a removed one) says so."""
    toks = lambda t: set(RW._tokens(RW._clean(t)))                            # noqa: E731
    adds = [(a["new"], toks(new[a["new"]]["text"])) for a in al if a["kind"] == "added"]
    rems = [(a["old"], toks(old[a["old"]]["text"])) for a in al if a["kind"] == "removed"]
    for a in al:
        left = a.pop("_left", None)
        if not left or a["kind"] != "matched":
            continue
        for words, others, say in ((left[0], adds, "the words taken out now stand in another line"), (left[1], rems, "the words added come from a line that was removed")):
            w = set(words)
            if len(w) >= 3 and any(len(w & t) >= 0.8 * len(w) for _, t in others):
                a["differences"].append(say)


def measures(u):
    """The measures a criterion names, for R7: the shared reader's fields and the generic (R3) ones."""
    return {c["field"] for c in u["reading"].get("constraints") or []} | {b["field"] for b in text_bounds(u["text"]) if b["side"] != "window"}


def compare(old_text, new_text, tau=None, tau2="default", tags=None):
    tau2 = TAU2 if tau2 == "default" else tau2
    old, new = units(old_text), units(new_text)
    for u in old + new:
        u["reading"] = reading(u["text"], u["section"])
        if tau2 is not None:
            u["fields"] = measures(u)
    al = align(old, new, tau, tau2)
    for a in al:
        if a["kind"] in ("matched", "moved"):
            a.update(classify(old[a["old"]], new[a["new"]], tags))
            if a["kind"] == "moved":
                a["differences"] = [f"moved from {old[a['old']]['section']} to {new[a['new']]['section']}"] + a["differences"]
    _split_off(al, old, new)
    counts = {}
    for a in al:
        k = a["kind"] if a["kind"] != "matched" else a.get("type", "matched")
        counts[k] = counts.get(k, 0) + 1
    return {"old": old, "new": new, "changes": al, "counts": counts, "tau": TAU if tau is None else tau, "tau2": tau2}


def summary(cmp):
    """A plain summary of changes, one line per change, for an amendment document."""
    old, new = cmp["old"], cmp["new"]
    lines = []
    sec = lambda s: "Inclusion" if s == "inclusion" else "Exclusion"     # noqa: E731
    for a in cmp["changes"]:
        k = a["kind"]
        if k == "same":
            continue
        if k == "added":
            lines.append(f"{sec(new[a['new']]['section'])} criterion added: \"{new[a['new']]['text']}\"")
        elif k == "removed":
            lines.append(f"{sec(old[a['old']]['section'])} criterion removed: \"{old[a['old']]['text']}\"")
        elif k == "moved":
            lines.append(f"Criterion moved from {old[a['old']]['section']} to {new[a['new']]['section']}: \"{new[a['new']]['text']}\"")
        else:
            what = "reworded, same meaning" if a.get("type") == "reworded" else "worded differently"
            extra = "; ".join(d for d in (a.get("differences") or []))
            lines.append(f"{sec(old[a['old']]['section'])} criterion {what}: \"{old[a['old']]['text']}\" -> \"{new[a['new']]['text']}\"" + (f" ({extra})" if extra else ""))
    return lines or ["No change to the criteria (only formatting differs)."]

