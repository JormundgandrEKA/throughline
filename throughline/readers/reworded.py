"""Amend: was a criterion only reworded, or did it change?

  verdict(old, new, tags=None) -> {"type": "reworded"|"changed", "removed": [...], "added": [...], "same_as": [...]}

The two texts are cancelled against each other: whatever still differs once equivalent wording is set aside is the change. Set aside: case,
punctuation, list numbers and citation numbers; filler words; subject/participant/patient; plurals; one-letter slips; word order; signs in
words or symbols; the same time in other units; an abbreviation against the words it stands for; and, with `tags`, two names of the same
condition or drug (name lists). Anything left, a number, sign, negation or content word, makes the pair "changed".

A changed kind label alone is not counted as a change: in reviewed pairs, flips of that label caused most of the trivial edits
called changed. `tags(text)` returns [(start, end, id)] for the names it knows.
"""
import re
from collections import Counter

_FILL = set("a an the of is are was were be been being am must should will shall can may could would have has had having do does did with to in at on by as "
            "that this these those who whom whose which their its his her them they he she it show shows showing defined define documented "
            "patient patients participant participants subject subjects individual individuals person persons people volunteer volunteers value values level levels "
            "all any each ongoing known eg ie etc both also following such about there and s if they're regarding per "
            "age old able either due start visit diagnosed diagnosis aged yo ages we our us respectively during throughout screening visitref".split())
_NO = {"not": "no", "without": "no", "none": "no", "never": "no", "neither": "no", "nor": "no", "cannot": "no", "absence": "no", "lack": "no"}
_ALIAS = [(r"\btype (?:1|i|one) diabetes(?: mellitus)?\b|\bt1dm?\b", "dm1"), (r"\btype (?:2|ii|two) diabetes(?: mellitus)?\b|\bt2dm?\b", "dm2"),
          (r"\bmilli\s?met(?:er|re)s? (?:of )?(?:mercury|hg)\b|\bmm\s*hg\b", "mmhg"), (r"\bkg\s*/?\s*(?:m\^?2|m²|m-2|sq\.? ?m)|\bkgm-?2\b|\bkilograms? per (?:square met(?:er|re)|met(?:er|re)s? squared)\b", "kgm2"),
          (r"\bbeats? per minute\b|\bbeats?\s*/\s*min(?:ute)?\b", "bpm"), (r"\bupper limits? of (?:the )?normal(?: range)?\b", "uln"),
          (r"\blower limits? of (?:the )?normal(?: range)?\b", "lln"), (r"\bpercent\b|%", " pct "),
          (r"\bmcg\b|µg|μg|\bmicrograms?\b", "ug"), (r"\bmilli-?equivalents? (?:per|/) ?lit(?:er|re)\b", "meq/l"), (r"\bmilligrams?\b", "mg"), (r"\bkilograms?\b", "kg"), (r"\bmillilit(?:er|re)s?\b", "ml"), (r"\bafter\b|\bfollowing\b(?=\s+(?:the|a|an|surgery|treatment|last))", "after"), (r"\bprior to\b", "before"), (r"\bprior\b", "previous"),
          (r"\bw/o\b", "without"), (r"\bforced expiratory volume in (?:1|one|the first)[ -]?s(?:ec(?:ond)?)?\b", "fev1"), (r"\bhaemo", "hemo"), (r"\banaem", "anem"), (r"aemia\b", "emia"), (r"\btumour", "tumor"), (r"\boesoph", "esoph"), (r"\boestr", "estr"), (r"\bpaed", "ped")]
_ALIAS = [(re.compile(p), t) for p, t in _ALIAS]
_DAYS = {"hour": 1 / 24, "hr": 1 / 24, "h": 1 / 24, "day": 1, "d": 1, "week": 7, "wk": 7, "month": 30, "mo": 30, "mos": 30, "year": 360, "yr": 360, "yo": 360}
_TIME = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)[\s-]*(hours?|hrs?|h|days?|d|weeks?|wks?|months?|mos?|years?|yrs?)(?![\w])")
_TOK = re.compile(r"\d+(?:\.\d+)?|[a-zµ][a-z0-9µ']*|<=|>=|<|>|=")


