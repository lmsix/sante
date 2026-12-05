// Description des fiches : sert à générer les formulaires et les listes.
export const FREQUENCES = [
  { v: 'jour', l: 'Tous les jours' }, { v: 'semaine', l: 'Une fois par semaine' }, { v: 'mois', l: 'Une fois par mois' }, { v: 'besoin', l: 'Si besoin' }
];

export const MOMENTS = [
  { v: 'matin', l: 'Matin' }, { v: 'midi', l: 'Midi' }, { v: 'soir', l: 'Soir' },
  { v: 'coucher', l: 'Coucher' }, { v: 'besoin', l: 'Si besoin' }
];

export const TYPES_CONTACT = ['Médecin', 'Pharmacien·ne', 'Infirmier·ère', 'Kinésithérapeute', 'Dentiste', 'Sage-femme', 'Autre'];
export const TYPES_CENTRE = ['Laboratoire d’analyses', 'Centre d’imagerie médicale', 'Hôpital / clinique', 'Centre de vaccination', 'Pharmacie', 'Autre'];
export const TYPES_EXAMEN = ['Prise de sang', 'Analyse d’urine', 'Radiographie', 'Échographie', 'Scanner', 'IRM', 'ECG', 'Consultation', 'Intervention', 'Autre'];
export const VACCINS_COURANTS = ['Grippe', 'Covid-19', 'DTP (diphtérie, tétanos, polio)', 'Hépatite B', 'Pneumocoque', 'Zona', 'Méningocoque', 'ROR', 'Coqueluche', 'Fièvre jaune'];
export const RANGS = ['Dose unique', '1re dose', '2e dose', '3e dose', 'Rappel'];

