// Throughline's site generator: a realistic, fictional site with a few traps in it (schedules that never meet, a skill only one
// person holds, equipment the waiting request needs). Everything it makes is invented and opens in the setup editor.
'use strict';
const GEN = (() => {
  const FIRST = ['Amara', 'Ben', 'Carla', 'Dev', 'Elif', 'Femi', 'Greta', 'Hiro', 'Ines', 'Jonas', 'Kaya', 'Liam', 'Maya', 'Nikhil', 'Olga', 'Pablo', 'Quinn', 'Rania', 'Sven', 'Tara', 'Uma', 'Victor', 'Wen', 'Yusuf', 'Zoe', 'Aoife', 'Bilal', 'Chloé', 'Darius', 'Esther'];
  const LAST = ['Abara', 'Bergström', 'Castillo', 'Dunmore', 'Eze', 'Fischer', 'Gallo', 'Haddad', 'Ivanova', 'Jensen', 'Kowalski', 'Lindqvist', 'Moreau', 'Nakamura', 'Okoro', 'Patel', 'Quint', 'Rossi', 'Sandoval', 'Thorne', 'Ueda', 'Varga', 'Whitlow', 'Yilmaz', 'Zeller', 'Achebe', 'Byrne', 'Costa', 'Dahl', 'Ekström'];
  const TOWNS = ['Ashford Vale', 'Brennick', 'Calder Bay', 'Dunmere', 'Eastwick Hollow', 'Fernley', 'Glenhaven', 'Harrowgate', 'Iverton', 'Kestrel Point', 'Larkspur', 'Morrow Falls', 'Norbury', 'Oakmere', 'Pellingham', 'Ravensholm', 'Stillwater', 'Thornbury', 'Wexley'];
  const AREAS = [
    { area: 'Oncology', word: 'Cancer', conds: { 'Breast cancer': [500, 1600], 'Lung cancer': [300, 1000], 'Colorectal cancer': [250, 700], 'Prostate cancer': [400, 1100], 'Multiple myeloma': [60, 200] },
      trials: [['Breast cancer', 'Adjuvant targeted therapy in early breast cancer'], ['Lung cancer', 'Second-line antibody-drug conjugate in NSCLC'], ['Colorectal cancer', 'Maintenance after first-line chemotherapy'], ['Prostate cancer', 'Radioligand therapy in metastatic prostate cancer'], ['Multiple myeloma', 'Bispecific antibody in relapsed myeloma']],
      req: { cond: 'Breast cancer', title: 'Oral SERD plus CDK4/6 inhibitor versus standard care in HR+/HER2- advanced breast cancer', visits: 2, ch: 6, ph: 1.5,
        crit: [['Women or men aged 18 or older', 'age', 0.99], ['Advanced HR-positive, HER2-negative breast cancer, no prior therapy for advanced disease', 'diagnosis', 0.12], ['ESR1 mutation detected in circulating tumour DNA', 'biomarker', 0.35], ['ECOG performance status 0 or 1', 'function', 0.75], ['Adequate organ function', 'labs', 0.85], ['No symptomatic brain metastases', 'comorbidity', 0.92]],
        certs: ['GCP', 'Consent', 'Phlebotomy', 'IATA shipping'], fac: ['-80 °C freezer', 'Centrifuge', 'CT/MRI access', 'Investigational pharmacy'] }, cert: 'Chemo infusion', fac: { 'Infusion chairs': [2, 10], 'CT/MRI access': [1, 1], 'Investigational pharmacy': [0, 1] } },
    { area: 'Cardiometabolic', word: 'Heart & Metabolic', conds: { 'Type 2 diabetes': [900, 3000], 'Hypertension': [2000, 6000], 'Heart failure': [200, 800], 'Obesity': [2500, 7000], 'Chronic kidney disease': [300, 1200] },
      trials: [['Type 2 diabetes', 'Once-weekly basal insulin in type 2 diabetes'], ['Hypertension', 'Triple single-pill combination in uncontrolled hypertension'], ['Heart failure', 'Oral sGC stimulator in heart failure with reduced ejection fraction'], ['Chronic kidney disease', 'Aldosterone synthase inhibitor in CKD']],
      req: { cond: 'Heart failure', title: 'Monthly injectable versus placebo in heart failure with preserved ejection fraction and obesity', visits: 1, ch: 3.5, ph: 0.75,
        crit: [['Age 40 or older', 'age', 0.97], ['Heart failure with ejection fraction 45% or more, NYHA class II-IV', 'diagnosis', 0.35], ['BMI 30 or more', 'diagnosis', 0.45], ['NT-proBNP above threshold at screening', 'labs', 0.55], ['No heart attack or stroke in the past 3 months', 'history', 0.9], ['eGFR 25 or more', 'labs', 0.85]],
        certs: ['GCP', 'Consent', 'Phlebotomy', 'ECG'], fac: ['Centrifuge', '-80 °C freezer', 'CT/MRI access'] }, cert: 'ECG', fac: { 'CT/MRI access': [0, 1], 'Overnight beds': [0, 0] } },
    { area: 'Respiratory', word: 'Lung', conds: { 'Asthma': [1200, 3500], 'COPD': [900, 2500], 'Bronchiectasis': [100, 400], 'Pulmonary fibrosis': [60, 250], 'Sleep apnea': [1200, 3500] },
      trials: [['COPD', 'Triple inhaler versus dual in COPD with exacerbations'], ['Asthma', 'Inhaled anti-TSLP in moderate asthma'], ['Bronchiectasis', 'DPP1 inhibitor in non-CF bronchiectasis'], ['Pulmonary fibrosis', 'Antifibrotic add-on in IPF']],
      req: { cond: 'COPD', title: 'Biologic every 4 weeks versus placebo in COPD with type 2 inflammation', visits: 1, ch: 4, ph: 0.75,
        crit: [['Age 40 to 85', 'age', 0.92], ['COPD with FEV1 30-70% predicted', 'diagnosis', 0.5], ['Two or more moderate or one severe exacerbation in the past year', 'history', 0.35], ['Blood eosinophils 300 per microlitre or more', 'biomarker', 0.3], ['On triple inhaled therapy for 3 months', 'medication', 0.5], ['Current or former smoker, 10 pack-years or more', 'history', 0.85]],
        certs: ['GCP', 'Consent', 'Spirometry', 'Phlebotomy', 'IATA shipping'], fac: ['Spirometry lab', '-80 °C freezer', 'Investigational pharmacy'] }, cert: 'Spirometry', fac: { 'Spirometry lab': [0, 1], 'Sleep lab': [0, 1] } },
    { area: 'Neurology', word: 'Brain Health', conds: { "Alzheimer's disease": [200, 700], 'Multiple sclerosis': [150, 500], "Parkinson's disease": [150, 450], 'Migraine': [800, 2500], 'Epilepsy': [250, 700] },
      trials: [['Multiple sclerosis', 'BTK inhibitor in relapsing MS'], ['Migraine', 'Oral CGRP antagonist for prevention'], ["Parkinson's disease", 'Continuous subcutaneous levodopa'], ['Epilepsy', 'Adjunctive therapy in focal seizures']],
      req: { cond: "Alzheimer's disease", title: 'Subcutaneous anti-amyloid antibody in early symptomatic Alzheimer\'s disease', visits: 2, ch: 5, ph: 1.5,
        crit: [['Age 55 to 85', 'age', 0.9], ['Mild cognitive impairment or mild dementia due to Alzheimer\'s disease', 'diagnosis', 0.4], ['Amyloid confirmed by PET or blood test', 'biomarker', 0.55], ['A study partner who sees them at least 10 hours a week', 'other', 0.7], ['MRI without more than 4 microbleeds', 'comorbidity', 0.8], ['No anticoagulant medicine', 'medication', 0.85]],
        certs: ['GCP', 'Consent', 'Phlebotomy', 'IATA shipping'], fac: ['CT/MRI access', 'Infusion chairs', '-80 °C freezer'] }, cert: 'Device training', fac: { 'CT/MRI access': [0, 1], 'Infusion chairs': [0, 3] } },
    { area: 'Rheumatology', word: 'Joint & Immune', conds: { 'Rheumatoid arthritis': [400, 1200], 'Psoriatic arthritis': [150, 500], 'Lupus': [60, 250], 'Gout': [600, 1800], 'Axial spondyloarthritis': [100, 350] },
      trials: [['Rheumatoid arthritis', 'Oral JAK inhibitor versus adalimumab'], ['Psoriatic arthritis', 'IL-23 antibody in active PsA'], ['Gout', 'Monthly urate-lowering infusion'], ['Axial spondyloarthritis', 'IL-17 inhibitor in non-radiographic axSpA']],
      req: { cond: 'Lupus', title: 'Anti-CD38 antibody added to standard care in active lupus', visits: 2, ch: 5, ph: 1.25,
        crit: [['Age 18 to 70', 'age', 0.95], ['Systemic lupus for at least 6 months, meeting 2019 classification criteria', 'diagnosis', 0.85], ['Active disease: SLEDAI-2K score 6 or more', 'diagnosis', 0.35], ['Positive anti-dsDNA or low complement', 'biomarker', 0.6], ['No active lupus nephritis', 'comorbidity', 0.75], ['No B-cell depleting therapy in the past year', 'medication', 0.85]],
        certs: ['GCP', 'Consent', 'Phlebotomy', 'Chemo infusion'], fac: ['Infusion chairs', '-80 °C freezer', 'Centrifuge', 'Investigational pharmacy'] }, cert: 'Chemo infusion', fac: { 'Infusion chairs': [0, 4] } },
  ];
  const SPONSORS = ['Aldren Therapeutics', 'Brightwater Bio', 'Calloway Pharma', 'Dovetail Medicines', 'Everline Biologics', 'Fennick Health', 'Granite Bay Pharma', 'Holloway Life Sciences'];
  const CROS = ['Kestrel Clinical', 'Meridian Research Partners', 'Northbound CRO', ''];
  let rnd = Math.random;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const between = (a, b) => a + rnd() * (b - a);
  const int = (a, b) => Math.round(between(a, b));
  const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const days = n => SETUP.days.slice(0, 5).filter(d => shuffle(SETUP.days.slice(0, 5)).slice(0, n).includes(d));
  const isoD = d => d.toISOString().slice(0, 10);
  const addD = (d, n) => new Date(d.getTime() + n * 86400000);
  const mondayOf = d => addD(d, -((d.getDay() + 6) % 7));

  function weekly(start, perMonth, sf, until, slump) {
    const log = [];
    for (let d = mondayOf(start); d <= until; d = addD(d, 7)) {
      let rate = perMonth / 4.33;
      if (slump && d >= slump) rate *= 0.3;
      let enrolled = 0;
      for (let k = 0; k < 4; k++) if (rnd() < rate / 4) enrolled++;
      const failed = Math.max(0, Math.round(enrolled * sf / (1 - sf) + (rnd() - 0.5)));
      if (enrolled + failed) log.push({ week: isoD(d), screened: enrolled + failed, failed, enrolled });
    }
    return log;
  }

  function site(todayIso, mode) {                  // mode 'easy': a well-staffed site with no snags and a modest ask
    const easy = mode === 'easy';
    const today = new Date(todayIso + 'T00:00:00');
    const A = pick(AREAS), town = pick(TOWNS), kind = pick(SETUP.kinds);
    const big = kind === 'Academic unit' || kind === 'Hospital research unit' ? 1.4 : kind === 'Community practice' ? 0.7 : 1;
    const names = shuffle(FIRST).map((f, i) => `${f} ${shuffle(LAST)[i % LAST.length]}`);
    let n = 0;
    const staff = [], person = (role, hours, share, ds, certs) => { staff.push({ id: 's' + (++n), name: (role === 'Investigator' ? 'Dr. ' : '') + names[n], role, hours, research_share: r2(share), days: ds, certs }); return staff[staff.length - 1]; };
    const r2 = x => Math.round(x * 20) / 20;
    const pis = easy ? 2 : int(1, 2), crcs = easy ? int(2, 3) : int(1, 3);
    for (let i = 0; i < pis; i++) person('Investigator', 40, easy ? between(0.3, 0.45) : between(0.15, 0.35), days(easy ? int(3, 5) : int(1, 3)), ['GCP', 'Consent']);
    for (let i = 0; i < crcs; i++) person('Coordinator', easy ? 37.5 : pick([37.5, 37.5, 30, 24, 20]), easy ? between(0.85, 1) : between(0.6, 1), days(easy ? 5 : int(3, 5)), shuffle(['GCP', 'Consent', 'Phlebotomy', 'IATA shipping', A.cert]).slice(0, int(2, 4)).concat(['GCP']).filter((c, i, a) => a.indexOf(c) === i));
    if (easy || rnd() < 0.7) person('Research nurse', 37.5, between(0.3, 0.8), days(int(2, 5)), ['GCP', 'Phlebotomy', A.cert].concat(rnd() < 0.5 ? ['ECG'] : []).filter((c, i, a) => a.indexOf(c) === i));
    if (rnd() < 0.65) person('Regulatory', pick([37.5, 20, 15]), 1, days(int(2, 5)), ['GCP']);
    const facilities = Object.fromEntries(SETUP.facilities.map(f => [f, 0]));
    facilities['Exam rooms'] = Math.max(1, Math.round(int(1, 4) * big));
    facilities['Centrifuge'] = rnd() < 0.85 ? 1 : 0;
    facilities['-80 °C freezer'] = rnd() < 0.6 ? 1 : 0;
    for (const [f, [a, b]] of Object.entries(A.fac)) facilities[f] = int(a, b);
    const population = Object.fromEntries(Object.entries(A.conds).map(([c, [a, b]]) => [c, Math.round(int(a, b) * big / 10) * 10]));
    const coords = staff.filter(p => p.role === 'Coordinator'), invs = staff.filter(p => p.role === 'Investigator');
    const trials = shuffle(A.trials).slice(0, easy ? int(1, 2) : int(2, 4)).map(([cond, title], i) => {
      const months = int(9, 18), target = int(6, 20), started = int(2, months - 1), start = mondayOf(addD(today, -started * 30.4));
      const status = rnd() < 0.15 ? 'Follow-up' : 'Enrolling';
      const pace = easy ? pick([1.1, 1]) : pick([1.1, 1, 0.9, 0.55]);
      return { id: 't' + (i + 1), name: title.split(' ').filter(w => w.length > 3)[0].toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) + '-' + int(1, 9), title, sponsor: pick(SPONSORS), phase: pick(['2', '3', '3']), condition: cond,
        status, start: isoD(start), enroll_end: isoD(addD(start, months * 30.4)), target, visits_per_month: pick([0.5, 1, 1, 1.5, 2]), coord_hours_per_visit: r2(between(2.5, 6)), pi_hours_per_visit: r2(between(0.4, 1.2)),
        treatment_months: int(6, 18), coordinator: pick(coords).id, investigator: pick(invs).id, log: weekly(start, target / months * pace, between(0.25, 0.5), today, pace < 0.6 ? null : rnd() < 0.25 ? addD(today, -int(60, 120)) : null) };
    });
    const R = A.req, pop = population[R.cond];
    const request = { id: 'r1', name: (pick(['APEX', 'HORIZON', 'SUMMIT', 'ATLAS', 'BEACON', 'CREST', 'MERIDIAN', 'VECTOR'])) + '-' + R.cond.split(' ')[0].slice(0, 2).toUpperCase(),
      title: R.title, sponsor: pick(SPONSORS), cro: pick(CROS), phase: '3', condition: R.cond, ask: easy ? int(3, 6) : int(4, 14), months: int(9, 15),
      start: isoD(addD(today, int(60, 120))), due: isoD(addD(today, int(6, 21))), visits_per_month: R.visits, coord_hours_per_visit: R.ch, pi_hours_per_visit: R.ph, startup_hours: int(60, 140),
      criteria: R.crit.map(([text, kind, rate]) => ({ text, kind, rate })), needs: { certs: R.certs, facilities: R.fac } };
    if (easy) {                                    // every certificate the request needs held by the coordinators and nurse; every facility present
      for (const p of staff) if (p.role === 'Coordinator' || p.role === 'Research nurse') p.certs = [...new Set([...p.certs, ...R.certs])];
      for (const f of R.fac) facilities[f] = Math.max(1, facilities[f] || 0);
    }
    const snags = easy ? [] : shuffle(['apart', 'nocert', 'nofac', 'thin']).slice(0, 2);          // two snags worth finding
    const special = R.certs.filter(c => c !== 'GCP' && c !== 'Consent');
    if (snags.includes('apart')) {                // a part-time investigator whose days never meet the coordinator's on one trial
      const t = trials[0], c = staff.find(p => p.id === t.coordinator);
      if (c.days.length >= 5) c.days = ['Mon', 'Tue', 'Wed'];
      const i = person('Investigator', 40, 0.1, SETUP.days.slice(0, 5).filter(d => !c.days.includes(d)), ['GCP', 'Consent']);
      t.investigator = i.id;
    }
    if (snags.includes('nocert') && special[0]) for (const p of staff) p.certs = p.certs.filter(x => x !== special[0]);
    if (snags.includes('thin') && special[special.length - 1]) { const c = special[special.length - 1]; for (const p of staff) p.certs = p.certs.filter(x => x !== c); coords[0].certs.push(c); }
    if (snags.includes('nofac')) facilities[R.fac[0]] = 0;
    const short = `${town} ${A.word}`;
    return { id: '', name: `${short} Research ${pick(['Centre', 'Unit', 'Clinic', 'Institute'])}`, short, kind, place: `${town}, ${pick(['a market town', 'a coastal city', 'a commuter suburb', 'a regional centre'])}`,
      story: `A ${kind.toLowerCase()} running ${A.area.toLowerCase()} trials. Generated by Throughline: every person, trial and request here is invented.`,
      demo: easy ? 'A generated site with staff, training and equipment in place and a modest ask: Enrollment Analysis should come out at or near Go.' : 'A generated site with two hidden snags in staff, training or equipment: Site setup\'s notices and Work & Scheduling\'s pointers find them.',
      today: todayIso, generated: true, setup_done: false, staff, facilities, population, trials, requests: [request] };
  }
  return { site, areas: AREAS.map(a => a.area) };
})();

