"""The eligibility section of a whole protocol document.

`find(text)` returns {"text", "start", "end", "how"} for the span from an inclusion heading through the end of the exclusion criteria, or
None when no such pair is found. Headings in a table of contents (dot leaders or a page number at the end) are skipped. The end is the next
heading of the same numbered level as the inclusion heading, else the next short line naming a section that usually follows (withdrawal,
lifestyle, study treatment, ...), else a length cap. Scored on the local Jules protocol corpus against the registry's criteria text
(shared/tools/d_section_20261209.py).
"""
import re

_PRE = r"(?i)^\W{0,3}(?:(\d+(?:\.\d+)*)\.?\s+|[a-z0-9]{1,3}[.)]\s+|\(?[ivx]{1,4}\)\s+)?(?:[a-z]+\s+){0,2}"
_INC = re.compile(_PRE + r"inclusion(?:\s+criteria)?(?!\s*(?:/|and|&|or)\s*exclusion)(?:\s*[:\-–]\s*.*|.{0,30})$")
_EXC = re.compile(_PRE + r"(?:exclusion|non-?inclusion)(?:\s+criteria)?(?:\s*[:\-–]\s*.*|.{0,30})$")
_ELIG = re.compile(_PRE + r"(?:eligibility(?:\s+criteria)?|inclusion\s*(?:/|and|&|or)\s*exclusion\s+criteria|selection (?:and withdrawal )?of (?:study )?(?:subjects|patients|participants)|"
                   r"(?:subject|patient|participant|study) (?:selection|eligibility))\W*$")
_TOC = re.compile(r"(\.{4,}|…{2,}|\s\d{1,3}\s*$)")
_NUM = re.compile(r"^\s*(\d+(?:\.\d+)+)\.?\s+[A-Z]")
_AFTER = re.compile(
    r"(?i)^\W{0,3}(?:\d+(?:\.\d+)*\.?\s+)?(?:lifestyle\b|meals and dietary|screen failures?\b|(?:subject|patient|participant)?\s*withdrawal\b|"
    r"discontinuation\b|criteria for (?:withdrawal|discontinuation)|removal of|study (?:treatments?|interventions?|drugs?|medications?)\b|"
    r"treatments?(?: administered| plan)?$|investigational (?:product|medicinal|drug)|randomi[sz]ation\b|study procedures|schedule of|"
    r"(?:prior and )?concomitant (?:medications?|therapy|therapies|treatments?)$|enrol+ment\b|registration\b|number of (?:subjects|patients|participants)|"
    r"study design|recruitment\b|(?:study )?stopping (?:rules|criteria)|variables$|data (?:sources|collection)\b|bibliography|references$|test articles?|"
    r"participation of\b|evaluation of\b|(?:subject|patient|participant) (?:discontinuation|replacement|identification|numbering)|informed consent process|method of treatment assignment|blinding\b|dose modification|treatment of (?:subjects|patients))")
MAX_LINE, MAX_SPAN, CAP_MIN, CAP_X = 90, 40000, 4000, 2
_CAPS = re.compile(r"^(?:\d+(?:\.\d+)*\.?\s+)?[A-Z][A-Z&/,\-]+(?:\s+[A-Z&/,\-]+)+\s*:?\s*$")


def _heads(lines, rx):
    out = []
    for i, ln in enumerate(lines):
        s = ln.strip()
        if s and rx.match(s) and not _TOC.search(s[:MAX_LINE]) and (len(s) <= MAX_LINE or re.search(r"criteria\s*[:\-–]", s[:60], re.I)):
            out.append(i)
    return out


def _numbered_level(lines, i):
    """The dotted number on the heading line or the line before it ("5.1" -> ["5", "1"]), or None."""
    for s in (lines[i].strip(), lines[i - 1].strip() if i else ""):
        m = re.match(r"^(\d+(?:\.\d+)+)\.?(\s|$)", s)
        if m:
            return m.group(1).split(".")
    return None


def find(text):
    if not text:
        return None
    lines = text.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    inc, exc = _heads(lines, _INC), _heads(lines, _EXC)
    pairs = bool(inc and exc and any(i < e for i in inc for e in exc))
    if not pairs:
        el = _heads(lines, _ELIG)
        if not el:
            return None
        inc, exc = el, [x + 0 for x in el]                           # a combined heading: start and "exclusion" are the same line
    offs, o = [], 0
    for ln in lines:
        offs.append(o)
        o += len(ln) + 1
    best = None
    for e in exc:                                                    # pair each exclusion heading with the nearest inclusion heading before it
        before = [i for i in inc if (i < e or not pairs) and i <= e and offs[e] - offs[i] <= MAX_SPAN]
        if not before:
            continue
        i = before[-1]
        lvl = _numbered_level(lines, i)
        end, how = None, "cap"
        cap = offs[e] + min(MAX_SPAN, max(CAP_MIN, CAP_X * (offs[e] - offs[i])))
        for j in range(e + 1, len(lines)):
            s = lines[j].strip()
            if offs[j] > cap:
                break
            if not s or len(s) > MAX_LINE:
                continue
            m = _NUM.match(s)
            if m and not s.endswith((".", ";", ",", ":")):
                n = m.group(1).split(".")
                if not lvl or (len(n) <= len(lvl) and n[:-1] == lvl[:len(n) - 1] and n != lvl[:len(n)]):
                    end, how = j, "numbered heading"
                    break
            if _CAPS.match(s) and "CRITERIA" not in s.upper():
                end, how = j, "capital heading"
                break
            if _AFTER.match(s) and not s.endswith((".", ";", ",")):
                end, how = j, "next section"
                break
        if end is None:
            end = e + 1
            while end < len(lines) and offs[end] <= cap:
                end += 1
        cand = {"start": offs[i], "end": offs[end] if end < len(lines) else len(text), "how": how if pairs else "one heading, " + how, "inc_line": i, "exc_line": e}
        size = (how != "cap", cand["end"] - cand["start"])
        if best is None or size > best["size"]:
            cand["size"] = size              # the fullest copy (the body, not a short synopsis)
            best = cand
    if best is None:
        return None
    best.pop("size", None)
    body = text.replace("\r\n", "\n").replace("\r", "\n")[best["start"]:best["end"]].split("\n")
    seen = {}
    for ln in lines:                                                 # page headers and footers: short lines repeated through the document
        k = re.sub(r"\d+", "#", ln.strip())
        if 0 < len(k) <= 80:
            seen[k] = seen.get(k, 0) + 1
    rep = {k for k, n in seen.items() if n >= 4 and not _INC.match(k) and not _EXC.match(k)}
    keep = [ln for ln in body if re.sub(r"\d+", "#", ln.strip()) not in rep]
    best["dropped_repeats"] = len(body) - len(keep)
    best["text"] = "\n".join(keep).strip()
    return best
