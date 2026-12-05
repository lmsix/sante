// Lecture d'ordonnance sur l'appareil. Rien n'est envoyé sur Internet.
//  - photo : Tesseract.js (modèle français local), en ne gardant que les mots lus avec assurance
//  - PDF : texte du PDF s'il en contient, sinon rendu de la page en image puis lecture
//  - texte collé (Texte en direct d'iOS) : analysé directement

let promesseScript = null;
let travailleur = null;

function chargerScript() {
  if (promesseScript) return promesseScript;
  promesseScript = new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = 'vendor/tesseract/tesseract.min.js';
    s.onload = () => ok(window.Tesseract);
    s.onerror = () => ko(new Error('Module de lecture indisponible.'));
    document.head.appendChild(s);
  });
  return promesseScript;
}

const SEUIL_CONFIANCE = 50; // en dessous, le mot est considéré comme du bruit (tampons, filigranes…)

// Renvoie les lignes lues (tableau de chaînes)
export async function lireImage(image, progression) {
  const Tesseract = await chargerScript();
  if (!travailleur) {
    const base = new URL('.', location.href).href;
    travailleur = await Tesseract.createWorker('fra', 1, {
      workerPath: base + 'vendor/tesseract/worker.min.js',
      corePath: base + 'vendor/tesseract/core',
      langPath: base + 'lang',
      gzip: true,
      logger: m => { if (progression && m.status === 'recognizing text') progression(Math.round(m.progress * 100)); }
    });
  }
  const { data } = await travailleur.recognize(image, {}, { text: true, blocks: true });
  const lignes = [], brutes = [];
  for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) {
    const mots = (l.words || []).filter(w => w.confidence >= SEUIL_CONFIANCE).map(w => w.text);
    if (mots.length) lignes.push(mots.join(' '));
    brutes.push((l.words || []).map(w => w.text).join(' '));
  }
  const res = lignes.length ? lignes : (data.text || '').split(/\r?\n/);
  // texte complet, mots peu sûrs compris : utile pour le téléphone ou la date, souvent sous un tampon
  res.brutes = brutes.length ? brutes : res;
  res.entete = await lireEntete(image);
  return res;
}

// Deuxième lecture, plus fine, du haut de la page (médecin, téléphone, adresse) : ces petits caractères sont souvent sous un tampon
async function lireEntete(source) {
  try {
    let src = source;
    if (!(source instanceof HTMLCanvasElement)) src = await createImageBitmap(source);
    const L = src.width, H = src.height;
    const hauteur = Math.round(H * 0.33);
    const facteur = Math.min(2, 3200 / L);
    const c = document.createElement('canvas');
    c.width = Math.round(L * facteur); c.height = Math.round(hauteur * facteur);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, L, hauteur, 0, 0, c.width, c.height);
    const { data } = await travailleur.recognize(c, {}, { blocks: true });
    const lignes = [];
    for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) lignes.push((l.words || []).map(w => w.text).join(' '));
    return lignes;
  } catch (e) {
    return [];
  }
}

let promessePdf = null;
async function chargerPdf() {
  if (!promessePdf) {
    promessePdf = import(new URL('../vendor/pdfjs/pdf.min.js', import.meta.url).href).then(m => {
      m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
      return m;
    });
  }
  return promessePdf;
}

// PDF : texte intégré si présent, sinon rendu de chaque page (3 max) puis lecture
export async function lirePdf(blob, progression, hauteur = 2600) {
  const pdfjs = await chargerPdf();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
  const nbPages = Math.min(doc.numPages, 6);
  let lignes = [];
  // 1. Texte intégré (PDF numérique)
  for (let lIndex = 1; lIndex <= nbPages; lIndex++) {
    const page = await doc.getPage(lIndex);
    const contenu = await page.getTextContent();
    lignes.push(...lignesDepuisItems(contenu.items));
  }
  lignes = lignes.filter(Boolean);
  if (lignes.join('').length > 80) return lignes;
  // 2. PDF scanné : rendu en image (environ 2600 px de haut, assez fin pour les petits chiffres) puis lecture
  lignes = [];
  const brutes = [];
  for (let lIndex = 1; lIndex <= nbPages; lIndex++) {
    const page = await doc.getPage(lIndex);
    const v0 = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(5, hauteur / v0.height) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const lues = await lireImage(canvas, p => progression && progression(Math.round(((lIndex - 1) * 100 + p) / nbPages)));
    lignes.push(...lues);
    brutes.push(...(lues.brutes || lues));
    if (lIndex === 1) lignes.entete = lues.entete || [];
  }
  lignes.brutes = brutes;
  return lignes;
}