// Plausible feasibility requests for a site: drawn from the conditions the site sees, written the way sponsors write them,
// with asks that range from comfortable to impossible. Everything is invented.
GEN.request = (() => {
  const rnd = Math.random, pick = a => a[Math.floor(rnd() * a.length)], int = (a, b) => Math.round(a + rnd() * (b - a)), between = (a, b) => a + rnd() * (b - a);
  const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const low = s => s.replace(/^[A-Z](?=[a-z])/, x => x.toLowerCase());
  const AREA = {
    Oncology: { re: /cancer|carcinoma|myeloma|lymphoma|leuk|melanoma|tumou?r|sarcoma/i,
      drugs: ['An antibody-drug conjugate', 'A bispecific T-cell engager', 'An oral targeted inhibitor', 'A PD-1 plus novel checkpoint combination', 'A radioligand therapy', 'A personalised cancer vaccine with PD-1'],
      comp: ["investigator's choice of chemotherapy", 'standard of care', 'placebo plus standard therapy'], visits: [1.5, 3], ch: [5, 8], ph: [1, 2], tm: [12, 24], phase: ['2', '3', '3'],
      certs: ['Phlebotomy', 'IATA shipping', 'Chemo infusion', 'ECG'], fac: ['Infusion chairs', '-80 °C freezer', 'Centrifuge', 'CT/MRI access', 'Investigational pharmacy'],
      dx: c => [[`Confirmed advanced or metastatic ${low(c)}, after at least one prior line of therapy`, between(.15, .3)], [`Newly diagnosed ${low(c)}, no prior systemic treatment`, between(.08, .2)], [`${c} that has come back after surgery or radiotherapy`, between(.1, .22)]],
      bio: ['Tumour positive for the target marker on central testing', 'Specific gene alteration found in tumour or blood', 'PD-L1 expression of 1% or more'],
      pool: [['ECOG performance status 0 or 1', 'function', .75], ['Measurable disease by RECIST 1.1', 'diagnosis', .7], ['Adequate bone marrow, liver and kidney function', 'labs', .82], ['No untreated or symptomatic brain metastases', 'comorbidity', .9],
        ['No prior treatment with a drug of the same class', 'medication', .8], ['Tumour tissue available, archival or fresh biopsy', 'other', .75], ['No other cancer in the past 3 years', 'history', .92], ['No autoimmune disease needing treatment in the past 2 years', 'comorbidity', .9], ['Life expectancy of at least 12 weeks', 'function', .9]] },
    Cardiometabolic: { re: /diabet|hypert|obes|heart|cardi|kidney|lipid|cholest|atrial|metabolic|fatty liver|mash|nash/i,
      drugs: ['A once-weekly injectable', 'An oral small molecule', 'A twice-yearly siRNA', 'A dual incretin agonist', 'A monthly antibody'],
      comp: ['placebo', 'placebo on top of standard care', 'an approved comparator'], visits: [0.7, 1.5], ch: [2.5, 4.5], ph: [0.4, 0.8], tm: [12, 36], phase: ['2', '3', '3', '3'],
      certs: ['Phlebotomy', 'ECG', 'IATA shipping'], fac: ['Centrifuge', '-80 °C freezer', 'CT/MRI access'],
      dx: c => [[`${c} diagnosed at least 6 months ago`, between(.5, .8)], [`${c} not controlled on current treatment`, between(.25, .45)], [`${c} with established heart or blood vessel disease`, between(.15, .3)]],
      bio: ['HbA1c between 7.0% and 10.5%', 'LDL cholesterol above 2.6 mmol/L on statin', 'Lipoprotein(a) of 175 nmol/L or more', 'NT-proBNP above threshold at screening'],
      pool: [['BMI 27 or more', 'diagnosis', .6], ['eGFR 30 or more', 'labs', .88], ['No heart attack, stroke or unstable angina in the past 3 months', 'history', .9], ['Stable dose of current medicines for 3 months', 'medication', .8],
        ['No insulin treatment', 'medication', .75], ['No planned heart procedure', 'history', .93], ['Not pregnant or planning pregnancy', 'other', .95], ['No active liver disease other than fatty liver', 'comorbidity', .92]] },
    Respiratory: { re: /asthma|copd|lung disease|bronch|fibrosis|apnea|apnoea|cough|pulmonary/i,
      drugs: ['A biologic every 4 weeks', 'An inhaled anti-inflammatory', 'An oral antifibrotic', 'A biologic every 8 weeks', 'An inhaled triple therapy'],
      comp: ['placebo', 'placebo on top of standard inhalers', 'current standard therapy'], visits: [0.7, 1.5], ch: [3.5, 5], ph: [0.5, 0.9], tm: [12, 13], phase: ['2', '3', '3'],
      certs: ['Spirometry', 'Phlebotomy', 'IATA shipping'], fac: ['Spirometry lab', '-80 °C freezer', 'Investigational pharmacy', 'Sleep lab'],
      dx: c => [[`${c} confirmed by a specialist, at least 12 months ago`, between(.55, .8)], [`Moderate to severe ${low(c)} despite standard treatment`, between(.2, .4)], [`Two or more flare-ups needing steroids in the past year`, between(.25, .4)]],
      bio: ['Blood eosinophils 300 per microlitre or more', 'FeNO 25 ppb or more', 'FEV1 between 30% and 80% of predicted'],
      pool: [['Current or former smoker, 10 pack-years or more', 'history', .7], ['Never smoked or quit over a year ago', 'history', .8], ['On stable inhaled treatment for 3 months', 'medication', .75], ['No other major lung disease', 'comorbidity', .88],
        ['Able to do spirometry correctly', 'function', .9], ['No chest infection in the past 4 weeks', 'history', .9], ['No biologic treatment in the past 6 months', 'medication', .85]] },
    Neurology: { re: /alzheimer|parkinson|sclerosis|migraine|epilep|dementia|stroke|neuropath|als\b|huntington/i,
      drugs: ['A subcutaneous antibody', 'An oral disease-modifying drug', 'A continuous infusion', 'A gene-silencing therapy', 'A device-delivered therapy'],
      comp: ['placebo', 'an approved active comparator', 'standard of care'], visits: [1, 2], ch: [4, 6.5], ph: [0.8, 1.5], tm: [12, 24], phase: ['2', '3'],
      certs: ['Phlebotomy', 'IATA shipping', 'Device training', 'ECG'], fac: ['CT/MRI access', 'Infusion chairs', '-80 °C freezer', 'Centrifuge'],
      dx: c => [[`${c} diagnosed by a neurologist under current criteria`, between(.5, .75)], [`Early ${low(c)}, mild symptoms only`, between(.2, .4)], [`${c} with ongoing symptoms despite two prior treatments`, between(.2, .35)]],
      bio: ['Amyloid or tau confirmed by PET or blood test', 'Specific gene variant confirmed', 'Brain MRI meeting entry criteria'],
      pool: [['A study partner who can attend visits', 'other', .7], ['No other serious neurological disease', 'comorbidity', .88], ['MRI with no more than 4 microbleeds', 'comorbidity', .82], ['Stable doses of symptom medicines for 2 months', 'medication', .78],
        ['Able to have MRI scans', 'function', .9], ['No anticoagulant medicine', 'medication', .85], ['No suicidal thoughts in the past 6 months', 'history', .95]] },
    Rheumatology: { re: /arthritis|lupus|gout|spondyl|psoria|vasculitis|sjogren|sjögren|scleroderma/i,
      drugs: ['An oral JAK inhibitor', 'A subcutaneous IL-23 antibody', 'An anti-CD38 antibody', 'A monthly infusion', 'An oral TYK2 inhibitor'],
      comp: ['placebo', 'adalimumab', 'standard care'], visits: [1, 2], ch: [3.5, 5.5], ph: [0.6, 1.2], tm: [12, 13], phase: ['2', '3', '3'],
      certs: ['Phlebotomy', 'IATA shipping', 'Chemo infusion'], fac: ['Infusion chairs', '-80 °C freezer', 'Centrifuge', 'Investigational pharmacy'],
      dx: c => [[`${c} meeting current classification criteria for at least 6 months`, between(.6, .85)], [`Active ${low(c)} despite at least one prior treatment`, between(.25, .45)], [`Active ${low(c)} after failing a biologic`, between(.12, .25)]],
      bio: ['Positive rheumatoid factor or anti-CCP', 'Raised CRP at screening', 'Positive anti-dsDNA or low complement'],
      pool: [['On stable methotrexate for 3 months', 'medication', .55], ['No tuberculosis, active or untreated latent', 'comorbidity', .93], ['No serious infection in the past 3 months', 'history', .92], ['No prior treatment with a drug of the same class', 'medication', .8],
        ['No other inflammatory joint disease', 'comorbidity', .9], ['Adequate blood counts and liver tests', 'labs', .88]] },
    General: { re: /./,
      drugs: ['An oral once-daily medicine', 'A monthly injection', 'A new formulation of an approved drug', 'A digital therapeutic with medication'],
      comp: ['placebo', 'standard of care'], visits: [0.7, 1.5], ch: [2.5, 4.5], ph: [0.4, 0.8], tm: [6, 12], phase: ['2', '3', '4'],
      certs: ['Phlebotomy', 'ECG'], fac: ['Centrifuge', '-80 °C freezer'],
      dx: c => [[`${c} diagnosed at least 6 months ago`, between(.5, .8)], [`${c} not well controlled on current treatment`, between(.25, .45)]],
      bio: ['Screening blood test above threshold'],
      pool: [['No serious uncontrolled illness', 'comorbidity', .88], ['Stable medicines for 3 months', 'medication', .8], ['Adequate kidney and liver function', 'labs', .88], ['Not pregnant or planning pregnancy', 'other', .95], ['Able to attend all visits', 'other', .85]] },
  };
  const SPONSORS = ['Aldren Therapeutics', 'Brightwater Bio', 'Calloway Pharma', 'Dovetail Medicines', 'Everline Biologics', 'Fennick Health', 'Granite Bay Pharma', 'Holloway Life Sciences', 'Ostrava Biologics', 'Nordlake Pharma', 'Arlo Biotherapeutics', 'Quillon Medical'];
  const CROS = ['Kestrel Clinical', 'Meridian Research Partners', 'Northbound CRO', 'Halden Trials', '', ''];
  const NAMES = ['APEX', 'HORIZON', 'SUMMIT', 'ATLAS', 'BEACON', 'CREST', 'MERIDIAN', 'VECTOR', 'TIDEWATER', 'KESTREL', 'LANTERN', 'ORBIT', 'PINNACLE', 'RIDGE', 'SOLACE', 'TRELLIS', 'VANTAGE', 'ZENITH'];
  const areaOf = c => Object.values(AREA).find(a => a.re.test(c));
  const ages = [['Age 18 or older', .99], ['Age 18 to 75', .9], ['Age 40 to 80', .8], ['Age 50 or older', .7], ['Age 18 to 65', .8]];
  const iso = d => d.toISOString().slice(0, 10), add = (d, n) => new Date(d.getTime() + n * 86400000);
  return function request(site, todayIso) {
    const pop = site.population || {}, conds = Object.keys(pop);
    if (!conds.length) return null;
    let x = rnd() * conds.reduce((a, c) => a + Math.sqrt(pop[c]), 0), cond = conds[0];
    for (const c of conds) { x -= Math.sqrt(pop[c]); if (x <= 0) { cond = c; break; } }
    const A = areaOf(cond), today = new Date(todayIso + 'T00:00:00');
    const [age, ageRate] = pick(ages), [dx, dxRate] = pick(A.dx(cond));
    const crit = [{ text: age, kind: 'age', rate: ageRate }, { text: dx, kind: 'diagnosis', rate: +dxRate.toFixed(2) }];
    if (rnd() < 0.55) crit.push({ text: pick(A.bio), kind: 'biomarker', rate: +between(.25, .6).toFixed(2) });
    for (const [text, kind, rate] of shuffle(A.pool).slice(0, int(3, 5))) crit.push({ text, kind, rate: +Math.min(.99, rate * between(.9, 1.08)).toFixed(2) });
    const months = pick([6, 9, 12, 12, 15, 18]);
    const fit = crit.reduce((a, c) => a * c.rate, 1) * 0.45 * 0.7 * (pop[cond] || 0) * months / 12;
    const ask = Math.max(2, Math.min(30, Math.round(fit * pick([0.4, 0.7, 1, 1.4, 2, 3.5]))));
    const drug = pick(A.drugs), comp = pick(A.comp), phase = pick(A.phase);
    const r1 = v => Math.round(v * 2) / 2, q = v => Math.round(v * 4) / 4;
    return { name: pick(NAMES) + '-' + (rnd() < 0.5 ? int(1, 9) : cond.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase()),
      title: `${drug} versus ${comp} in ${phase === '2' ? 'adults with ' : ''}${low(cond)}`, sponsor: pick(SPONSORS), cro: pick(CROS), phase, condition: cond,
      ask, months, start: iso(add(today, int(50, 150))), due: iso(add(today, int(5, 25))), received: iso(add(today, -int(0, 4))),
      visits_per_month: r1(between(...A.visits)) || 0.5, coord_hours_per_visit: r1(between(...A.ch)), pi_hours_per_visit: q(between(...A.ph)), treatment_months: int(...A.tm), startup_hours: int(60, 140),
      criteria: crit, needs: { certs: ['GCP', 'Consent', ...shuffle(A.certs).slice(0, int(1, 3))], facilities: shuffle(A.fac).slice(0, int(1, 3)) }, source: 'simulated' };
  };
})();

