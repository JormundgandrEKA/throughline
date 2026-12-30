"""Eligibility criteria: split, classify and parse, by fixed rules. No language model; nothing leaves this computer.

split(text)      eligibility text (registry or protocol) -> criteria, each with its section (inclusion / exclusion)
label(text, sec) one criterion -> direction (requires / excludes), categories (several allowed), and parsed constraints:
                   age bounds, sex, measurement thresholds (lab, vital, body), performance status, life expectancy, time windows,
                   and flags for common conditions. Constraints are written as {field, op, value, unit} so a pool of
                   (facsimile) people can be checked against them directly.
The categories follow the groupings used in eligibility-criteria annotation work (demographics, condition, prior and concomitant
treatment, measurements, reproductive status, consent and capacity, logistics, other studies, investigator judgement), at the level
of detail a recruiter screens on. They are rules: their accuracy is measured, never assumed.
"""
import re

from . import textclean as tc

# -- splitting -----------------------------------------------------------------------------------------------------------------------

HEAD = re.compile(r"^\s*(?:key |main |major |general |additional |specific |study |subject |patient |participant )?(inclusion|exclusion|eligibility)"
                  r"(?:\s+criteria)?(?:\s+for\s+[\w\s,()/-]{1,60})?\s*[:.]?\s*$", re.I)
HEAD_INLINE = re.compile(r"^\s*(inclusion|exclusion)\s+criteria\s*[:.-]\s*(.+)$", re.I)
SECNUM = re.compile(r"^\s*\d{1,2}(?:\.\d{1,2}){1,3}\.?\s+(?=[A-Za-z])")
BULLET = re.compile(r"^\s*(?:[•\-\*·▪●○◦]|\(?\d{1,2}[.)]|\(?[a-zA-Z][.)]|\(?[ivx]{1,4}[.)])\s+")


def _legacy(lines):
    """The AACT fixed-width layout (registry text before 2022), where most lines start with 6+ spaces."""
    ne = [x for x in lines if x.strip()]
    if any(re.match(r"\s*\* ", x) for x in ne):          # U1b (amended 30 Nov): the newer registry layout uses "* " bullets; the legacy never does
        return False
    return bool(ne) and sum(1 for x in ne if len(x) - len(x.lstrip(" ")) >= 6) >= 0.5 * len(ne)


def unwrap(text):
    """Undo the hard wrap of the legacy layout, so one criterion or one paragraph is one line again.
    A line joins the line before when it has no list marker, is not a heading, the line before is not a heading or a lead-in
    ending in ':', and it is indented deeper than the item it continues or the line before is 70+ characters at the same indent.
    A line ending in ':' is still continued when it is 70+ characters long and
    the next line is indented deeper and starts in lower case (a wrap that fell just after a colon)."""
    lines = str(text or "").replace("\r", "").split("\n")
    if not _legacy(lines):
        return "\n".join(lines)
    out, prev, item_ind = [], None, None
    for raw in lines:
        if not raw.strip():
            out.append("")
            prev, item_ind = None, None
            continue
        ind = len(raw) - len(raw.lstrip(" "))
        body = raw.strip()
        marked = bool(BULLET.match(raw))
        heading = bool(HEAD.match(BULLET.sub("", body))) and len(body.split()) <= 10
        cont = prev and not marked and not heading and (
            (prev["open"] and ((item_ind is not None and ind > item_ind) or (prev["len"] >= 70 and ind == prev["ind"])))
            or (prev["colon"] and prev["len"] >= 70 and body[:1].islower() and item_ind is not None and ind > item_ind))   # U2b
        if cont:
            out[-1] = out[-1].rstrip() + " " + body
            prev["len"], prev["open"], prev["colon"] = len(raw), not body.endswith(":"), body.endswith(":")
            continue
        out.append(raw.rstrip())
        prev = {"ind": ind, "len": len(raw), "open": not heading and not body.endswith(":"), "colon": not heading and body.endswith(":")}
        item_ind = None if heading else ind
    return "\n".join(out)