// ---------- Analyse des lignes ----------
const MAJ = /^[A-ZÀ-ÖØ-Þ0-9][A-ZÀ-ÖØ-Þ0-9'’\-./]*$/;
// sensible à la casse : sur une ordonnance, le nom est en MAJUSCULES et la posologie en minuscules
const RE_POSO_DEBUT = /(?:^|\s)(\d+(?:[.,]\d+)?\s*(?:comprim|cp\b|g[ée]lule|ampoule|sachet|unit|goutte|bo[iî]te|inhalation|bouff|pulv|application|injection|stylo|patch|dose|cuill|UI le|UI matin|UI au)|[àa] (?:prendre|boire|appliquer)|le matin|le soir|le midi|matin|midi|soir|au coucher|par jour|par mois|par semaine|si besoin|si douleur|pendant)/;
const UNITE = /^(µg|ug|mcg|mg|g|ml|ui|%|\/|mg\/ml|µg\/ml|ug\/|mg\/)$/i;
const MOTS_EXCLUS = /^(DOCTEUR|DR|PROFESSEUR|PR|MONSIEUR|MADAME|MME|MR|PRESCRIPTIONS?|AFFECTION|MALADIES?|MONTANT|PHARMACIE|ORDONNANCE|RENOUVELLEMENT|RPPS|ADELI|FINESS|TEL|TÉL|FAX|PARIS|NOM|PRENOM|PRÉNOM|DATE|SIGNATURE|CABINET|CENTRE|HOPITAL|HÔPITAL|N°|NO|AM|QSP|ALD|BIZONE|MEMBRE|DIPLOMEE|DIPLÔMÉE)$/;

function nettoyer(l) {
  return l.replace(/[|_•·*»«©®{}<>#~]+/g, ' ').replace(/^[^A-Za-zÀ-ÿ0-9]+/, '').replace(/\s+/g, ' ').trim();
}

// Une ligne de médicament commence par un mot en MAJUSCULES (le nom), suivi souvent du dosage
function debutMedicament(l) {
  const mots = l.split(' ');
  const premier = mots[0] || '';
  if (!MAJ.test(premier) || !/[A-ZÀ-Þ]{2,}/.test(premier)) return false;
  if (premier.length < 3 && !(mots.slice(1, 3).every(m => MAJ.test(m)) && mots.length >= 3)) return false;
  if (MOTS_EXCLUS.test(premier.replace(/[.:]/g, ''))) return false;
  // au moins deux mots « techniques » (majuscules, dosage) au début
  const techniques = mots.slice(0, 3).filter(m => MAJ.test(m) || /^\(/.test(m)).length;
  if (techniques >= 2 || (mots.length <= 3 && premier.length >= 5)) return true;
  // « CORTANCYL - Par voie orale : 15 mg le matin » : un nom en majuscules suivi d'un tiret ou de deux-points, puis d'une posologie
  return premier.length >= 4 && /^[-–:]$/.test(mots[1] || '') && RE_POSO_REELLE.test(mots.slice(2).join(' '));
}

// Découpe « NOM DOSAGE FORME (DCI) posologie… »
function decouper(l) {
  let dci = '';
  const p = l.match(/\(([^)]{3,80})\)/);
  if (p) dci = p[1].trim();
  const sansDci = l.replace(/\([^)]*\)?/g, ' ').replace(/\s+/g, ' ').trim();
  const m = sansDci.match(RE_POSO_DEBUT);
  let nom = sansDci, poso = '';
  if (m && m.index > 3) { nom = sansDci.slice(0, m.index).trim(); poso = sansDci.slice(m.index).trim(); }
  // coupe ce qui suit le dernier mot en majuscules/dosage
  const mots = nom.split(' ');
  let fin = mots.length;
  for (let lIndex = 1; lIndex < mots.length; lIndex++) {
    if (!(MAJ.test(mots[lIndex]) || /^\d/.test(mots[lIndex]) || UNITE.test(mots[lIndex]) || ABREV_NOM.test(mots[lIndex]))) { fin = lIndex; break; }
  }
  if (fin < mots.length) { poso = (mots.slice(fin).join(' ') + ' ' + poso).trim(); nom = mots.slice(0, fin).join(' '); }
  return { nom, dci, posologie: poso };
}

const RE_NUMERO = /^\(?\s*\d{1,2}\s*[).°-]\s+/;
const RE_POSO_REELLE = /prendre|comprim|g[ée]lule|sachet|ampoule|matin|midi|soir|par jour|semaine|mois|fois|injection|injecter|appliquer|unit[ée]s?|goutte|coucher|repas|besoin|douleur|inhal|pulv|instiller|utiliser/i;
const ABREV_NOM = /^(cp|cpr|g[ée]l|gel|sol|inj|buv|susp|pdre|amp|lp|ser|stylo|fl|sach|caps|orodisp|efferv|pell|s[ée]c|gastro-r[ée]s|\/|\(|\))$/i;

// Ligne qui prolonge le nom d'un médicament coupé en deux (« ARGININE BIOGARAN) », « (FLECAINE LP) »)
function suiteDeNom(l) {
  const mots = l.replace(/[()]/g, ' ').trim().split(/\s+/).filter(Boolean);
  return mots.length > 0 && mots.length <= 6 && mots.every(m => MAJ.test(m) || /^\d/.test(m) || UNITE.test(m) || ABREV_NOM.test(m));
}

export function extrairePropositions(lignesBrutes) {
  const lignes = (Array.isArray(lignesBrutes) ? lignesBrutes : String(lignesBrutes).split(/\r?\n/))
    .map(l => nettoyer(l.replace(RE_NUMERO, ''))).filter(l => l.length > 2);
  const blocs = [];
  let courant = null, puis = false;
  for (const l0 of lignes) {
    // « 1 dose | fois » : la barre est un « 1 » mal lu
    const l = l0.replace(/\s\|\s(?=fois\b)/gi, ' 1 ');
    // « PUIS » seul : le médicament suivant prend la suite du précédent
    if (/^puis\b[^a-z]*$/i.test(l)) { puis = true; courant = null; continue; }
    // « 1 Boîte. », « 1 conditionnement » : quantité à délivrer, sans intérêt pour la prise, on l'ignore sans couper le bloc
    if (courant && /^\d+\s*(bo[iî]tes?|conditionnements?|flacons?|stylos?|unit[ée]s? de vente)\.?\s*[^a-z]*$/i.test(l)) continue;
    const parenOuverte = courant && (courant.brut.match(/\(/g) || []).length > (courant.brut.match(/\)/g) || []).length;
    const parenOrpheline = /\)\s*$/.test(l) && !/\(/.test(l); // « BISOPROLOL CRISTERS) » : la parenthèse ouvrante a été perdue
    if (courant && !courant.posoLignes.length && (parenOuverte || parenOrpheline || /^\(/.test(l)) && suiteDeNom(l)) {
      courant.brut += ' ' + (parenOrpheline && !parenOuverte ? '(' + l : l); // nom coupé sur deux lignes
    } else if (debutMedicament(l)) {
      courant = { brut: l, posoLignes: [], apres: puis };
      puis = false;
      blocs.push(courant);
    } else if (courant && /[a-zà-ÿ]{3,}/.test(l) && RE_POSO_REELLE.test(l) && courant.posoLignes.join(' ').length < 220) {
      courant.posoLignes.push(l);            // ligne de posologie (« Prendre 1 comprimé le matin… »)
    } else {
      courant = null;
    }
  }
  const res = [];
  for (const b of blocs) {
    // « OZEMPIC 0,25MG STYLO SC 1 + 4 AIG » : les aiguilles fournies ne font partie ni du nom ni de la posologie
    const d = decouper(b.brut.replace(/\s*\+\s*\d+\s*aig\w*\.?/i, ''));
    let poso = [d.posologie, ...b.posoLignes].filter(Boolean).join(' ');
    const t = poso.replace(/\s+/g, ' ').replace(/^[^\wÀ-ÿ]+/, '').trim().split(' ');
    while (t.length && !/[a-zà-ÿ]{2,}/.test(t[t.length - 1])) t.pop();
    poso = t.join(' ').replace(/\s*\bQSP\b.*$/i, '').trim(); // « QSP 4 mois » : durée globale, traitée à part
    // une vraie ligne de médicament a un dosage dans le nom ou une posologie reconnaissable
    const aDosage = /\d/.test(d.nom) && /\b(mg|g|µg|ug|mcg|ml|ui|u|%|unit)/i.test(d.nom + ' ' + b.brut);
    if (!aDosage && !RE_POSO_REELLE.test(poso)) continue;
    poso = poso.replace(/^QUI\b(?=\s+(le|au|à|a)\b)/, '2UI'); // « 2UI » lu « QUI » par l'OCR
    poso = poso.replace(/\b(dose|comprimés?|gélules?|ampoules?|sachets?|injections?)\s+fois\b/i, '$1 1 fois'); // « 1 dose | fois » : le « 1 » perdu
    const p = { ligne: b.brut, nom: d.nom, dci: d.dci, posologie: poso, apres: !!b.apres };
    p.duree = lireDuree(p.posologie);
    res.push(p);
  }
  const qsp = lignes.join(' ').match(/\bQSP\s*:?\s*(\d+)\s*(jours?|j\b|semaines?|mois)/i);
  if (qsp) for (const p of res) if (!p.duree) p.duree = lireDuree(`pendant ${qsp[1]} ${qsp[2]}`);
  return res;
}

// « 4 spécialité(s) prescrite(s) » : nombre annoncé par l'ordonnance, pour contrôle
export function nombreAnnonce(lignesBrutes) {
  const t = (Array.isArray(lignesBrutes) ? lignesBrutes.join('\n') : String(lignesBrutes));
  const m = t.match(/\b(\d{1,2})\s*sp[ée]cialit[ée]\(?s?\)?\s*prescrite/i);
  return m ? parseInt(m[1], 10) : null;
}

function lireDuree(t) {
  const m = (t || '').toLowerCase().match(/pendant\s+(\d+)\s*(jours?|j\b|semaines?|mois)/);
  if (!m) return null;
  return { n: parseInt(m[1], 10), unite: m[2].startsWith('s') ? 'semaine' : m[2].startsWith('m') ? 'mois' : 'jour' };
}

const sansAccents = t => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Fréquence de la prise : 'jour' (tous les jours), 'semaine', 'mois', 'besoin'
export function devinerFrequence(t) {
  const s = sansAccents(t);
  if (/si besoin|si douleur|en cas de/.test(s)) return 'besoin';
  if (/par mois|\/\s?mois|tou(?:te)?s les (?:\d+ )?mois|mensuel|chaque mois/.test(s)) return 'mois';
  if (/par semaine|\/\s?semaine|tou(?:te)?s les (?:\d+ )?semaines|hebdomadaire|chaque semaine/.test(s)) return 'semaine';
  return 'jour';
}

// Intervalle : « tous les 2 mois » → 2
export function devinerIntervalle(t) {
  const m = sansAccents(t).match(/tou(?:te)?s les (\d+) (?:mois|semaines)/);
  return m ? Math.max(1, parseInt(m[1], 10)) : 1;
}

// Moments de prise. Sans moment écrit : 1 fois → matin, 2 fois → matin et soir, 3 fois → matin, midi et soir.
export function devinerMoments(t) {
  const s = sansAccents(t);
  const res = [];
  if (/matin/.test(s)) res.push('matin');
  if (/midi/.test(s)) res.push('midi');
  if (/soir/.test(s)) res.push('soir');
  if (/coucher/.test(s)) res.push('coucher');
  if (res.length) return res;
  if (devinerFrequence(t) === 'besoin') return ['besoin'];
  const n = s.match(/\b(\d|une|un|deux|trois)\s*fois\b/);
  const nb = n ? ({ un: 1, une: 1, deux: 2, trois: 3 }[n[1]] || parseInt(n[1], 10)) : 1;
  if (devinerFrequence(t) !== 'jour' || nb <= 1) return ['matin'];
  if (nb === 2) return ['matin', 'soir'];
  return ['matin', 'midi', 'soir'];
}

// Distance d'édition (pour retrouver « SUKGILINE » → « SURGILINE »)
export function distance(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return d[a.length][b.length];
}

// ---------- En-tête de l'ordonnance : médecin et date ----------
const SPECIALITES = /\b(m[ée]decin g[ée]n[ée]raliste|m[ée]decine g[ée]n[ée]rale|g[ée]n[ée]raliste|cardiologue|dermatologue|endocrinologue|diab[ée]tologue|gastro-ent[ée]rologue|gastroent[ée]rologue|h[ée]patologue|gyn[ée]cologue|obst[ée]tricien(?:ne)?|neurologue|ophtalmologiste|ophtalmologue|oto-rhino-laryngologiste|orl|p[ée]diatre|pneumologue|psychiatre|radiologue|rhumatologue|urologue|n[ée]phrologue|chirurgien(?:ne)?(?: [a-zéèàç-]+)?|anesth[ée]siste|allergologue|angiologue|g[ée]riatre|h[ée]matologue|oncologue|canc[ée]rologue|infectiologue|interniste|m[ée]decine interne|biologiste|stomatologue|phl[ée]bologue|addictologue|nutritionniste|m[ée]decin du sport|kin[ée]sith[ée]rapeute|dentiste|chirurgien-dentiste|sage-femme|infirmi[eè]re?)\b/gi;

export function extraireEntete(lignesBrutes, complet = null) {
  const lignes = (Array.isArray(lignesBrutes) ? lignesBrutes : String(lignesBrutes).split(/\r?\n/)).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const texte = lignes.join('\n');
  const res = { nom: '', specialite: '', telephone: '', adresse: '', rpps: '', date: '' };
  const n = texte.match(/\b(?:Docteur|Dr\.?|Professeur|Pr\.?)[ \t]+((?:[A-ZÀ-Þ][A-Za-zÀ-ÿ'’\-]+[ \t]*){1,4})/);
  if (n) {
    const mots = n[1].trim().split(/\s+/).slice(0, 4);
    while (mots.length > 1 && mots[mots.length - 1].length < 3) mots.pop(); // « … DOMNARIU Hr » : débris de lecture
    res.nom = 'Dr ' + mots.map(m => m.charAt(0) + m.slice(1).toLowerCase()).join(' ');
  }
  const sp = [...new Set((texte.match(SPECIALITES) || []).map(x => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()))];
  if (sp.length) res.specialite = sp.slice(0, 2).join(' – ');
  const texteComplet = complet ? complet.join('\n') : texte;
  // Téléphone : « Tél » puis 10 chiffres, en tolérant les séparateurs abîmés (« 01,77,45 67 60 »)
  const RE_TEL = /T[ée]l(?:[ée]phone)?[^0-9\n]{0,6}((?:\+33|0)\s?[1-9](?:[^0-9\n]{0,3}\d){8})/i;
  // « Tél : 01 42… », sinon un numéro seul en en-tête (« 01.42.25.62.51 »)
  const t = texte.match(RE_TEL) || texteComplet.match(RE_TEL) || texte.match(/(?:^|[^\d])((?:\+33\s?|0)[1-9](?:[ .\-]?\d{2}){4})(?!\d)/m);
  if (t) res.telephone = t[1].replace(/^\+33\s?/, '0').replace(/\D/g, '').replace(/(\d{2})(?=\d)/g, '$1 ').trim();
  // Adresse : la rue, puis le code postal et la ville qui la suivent (pas ceux du tampon de la pharmacie)
  const RE_RUE = /\b\d{1,4}(?:\s?(?:bis|ter))?,?\s+(?:rue|avenue|av\.|boulevard|bd|place|all[ée]e|chemin|impasse|quai|cours|route|square|villa|rond-point)\s+[A-Za-zÀ-ÿ'’\- ]{2,40}/i;
  // code postal puis ville, éventuellement collés (« 75015PARiIS ») ; une minuscule parasite dans une ville en majuscules est retirée
  const RE_CP = /\b(\d{2}[ \t]?\d{3})[ \t]*([A-Za-zÀ-ÿ'’\-]{3,}(?:[ \t]+(?:CEDEX|[A-ZÀ-Þ][A-ZÀ-Þ'’\-]{3,}))?)/;
  const ville = v => {
    let w = v.trim();
    if ((w.match(/[A-ZÀ-Þ]/g) || []).length >= 3) w = w.replace(/[a-zà-ÿ]/g, '');
    return w.replace(/(.)\1{2,}/g, '$1$1');
  };
  const formerCP = c => {
    c = [c[0], c[1].replace(/\s/g, ''), c[2]];
    let v = ville(c[2]);
    // grandes villes à arrondissements : la ville se déduit du code postal
    if (/^75(0[0-2]\d|116)$/.test(c[1]) && distance(v.replace(/\s.*$/, ''), 'PARIS') <= 2) v = 'PARIS';
    if (/^6900\d$/.test(c[1]) && distance(v.replace(/\s.*$/, ''), 'LYON') <= 2) v = 'LYON';
    if (/^130(0\d|1[0-6])$/.test(c[1]) && distance(v.replace(/\s.*$/, ''), 'MARSEILLE') <= 3) v = 'MARSEILLE';
    return `${c[1].replace(/\s/g, '')} ${v}`;
  };
  let rue = null, cp = null;
  // « TS015 » lu à la place de « 75015 » : on corrige les lettres prises pour des chiffres dans les codes postaux
  const CORR = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', i: '1', '|': '1', S: '5', s: '5', T: '7', B: '8', Z: '2', z: '2', G: '6', A: '4', g: '9' };
  const corrigerCP = t => t.replace(/(^|[^\wÀ-ÿ])([0-9ODQIlis|SsTBZzGAg]{5})(?=[^\wÀ-ÿ]|$)/g, (m, avant, c) => (c.match(/\d/g) || []).length >= 2 ? avant + c.replace(/[^0-9]/g, x => CORR[x] || x) : m);
  for (const src of [texte, texteComplet]) {
    const m = src.match(RE_RUE);
    if (!m) continue;
    rue = rue || m[0].replace(/[\s\-–,]+$/, '').trim();
    // le code postal suit la rue : sur la même ligne ou l'une des deux suivantes
    const apres = corrigerCP(src.slice(m.index + m[0].length).split('\n').slice(0, 3).join('\n'));
    const c = apres.match(RE_CP);
    if (c) { cp = formerCP(c); break; }
  }
  if (!cp) { const c = texte.match(RE_CP); if (c) cp = formerCP(c); }
  res.adresse = [rue, cp].filter(Boolean).join('\n');
  const r = texte.match(/\b(10\d{9})\b/);
  if (r) res.rpps = r[1];
  // Date de l'ordonnance : on écarte la date de naissance du patient (« né le 12/03/1965 », « DDN »)
  // et toute date trop ancienne ou dans le futur pour être celle d'une ordonnance.
  const anMin = new Date().getFullYear() - 5, anMax = new Date().getFullYear() + 1;
  const RE_NAISS = /(n[ée]e?|n[ée]\s*\(e\)|naissance|naiss\.?|ddn|d\.d\.n\.?|age|âge)\s*:?\s*(le)?\s*$/i;
  const valide = (src, index, iso) => {
    const an = +iso.slice(0, 4);
    if (an < anMin || an > anMax || isNaN(new Date(iso + 'T12:00:00'))) return false;
    return !RE_NAISS.test(src.slice(Math.max(0, index - 30), index));
  };
  const chercher = (src, re, conv) => {
    for (const x of src.matchAll(re)) { const iso = conv(x); if (valide(src, x.index, iso)) return iso; }
    return '';
  };
  const num = x => `${x[3]}-${x[2].padStart(2, '0')}-${x[1].padStart(2, '0')}`;
  // mois en toutes lettres ou abrégés : « 19 nov. 2026 », « 2 sept 2026 », « 1er décembre 2026 »
  const moisNum = m => m.startsWith('juin') ? 6 : m.startsWith('juil') ? 7 : ['jan', 'fev', 'mar', 'avr', 'mai', 'jui', 'jui', 'aou', 'sep', 'oct', 'nov', 'dec'].indexOf(m.slice(0, 3)) + 1;
  const sa = x => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const RE_LONG = /\ble\s+(?:lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)?\s*(\d{1,2})(?:er)?\s+(janv(?:ier)?|fevr?(?:ier)?|mars|avr(?:il)?|mai|juin|juil(?:let)?|aout|sept?(?:embre)?|oct(?:obre)?|nov(?:embre)?|dec(?:embre)?)\.?\s+(\d{4})/g;
  const lng = x => `${x[3]}-${String(moisNum(x[2])).padStart(2, '0')}-${x[1].padStart(2, '0')}`;
  const trouve = chercher(texte, /\ble\s+(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/gi, num)
    || chercher(sa(texte), RE_LONG, lng)
    || chercher(texte, /\b(\d{2})\/(\d{2})\/(20\d{2})\b/g, num)
    || chercher(texteComplet, /\ble\s+(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})\b/gi, num)
    || chercher(sa(texteComplet), RE_LONG, lng)
    || chercher(texteComplet, /,\s*(\d{2})\/(\d{2})\/(20\d{2})\b/g, num);
  if (trouve) { res.date = trouve; res.dateSure = true; }
  const nai = texteComplet.match(/n[ée]e?\s*(?:\(e\))?\s*le\s*:?\s*(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/i) || texteComplet.match(/(?:date de naissance|ddn)\s*:?\s*(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})/i);
  if (nai) res.naissance = num(nai);
  if (!res.date) {
    // Dernier recours (date sous un tampon) : la plus ancienne date récente du document, à vérifier
    const aujourdhuiIso = new Date().toISOString().slice(0, 10);
    const limite = (new Date().getFullYear() - 2) + '-01-01';
    const dates = [...texteComplet.matchAll(/\b(\d{2})\/(\d{2})\/(20\d{2})\b/g)]
      .map(x => `${x[3]}-${x[2]}-${x[1]}`).filter(x => !isNaN(new Date(x + 'T12:00:00')) && x >= limite && x <= aujourdhuiIso).sort();
    if (dates.length) { res.date = dates[0]; res.dateSure = false; }
  }
  return res;
}

// Regroupe les morceaux de texte d'une page PDF en lignes, de haut en bas et de gauche à droite.
// Un grand espace horizontal entre deux morceaux devient « | » (séparateur de colonnes).
export function lignesDepuisItems(items) {
  const morceaux = items.filter(it => it.str && it.str.trim()).map(it => ({ x: it.transform[4], y: it.transform[5], l: it.width || 0, t: it.str }));
  morceaux.sort((a, b) => b.y - a.y || a.x - b.x);
  const lignes = [];
  for (const m of morceaux) {
    const ligne = lignes.find(L => Math.abs(L.y - m.y) <= 2.5);
    if (ligne) ligne.m.push(m); else lignes.push({ y: m.y, m: [m] });
  }
  lignes.sort((a, b) => b.y - a.y);
  return lignes.map(L => {
    L.m.sort((a, b) => a.x - b.x);
    let txt = '', fin = null;
    for (const m of L.m) {
      if (fin !== null) txt += (m.x - fin > 14) ? ' | ' : (m.x - fin > 1.5 ? ' ' : '');
      txt += m.t;
      fin = m.x + m.l;
    }
    return txt.replace(/\s+/g, ' ').trim();
  }).filter(Boolean);
}

// Ordonnance d'examens : « Bilan sanguin… à renouveler tous les mois pendant 1 an », « AR 11 fois », « QSP 1 an »
const MOTS_ANALYSES = /\b(bilan|nfs|num[ée]ration|i?onogramme|tonogramme|cr[ée]atinin|glyc[ée]mie|hba1c|h[ée]moglobine glyqu|tsh|t4|ferritine|cholest|triglyc|lipidique|cr[ée]atinine|ur[ée]e|transaminases|asat|alat|gamma|crp|vs\b|inr|tp\b|plaquettes|vitamine d|25.?oh|psa|albumin|microalbumin|ecbu|prise de sang|bilan h[ée]patique|bilan r[ée]nal|kali[ée]mie|natr[ée]mie|ac\.? urique|radiographie|[ée]chographie|scanner|irm|mammographie|doppler|holter|ecg)\b/i;

// Ligne d'examen (et pas de médicament) : un mot d'analyse et aucun chiffre de dosage
export const estAnalyse = l => MOTS_ANALYSES.test(l) && !/\d/.test(l);

export function extraireRenouvellement(lignesBrutes) {
  const lignes = (Array.isArray(lignesBrutes) ? lignesBrutes : String(lignesBrutes).split(/\r?\n/)).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const texte = sansAccents(lignes.join('\n'));
  const res = { intitule: '', rythme: '', nombre: '', dureeMois: 0, delai: null, trouve: false };
  const analyses = lignes.filter(l => MOTS_ANALYSES.test(l) && l.length < 200 && !/r[ée]sultat|valeurs? de r[ée]f|\.{4}|\||demande n|objectif|cible|risque|[ée]dit[ée] le/i.test(l));
  // Ordonnance bizone (ALD) : les examens sont les lignes sous « (AFFECTION EXONERANTE) » ou « (MALADIES INTERCURRENTES) »
  const bloc = [];
  if (analyses.length) {
    let dedans = false;
    for (const l of lignes) {
      const n = sansAccents(l);
      if (/\((affection exonerante|maladies intercurrentes)\)/.test(n)) { dedans = true; continue; }
      if (/^prescriptions?\b|membre d.une a\.?g\.?a|reglement des honoraires/.test(n)) { dedans = false; continue; }
      if (!dedans) continue;
      const lettres = (l.match(/[A-Za-zÀ-ÿ]/g) || []).length;
      if (lettres >= 6 && lettres / l.length > 0.6) bloc.push(l.replace(/^Tonogramme/, 'Ionogramme'));
    }
  }
  // « Ordonnance de biologie » / « Faire pratiquer » : toutes les lignes qui suivent, jusqu'au pied de page
  const bloc2 = [];
  if (!bloc.length && analyses.length) {
    let dedans = false;
    for (const l of lignes) {
      const n = sansAccents(l);
      if (!dedans) { if (/^(ordonnance de biologie|faire pratiquer|bilan biologique a realiser|examens? a realiser)/.test(n)) { dedans = true; const reste = l.replace(/^[^:]*?(ordonnance de biologie|faire pratiquer)\s*:?/i, '').trim(); if (/[A-Za-z]{4}/.test(reste) && MOTS_ANALYSES.test(reste)) bloc2.push(reste); } continue; }
      if (/^(membre d|signe|le reglement|en cas d.urgence|\d\/\d$|page \d)/.test(n)) break;
      const lettres = (l.match(/[A-Za-zÀ-ÿ]/g) || []).length;
      if (/renouvel|\bar\b\s*\d|tous les|toutes les|chaque|pendant|\bqsp\b/.test(n)) continue;
      if (lettres >= 3 && lettres / l.length > 0.5) bloc2.push(l);
    }
  }
  const choisies = bloc.length ? bloc : bloc2.length >= analyses.length ? bloc2 : analyses;
  if (choisies.length) res.intitule = choisies.slice(0, 40).map(l => l.replace(/\s*\b(?:dans|d'ici|sous)\s+(?:\d{1,2}|un|une|deux|trois|six)\s*(?:jours?|semaines?|mois|ans?)\b\.?/i, '').trim()).filter(Boolean).join(' ; ').replace(/^[^A-Za-zÀ-ÿ]+/, '').slice(0, 600);
  const rythmes = [[/toutes les semaines|chaque semaine|hebdomadaire|1 fois par semaine/, 'Toutes les semaines'], [/tous les 2 mois|tous les deux mois|bimestriel/, 'Tous les 2 mois'],
    [/tous les 3 mois|tous les trois mois|trimestriel/, 'Tous les 3 mois'], [/tous les 6 mois|tous les six mois|semestriel/, 'Tous les 6 mois'],
    [/tous les ans|annuel/, 'Tous les ans'], [/tous les mois|chaque mois|mensuel|1 fois par mois|une fois par mois/, 'Tous les mois']];
  for (const [re, r] of rythmes) if (re.test(texte)) { res.rythme = r; break; }
  const ren = texte.match(/(?:a renouveler|renouvel\w*|\bar\b)\s*:?\s*(\d{1,2})\s*fois/);
  if (ren) { res.nombre = String(parseInt(ren[1], 10) + 1); if (!res.rythme) res.rythme = 'Tous les mois'; } // « à renouveler 11 fois » : 1 + 11 examens
  const duree = texte.match(/(?:pendant|qsp|durant|sur)\s*(\d{1,2}|un|une)\s*(ans?|mois)\b/);
  if (duree) { const n = /^\d/.test(duree[1]) ? parseInt(duree[1], 10) : 1; res.dureeMois = /an/.test(duree[2]) ? n * 12 : n; }
  if (!res.nombre && res.dureeMois && res.rythme) {
    const pas = { 'Toutes les semaines': 0.25, 'Tous les mois': 1, 'Tous les 2 mois': 2, 'Tous les 3 mois': 3, 'Tous les 6 mois': 6, 'Tous les ans': 12 }[res.rythme];
    if (pas) res.nombre = String(Math.max(1, Math.round(res.dureeMois / pas)));
  }
  // Délai avant le premier examen : « dans 6 mois », « à faire dans 15 jours », « à 3 mois », « dans 1 an »
  const del = texte.match(/\b(?:dans|d'ici|sous)\s+(\d{1,2}|un|une|deux|trois|six)\s*(jours?|semaines?|mois|ans?)\b/) || texte.match(/\b(?:pratiquer|faire|realiser|controle|bilan)\s+a\s+(\d{1,2})\s*(jours?|semaines?|mois|ans?)\b/);
  if (del) {
    const n = ({ un: 1, une: 1, deux: 2, trois: 3, six: 6 })[del[1]] || parseInt(del[1], 10);
    res.delai = { n, unite: /^jour/.test(del[2]) ? 'jours' : /^semaine/.test(del[2]) ? 'semaines' : /^an/.test(del[2]) ? 'ans' : 'mois' };
  }
  res.explicite = !!(res.rythme || res.nombre || res.delai); // mention de rythme, de renouvellement ou de délai
  res.trouve = !!(res.intitule && (res.rythme || res.nombre));
  if (res.intitule && !res.rythme && !res.nombre) { res.rythme = 'Une seule fois'; res.nombre = '1'; res.trouve = true; }
  return res;
}