// A simulated request written out as a sponsor's feasibility questionnaire, for trying the reader on.
GEN.questionnaire = r => {
  const long = s => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const every = Math.max(1, Math.round(4.33 / Math.max(0.2, r.visits_per_month)));
  const inc = [], exc = [];
  for (const c of r.criteria) {
    const m = c.text.match(/^No (?:other )?(.*)$/);
    if (m) exc.push(m[1][0].toUpperCase() + m[1].slice(1)); else inc.push(c.text);
  }
  return [`SITE FEASIBILITY QUESTIONNAIRE`, ``,
    `Protocol number: ${r.name}`, `Study title: ${r.title}`, `Sponsor: ${r.sponsor}`, r.cro ? `CRO: ${r.cro}` : null, `Phase: ${r.phase}`, `Indication: ${r.condition}`, ``,
    `Planned number of patients per site: ${r.ask}`,
    `The enrolment period is expected to last ${r.months} months. Study visits every ${every} weeks during treatment; treatment period ${r.treatment_months} months.`,
    `Estimated coordinator time per visit: ${r.coord_hours_per_visit} hours. Estimated investigator time per visit: ${r.pi_hours_per_visit} hours.`,
    `Please return this questionnaire by ${long(r.due)}. First patient in: ${long(r.start)}.`, ``,
    `5.1 Inclusion Criteria`, ...inc.map((t, i) => `${i + 1}. ${t}`), ``,
    `5.2 Exclusion Criteria`, ...(exc.length ? exc : ['Participation in another interventional study in the past 30 days']).map((t, i) => `${i + 1}. ${t}`), ``,
    `5.3 Lifestyle Considerations`, `Participants should keep their usual diet and activity during the study.`].filter(x => x !== null).join('\n');
};