def _walk(text, registry=True):
    """Every line of the eligibility text, unwrapped, as a block: {"kind": heading|lead|subhead|item|para|skip, "section", "depth",
    "marker", "text"}. split() keeps the criteria; blocks() keeps everything, for showing the text as it reads."""
    if not text:
        return []
    t = text.replace("~", "\n") if registry else text
    t = tc.clean_text(unwrap(t))
    out, section, seen = [], "inclusion", set()
    for raw in t.split("\n"):
        if not raw.strip():
            continue
        indent = len(raw) - len(raw.lstrip(" "))
        line = " ".join(raw.split())
        line = SECNUM.sub("", line)                          # "5.2 Exclusion Criteria"
        bm = BULLET.match(line)
        marker = bm.group(0).strip() if bm else ""
        bare = BULLET.sub("", line)
        m = HEAD.match(bare)
        if m and len(line.split()) <= 10:
            w = m.group(1).lower()
            section = "exclusion" if w == "exclusion" else ("inclusion" if w == "inclusion" else section)
            out.append({"kind": "heading", "section": section, "depth": 0, "marker": "", "text": bare.strip()})
            continue
        line = bare if HEAD_INLINE.match(bare) else line
        m = HEAD_INLINE.match(line)
        if m:
            section = m.group(1).lower()
            out.append({"kind": "heading", "section": section, "depth": 0, "marker": "", "text": f"{m.group(1).title()} Criteria"})
            line = m.group(2)
            bm = BULLET.match(line)
            marker = bm.group(0).strip() if bm else ""
        body = BULLET.sub("", line).strip()
        if re.fullmatch(r"(?:not specified|none|n/?a|not applicable)\.?", body, re.I):
            continue
        if len(re.sub(r"[^A-Za-z0-9]", "", body)) < 3 and not (len(body) >= 4 and re.search(r"[^\w\s.,;:()\[\]{}+\-–—/%<>=≤≥*•·]", body)):
            continue                                          # numbering or a separator line; damaged text (symbols, lost characters) is kept so it can be marked
        if body.endswith(":") and len(body.split()) <= 25:      # "One or more of the following will render an individual ineligible:"
            excl_words = re.search(r"exclu|ineligib|not (?:be )?eligible|will be excluded|excluded from|must not (?:meet|have)", body, re.I)
            incl_words = re.search(r"inclusion|\beligible\b|must (?:meet|have|fulfil|satisfy)|will be included", body, re.I)
            any_f, all_f = re.search(r"any of the following", body, re.I), re.search(r"all of the following", body, re.I)
            # A lead-in inside a list that does not deny ("* Any of the following sets of criteria will confirm the
            # diagnosis:", "* Histologically confirmed lymphoma, including any of the following subtypes:") no longer switches the section.
            # Before, it turned the rest of an inclusion section into exclusions, so "haemoglobin >= 8" excluded everyone who met it. A
            # lead-in that denies ("* No serious cardiac illness, including any of the following:") still switches, as before: registry
            # text often flattens its sub-items to the lead-in's own level, so where they end cannot be read from the indentation.
            if (marker or indent > 0) and not excl_words and (any_f or (all_f and not incl_words)) \
                    and not re.match(r"\W*(?:no|not|none|without)\b", body, re.I):
                out.append({"kind": "lead", "section": section, "depth": min(indent // 2, 3), "marker": marker, "text": body})
                continue
            if excl_words or any_f:
                section = "exclusion"
                out.append({"kind": "lead", "section": section, "depth": min(indent // 2, 3), "marker": marker, "text": body})
                continue
            if incl_words or all_f:
                section = "inclusion"
                out.append({"kind": "lead", "section": section, "depth": min(indent // 2, 3), "marker": marker, "text": body})
                continue
        if body.endswith(":") and len(body.split()) <= 8 and not re.search(r"\d", body):
            out.append({"kind": "subhead", "section": section, "depth": -1, "marker": marker, "text": body.rstrip(":")})
            continue
        key = (section, body.lower())
        if key in seen:                                   # the same criterion pasted twice in one record
            continue
        seen.add(key)
        out.append({"kind": "item" if marker else "para", "section": section, "depth": min(indent // 2, 3), "marker": marker, "text": body})
    return out


def split(text, registry=True):
    """-> [(section, depth, criterion)] in order. Registry text uses '~' for a line break in AACT exports; legacy wrapped text is
    unwrapped first. Sub-headings come back with depth -1."""
    return [(b["section"], b["depth"], b["text"]) for b in _walk(text, registry) if b["kind"] in ("item", "para", "subhead")]


def blocks(text, registry=True):
    """The text as it reads, for showing to a person: headings, lead-in lines, paragraphs and list items (with their marker and
    depth). Criteria (item, para) carry "unit", their index among split()'s criteria, so a shown block and a machine unit are one."""
    out, u = [], 0
    for b in _walk(text, registry):
        if b["kind"] in ("item", "para"):
            b = {**b, "unit": u}
            u += 1
        out.append(b)
    return out


# -- direction ---------------------------------------------------------------------------------------------------------------------

NEG_LEAD = re.compile(r"^\s*(?:no|not|none|without|absence of|free of|lack of|must not|should not|cannot|can not|has not|have not|"
                      r"never|neither|non-?(?=[a-z])|did not|does not|do not|is not|are not|unable to|inability to)\b", re.I)


def direction(section, text):
    neg = bool(NEG_LEAD.match(text))
    if section == "exclusion":
        return "requires" if neg else "excludes"            # "Exclusion: not willing to..." still excludes; double negatives are rare and flagged below
    return "excludes" if neg else "requires"


# -- categories --------------------------------------------------------------------------------------------------------------------

def _rx(*parts):
    return re.compile("|".join(parts), re.I)


MEASURE_WORDS = (r"hemoglobin|haemoglobin|\bhgb\b|\bhb\b|neutrophil|\banc\b|(?<!anti)(?<!anti-)platelet(?!\s*(?:therapy|agents?|drugs?|inhibitors?))|\bplt\b|white blood cell|\bwbc\b|leukocyte|lymphocyte|creatinine|"
                 r"\bcrcl\b|glomerular|\begfr\b|bilirubin|\balt\b|\bast\b|\bsgpt\b|\bsgot\b|aminotransferase|transaminase|alkaline phosphatase|\balp\b|"
                 r"albumin|\binr\b|prothrombin|\baptt\b|\bptt\b|hba1c|\ba1c\b|glycated|glycosylated|glucose|cholesterol|\bldl\b|\bhdl\b|triglyceride|"
                 r"potassium|sodium|calcium|magnesium|phosphate|\btsh\b|thyroid|testosterone|estradiol|\bpsa\b|ferritin|\bcd4\b|viral load|hiv rna|"
                 r"hbv dna|uric acid|creatine kinase|\bcpk\b|lipase|amylase|urine protein|proteinuria|albuminuria|uacr|vitamin d|\bfsh\b|troponin|bnp|"
                 r"follicle[- ]stimulating|alpha[- ]?fetoprotein|\bafp\b|\bpao2\b|\bpaco2\b|arterial blood gas|"
                 r"\bmmse\b|mini[- ]mental|\bmoca\b|montreal cognitive|\biq\b|\bmadrs\b|montgomery|\bham-?d\b|hamilton (?:depression|rating)|\bpanss\b|"
                 r"\by-?bocs\b|yale-brown|\bedss\b|\bnihss\b|\bcdr\b|clinical dementia rating|\bscore (?:of|on)\b|"
                 r"\bupper limit of normal\b|\buln\b|laboratory|lab values|haematolog|hematolog|organ function|marrow function|renal function|"
                 r"hepatic function|liver function|kidney function|coagulation")
CATEGORIES = [
    ("age", "Age", _rx(r"\bage[ds]?\b", r"\byears? old\b", r"\byears of age\b", r"\b(?:older|younger) than\s*\d{1,3}\b",
                       r"\b(?:over|under|from|above)\s*\d{1,3}\s*(?:years|yrs)\b(?!\s*(?:ago|since|after|before|prior|duration|of (?:disease|diagnosis|follow)))",
                       r"\b\d{1,3}\s*(?:years\s*)?(?:and|or)\s*(?:older|younger)\b", r"\badults?\b", r"\bchild(ren)?\b", r"\bpediatric|paediatric", r"\binfants?\b",
                       r"\bneonat", r"\badolescen", r"\belderly\b", r"\bolder adults?\b", r"\b\d{1,2}\s*(?:\+|-|to|–)\s*\d{0,3}\s*(?:years|yrs|y)\b",
                       r"[≥>≤<]=?\s*\d{1,3}\s*(?:years|yrs)\b", r"\b\d{1,3}\s*(?:years|yrs)\s*(?:or|and)\s*(?:older|above|over|younger|under)")),
    ("sex", "Sex or gender", _rx(r"\b(?:fe)?males?\b", r"\bwomen\b", r"\bmen\b", r"\bgender\b", r"\bsex\b(?!ual)", r"\bboys?\b", r"\bgirls?\b")),
    ("healthy", "Healthy volunteer status", _rx(r"\bhealthy\b", r"good (?:general )?health", r"\bin good health\b", r"no clinically significant (?:findings|abnormalit)")),
    ("disease_characteristics", "Disease features (stage, grade, severity, histology, biomarker)", _rx(
        r"\bstage\b", r"\bgrade\b", r"\bseverity\b", r"\bsevere\b", r"\bmoderate\b", r"\bmild\b", r"\bhistolog", r"\bcytolog", r"\bbiops",
        r"\bmetasta", r"\bmeasurable\b", r"\brecist\b", r"\bnyha\b", r"\bgold (?:stage|grade|[1-4])", r"child-?pugh", r"\bmutation", r"\bpositive\b", r"\bnegative\b",
        r"\bexpress", r"\bher2\b", r"\bpd-?l1\b", r"\bbrca", r"\balk\b", r"\bkras\b", r"\begfr (?:mutation|exon|positive|-?mutant)", r"\bbraf\b", r"\bscore\b",
        r"\bclass(?:ification)?\b", r"\brefractory\b", r"\brelapsed\b", r"\brecurrent\b", r"\badvanced\b", r"\bnewly diagnosed\b", r"\bduration of (?:disease|illness|diabetes)")),
    ("condition", "Condition or diagnosis", _rx(
        r"\bdiagnos", r"\bconfirmed\b", r"\bdocumented\b", r"\bhistory of\b(?![^.;]{0,30}\b(?:use|treatment|therapy|allerg|hypersensitiv))", r"\bsuffer", r"\bpatients? with\b", r"\bsubjects? with\b", r"\bparticipants? with\b",
        r"\bdisease\b", r"\bdisorder\b", r"\bsyndrome\b", r"\bcancer\b", r"\bcarcinoma\b", r"\btumou?r", r"\bmalignan", r"\blymphoma\b", r"\bleuk(?:a)?emia\b",
        r"\bmyeloma\b", r"\b\w+itis\b", r"\b\w+oma\b", r"\binfection\b", r"\bfailure\b", r"\binsufficiency\b", r"\bdiabet", r"\bhypertens", r"\basthma\b", r"\bcopd\b",
        r"\binjur", r"\bfracture", r"\bpain\b", r"\bdepress", r"\bschizophren", r"\bbipolar\b", r"\bdementia\b", r"\balzheimer", r"\bparkinson", r"\bstroke\b",
        r"\binfarction\b", r"\bobes", r"\bdsm", r"\bicd-?1[01]\b", r"\bcriteria for\b", r"\bconditions?\b", r"\billness(?:es)?\b", r"\bdeficien", r"\bimpair",
        r"\bdiseases\b", r"\bdisorders\b", r"\bsyndromes\b", r"\binfections\b", r"\b\w+(?:pathy|pathies|osis|oses|a?emia|megaly|plasia|algia|trophy|ectasia)\b",
        r"\bobstruct", r"\blesions?\b", r"\bascites\b", r"\bshunt\b", r"\bstenosis\b", r"\bhernia\b", r"\bulcer", r"\bpolyps?\b", r"\bfibroids?\b",
        r"\bwounds?\b", r"\bburns?\b", r"\btrauma\b", r"\bsepsis\b", r"\bseizures?\b", r"\bmigraine\b", r"\binsomnia\b", r"\bapnea|apnoea\b")),
    ("prior_treatment", "Prior treatment (required, excluded or washout)", _rx(
        r"\bprior\b", r"\bprevious(?:ly)?\b", r"\breceived\b", r"\btreated with\b", r"\btreatment[- ]na[iï]ve\b", r"\bna[iï]ve\b", r"\bfailed\b", r"\bfailure of\b",
        r"\bprogress(?:ed|ion) (?:on|after|following)\b", r"\blines? of (?:therapy|treatment)\b", r"\bwash-?out\b", r"\bpretreated\b", r"\bexposure to\b", r"\bhas had\b",
        r"\bhave had\b", r"\bundergone\b", r"\bhistory of (?:any )?(?:[\w-]+ )?(?:therapy|treatment|chemotherapy|radiotherapy|surgery)",
        r"\b(?:chemo|radio|immuno|hormon(?:e|al)|cytotoxic|systemic|immunosuppressive|antiretroviral|biologic(?:al)?|targeted|anti-?cancer|anti-?tumou?r)[\s-]*therap(?:y|ies)\b[^.;]{0,40}\b(?:within|in the (?:last|past|previous)|prior to|before)\b",
        r"\b(?:within|in the (?:last|past|previous))\b[^.;]{0,25}\b(?:chemo|radio|immuno)?therap(?:y|ies)\b")),
    ("concomitant_medication", "Current or concomitant medication", _rx(
        r"\bconcomitant\b", r"\bconcurrent\b", r"\bcurrent(?:ly)? (?:use|using|taking|receiving|on|treated)\b", r"\btaking\b", r"\bmedications?\b", r"\bdrugs?\b",
        r"\banticoagula", r"\bwarfarin\b", r"\bsteroid", r"\bcorticosteroid", r"\bimmunosuppress", r"\bcyp3a", r"\binhibitors?\b", r"\binducers?\b", r"\binsulin\b",
        r"\bmetformin\b", r"\bopioid", r"\bantibiotic", r"\bantidepress", r"\bantipsychotic", r"\bstable (?:dose|regimen)\b", r"\bdose of\b",
        r"\b(?:currently|ongoing|undergoing|receiving|requiring|under)\b[^.;]{0,30}\btherap(?:y|ies)\b", r"\bconcurrent (?:administration|use)\b", r"\bvaccin(?:e|ation)s?\b(?![^.;]{0,30}\bstudy vaccin)",
        r"\bimmunoglobulins?\b", r"\bblood products?\b", r"\bprednis", r"\baspirin\b", r"\bherbal\b")),
    ("measurement", "Laboratory or organ-function measurement", _rx(MEASURE_WORDS)),
    ("vital_body", "Vital sign or body measure", _rx(r"\bbmi\b", r"body mass index", r"\bbody weight\b", r"\bweigh(?:t|s|ing)\b", r"\bheight\b", r"blood pressure",
                                                    r"\bsystolic\b", r"\bdiastolic\b", r"\bheart rate\b", r"\bpulse\b", r"\bqtc?f?\b", r"\bqt interval\b", r"ejection fraction",
                                                    r"\blvef\b", r"\bfev1\b", r"\bfvc\b", r"spirometr", r"oxygen saturation", r"\bspo2\b", r"\btemperature\b", r"\becg\b|\bekg\b", r"\bdlco\b", r"visual acuity", r"\bbcva\b")),
    ("performance_status", "Performance or functional status", _rx(r"\becog\b", r"karnofsky", r"\bkps\b", r"lansky", r"performance status", r"performance score", r"\bwho (?:performance|ps)\b",
                                                                   r"\bambulat", r"\bactivities of daily living\b", r"\badl\b", r"functional status", r"\bbedridden\b", r"\bwheelchair\b")),
    ("life_expectancy", "Life expectancy", _rx(r"life expectancy", r"expected to (?:live|survive)", r"\bsurvival of (?:at least|more than)\b", r"expected survival", r"\bprognosis of\b")),
    ("reproductive", "Pregnancy, breastfeeding or contraception", _rx(r"\bpregnan", r"\blactat", r"breast-?feed", r"\bnursing\b", r"childbearing", r"child-bearing",
                                                                      r"\bcontracept", r"\bmenopaus", r"\bfertil", r"\bsteril", r"\bsperm\b", r"\bbirth control\b",
                                                                      r"\babstinen", r"\bhcg\b", r"\bwocbp\b")),
    ("infection", "Infection (HIV, hepatitis, TB, active infection)", _rx(r"\bhiv\b", r"hepatitis", r"\bhbv\b", r"\bhcv\b", r"\bhbsag\b", r"tubercul", r"\btb\b",
                                                                          r"active infection", r"\binfection\b", r"\bsepsis\b", r"\bcovid", r"sars-?cov", r"\bfever\b")),
    ("malignancy_history", "Other or prior malignancy", _rx(r"other malignan", r"prior malignan", r"previous malignan", r"history of (?:any )?(?:other )?(?:malignan|cancer)",
                                                            r"second(?:ary)? (?:primary )?malignan", r"concurrent malignan", r"active malignan", r"\bmalignanc(?:y|ies) (?:within|in the)")),
    ("cardiovascular", "Cardiovascular or cerebrovascular disease", _rx(r"myocardial", r"heart failure", r"\bangina\b", r"arrhythm", r"atrial fibrillation", r"\bcardiac\b",
                                                                        r"\bstroke\b", r"cerebrovascular", r"\btia\b", r"coronary", r"\bnyha\b", r"cardiomyopath", r"\bvalvular\b",
                                                                        r"thrombo(?:sis|embol)", r"\bdvt\b", r"pulmonary embol")),
    ("hepatic_renal", "Liver or kidney disease", _rx(r"\bliver\b", r"hepatic", r"cirrhos", r"\brenal\b", r"\bkidney\b", r"dialysis", r"nephro", r"\bckd\b")),
    ("psychiatric_cognitive", "Psychiatric or cognitive condition", _rx(r"psychiatr", r"psychos", r"psychotic", r"schizophren", r"bipolar", r"depress", r"suicid",
                                                                        r"dementia", r"cognitive", r"\bmmse\b", r"\bmoca\b", r"mental (?:illness|disorder|health|status)", r"\bdsm")),
    ("substance_use", "Alcohol, drugs or tobacco", _rx(r"\balcohol", r"substance", r"drug (?:abuse|use|dependence)", r"\babuse\b", r"\baddict", r"\bsmok", r"tobacco",
                                                       r"nicotine", r"cigarette", r"cannabis|marijuana", r"\bopioid use disorder\b", r"urine drug screen")),
    ("allergy", "Allergy, hypersensitivity or contraindication", _rx(r"\ballerg", r"hypersensitiv", r"\bintoleran", r"contraindicat", r"anaphyla", r"\badverse (?:drug )?reactions?\b")),
    ("surgery_procedure", "Surgery, procedure, device or imaging", _rx(r"\bsurger", r"\bsurgical\b", r"\boperation\b", r"(?<!study )(?<!study-mandated )(?<!study-related )(?<!study-specific )\bprocedure\b", r"transplant", r"radiotherap",
                                                                       r"radiation", r"\bimplant", r"\bdevice\b", r"\bpacemaker\b", r"\bmri\b", r"\bct scan\b", r"\bstent",
                                                                       r"\bcatheter", r"\bbiopsy\b", r"\bresection\b", r"\ban(?:a)?esthe(?!tics?\b)", r"mechanical ventilation", r"\bventilat", r"\bintubat", r"\bfeeding tube\b",
                                                                       r"\bhsct\b", r"stem cell", r"\bdialysis\b", r"\btattoo")),
    ("consent_capacity", "Consent, capacity or willingness to comply", _rx(r"\bconsent", r"\bassent\b", r"\bunwilling", r"\bagree(?:s|d)? to\b", r"legally (?:authori[sz]ed|acceptable)", r"\bguardian",
                                                                           r"\bwilling", r"\bable to (?:understand|comply|complete|follow|read|attend|provide|give)", r"\brefus",
                                                                           r"\bcomply\b", r"\bcompliance\b", r"\badhere\b", r"\bunderstand\b",
                                                                           r"(?<!diffusing )(?<!vital )(?<!exercise )(?<!aerobic )(?<!functional )(?<!lung )(?<!childbearing )(?<!reproductive )\bcapacity\b")),
    ("language_literacy", "Language or literacy", _rx(r"\b(?:speak|read|write|understand|fluent|fluency|proficien)\w*\b[^.]{0,40}\b(?:english|spanish|french|german|"
                                                       r"chinese|mandarin|dutch|language)", r"\bliterate\b", r"\billiterate\b", r"\blanguage\b", r"\bnative speaker")),
    ("logistics_access", "Logistics, residence or access", _rx(r"\breside", r"\bresident\b", r"\blive (?:in|within|near)", r"\bliving in\b", r"\btravel\b",
                                                               r"transportation", r"\btelephone\b", r"\bphone\b", r"\binternet\b", r"\bsmartphone\b", r"\bemail\b",
                                                               r"available for (?:the duration|follow)", r"\bgeographic", r"\binsurance\b", r"\bdistance\b", r"\brelocat",
                                                               r"\bcatchment\b", r"\bwithin \d+ (?:miles|km|kilometers|kilometres)")),
    ("other_study", "Participation in other studies or investigational products", _rx(r"other (?:clinical )?(?:trial|study|studies|research)(?!\s*(?:procedures|requirements|visits|assessments))",
                                                                                      r"another (?:[\w-]+ ){0,3}(?:trial|study)", r"\benrol(?:l)?ment in an? (?:[\w-]+ )?(?:study|trial)",
                                                                                      r"(?:previous|prior) (?:recruitment|enrol\w*|participation|randomi[sz]ation) (?:in|into|to)",
                                                                                      r"\b(?:other|another|any|prior|previous(?:ly)?|concurrent|recent|current(?:ly)?|non-registered)\b[^.;]{0,40}\binvestigational\b",
                                                                                      r"\binvestigational\b[^.;]{0,60}\b(?:within|prior to|before|in the (?:last|past|previous))\b",
                                                                                      r"participat\w* in (?:a|any|an)\b(?!\s*study[- ]specific)", r"(?<!to be )(?<!be )\benrolled in\b",
                                                                                      r"previously (?:enrolled|randomi[sz]ed|participated)")),
    ("investigator_judgement", "Investigator judgement", _rx(r"opinion of the (?:principal )?investigator", r"investigator'?s? (?:judg|discretion|opinion)",
                                                             r"judg(?:e)?ment of the investigator", r"\bwould (?:interfere|compromise|jeopardi[sz]e|put)",
                                                             r"\bnot (?:suitable|appropriate)\b", r"\bunsuitable\b", r"\bpreclude\b", r"\bjeopardi[sz]e\b",
                                                             r"clinically significant", r"\bconfound")),
    ("vulnerable_legal", "Vulnerable group or legal status", _rx(r"prisoner", r"incarcerat", r"institutionali[sz]ed", r"\bdetained\b", r"employee of", r"staff of",
                                                                 r"family member of", r"\bdependent on the (?:sponsor|investigator)", r"\b(?:sub-?)?investigator\b[^.]{0,80}\b(?:staff|relative|family)",
                                                                 r"\bstudy (?:staff|personnel|team)\b", r"\bimmediate family\b", r"under (?:legal )?guardianship",
                                                                 r"ward of the state", r"\bminors?\b")),
]
CAT_LABEL = {k: v for k, v, _ in CATEGORIES}

# conditions a pool of people can carry as flags (lane 2): flag -> pattern
FLAGS = [
    ("pregnant_or_breastfeeding", r"\bpregnan|\blactat|breast-?feed|\bnursing\b"),
    ("hiv", r"\bhiv\b|human immunodeficiency"), ("hepatitis_b", r"hepatitis b|\bhbv\b|\bhbsag\b"), ("hepatitis_c", r"hepatitis c|\bhcv\b|hepatitis b\s*(?:or|and|/|,)\s*c\b"),
    ("tuberculosis", r"tubercul|\btb\b"), ("other_malignancy", r"malignan|\bcancer\b"),
    ("myocardial_infarction", r"myocardial infarction|\bmi\b|heart attack"), ("heart_failure", r"heart failure|\bchf\b|\bnyha (?:class )?(?:iii|iv|3|4)"),
    ("stroke", r"\bstroke\b|cerebrovascular accident|\bcva\b|\btia\b"), ("arrhythmia", r"arrhythm|atrial fibrillation"), ("uncontrolled_hypertension", r"uncontrolled hypertension|hypertension"),
    ("diabetes", r"diabet"), ("renal_impairment", r"renal (?:impairment|insufficiency|failure|disease)|kidney disease|\bckd\b|dialysis"),
    ("hepatic_impairment", r"hepatic (?:impairment|insufficiency|failure|disease)|liver disease|cirrhos"), ("seizure_epilepsy", r"seizure|epilep"),
    ("psychiatric_illness", r"psychiatr|psychos|schizophren|bipolar|major depress"), ("dementia_cognitive", r"dementia|cognitive impairment|alzheimer"),
    ("substance_use_disorder", r"substance (?:abuse|use disorder)|drug (?:abuse|dependence)|alcohol (?:abuse|dependence|use disorder)|alcoholism"),
    ("current_smoker", r"\bsmok|tobacco|nicotine|cigarette"), ("autoimmune", r"autoimmune|lupus|rheumatoid arthritis|multiple sclerosis"),
    ("active_infection", r"active infection|uncontrolled infection|sepsis|serious infection"), ("covid19", r"covid|sars-?cov"),
    ("organ_transplant", r"transplant"), ("bleeding_disorder", r"bleeding (?:disorder|diathesis)|coagulopathy|haemophilia|hemophilia"),
    ("recent_surgery", r"major surgery|surgery within|surgical procedure within"), ("allergy_to_study_product", r"allerg|hypersensitiv"),
    # Conditions NHANES records in its medical-conditions questionnaire (MCQ010, MCQ160P, MCQ160C/D, MCQ160M)
    ("asthma", r"\basthma"), ("copd", r"\bcopd\b|chronic obstructive (?:pulmonary|lung|airways?) disease|emphysema|chronic bronchitis"),
    ("coronary_heart_disease", r"coronary (?:artery|heart) disease|\bcad\b|\bchd\b|angina|isch(?:a)?emic heart disease"),
    ("thyroid_disease", r"\bthyroid (?:disease|disorder|dysfunction)|\bhypothyroid|\bhyperthyroid|\bthyroiditis"),
]
FLAGS = [(k, re.compile(p, re.I)) for k, p in FLAGS]


# -- numbers -------------------------------------------------------------------------------------------------------------------------

NUM = r"(\d{1,3}(?:[,\s]\d{3})+|\d+(?:[.,]\d+)?)"
OPS = [(">=", r"≥|>=|=>|>_|> ?or ?=|⩾|greater than or equal to|more than or equal to|equal to or (?:greater|more|higher) than|at least|no less than|not less than|minimum(?: of)?|"
                     r"a minimum of|over or equal to|above or equal to|≧"),
       ("<=", r"≤|<=|=<|<_|< ?or ?=|⩽|less than or equal to|equal to or (?:less|lower) than|no (?:more|greater|higher) than|not (?:more|greater|higher) than|up to|maximum(?: of)?|"
              r"a maximum of|not exceeding|not to exceed|does not exceed|below or equal to|≦"),
       (">", r">|greater than|more than|higher than|above|exceeding|exceeds|over|in excess of"),
       ("<", r"<|less than|lower than|below|under|fewer than"),
       ("=", r"=|of|is|equal to")]
OP_RX = re.compile(r"(" + "|".join(f"(?:{p})" for _, p in OPS) + r")\s*" + NUM, re.I)
POST_RX = re.compile(NUM + r"\s*(?:[a-zA-Z%/µ^0-9×x\.\s]{0,18}?)\s*(or (?:more|greater|higher|above|over)|or (?:less|lower|below|fewer)|and (?:above|over|older)|and (?:below|under))", re.I)
RANGE_RX = re.compile(r"(?:between|from)?\s*" + NUM + r"\s*(?:%|[a-zA-Zµ/]{1,8}(?:/[a-zA-Z0-9.]{1,8})*)?\s*(?:-|–|—|to|and)\s*" + NUM, re.I)
ULN_RX = re.compile(r"(?:x|×|\*|times|fold)\s*(?:the\s+)?(?:institutional\s+|local\s+|upper\s+)?(?:upper limit|uln|upper normal)|\buln\b|upper limit of (?:the )?normal", re.I)


def _f(s):
    s = s.replace(" ", "")
    if re.fullmatch(r"\d{1,3}(?:,\d{3})+", s):
        return float(s.replace(",", ""))
    return float(s.replace(",", "."))


def op_of(word):
    w = word.lower().strip()
    for op, p in OPS:
        if re.fullmatch(p, w, re.I):
            return op
    return None


MEASURES = [  # canonical, pattern (searched in order; the first match at a position wins)
    ("anc", r"absolute neutrophil count|\banc\b|neutrophils?(?: count)?|\bagc\b|absolute granulocyte"),
    ("platelets", r"(?<!anti)(?<!anti-)platelets?(?: count)?(?!\s*(?:therapy|agents?|drugs?|inhibitors?|aggregation))|\bplt\b"),
    ("hemoglobin", r"ha?emoglobin|\bhgb\b|\bhb\b"),
    ("wbc", r"white blood cells?(?: count)?|\bwbc\b|leukocytes?(?: count)?"),
    ("lymphocytes", r"lymphocytes?(?: count)?|\balc\b"),
    ("creatinine_clearance", r"creatinine clearance|\bcrcl\b|\bcr ?cl\b|\bclcr\b"),
    ("egfr", r"estimated glomerular filtration rate|glomerular filtration rate|\begfr\b(?!\s*(?:mutation|exon|-?mutant|positive|negative|amplif|tki|inhibitor))|\bgfr\b"),
    ("creatinine", r"serum creatinine|creatinine(?!\s*clearance)|\bscr\b"),
    ("bilirubin", r"(?:total |serum )?bilirubin|\btbili\b"),
    ("alt", r"alanine (?:amino)?transaminase|alanine aminotransferase|\balt\b|\bsgpt\b"),
    ("ast", r"aspartate (?:amino)?transaminase|aspartate aminotransferase|\bast\b|\bsgot\b"),
    ("alt_ast", r"transaminases|aminotransferases|liver enzymes"),
    ("alkaline_phosphatase", r"alkaline phosphatase|\balp\b"),
    ("albumin", r"(?:serum )?albumin(?!uria)"),
    ("inr", r"\binr\b|international normali[sz]ed ratio"),
    ("aptt", r"\baptt\b|\bptt\b|partial thromboplastin"),
    ("hba1c", r"hba1c|\ba1c\b|glycated ha?emoglobin|glycosylated ha?emoglobin|ha?emoglobin a1c"),
    ("glucose", r"fasting (?:plasma |blood )?glucose|\bfpg\b|blood glucose|plasma glucose"),
    ("ldl", r"ldl(?:-c)?|low[- ]density lipoprotein"),
    ("triglycerides", r"triglycerides?|\btg\b"),
    ("potassium", r"potassium|\bk\+"),
    ("sodium", r"sodium|\bna\+"),
    ("calcium", r"calcium"),
    ("magnesium", r"magnesium"),
    ("tsh", r"\btsh\b|thyroid[- ]stimulating hormone"),
    ("psa", r"\bpsa\b|prostate[- ]specific antigen"),
    ("testosterone", r"testosterone"),
    ("cd4", r"\bcd4\+?(?: (?:t[- ]cell )?count)?"),
    ("hiv_viral_load", r"hiv[- ]1? rna|viral load"),
    ("lvef", r"left ventricular ejection fraction|\blvef\b|ejection fraction"),
    ("qtc", r"\bqtc[fb]?\b|qt interval|corrected qt"),
    ("fev1", r"\bfev1\b|\bfev 1\b|forced expiratory volume"),
    ("dlco", r"\bdlco\b|diffusing capacity"),
    ("systolic_bp", r"systolic(?: blood pressure)?|\bsbp\b"),
    ("diastolic_bp", r"diastolic(?: blood pressure)?|\bdbp\b"),
    ("bmi", r"\bbmi\b|body mass index"),
    ("weight", r"body weight|\bweigh(?:t|s|ing)\b"),
    ("heart_rate", r"heart rate|\bpulse\b"),
    ("oxygen_saturation", r"oxygen saturation|\bspo2\b|\bsao2\b"),
    ("ferritin", r"ferritin"),
    ("vitamin_d", r"vitamin d|25-?oh"),
    ("uacr", r"albumin[- ]to[- ]creatinine|\buacr\b|\bacr\b"),
    ("fsh", r"follicle[- ]stimulating hormone(?: \(fsh\))?(?: levels?)?|\bfsh\b(?: levels?)?"),
    ("afp", r"alpha[- ]?fetoprotein|\bafp\b"),
    ("troponin", r"(?:cardiac )?troponin [it]?|troponin"),
    ("pao2", r"\bpao2\b"),
    ("paco2", r"\bpaco2\b"),
    ("mmse", r"\bmmse\b(?: score)?|mini[- ]mental state(?: examination)?(?: \(mmse\))?(?: score)?"),
    ("moca", r"\bmoca\b(?: score)?|montreal cognitive assessment(?: \(moca\))?(?: score)?"),
    ("iq", r"\b(?:estimated |full[- ]scale )?iq\b"),
    ("madrs", r"\bmadrs\b(?: total)?(?: score)?|montgomery[- ][aå]sberg depression rating scale(?: \(madrs\))?(?: total)?(?: score)?"),
    ("hamd", r"\bham-?d(?:17|-17)?\b(?: total)?(?: score)?|hamilton (?:rating scale for )?depression(?: rating scale)?(?: \(ham-?d\))?(?: total)?(?: score)?"),
    ("panss", r"\bpanss\b(?: total)?(?: score)?"),
    ("ybocs", r"\b(?:cy-?)?y-?bocs\b(?: total)?(?: score)?|yale-brown obsessive compulsive scale(?: \([^)]{0,12}\))?(?: total)?(?: score)?"),
    ("edss", r"\bedss\b(?: score)?|expanded disability status scale(?: \(edss\))?(?: score)?"),
]
MEAS_RX = [(k, re.compile(p, re.I)) for k, p in MEASURES]
UNIT_RX = re.compile(r"^\s*(x\s*10\^?\s*\d+\s*/\s*[lμu]l?|×\s*10\^?\s*\d+\s*/\s*[lμu]l?|10\^?\s*\d+\s*/\s*[lμu]l?|/\s*(?:mm3|mm\^?3|µl|ul|μl|mcl|l)|cells?\s*/\s*(?:mm3|µl|ul|μl|mcl)|"
                     r"gm?\s*/\s*dl|gm?\s*/\s*l|mg\s*/\s*dl|mmol\s*/\s*l|µmol\s*/\s*l|umol\s*/\s*l|μmol\s*/\s*l|mg\s*/\s*l|ml\s*/\s*min(?:\s*/\s*1\.73\s*m\s*\^?2)?|"
                     r"mmhg|mm hg|ms(?:ec)?\b|%|kg\s*/\s*m\s*\\?\^?\s*2|kg/m²|kg\s*m\s*-\s*2|kg\s*/\s*m\s*sq|kilo-?grams?\s+per\s+(?:square\s+)?met(?:er|re)s?(?:\s+squared)?|kg\b|lbs?\b|bpm|beats|iu\s*/\s*l|u\s*/\s*l|ng\s*/\s*ml|pg\s*/\s*ml|miu\s*/\s*m?l|copies\s*/\s*ml)", re.I)


def measurements(text):
    """Every threshold stated for a known measure: [{field, op, value, (value2), unit}] in reading order."""
    cand = [(name, m.start(), m.end()) for name, rx in MEAS_RX for m in rx.finditer(text)]
    cand.sort(key=lambda h: (-(h[2] - h[1]), h[1]))         # longest name first: "hemoglobin A1c" is HbA1c, not haemoglobin
    hits = []
    for name, s, e in cand:
        if not any(s < b and a < e for _, a, b in hits):      # no overlap with a name already taken
            hits.append((name, s, e))
    hits.sort(key=lambda h: h[1])
    out, pending = [], []
    for i, (name, a, b) in enumerate(hits):
        stop = hits[i + 1][1] if i + 1 < len(hits) else len(text)
        win = text[b:min(stop, b + 90)]
        if i + 1 < len(hits) and re.fullmatch(r"[\s,/&()]*(?:and|or|and/or)?[\s,/&()]*(?:serum|total|levels?)?\s*", text[b:stop], re.I):
            pending.append(name)                            # "AST and ALT <= 2.5 x ULN": the threshold that follows applies to both
            continue
        win = re.split(r"[;]|\band\b(?=\s*(?:[a-z]+\s+){0,3}(?:count|level|value))", win)[0]
        c = _threshold(win)
        if c:
            two = _second(win, c)
            for n in pending + [name]:
                out.append({**c, "field": n, **({"unit": two["unit"]} if two and not c["unit"] else {})})
                if two:
                    out.append({**two, "field": n})
        pending = []
    return out


_SECOND = re.compile(r"^[^<>≤≥;:()]{0,24}?\b(?:and/or|or|and|but)\b\s*(?:is\s+|are\s+|a\s+)?" + OP_RX.pattern, re.I)


def _second(win, c):
    """The other side of a two-sided limit named once: "BMI < 18 or > 35 kg/m2", "HbA1c >= 7% and <= 10%". Only the
    opposite side, joined straight on, in the same unit or none ("< 10 g/dL or > 3 transfusions" has no second limit)."""
    m = OP_RX.search(win)
    if not m or c["op"] not in ("<", "<=", ">", ">="):
        return None
    s = _SECOND.match(win[m.end():])
    if not s:
        return None
    op = op_of(s.group(1))
    if op not in ("<", "<=", ">", ">=") or op[0] == c["op"][0]:
        return None
    try:
        v = _f(s.group(2))
    except ValueError:
        return None
    rest = win[m.end() + s.end():]
    u = _unit(rest)
    if (u and c["unit"] and u != c["unit"]) or re.match(r"\s*(?:consecutive\s+)?(?:days?|weeks?|months?|years?|hours?|times|episodes?)\b", rest, re.I) \
            or (u and not c["unit"] and not re.search(r"[/%\d]|uln|mmhg|bpm|kg|beats", u, re.I)):
        return None
    if not u and re.match(r"\s*(?!(?:with|within|when|from|before|prior|after|during|confirmed|despite|while|unless|based|using|measured|despite|over|respectively|that|than|will|were|where|this|male|female|beats|percent|units?)\b)[a-z]{4,}", rest, re.I):
        return None                                         # a count of something else
    return {"op": op, "value": v, "unit": u or c["unit"]}


def _threshold(win):
    m = OP_RX.search(win)
    if m and m.start() <= 40:
        op = op_of(m.group(1))
        try:
            v = _f(m.group(2))
        except ValueError:
            return None
        rest = win[m.end():]
        if op == "=":
            r2 = re.match(r"\s*(?:-|–|to)\s*" + NUM, rest)
            if r2:
                return {"op": "between", "value": v, "value2": _f(r2.group(1)), "unit": _unit(rest[r2.end():])}
            post = re.match(r"\s*(?:[^\s,;]{0,12}\s*){0,2}(or (?:more|greater|higher|above|over)|or (?:less|lower|below))", rest)   # "of 9 g/dL or more"
            if not post:
                return None
            op = ">=" if re.search(r"more|greater|higher|above|over", post.group(1)) else "<="
        return {"op": op, "value": v, "unit": _unit(rest)}
    r = RANGE_RX.search(win)
    if r and r.start() <= 25:
        return {"op": "between", "value": _f(r.group(1)), "value2": _f(r.group(2)), "unit": _unit(win[r.end():])}
    p = POST_RX.search(win)
    if p and p.start() <= 25:
        op = ">=" if re.search(r"more|greater|higher|above|over|older", p.group(2)) else "<="
        return {"op": op, "value": _f(p.group(1)), "unit": _unit(win[p.end(1):])}
    return None


def canon_unit(u):
    """One spelling per unit: x10^9/l for 'x 109/L', '×10^9/L', 'G/L'-style counts are left as written; µl, μl, mcl -> ul; mm^3 -> mm3; msec -> ms."""
    u = (u or "").lower().replace("×", "x").replace(" ", "")
    u = u.replace("\\^", "^")                                     # AACT escapes the caret: kg/m\^2
    if u.startswith("kilogram") or u in ("kgm-2", "kg/msq"):
        return "kg/m2"
    u = re.sub(r"x10\^?9", "x10^9", u)
    u = re.sub(r"x10\^?3", "x10^3", u)
    u = re.sub(r"(?:µ|μ|mc)l", "ul", u).replace("mm^3", "mm3").replace("kg/m²", "kg/m2").replace("kg/m^2", "kg/m2").replace("msec", "ms").replace("gm/", "g/")
    u = u.replace("1.73m^2", "1.73m2").replace("1.73m²", "1.73m2")
    return u


def _unit(rest):
    if ULN_RX.match(rest.strip()[:40]) or re.match(r"\s*(?:x|×|times)\s*(?:the\s+)?(?:institutional\s+)?(?:uln|upper)", rest, re.I):
        return "xULN"
    u = UNIT_RX.match(rest)
    return canon_unit(u.group(1)) if u else ""


AGE_RANGE = [re.compile(r"(?:aged?|ages|between the ages of)\s*:?\s*(?:of\s*|ranging\s*(?:from\s*)?|range\s*)?(?:between\s*)?(\d{1,2})\s*(?:years?\s*)?(?:-|–|to|and|through)\s*(\d{1,3})\s*(?:years|yrs|y\b)?", re.I),
             re.compile(r"\b(\d{1,2})\s*(?:years?\s*)?(?:-|–|to|through|thru)\s*(\d{1,3})\s*(?:years|yrs)\s*(?:of age|old)?", re.I),
             re.compile(r"\bbetween\s*(\d{1,2})\s*(?:years?\s*)?(?:and|-|–|to)\s*(\d{1,3})\s*(?:years|yrs)", re.I)]
_GE, _GT, _LE, _LT = (r"≥|>=|=>|>_|> ?or ?=|at least|minimum(?: of)?|from", r">|over|older than|greater than|above|more than",
                      r"≤|<=|=<|<_|< ?or ?=|up to|maximum(?: of)?|no older than", r"<|under|younger than|less than|below")
AGE_OP = re.compile(r"(" + "|".join([_GE, _LE, _GT, _LT]) + r")\s*(?:or equal to\s*)?(?:the age of\s*)?(\d{1,3})\s*(?:years?|yrs?\b|y\b)?", re.I)
AGE_POST = re.compile(r"\b(\d{1,3})\s*(?:years|yrs)?\s*(?:of age|old)?\s*(?:or|and)\s*(older|over|above|more|younger|under|below|less)\b(?!\s*(?:than\s*)?\d)", re.I)   # not "under 20 or over 80"
AGE_PLUS = re.compile(r"\b(\d{1,2})\s*\+")
AGE_BARE = re.compile(r"(?:aged?|age:?)\s*(\d{1,2})\s*(?:years|yrs)(?!\s*(?:-|–|to|and|or))", re.I)


AGE_GATE = re.compile(r"\bage[ds]?\b|\bages\b|years?[- ]old|years of age|\byo\b|\b\d{1,2}\s*\+|^\W*(?:[≥>≤<]=?\s*)?\d{1,3}\s*(?:-|–|to)?\s*\d{0,3}\s*(?:years|yrs)\b[\W\w]{0,25}$"
                      r"|\b\d{1,3}\s*(?:years|yrs)\s*(?:or|and)\s*(?:older|above|over|younger|under)|\b\d{1,3}\s*(?:and|or)\s*(?:older|younger)\b"
                      r"|\b\d{1,2}\s*(?:-|–|to)\s*\d{1,3}\s*(?:years?|yrs)\b(?!\s*(?:ago|since|after|before|prior|duration|of (?:disease|diagnosis|follow)))"
                      r"|\b(?:older|younger) than\s*\d{1,3}\b|\b(?:over|under|from|above)\s*\d{1,3}\s*(?:years|yrs)\b(?!\s*(?:ago|since|after|before|prior|duration|of (?:disease|diagnosis|follow)))", re.I)


def _age_op(word):
    w = word.lower()
    for op, p in ((">=", _GE), ("<=", _LE), (">", _GT), ("<", _LT)):
        if re.fullmatch(p, w, re.I):
            return op
    return None


def age_bounds(text):
    """-> [(op, years)] as written: 'aged 18-65' -> [(>=,18),(<=,65)]; 'under 18' -> [(<,18)]."""
    for rx in AGE_RANGE:
        m = rx.search(text)
        if m and int(m.group(1)) < int(m.group(2)) <= 120:
            return [(">=", float(m.group(1))), ("<=", float(m.group(2)))]
    out = []
    for m in AGE_OP.finditer(text):
        v = int(m.group(2))
        before, after = text[max(0, m.start() - 25):m.start()], text[m.end():m.end() + 12]
        if re.match(r"\s*(?:months?|weeks?|days?|hours?|mo\b|wk)", after, re.I) or re.search(r"gestation|post-?menstrual|corrected|bone age|disease|pain|duration|history|since|diagnos", before, re.I):
            continue                                        # "gestational age >= 32 weeks", "pain >= 3 months" are not the person's age in years
        if (not re.search(r"years?\b|yrs?\b|\by\b", m.group(0), re.I) and not re.search(r"\bage[ds]?\b|\bages\b", before, re.I)
                and not re.match(r"(?:older|younger) than", m.group(1), re.I)):
            continue
        if 0 < v <= 120:
            out.append((_age_op(m.group(1)), float(v)))
    for m in AGE_POST.finditer(text):
        out.append((">=" if m.group(2).lower() in ("older", "over", "above", "more") else "<=", float(m.group(1))))
    if not out:
        m = AGE_PLUS.search(text) or AGE_BARE.search(text)
        if m:
            out.append((">=", float(m.group(1))))
    return out


SEX_F = re.compile(r"\b(?:female|women|woman|girls?|mothers?|pregnant)\b(?!\s*(?:partner|of childbearing|or male|and male|subjects of childbearing))", re.I)
SEX_M = re.compile(r"\b(?:male|men|man|boys?)\b(?!\s*(?:partner|or female|and female))", re.I)
ONLY = re.compile(r"\bonly\b|\bexclusively\b|^\s*(?:healthy\s+)?(?:fe)?males?\b|^\s*(?:wo)?men\b|post-?menopausal women|premenopausal women", re.I)


REPRO = re.compile(r"pregnan|contracept|childbearing|child-bearing|child bearing|steril|menopaus(?!al women\b)|abstain|abstinen|birth control|lactat|breast-?feed|\bhcg\b|fertile|condom|wocbp|partner", re.I)
SEX_ONLY_SHORT = re.compile(r"^\s*(?:(?:healthy|adult|post-?menopausal|pre-?menopausal|peri-?menopausal|pregnant)\s+)*(?:fe)?males?\b|^\s*(?:(?:healthy|adult|post-?menopausal|pre-?menopausal)\s+)*(?:wo)?men\b"
                            r"|^\s*(?:pre-?|post-?|peri-?)menopausal women\b", re.I)


def sex_of(text, section):
    """Only a criterion that is itself a sex restriction counts: "Female", "Women aged 40 to 75", "Postmenopausal women", "Male patients only".
    Sentences about contraception or pregnancy name a sex without restricting the trial to it."""
    if section != "inclusion" or REPRO.search(text):
        return None
    f, m = bool(SEX_F.search(text)), bool(SEX_M.search(text))
    if re.search(r"(?:male|men)\s+(?:and|or|&|/)\s+(?:fe)?male|(?:women|female)\s+(?:and|or|&|/)\s+(?:men|male)|both (?:sexes|genders)|either sex|any gender", text, re.I):
        return "all"
    only = re.search(r"\bonly\b|\bexclusively\b", text, re.I) or (SEX_ONLY_SHORT.match(text) and len(text.split()) <= 12)
    if f and not m and only:
        return "female"
    if m and not f and only:
        return "male"
    return None


PERF = [("ecog", re.compile(r"(?:ecog|eastern cooperative oncology group(?:\s*\(ecog\))?|who(?=\s*(?:performance|ps\b))|zubrod|\bgog\b|gynecologic oncology group(?:\s*\(gog\))?|"
                            r"\bcalgb\b|cancer and leukemia group b(?:\s*\(calgb\))?|\bswog\b)(?:\s*performance)?(?:\s*status)?(?:\s*\(?ps\)?)?(?:\s*score)?(?:\s*of)?\s*"
                            r"(?:(≤|<=|<|of|=|:|less than or equal to|no (?:more|greater) than|up to)\s*)?([0-4])(?:\s*(?:-|–|to|or|,)\s*([0-4]))?(?:\s*(?:-|–|to|or|,)\s*([0-4]))?", re.I)),
        ("karnofsky", re.compile(r"(?:karnofsky|karnowsky|\bkps\b|lansky)(?:\s*performance)?(?:\s*status)?(?:\s*\(?kps\)?)?(?:\s*score)?(?:\s*of)?\s*"
                                 r"(≥|>=|>|at least|of|=|:|greater than or equal to|greater than|more than|above)?\s*(\d{2,3})\s*%?", re.I))]


def performance(text):
    out = []
    m = PERF[0][1].search(text)
    if m:
        vals = [int(x) for x in m.groups()[1:] if x is not None]
        if vals:
            op = m.group(1)
            v = max(vals) - (1 if op == "<" and len(vals) == 1 else 0)
            out.append({"field": "ecog", "op": "<=", "value": float(v), "unit": ""})
    m = PERF[1][1].search(text)
    if m:
        g = (m.group(1) or "").lower()
        out.append({"field": "karnofsky", "op": ">" if g in (">", "greater than", "more than", "above") else ">=", "value": float(m.group(2)), "unit": "%"})
    return out


LIFE = re.compile(r"(?:life expectancy|expected to (?:live|survive)|expected survival|survival)\s*(?:of\s*)?(?:(?:≥|>=|>|at least|more than|greater than|longer than|of at least|exceeding)\s*)?(\d{1,2})\s*(weeks?|months?|years?)", re.I)
_TN = r"(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|twelve)\s*-?\s*(days?|weeks?|wks?|months?|mos?\b|years?|yrs?|hours?|hrs?)\b"
TIME = re.compile(r"(?:within|in|during|for at least|for|at least|less than|more than|greater than|longer than|>|<|≥|≤|past|last)\s*"
                  r"(?:(?:the|approximately|about|approx\.?|last|past|prior|previous|preceding|next|recent)\s+)*" + _TN + r"(?!\s*(?:of age|old)\b)", re.I)
TIME_POST = re.compile(r"(?<![\w.])" + _TN + r"(?=\s*(?:prior|before|preceding|ago|of (?:screening|randomi|enrol|study (?:entry|start)|the first|first)|from (?:screening|randomi|enrol)))", re.I)
WORDNUM = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "twelve": 12}
TO_DAYS = {"d": 1, "w": 7, "m": 30.4, "y": 365.25, "h": 1 / 24}


def time_windows(text):
    out, seen = [], set()
    for rx in (TIME, TIME_POST):
        for m in rx.finditer(text):
            if m.start(1) in seen:
                continue
            seen.add(m.start(1))
            n = m.group(1).lower()
            n = WORDNUM.get(n, None) if not n.isdigit() else int(n)
            if n is None:
                continue
            if m.group(2)[0].lower() == "y" and n >= 12 and re.search(r"\bage[ds]?\b|\bold\b|\badults?\b", text, re.I) and not re.search(r"within|prior|before|ago|past|last", m.group(0), re.I):
                continue                                    # "at least 18 years of age" is an age, not a time window
            out.append(round(n * TO_DAYS[m.group(2)[0].lower()], 1))
    return out


BP_RX = re.compile(r"(?:blood pressure|\bbp\b)[^0-9<>≤≥]{0,25}?(" + "|".join(p for _, p in OPS[:4]) + r")?\s*(\d{2,3})\s*/\s*(\d{2,3})\s*(?:mm\s*hg)?", re.I)
BMI_RX = re.compile(r"(?:bmi|body mass index)[^0-9]{0,90}?(\d{2}(?:\.\d)?)\s*(?:kg/m2|kg/m²|kg/m\^2)?\s*(?:-|–|to|and)\s*(\d{2}(?:\.\d)?)", re.I)


BMI_PCT = re.compile(r"percentile|centile|%ile|\bz[- ]?scores?\b|\bsds\b|standard deviation score", re.I)
BMI_DROPPED = {"n": 0}                                         # values outside 10-80 kg/m2 seen and dropped


def _bmi_fix(cons, text):
    """Percentile and z-score BMI are their own fields (no pool checks them); BMI outside 10-80 kg/m2 is not BMI;
    a BMI limit is always in kg/m2."""
    out = []
    pct = BMI_PCT.search(text)
    for c in cons:
        if c["field"] != "bmi":
            out.append(c)
            continue
        vals = [c["value"]] + ([c["value2"]] if c.get("value2") is not None else [])
        if pct:
            z = re.search(r"\bz[- ]?scores?\b|\bsds\b|standard deviation score", text, re.I)
            if z and all(abs(v) <= 5 for v in vals):
                out.append({**c, "field": "bmi_z", "unit": "sd"})
                continue
            if all(re.search(rf"\b{v:g}\s*(?:st|nd|rd|th)\b|\b{v:g}\s*(?:st|nd|rd|th)?\s*(?:percentile|centile|%ile)", text, re.I) for v in vals):
                out.append({**c, "field": "bmi_percentile", "unit": "percentile"})
                continue
        if not all(10 <= v <= 80 for v in vals):
            BMI_DROPPED["n"] += 1
            continue
        out.append({**c, "unit": "kg/m2"})
    bv = {(c["value"], c.get("value2")) for c in out if c["field"] == "bmi"}
    out = [c for c in out if not (c["field"] == "weight" and (c["value"], c.get("value2")) in bv and c.get("unit") in ("kg/m2", "kg", ""))]   # 'Normal-weight (BMI 18.5-25)': the BMI limit, read twice
    pv = {c["value"] for c in out if c["field"] == "bmi_percentile"}
    out = [c for c in out if not (c["field"] == "age" and c["value"] in pv and re.search(r"for[- ]age", text, re.I))]   # 'BMI-for-age < 5th percentile' is not an age limit
    seen, uniq = set(), []
    for c in out:                                              # 'body mass index (BMI) > 50' names the measure twice: one limit, not two
        k = (c["field"], c["op"], c["value"], c.get("value2"), c.get("unit"))
        if c["field"].startswith("bmi") and k in seen:
            continue
        seen.add(k)
        uniq.append(c)
    return uniq


_CRX = {k: rx for k, _, rx in CATEGORIES}


def _left(cat, text, words):
    """True when category `cat` still matches with `words` taken out of the text."""
    return bool(_CRX[cat].search(re.sub(words, " ", text, flags=re.I)))


def _qualified(cats, text):
    """In an allergy criterion the allergen adds no medication kind and 'history of' no condition;
    in a pregnancy or contraception criterion the words that describe it add no consent, disease-feature or procedure kind."""
    drop = set()
    if "allergy" in cats:
        if "condition" in cats and not _left("condition", text, r"\bhistory of\b"):
            drop.add("condition")
    if "reproductive" in cats:
        if "consent_capacity" in cats and not re.search(r"\b(?:consent|assent|guardian|capacity|comply|compliance)\b", text, re.I):
            drop.add("consent_capacity")
        if "disease_characteristics" in cats and not _left("disease_characteristics", text, r"\b(?:positive|negative)\b"):
            drop.add("disease_characteristics")
        if "surgery_procedure" in cats and not _left("surgery_procedure", text, r"\bimplant\w*|\bdevices?\b|\bsteril\w*"):
            drop.add("surgery_procedure")
    return [c for c in cats if c not in drop]


def label(text, section):
    """One criterion -> dict with direction, categories, constraints and flags."""
    cats = [k for k, _, rx in CATEGORIES if rx.search(text)]
    if "malignancy_history" in cats and section == "inclusion" and "condition" in cats and not re.search(r"other|prior|previous|second", text, re.I):
        cats.remove("malignancy_history")
    if "measurement" in cats and "condition" in cats and not re.search(r"\b(?:disease|disorder|syndrome|diagnos|history)\b", text, re.I):
        cats.remove("condition")                              # "creatinine clearance < 30" is a measurement, not a condition
    cats = _qualified(cats, text)
    d = direction(section, text)
    cons = measurements(text) + performance(text)
    for op, v in (age_bounds(text) if "age" in cats and AGE_GATE.search(text) else []):
        cons.append({"field": "age", "op": op, "value": v, "unit": "years"})
    bp = BP_RX.search(text)
    if bp and not any(c["field"] in ("systolic_bp", "diastolic_bp") for c in cons):
        op = op_of(bp.group(1)) if bp.group(1) else None
        if op and op != "=":
            cons.append({"field": "systolic_bp", "op": op, "value": float(bp.group(2)), "unit": "mmhg"})
            cons.append({"field": "diastolic_bp", "op": op, "value": float(bp.group(3)), "unit": "mmhg"})
    if "other_study" in cats and re.search(r"(?:administered|used|given|tested) in this (?:study|trial)|\bthis (?:study|trial)'s\b|\bof the study (?:drug|product|vaccine)", text, re.I) \
            and not re.search(r"\b(?:other|another)\b[^.;]{0,30}\b(?:trial|study|studies|investigational)|participat\w* in (?:a|any|an)\b(?!\s*study[- ]specific)|enrolled in", text, re.I):
        cats.remove("other_study")
    b = BMI_RX.search(text)
    if b and not any(c["field"] == "bmi" for c in cons):
        cons.append({"field": "bmi", "op": "between", "value": float(b.group(1)), "value2": float(b.group(2)), "unit": "kg/m2"})
    cons = _bmi_fix(cons, text)
    le = LIFE.search(text) if "life_expectancy" in cats else None
    if le:
        cons.append({"field": "life_expectancy", "op": ">=", "value": float(le.group(1)), "unit": le.group(2).rstrip("s").lower() + "s"})
    sx = sex_of(text, section)
    if sx and sx != "all":
        cons.append({"field": "sex", "op": "==", "value": sx, "unit": ""})
    for c in cons:
        c["applies"] = d                                     # "excludes": the constraint describes who is excluded
    flags = [k for k, rx in FLAGS if rx.search(text)]
    double_neg = section == "exclusion" and bool(NEG_LEAD.match(text))
    return {"direction": d, "categories": cats, "constraints": cons, "flags": flags, "windows_days": time_windows(text), "double_negative": double_neg,
            "vague": "investigator_judgement" in cats}


# -- main topic -------------------------------------------------------------------------------------------------------
# The ten topic groups an author sees. A line's internal categories stay as they are (pools, limits, flags and the risk links read them);
# the page shows the main topic, plus a second only when the line sets a limit on a second group.

TOPIC_GROUPS = [
    ("who", "Age, sex or healthy volunteers", ["age", "sex", "healthy"]),
    ("condition", "Condition, diagnosis or disease features", ["condition", "disease_characteristics", "infection", "malignancy_history", "cardiovascular", "hepatic_renal",
                                                               "psychiatric_cognitive"]),
    ("treatment", "Past or current treatment", ["prior_treatment", "concomitant_medication"]),
    ("measure", "Lab value, vital sign, body measure or performance", ["measurement", "vital_body", "performance_status", "life_expectancy"]),
    ("reproductive", "Pregnancy, breastfeeding or contraception", ["reproductive"]),
    ("substance", "Alcohol, drugs or tobacco", ["substance_use"]),
    ("allergy", "Allergy or contraindication", ["allergy"]),
    ("procedure", "Surgery, procedure, device or imaging", ["surgery_procedure"]),
    ("consent", "Consent, language, logistics or investigator judgement", ["consent_capacity", "language_literacy", "logistics_access", "investigator_judgement", "vulnerable_legal"]),
    ("other_study", "Other studies or investigational products", ["other_study"]),
]
TOPIC_LABEL = {g: lab for g, lab, _ in TOPIC_GROUPS}
KIND_TO_TOPIC = {k: g for g, _, ks in TOPIC_GROUPS for k in ks}
_TOPIC_KINDS = {g: ks for g, _, ks in TOPIC_GROUPS}
_SUBJECT_FIRST = ("other_study", "allergy", "reproductive", "substance")   # a line about these is about them, whatever else it names
_WEAK = {  # words that make a group match without naming its subject
    "treatment": r"\bprior\b|\bprevious(?:ly)?\b|\breceived\b|\bha(?:s|ve) had\b|\bundergone\b|\bfailed\b|\bfailure of\b|\bexposure to\b|\bna[iï]ve\b|"
                 r"\btaking\b|\bcurrent(?:ly)?\b|\bconcurrent\b|\bconcomitant\b|\btreated with\b|\bpretreated\b",
    "condition": r"\bdiagnos\w*|\bconfirmed\b|\bdocumented\b|\bhistory of\b|\bsuffer\w*|\b(?:patients?|subjects?|participants?) with\b|\bconditions?\b|"
                 r"\billness(?:es)?\b|\bcriteria for\b|\bsevere\b|\bmoderate\b|\bmild\b|\bpositive\b|\bnegative\b|\bscore\b|\bclass(?:ification)?\b|\bgrade\b|\bstage\b|\bfailure\b",
}
_TOPIC_FIELDS = {"who": ("age", "sex")}                                     # limits that belong to a group other than measure


def _topic_of_field(f):
    for g, fs in _TOPIC_FIELDS.items():
        if f in fs:
            return g
    return "measure"


def _first(g, text):
    """Where a group's own words first appear (weak words left out); None when only weak words match."""
    t = re.sub(_WEAK[g], lambda m: " " * len(m.group(0)), text, flags=re.I) if g in _WEAK else text
    pos = [m.start() for k in _TOPIC_KINDS[g] for m in [_CRX[k].search(t)] if m]
    return min(pos) if pos else None


TOPIC_GROUPS_KINDS = [(g, ks) for g, _, ks in TOPIC_GROUPS]


def main_topics(text, section, lab=None):
    """The line's main topic group, plus a second only when that group has a limit of its own. [] when no group matches."""
    lab = lab or label(text, section)
    present = [g for g, _, ks in TOPIC_GROUPS if set(lab["categories"]) & set(ks)]
    if len(present) <= 1:
        return present
    limited = []
    for c in lab["constraints"]:
        g = _topic_of_field(c["field"])
        if g in present and g not in limited:
            limited.append(g)
    main = next((g for g in _SUBJECT_FIRST if g in present), None)
    if main is None and "measure" in limited:
        main = "measure"
    if main is None:
        cand = [(p, g) for g in ("condition", "treatment", "procedure", "measure") if g in present for p in [_first(g, text)] if p is not None]
        if cand:
            main = min(cand)[1]
    if main is None:                                                     # no group names its subject: the demographic or consent line it is
        order = ("who", "consent") if "who" in limited else ("consent", "who")
        main = next((g for g in order if g in present), None) or next(g for g in ("condition", "treatment", "procedure", "measure") if g in present)
    out = [main]
    second = next((g for g in limited if g != main), None)
    if second:
        out.append(second)
    return out


def _one(cs):
    """(min, max) from the age constraints of ONE criterion. 'over 18' and '> 18' are read as 18, as sponsors and the registry use them;
    'under 65' and '< 65' as 64. In an exclusion, '< 18' means min 18 and '>= 81' means max 80."""
    lo = hi = None
    for c in cs:
        v, op = c["value"], c["op"]
        if c.get("applies") != "excludes":
            if op in (">=", ">"):
                lo = v if lo is None else max(lo, v)
            elif op in ("<=", "<"):
                w = v - 1 if op == "<" else v
                hi = w if hi is None else min(hi, w)
        else:
            if op in ("<", "<="):
                w = v + 1 if op == "<=" else v
                lo = w if lo is None else max(lo, w)
            elif op in (">=", ">"):
                w = v - 1 if op == ">=" else v
                hi = w if hi is None else min(hi, w)
    return lo, hi


def eligible_age(per_criterion):
    """(min, max) for a trial. per_criterion: a list of constraint lists, one per criterion (or one flat list for a single criterion).
    Inclusion criteria are alternatives when several state ages (strata: '18-59 for A', '60 or older for B'), so their range is the union;
    exclusion criteria then narrow it."""
    if per_criterion and isinstance(per_criterion[0], dict):
        per_criterion = [per_criterion]
    inc, exc = [], []
    for cs in per_criterion:
        cs = [c for c in cs if c["field"] == "age"]
        if not cs:
            continue
        (exc if cs[0].get("applies") == "excludes" else inc).append(_one(cs))
    lo = min((a for a, _ in inc if a is not None), default=None)
    hi = None if any(b is None for _, b in inc) else max((b for _, b in inc), default=None)
    for a, b in exc:
        if a is not None:
            lo = a if lo is None else max(lo, a)
        if b is not None:
            hi = b if hi is None else min(hi, b)
    return lo, hi


def label_text(text, registry=True):
    """Whole eligibility text -> list of labelled criteria."""
    out = []
    heading, i = "", 0
    for sec, depth, body in split(text, registry):
        if depth == -1:
            heading = body
            continue
        out.append({"idx": i, "section": sec, "depth": depth, "heading": heading, "text": body, **label(body, sec)})
        i += 1
    return out