export const SCHEMAS = {
  medecins: {
    titre: 'Médecins', singulier: 'médecin', icone: 'medecin',
    champs: [
      { k: 'nom', l: 'Nom', t: 'text', requis: true, aide: 'ex. Dr Martin Dupont' },
      { k: 'type', l: 'Type', t: 'select', options: TYPES_CONTACT, defaut: 'Médecin' },
      { k: 'specialite', l: 'Spécialité', t: 'text', liste: ['Médecin généraliste', 'Cardiologue', 'Dermatologue', 'Gastro-entérologue', 'Ophtalmologue', 'ORL', 'Pneumologue', 'Rhumatologue', 'Endocrinologue', 'Neurologue', 'Radiologue', 'Chirurgien', 'Urologue', 'Psychiatre'] },
      { k: 'traitant', l: 'Médecin traitant', t: 'bool' },
      { k: 'etablissement', l: 'Cabinet / établissement', t: 'text' },
      { k: 'adresse', l: 'Adresse', t: 'textarea' },
      { k: 'telephone', l: 'Téléphone', t: 'tel' },
      { k: 'email', l: 'E-mail', t: 'email' },
      { k: 'rpps', l: 'N° RPPS', t: 'text' },
      { k: 'notes', l: 'Notes', t: 'textarea', aide: 'secrétariat, délais de rendez-vous…' }
    ]
  },
  centres: {
    titre: 'Centres d’examen', singulier: 'centre', icone: 'centre',
    champs: [
      { k: 'nom', l: 'Nom', t: 'text', requis: true, aide: 'ex. Laboratoire Bois de Verrières' },
      { k: 'type', l: 'Type', t: 'select', options: TYPES_CENTRE, defaut: 'Laboratoire d’analyses' },
      { k: 'adresse', l: 'Adresse', t: 'textarea' },
      { k: 'telephone', l: 'Téléphone', t: 'tel' },
      { k: 'email', l: 'E-mail', t: 'email' },
      { k: 'site', l: 'Site internet ou espace patient', t: 'url' },
      { k: 'notes', l: 'Notes', t: 'textarea', aide: 'horaires, prise de rendez-vous…' }
    ]
  },
  medicaments: {
    titre: 'Médicaments', singulier: 'médicament', icone: 'pilule',
    champs: [
      { k: 'nom', l: 'Nom commercial', t: 'text', requis: true, aide: 'ex. Doliprane' },
      { k: 'generique', l: 'Nom générique (molécule)', t: 'text', aide: 'ex. paracétamol' },
      { k: 'dosage', l: 'Dosage', t: 'text', aide: 'ex. 1000 mg' },
      { k: 'forme', l: 'Forme', t: 'text', liste: ['comprimé', 'comprimé pelliculé', 'gélule', 'sachet', 'sirop', 'collyre', 'pommade', 'crème', 'gel', 'injectable', 'patch', 'spray'] },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ]
  },
  ordonnances: {
    titre: 'Ordonnances', singulier: 'ordonnance', icone: 'ordonnance',
    champs: [
      { k: 'date', l: 'Date de l’ordonnance', t: 'date', requis: true, defautAujourdhui: true },
      { k: 'medecinId', l: 'Médecin prescripteur', t: 'ref', ref: 'medecins' },
      { k: 'objet', l: 'Objet', t: 'text', aide: 'ex. traitement de fond, suite opératoire…' },
      { k: 'validite', l: 'Valable jusqu’au', t: 'date' },
      { k: 'renouvelable', l: 'Renouvelable', t: 'bool' },
      { k: 'bioIntitule', l: 'Examens à faire (ordonnance de biologie ou d’imagerie)', t: 'text', aide: 'ex. Bilan sanguin : NFS, créatinine, HbA1c (laisser vide s’il n’y en a pas)' },
      { k: 'bioRythme', l: 'Rythme des examens', t: 'select', options: ['', 'Une seule fois', 'Toutes les semaines', 'Tous les mois', 'Tous les 2 mois', 'Tous les 3 mois', 'Tous les 6 mois', 'Tous les ans'] },
      { k: 'bioDebut', l: 'Premier examen à faire vers le', t: 'date', aide: 'si l’ordonnance dit « dans 6 mois », « à 3 mois »… (sinon : date de l’ordonnance)' },
      { k: 'bioNombre', l: 'Nombre d’examens prévus', t: 'number', aide: 'ex. 12 pour un bilan par mois pendant un an' },
      { k: 'bioFin', l: 'Ou jusqu’au', t: 'date', aide: 'si l’ordonnance indique une date ou une durée plutôt qu’un nombre' },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ]
  },
  traitements: {
    titre: 'Traitements', singulier: 'traitement', icone: 'calendrier',
    champs: [
      { k: 'medicamentId', l: 'Médicament', t: 'ref', ref: 'medicaments', requis: true },
      { k: 'ordonnanceId', l: 'Ordonnance', t: 'ref', ref: 'ordonnances' },
      { k: 'posologie', l: 'Posologie (telle qu’écrite sur l’ordonnance)', t: 'textarea', aide: 'ex. 1 comprimé matin et soir pendant 5 jours' },
      { k: 'frequence', l: 'Fréquence', t: 'frequence', aide: 'par semaine : le même jour que le début ; par mois : le même jour du mois que le début' },
      { k: 'intervalle', l: 'Toutes les combien de semaines ou de mois', t: 'number', aide: '1 = chaque semaine ou chaque mois ; 2 = tous les 2 mois…' },
      { k: 'moments', l: 'Moments de prise', t: 'moments', aide: 'si rien n’est coché, la prise est placée le matin' },
      { k: 'debut', l: 'Début', t: 'date', defautAujourdhui: true },
      { k: 'fin', l: 'Fin', t: 'date', aide: 'vide = traitement au long cours' },
      { k: 'arrete', l: 'Traitement arrêté', t: 'bool' },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ]
  },
  examens: {
    titre: 'Examens et interventions', singulier: 'examen', icone: 'examen',
    champs: [
      { k: 'date', l: 'Date', t: 'date', requis: true, defautAujourdhui: true },
      { k: 'type', l: 'Type', t: 'select', options: TYPES_EXAMEN, defaut: 'Prise de sang' },
      { k: 'intitule', l: 'Intitulé', t: 'text', requis: true, aide: 'ex. Bilan lipidique, IRM du genou droit' },
      { k: 'prescripteurId', l: 'Prescrit par', t: 'ref', ref: 'medecins' },
      { k: 'centreId', l: 'Centre (laboratoire, imagerie, hôpital…)', t: 'ref', ref: 'centres' },
      { k: 'ordonnanceId', l: 'Ordonnance liée', t: 'ref', ref: 'ordonnances' },
      { k: 'motif', l: 'Motif', t: 'text' },
      { k: 'conclusion', l: 'Conclusion / compte rendu', t: 'textarea' },
      { k: 'resultats', l: 'Résultats chiffrés', t: 'resultats' },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ]
  },
  rendezvous: {
    titre: 'Rendez-vous', singulier: 'rendez-vous', icone: 'calendrier',
    champs: [
      { k: 'date', l: 'Date', t: 'date', requis: true },
      { k: 'heure', l: 'Heure', t: 'time' },
      { k: 'medecinId', l: 'Médecin', t: 'ref', ref: 'medecins' },
      { k: 'centreId', l: 'Lieu (centre, hôpital…) si ce n’est pas au cabinet', t: 'ref', ref: 'centres' },
      { k: 'motif', l: 'Motif', t: 'text', aide: 'ex. consultation de suivi, renouvellement d’ordonnance' },
      { k: 'notes', l: 'Notes', t: 'textarea', aide: 'questions à poser, documents à apporter…' }
    ]
  },
  vaccins: {
    titre: 'Vaccins', singulier: 'vaccin', icone: 'vaccin',
    champs: [
      { k: 'vaccin', l: 'Vaccin', t: 'text', requis: true, liste: VACCINS_COURANTS },
      { k: 'nomCommercial', l: 'Nom commercial', t: 'text' },
      { k: 'date', l: 'Date de la dose', t: 'date', requis: true, defautAujourdhui: true },
      { k: 'rang', l: 'Dose', t: 'select', options: RANGS, defaut: 'Dose unique' },
      { k: 'lot', l: 'Numéro de lot', t: 'text' },
      { k: 'vaccinateurId', l: 'Vacciné par', t: 'ref', ref: 'medecins' },
      { k: 'centreId', l: 'Lieu (pharmacie, centre…)', t: 'ref', ref: 'centres' },
      { k: 'ordonnanceId', l: 'Ordonnance (facultatif)', t: 'ref', ref: 'ordonnances' },
      { k: 'prochainRappel', l: 'Prochain rappel prévu', t: 'date' },
      { k: 'notes', l: 'Notes', t: 'textarea' }
    ]
  }
};