// Fictional recruitment pools: identified candidate lists as a site would pull them from its records (problem list, last labs,
// performance status). Seeded, so a site's demo lists come out the same each time. Every person is invented.
GEN.pool = (() => {
  const seeded = seed => { let a = 0; for (const ch of String(seed)) a = (a * 31 + ch.charCodeAt(0)) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const FIRST_F = ['Ada', 'Beatriz', 'Carmen', 'Dilnoza', 'Eleanor', 'Fatima', 'Grace', 'Hana', 'Irene', 'Joan', 'Keiko', 'Leila', 'Margaret', 'Nadia', 'Olivia', 'Priya', 'Rosa', 'Sofia', 'Teresa', 'Valentina', 'Wanjiru', 'Yara', 'Zofia', 'Agnes', 'Bridget', 'Chiara', 'Dorothy', 'Esme', 'Freya', 'Gloria'];
  const FIRST_M = ['Abdul', 'Bruno', 'Callum', 'Diego', 'Emeka', 'Frank', 'George', 'Hamza', 'Ivan', 'James', 'Kwame', 'Luis', 'Martin', 'Nikos', 'Oscar', 'Pavel', 'Raj', 'Samuel', 'Tomasz', 'Umar', 'Victor', 'Walter', 'Xavier', 'Yusuf', 'Arthur', 'Bernard', 'Colin', 'Dmitri', 'Edward', 'Felix'];
  const LAST = ['Adeyemi', 'Baker', 'Chen', 'Dubois', 'Evans', 'Fernandes', 'Gallagher', 'Hussain', 'Ibrahim', 'Jovanovic', 'Kowalczyk', 'Lindgren', 'Murphy', 'Nguyen', 'Okafor', 'Petrov', 'Quinn', 'Rahman', 'Silva', 'Tanaka', 'Usman', 'Varga', 'Walsh', 'Xu', 'Yamamoto', 'Zielinski', 'Abbott', 'Brennan', 'Costa', 'Doyle', 'Ekwueme', 'Fischer', 'Grant', 'Holm', 'Iqbal', 'Kaur', 'Larsen', 'Mensah', 'Novak', "O'Brien"];
  const PROF = [   // condition pattern -> age mean/sd, share female, ECOG mix, lab shifts, extra flag rates
    [/breast cancer/i, { age: [58, 12], f: .99, onc: 1 }], [/prostate/i, { age: [70, 8], f: 0, onc: 1 }], [/lung cancer/i, { age: [68, 9], f: .45, onc: 1, smoke: .35 }],
    [/cancer|myeloma|lymphoma|leuk|melanoma/i, { age: [66, 11], f: .48, onc: 1 }], [/obes/i, { age: [47, 13], f: .6, bmi: 36 }], [/diabet/i, { age: [60, 11], f: .45, a1c: 7.9, bmi: 32 }],
    [/hypert/i, { age: [62, 12], f: .5, bmi: 30 }], [/heart failure/i, { age: [72, 10], f: .45, hf: 1 }], [/kidney/i, { age: [66, 12], f: .45, ckd: 1 }],
    [/copd/i, { age: [67, 9], f: .45, fev1: 52, smoke: .38 }], [/asthma/i, { age: [44, 16], f: .58, fev1: 74, eos: 1 }], [/fibrosis/i, { age: [71, 8], f: .3, fev1: 68 }],
    [/bronchiectasis/i, { age: [63, 13], f: .65, fev1: 70 }], [/apn/i, { age: [54, 12], f: .35, bmi: 33 }], [/alzheimer|dementia/i, { age: [76, 7], f: .62 }],
    [/sclerosis/i, { age: [42, 11], f: .72 }], [/parkinson/i, { age: [70, 9], f: .4 }], [/migraine/i, { age: [39, 12], f: .78 }], [/epilep/i, { age: [40, 16], f: .48 }],
    [/rheumatoid|psoria|spondyl/i, { age: [55, 13], f: .65 }], [/lupus/i, { age: [41, 12], f: .9 }], [/gout/i, { age: [61, 12], f: .2 }], [/./, { age: [55, 15], f: .5 }]];
  const FLAGS = [['current_smoker', .17], ['other_malignancy', .05], ['heart_failure', .04], ['myocardial_infarction', .04], ['stroke', .03], ['diabetes', .11], ['renal_impairment', .06],
    ['hepatic_impairment', .02], ['psychiatric_illness', .07], ['autoimmune', .04], ['active_infection', .02], ['hiv', .005], ['hepatitis_b', .008], ['hepatitis_c', .01],
    ['organ_transplant', .004], ['seizure_epilepsy', .012], ['substance_use_disorder', .03], ['uncontrolled_hypertension', .08], ['coronary_heart_disease', .07]];
  const RECORDED = ['age', 'sex', 'ecog', 'anc', 'platelets', 'hemoglobin', 'creatinine', 'egfr', 'alt', 'ast', 'bilirubin', 'hba1c', 'bmi', 'fev1', 'ldl', 'pregnant_or_breastfeeding', ...FLAGS.map(x => x[0])];
  return function pool(site, cond, n, seedKey, name) {
    const rnd = seeded(seedKey), pick = a => a[Math.floor(rnd() * a.length)];
    const norm = (m, s) => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return m + s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    const P = PROF.find(([rx]) => rx.test(cond))[1], others = Object.keys(site.population || {}).filter(c => c !== cond);
    const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d, clip = (x, a, b) => Math.max(a, Math.min(b, x));
    const today = new Date((site.today || '2026-12-10') + 'T00:00:00');
    const people = [];
    for (let i = 0; i < n; i++) {
      const female = rnd() < P.f, age = Math.round(clip(norm(...P.age), 18, 95));
      const ecogMix = P.onc ? [.28, .42, .2, .1] : P.hf ? [.15, .45, .3, .1] : age > 75 ? [.35, .4, .18, .07] : [.65, .28, .06, .01];
      let x = rnd(), ecog = 0; while (ecog < 3 && x > ecogMix[ecog]) { x -= ecogMix[ecog]; ecog++; }
      const flags = FLAGS.filter(([f, p]) => rnd() < p * (f === 'current_smoker' && P.smoke ? P.smoke / .17 : f === 'heart_failure' && P.hf ? 0 : f === 'renal_impairment' && P.ckd ? 0 : 1) * (age > 65 && f !== 'current_smoker' ? 1.5 : 1)).map(([f]) => f);
      if (female && age < 46 && rnd() < .04) flags.push('pregnant_or_breastfeeding');
      if (P.hf) flags.push('heart_failure');
      if (P.ckd) flags.push('renal_impairment');
      const conds = [cond, ...others.filter(c => !(female ? /prostate/i : /breast|ovar|cervic|uter/i).test(c) && rnd() < .08)];
      if (P.onc && conds.slice(1).some(c => /cancer|myeloma|lymphoma|leuk|melanoma/i.test(c)) && !flags.includes('other_malignancy')) flags.push('other_malignancy');
      const sick = P.onc ? 1 : 0, ck = flags.includes('renal_impairment');
      const labs = {
        anc: round(clip(norm(sick ? 3.6 : 4.2, 1.7), 0.3, 12)), platelets: Math.round(clip(norm(sick ? 230 : 255, 75), 30, 600)), hemoglobin: round(clip(norm(sick ? 11.6 : 13.4, 1.6), 6.5, 17.5)),
        creatinine: round(clip(norm(ck ? 1.9 : 0.95, ck ? .5 : .25), 0.4, 5), 2), egfr: Math.round(clip(norm(ck ? 38 : 82 - (age - 50) * .6, ck ? 12 : 17), 8, 130)),
        alt: Math.round(clip(norm(26, 13), 6, 240)), ast: Math.round(clip(norm(25, 11), 8, 220)), bilirubin: round(clip(norm(.7, .3), .2, 4)),
        hba1c: round(clip(P.a1c ? norm(P.a1c, 1.2) : flags.includes('diabetes') ? norm(7.4, 1.1) : norm(5.6, .35), 4.5, 13)), bmi: round(clip(norm(P.bmi || 28, 5), 16, 60)),
        fev1: Math.round(clip(norm(P.fev1 || 94, P.fev1 ? 15 : 11), 18, 130)), ldl: round(clip(norm(2.9, .9), .8, 7)),
      };
      if (rnd() < .07) delete labs[pick(['alt', 'ast', 'bilirubin', 'creatinine', 'egfr', 'fev1', 'hba1c', 'ldl'])];   // gaps, as real lists have
      const seen = new Date(today.getTime() - Math.floor(rnd() * 365) * 86400000).toISOString().slice(0, 10);
      people.push({ id: 'p' + (i + 1), name: `${pick(female ? FIRST_F : FIRST_M)} ${pick(LAST)}`, age, sex: female ? 'female' : 'male', conditions: conds, ecog, labs, flags, last_seen: seen });
    }
    return { id: 'pool-' + String(seedKey).replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40), name: name || `${cond} clinic list`, condition: cond, source: 'Fictional list: problem list, last labs and performance status from the clinic\'s records, last 12 months', made: site.today, fictional: true, recorded: RECORDED, people };
  };
})();