# Pointers into the protocol: "(see Appendix 10.3 for calculations)", "as defined in section 5.1", "at Visit 1 (Day -14)", "V1".
_REF = re.compile(r"\(?\b(?:(?:as\s+)?(?:defined|described|listed|specified|outlined|detailed|see|refer to|per)\s+(?:in\s+|also\s+)?(?:the\s+)?(?:protocol\s+)?)?"
                  r"(?:appendix|appendices|section|attachment|table)\s+\d+(?:\.\d+)*(?:\s+for\s+\w+)?\)?|"
                  r"\(?\b(?:visit\s*|v)\d{1,2}\b\)?(?:\s*\(\s*day\s*-?\d+(?:\s*(?:to|-)\s*-?\d+)?\s*\))?", re.I)


def _initials(words):
    return "".join(w[0] for w in words)


def _long_form(short, before):
    """Schwartz and Hearst (2003): the shortest run of words before "(SHORT)" whose letters spell it, its first letter starting a word."""
    i, j = len(short) - 1, len(before) - 1
    while i >= 0:
        c = short[i]
        if not c.isalnum():
            i -= 1
            continue
        while j >= 0 and (before[j] != c or (i == 0 and j > 0 and before[j - 1].isalnum())):
            j -= 1
        if j < 0:
            return None
        i, j = i - 1, j - 1
    return before[j + 1:].strip()


def _defined(text):
    """"Self-Monitoring Blood Glucose (SMBG)" and "FEV1 (forced expiratory volume in 1 second)" -> {"smbg": "self monitoring blood glucose", ...}"""
    out = {}
    t = (text or "").lower()
    for m in re.finditer(r"\(\s*([^()]{2,80})\s*\)", t):
        inside, before = m.group(1).strip(), t[:m.start()].rstrip()
        prev = re.search(r"([a-z][a-z0-9]{1,8})$", before)
        if re.fullmatch(r"[a-z][a-z0-9-]{1,9}", inside):
            n = len(re.sub(r"\W", "", inside))
            words = re.split(r"(?<=[\s,/;])", before)[-min(n + 6, n * 2 + 2):]
            lf = _long_form(inside, "".join(words))
            ab = inside
        elif prev and " " in inside:
            lf = inside if _long_form(prev.group(1), inside) == inside else None
            ab = prev.group(1)
        else:
            continue
        ab = re.sub(r"[^a-z0-9]", "", ab)
        lf = " ".join(re.findall(r"[a-z0-9]+", lf or ""))
        if lf and len(lf) > len(ab) + 2:
            out[ab] = lf
    return out


def _clean(text):
    from .amend import _signs, _strip_refs                              # signs, commas and spelled-out comparisons, as Amend reads them
    t = (text or "").replace("\u2019", "'")
    t = re.sub(r"^\s*(?:\d{1,2}|[a-z]|[ivx]{1,4})(?:[.)]\s+|\)(?=[A-Z]))", "", t, flags=re.I)
    t = re.sub(r"\bhttps?://\S+|\bwww\.\S+", " ", t)
    t = re.sub(r"\((?:[A-Z][a-z]+(?: et al\.?)?(?: guidelines?)?),? (?:19|20)\d\d\)|\((?:[A-Z]{2,8} )(?:guidelines?|criteria),? (?:19|20)\d\d\)", " ", t)
    t = _REF.sub(" ", t)
    t = re.sub(r"(?<=[A-Za-z])\s\(\d{1,2}(?:\s*[,-]\s*\d{1,2})*\)", " ", t)    # citation "(12)" straight after a word
    t = re.sub(r"\b(?:e\.\s?g|i\.\s?e)\b\.?", " ", t, flags=re.I)
    t = _signs(_strip_refs(t))
    for rx, to in _ALIAS:
        t = rx.sub(to if to.startswith(" ") else to, t)
    t = re.sub(r"\band\s*(?:/|\()\s*or\b", "or", t)
    t = _TIME.sub(lambda m: f" {round(float(m.group(1)) * _DAYS[m.group(2) if m.group(2) in _DAYS else m.group(2).rstrip('s')], 2):g} dayspan ", t)
    return re.sub(r"(?<=[a-z])[-/](?=[a-z])", " ", t)


