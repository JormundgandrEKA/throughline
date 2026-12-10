// Throughline's rules of thumb. Rough, illustrative starting points that a site adjusts to its own experience;
// to be replaced by measured figures where those earn their place (docs/THROUGHLINE.md).
const GUIDE = {
  weeksPerMonth: 4.33,
  targetLoad: 0.85,                // keep 15% of research hours free for the unexpected
  // share of the site's patients with the condition that pass a criterion of this kind, when the sponsor gives no better figure
  kindRates: { age: 0.9, diagnosis: 0.3, biomarker: 0.4, labs: 0.8, function: 0.75, medication: 0.85, history: 0.6, comorbidity: 0.9, other: 0.8 },
  kindLabels: { age: 'Age', diagnosis: 'Diagnosis', biomarker: 'Biomarker', labs: 'Labs', function: 'Function', medication: 'Medicine', history: 'History', comorbidity: 'Other illness', other: 'Other' },
  // the order matters: the first kind whose words match wins
  kindWords: [
    ['function', /ecog|karnofsky|performance status|ambulat/i],
    ['age', /\bage\b|aged|years old|\b1[89] or older|\badults?\b/i],
    ['biomarker', /pd-l1|egfr|\balk\b|ros1|her2|eosinophil|mutation|express|biomarker|tumou?r proportion|genotyp/i],
    ['labs', /hba1c|\banc\b|platelet|creatinine|bilirubin|\bast\b|\balt\b|haemoglobin|hemoglobin|\blab|organ function|mg\/dl|mmol/i],
    ['medication', /medic|drug|inhibitor|steroid|insulin|agonist|biologic|antibod|prior .*(therapy|treatment)|taking|on .*therapy/i],
    ['history', /smok|exacerbation|past year|in the past|weight|pack-year|stable|history of .*(fall|admission)/i],
    ['diagnosis', /diagnos|confirmed|stage|severe|bmi|moderate|documented/i],
    ['comorbidity', /disease|metasta|infection|cancer|failure|impairment|autoimmune|pregnan|history of/i],
  ],
  goLower: 0.4,                    // a realistic number at or above this share of the ask: offer it; below: decline or negotiate
  agree: 0.45,                     // approached and eligible on paper -> agree to consent
  screenFail: 0.3,                 // consented -> fail screening on what the chart did not show
  competingShare: 0.5,             // each other enrolling trial in the same condition takes this much of a patient's 'turn'
  screeningHours: 1.5,             // coordinator hours per person screened
  adminHours: { Enrolling: 3, 'Start-up': 3, 'Follow-up': 1.5, Closed: 0 },   // coordinator hours a week per trial, beside visits
  piAdminHours: 1,
  nurseShare: 0.25,                // of visit hours, when the site has a research nurse
  startupWeeks: 13,                // regulatory start-up hours are spread over this many weeks
};

// Site setup vocabulary (step "Set up your site"). Facilities are counted; 0 means the site does not have it.
const SETUP = {
  days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  roles: ['Coordinator', 'Investigator', 'Research nurse', 'Regulatory', 'Data manager'],
  kinds: ['Academic unit', 'Community practice', 'Specialty clinic', 'Hospital research unit', 'Research network site'],
  certs: ['GCP', 'Consent', 'Phlebotomy', 'IATA shipping', 'Chemo infusion', 'ECG', 'Spirometry', 'Device training'],
  certHelp: { GCP: 'Good Clinical Practice training, needed by everyone on a trial', Consent: 'delegated to take informed consent', Phlebotomy: 'can draw blood',
    'IATA shipping': 'certified to ship biological samples as dangerous goods', 'Chemo infusion': 'can give infusions of anticancer drugs', ECG: 'can record ECGs',
    Spirometry: 'can run lung-function tests', 'Device training': 'trained on an investigational device' },
  facilities: ['Exam rooms', 'Infusion chairs', '-80 °C freezer', 'Centrifuge', 'Investigational pharmacy', 'CT/MRI access', 'Overnight beds', 'Spirometry lab', 'Sleep lab'],
};