export const CHAMPS_URGENCE = [
  { k: 'nom', l: 'Nom et prénom', t: 'text' },
  { k: 'naissance', l: 'Date de naissance', t: 'date' },
  { k: 'groupeSanguin', l: 'Groupe sanguin', t: 'select', options: ['', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'] },
  { k: 'allergies', l: 'Allergies et intolérances', t: 'textarea' },
  { k: 'antecedents', l: 'Antécédents importants', t: 'textarea' },
  { k: 'contactNom', l: 'Personne à prévenir', t: 'text' },
  { k: 'contactTel', l: 'Téléphone de la personne à prévenir', t: 'tel' },
  { k: 'notes', l: 'Autres informations', t: 'textarea', aide: 'appareillage, directives anticipées, n° de sécurité sociale si tu le souhaites…' }
];

// Analyses courantes et unité habituelle (les valeurs de référence ne sont pas pré-remplies : elles dépendent du laboratoire)
export const ANALYSES = [
  ['Glycémie à jeun', 'g/L'], ['Hémoglobine glyquée (HbA1c)', '%'], ['Microalbuminurie', 'mg/24h'], ['Rapport albuminurie / créatininurie', 'mg/mmol'],
  ['Cholestérol total', 'g/L'], ['Cholestérol HDL', 'g/L'], ['Cholestérol LDL', 'g/L'], ['Cholestérol non-HDL', 'g/L'], ['Triglycérides', 'g/L'],
  ['Créatinine', 'µmol/L'], ['D.F.G. selon la formule CKD-EPI', 'ml/mn/1.73m²'], ['Urée', 'mmol/L'], ['Acide urique', 'µmol/L'],
  ['ASAT (TGO)', 'UI/L'], ['ALAT (TGP)', 'UI/L'], ['Gamma-GT', 'UI/L'], ['Phosphatases alcalines', 'UI/L'], ['Bilirubine totale', 'µmol/L'],
  ['Hémoglobine', 'g/dL'], ['Hématocrite', '%'], ['Globules rouges', 'T/L'], ['Globules blancs (leucocytes)', 'G/L'], ['Plaquettes', 'G/L'], ['VGM', 'fL'],
  ['Ferritine', 'µg/L'], ['Fer sérique', 'µmol/L'], ['Coefficient de saturation de la transferrine', '%'],
  ['Sodium', 'mmol/L'], ['Potassium', 'mmol/L'], ['Chlore', 'mmol/L'], ['Calcium', 'mmol/L'], ['Magnésium', 'mmol/L'], ['Phosphore', 'mmol/L'],
  ['TSH', 'mUI/L'], ['T4 libre', 'pmol/L'], ['Vitamine D (25-OH)', 'ng/mL'], ['Vitamine B12', 'pmol/L'], ['Folates (vitamine B9)', 'nmol/L'],
  ['CRP', 'mg/L'], ['Vitesse de sédimentation', 'mm/h'], ['PSA total', 'ng/mL'], ['INR', ''], ['TP (taux de prothrombine)', '%'], ['Protéines totales', 'g/L'], ['Albumine', 'g/L']
];