def _stem(w):
    """A light stem, applied to both texts alike: plurals, -ly, -ed, -ing, final e."""
    if len(w) > 4 and w.endswith("ies"):
        w = w[:-3] + "y"
    elif len(w) > 5 and w.endswith(("sses", "ches", "shes", "xes")):
        w = w[:-2]
    elif len(w) > 3 and w.endswith("s") and not w.endswith(("ss", "us", "is")):
        w = w[:-1]
    for end, least in (("ly", 6), ("ed", 6), ("ing", 7)):
        if len(w) >= least and w.endswith(end):
            w = w[:-len(end)]
            if len(w) > 3 and w[-1] == w[-2] and end != "ly":
                w = w[:-1]
            break
    return w[:-1] if len(w) > 4 and w.endswith("e") else w


def _tokens(t):
    out = []
    for w in _TOK.findall(t):
        w = _NO.get(w, w)
        w = w[:-2] if w.endswith("'s") else w
        if w in _FILL:
            continue
        out.append(re.sub(r"\.0+$", "", w) if w[0].isdigit() else _stem(w.replace("'", "")))
    return out


def _abbr(ta, tb, defs):
    """An abbreviation in one text against its words in the other: by a definition in either text, or by initials (three letters or more)."""
    used = []
    for ab, words in defs:
        sp = r"[\s,/-]+".join(map(re.escape, words.split()))
        for i, t in enumerate((ta, tb)):
            t = re.sub(rf"\b{sp}\b(?:\s*\(\s*{re.escape(ab)}\s*\))?|\b{re.escape(ab)}\b", " " + ab + " ", t)
            t = re.sub(rf"\b{re.escape(ab)}\b\s*\(\s*{re.escape(ab)}\s*\)", " " + ab + " ", t)
            ta, tb = (t, tb) if i == 0 else (ta, t)
    for flip in (0, 1):
        x, y = (tb, ta) if flip else (ta, tb)
        yw = re.findall(r"[a-z0-9]+", y)
        for ab in set(re.findall(r"\b[a-z]{3,6}\b", x)) - set(yw):
            n = len(ab)
            for i in range(len(yw) - n + 1):
                c = yw[i:i + n]
                if _initials(c) == ab and all(len(w) > 2 for w in c) and " ".join(c) not in x:
                    y = re.sub(r"\b" + r"[\s,/()-]+".join(map(re.escape, c)) + r"\b", ab, y)
                    used.append(f"{ab} = {' '.join(c)}")
                    break
        ta, tb = (y, x) if flip else (x, y)
    return ta, tb, used


def _names(old, new, tags):
    """Two names of one condition or drug, one in each text: both replaced by the shared concept."""
    to, tn, used = tags(old), tags(new), []
    word = lambda t, x: re.sub(r"\W+", " ", t[x[0]:x[1]].lower()).strip()       # noqa: E731
    wo, wn = {word(old, x) for x in to}, {word(new, x) for x in tn}
    swap_o, swap_n = [], []
    for x in to:
        if word(old, x) in wn:
            continue
        for y in tn:
            if word(new, y) not in wo and set(x[2]) & set(y[2]):
                tok = "same" + re.sub(r"\W", "", str(sorted(set(x[2]) & set(y[2]))[0])).lower()
                swap_o.append((x[0], x[1], tok)); swap_n.append((y[0], y[1], tok))
                used.append(f"{word(old, x)} = {word(new, y)}")
                break
    for sw, k in ((swap_o, 0), (swap_n, 1)):
        for a, b, tok in sorted(set(sw), reverse=True):
            if k == 0:
                old = old[:a] + " " + tok + " " + old[b:]
            else:
                new = new[:a] + " " + tok + " " + new[b:]
    return old, new, used


_OPPOSITE = re.compile(r"^(?:hypo|hyper|in|un|non|ab|dis|pre|post|intra|inter|brady|tachy|micro|macro|sub|supra|anti)")


def _slip(a, b, known=None):
    """One word misspelt: one letter wrong, missing, extra or swapped; or, when neither is a different known name, very alike in a long word."""
    if min(len(a), len(b)) < 4 or max(len(a), len(b)) < 5 or a[0] != b[0] and min(len(a), len(b)) < 6 or re.search(r"\d", a + b) and min(len(a), len(b)) < 7:
        return False
    pa, pb = _OPPOSITE.match(a), _OPPOSITE.match(b)
    if (pa and pa.group(0)) != (pb and pb.group(0)):
        return False
    if known:
        ka, kb = known(a), known(b)
        if ka and kb and not (set(ka) & set(kb)):
            return False
    d = _distance(a, b)
    if d <= 1:
        return not re.search(r"\d", a + b) or len(a) != len(b)               # GW64244 / GW642444 is a slip; GW642443 / GW642444 is another drug
    return bool(known) and min(len(a), len(b)) >= 8 and a[:2] == b[:2] and a[-1] == b[-1] and d <= 3 and d / max(len(a), len(b)) <= 0.28 \
        and not (known(a) and known(b))


def _distance(a, b):
    p2, prev = None, list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1):
            k = min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (x != y))
            if i > 1 and j > 1 and x == b[j - 2] and a[i - 2] == y:
                k = min(k, p2[j - 2] + 1)
            cur.append(k)
        p2, prev = prev, cur
    return prev[-1]


def verdict(old, new, tags=None):
    names = []
    o, n = old or "", new or ""
    if tags:
        o, n, names = _names(o, n, tags)
    defs = list(_defined(o).items()) + [x for x in _defined(n).items() if x not in _defined(o).items()]
    a, b = _clean(o), _clean(n)
    a, b, ab = _abbr(a, b, defs)
    ta, tb = _tokens(a), _tokens(b)
    ca, cb = Counter(ta), Counter(tb)
    rem, add = [], []
    twice = {_stem(w) for k, v in defs for w in [k] + v.split()} | {"or"}      # an abbreviation spelled out may say its words twice; "or" is handled below
    for w in set(ca) | set(cb):
        d = ca[w] - cb[w]
        if d and (not (ca[w] and cb[w]) or w not in twice):
            (rem if d > 0 else add).extend([w] * abs(d))
    known = (lambda w: [i for x in tags(w) for i in x[2]]) if tags else None
    for w in list(rem):
        m = next((x for x in add if _slip(w, x, known)), None)
        if m:
            rem.remove(w); add.remove(m)
    for x, cx, cy in ((rem, ca, cb), (add, cb, ca)):                         # "pregant" beside a correct "pregnant": its partner was said twice
        for w in list(x):
            if any(cy[z] > cx[z] > 0 and _slip(w, z, known) for z in cy):
                x.remove(w)
    wa, wb = (re.findall(r"[a-z0-9]+", t) for t in (a, b))
    for x, y, ty in ((rem, add, wb), (add, rem, wa)):                        # "runin" / "run-in", "premenopausal" / "pre-menopausal"
        for w in list(x):
            i = next((i for i in range(len(ty) - 1) if _stem(ty[i] + ty[i + 1]) == w), None)
            if i is not None:
                x.remove(w)
                for z in ty[i:i + 2]:
                    if _stem(z) in y:
                        y.remove(_stem(z))
    if set(rem) <= {"="} and rem and set(add) <= {">=", "<="} or set(add) <= {"="} and add and set(rem) <= {">=", "<="}:
        rem, add = [], []                                                    # "aged = 40 years and = 75 years": the sign lost in an old export
    n_and = len(re.findall(r"\band\b", b)) - len(re.findall(r"\band\b", a))
    if (rem, add) in ((["or"], []), ([], ["or"])) and n_and * (1 if rem else -1) <= 0:
        rem, add = [], []                                                    # an "or" for a comma; an "or" for an "and" is a change
    if not rem and not add and (cb["or"] - ca["or"]) * n_and < 0:
        rem, add = (["and"], ["or"]) if n_and < 0 else (["or"], ["and"])
    order = lambda ws, t: sorted(ws, key=lambda w: t.find(w))                # noqa: E731
    return {"type": "changed" if rem or add else "reworded", "removed": order(rem, a), "added": order(add, b), "same_as": names + ab}



