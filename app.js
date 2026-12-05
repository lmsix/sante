import * as db from './db.js';
import { SCHEMAS, MOMENTS, FREQUENCES, CHAMPS_URGENCE, ANALYSES } from './schemas.js';
import { lireCompteRendu } from './labo.js';
import { $, $$, esc, aujourdhui, ajouterJours, dateFr, joursEntre, nombre, titreCase, compresserImage, urlBlob, oublierUrl, toast, confirmer, demander } from './outils.js';
import { creerSauvegarde, restaurerSauvegarde, remettreFichier, creerPublication, importerPublication, obtenirPoignee, ecrirePoignee, oublierFichierChoisi, dossierPossible, obtenirDossierSauvegarde, obtenirDossierPublication, ecrireDansDossier } from './sauvegarde.js';
import { extraireRenouvellement, estAnalyse, lireImage, lirePdf, extrairePropositions, nombreAnnonce, extraireEntete, devinerMoments, devinerFrequence, devinerIntervalle, distance } from './ocr.js';

// Numéro de version affiché dans l'interface (à garder identique à VERSION dans sw.js)
export const VERSION_APP = '32';
const DATE_VERSION = '05/12/2026';

const vue = $('#vue');

// ---------- Icônes ----------
const ICONES = {
  maison: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
  jour: '<path d="M12 3v2M12 19v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M3 12h2M19 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/><circle cx="12" cy="12" r="4"/>',
  ordonnance: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  examen: '<path d="M9 3v6l-5 9a2 2 0 0 0 1.7 3h12.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M8 3h8M7 15h10"/>',
  medecin: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  centre: '<path d="M4 21V8l8-5 8 5v13"/><path d="M9 21v-6h6v6M12 7v4M10 9h4"/>',
  plus: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  pilule: '<rect x="3" y="8.5" width="18" height="7" rx="3.5" transform="rotate(-35 12 12)"/><path d="M9.2 8.2l5.6 7.6"/>',
  calendrier: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  vaccin: '<path d="M18 2l4 4M15 5l4 4M17 7l-9 9-3 1 1-3 9-9M6 18l-3 3"/>',
  urgence: '<path d="M12 21s-8-5-8-11a5 5 0 0 1 8-4 5 5 0 0 1 8 4c0 6-8 11-8 11z"/><path d="M12 9v4M10 11h4"/>',
  sauvegarde: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  ajouter: '<path d="M12 5v14M5 12h14"/>',
  retour: '<path d="M15 5l-7 7 7 7"/>',
  modifier: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  tel: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  lire: '<path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3"/><path d="M7 9h10M7 12h10M7 15h6"/>',
  courbe: '<path d="M3 3v18h18"/><path d="M6 15l4-5 4 3 5-7"/>',
  poubelle: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>'
};
const ico = (n, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONES[n] || ''}</svg>`;

// ---------- Données en mémoire pour l'affichage ----------
async function charger(...magasins) {
  const res = {};
  await Promise.all(magasins.map(async m => { res[m] = await db.tous(m); }));
  return res;
}
const parId = liste => Object.fromEntries(liste.map(o => [o.id, o]));

function libelle(type, o) {
  if (!o) return '';
  switch (type) {
    case 'medecins': return o.nom + (o.specialite ? ` — ${o.specialite}` : '');
    case 'centres': return o.nom + (o.type ? ` — ${o.type}` : '');
    case 'rendezvous': return `${dateFr(o.date)}${o.heure ? ' ' + o.heure : ''}${o.motif ? ' — ' + o.motif : ''}`;
    case 'medicaments': return [o.nom, o.dosage].filter(Boolean).join(' ');
    case 'ordonnances': return `${dateFr(o.date)}${o.objet ? ' — ' + o.objet : ''}`;
    case 'examens': return o.intitule;
    case 'vaccins': return o.vaccin;
    default: return o.nom || o.id;
  }
}

// La prise tombe-t-elle ce jour-là ? (hebdomadaire : même jour de la semaine que le début ; mensuel : même jour du mois)
function estDuJour(t, jour = aujourdhui()) {
  const f = t.frequence || 'jour';
  if (f === 'jour' || f === 'besoin' || !t.debut) return true;
  const d = new Date(jour + 'T12:00:00'), d0 = new Date(t.debut + 'T12:00:00');
  const n = Math.max(1, parseInt(t.intervalle, 10) || 1);
  if (f === 'semaine') return d.getDay() === d0.getDay() && Math.round((d - d0) / 604800000) % n === 0;
  if (((d.getFullYear() - d0.getFullYear()) * 12 + d.getMonth() - d0.getMonth()) % n !== 0) return false;
  const dernierJour = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return d.getDate() === Math.min(d0.getDate(), dernierJour);
}

function prochainePrise(t, jour = aujourdhui()) {
  if (!t.frequence || t.frequence === 'jour' || t.frequence === 'besoin') return '';
  for (let lIndex = 0; lIndex <= 370; lIndex++) {
    const j = ajouterJours(jour, lIndex);
    if (t.fin && j > t.fin) return '';
    if (estDuJour(t, j) && (!t.debut || j >= t.debut)) return j;
  }
  return '';
}

function momentsDe(t) {
  if ((t.frequence || 'jour') === 'besoin') return ['besoin'];
  const m = (t.moments || []).filter(x => x !== 'besoin');
  return m.length ? m : ['matin'];
}

// Examens prévus par une ordonnance (ex. un bilan sanguin par mois pendant un an)
const PAS_BIO = { 'Une seule fois': null, 'Toutes les semaines': { j: 7 }, 'Tous les mois': { m: 1 }, 'Tous les 2 mois': { m: 2 }, 'Tous les 3 mois': { m: 3 }, 'Tous les 6 mois': { m: 6 }, 'Tous les ans': { m: 12 } };
function datePlus(iso, pas, k) {
  const d = new Date(iso + 'T12:00:00');
  if (pas.m) { const jourMois = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + pas.m * k); d.setDate(Math.min(jourMois, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
  else d.setDate(d.getDate() + pas.j * k);
  return d.toISOString().slice(0, 10);
}
// Une date d'ordonnance plausible : ni plus de 5 ans dans le passé, ni dans le futur, ni la date de naissance
let dateNaissanceConnue = '';
function dateDouteuse(iso) {
  if (!iso) return false;
  const an = +iso.slice(0, 4), cet = new Date().getFullYear();
  return an < cet - 5 || iso > ajouterJours(aujourdhui(), 31) || (!!dateNaissanceConnue && iso === dateNaissanceConnue);
}
function dateApresDelai(iso, delai) {
  if (!iso || !delai) return '';
  if (delai.unite === 'jours') return ajouterJours(iso, delai.n);
  if (delai.unite === 'semaines') return ajouterJours(iso, 7 * delai.n);
  return datePlus(iso, { m: delai.unite === 'ans' ? 12 * delai.n : delai.n }, 1);
}
function typeBio(t) {
  const n = db.normaliser(t || '');
  return /radio/.test(n) ? 'Radiographie' : /echo|doppler/.test(n) ? 'Échographie' : /scanner/.test(n) ? 'Scanner' : /irm/.test(n) ? 'IRM' : /ecg|holter/.test(n) ? 'ECG' : /urin|ecbu/.test(n) ? 'Analyse d’urine' : 'Prise de sang';
}
function planBio(o, examens, jour = aujourdhui()) {
  if (!o || !o.date || !(o.bioIntitule || o.bioRythme || o.bioNombre)) return null;
  const pas = PAS_BIO[o.bioRythme || 'Une seule fois'] || null;
  let total = parseInt(o.bioNombre, 10) || 0;
  const dates = [];
  if (!pas) total = total || 1;
  const depart = o.bioDebut && o.bioDebut >= o.date ? o.bioDebut : o.date;
  const fin = o.bioFin || (!total ? (o.validite || datePlus(depart, { m: 12 }, 1)) : '');
  for (let k = 0; k < 120; k++) {
    if (total && k >= total) break;
    const dk = pas ? datePlus(depart, pas, k) : depart;
    if (!total && dk > fin) break;
    dates.push(dk);
  }
  total = dates.length;
  const lies = examens.filter(e => e.ordonnanceId === o.id && !e.brouillon);
  const faits = lies.filter(e => e.date && e.date <= jour).length;
  const prevus = lies.filter(e => e.date > jour).length;
  const douteux = dateDouteuse(o.date) || depart > ajouterJours(o.date, 3 * 366);
  const prochaine = !douteux && faits + prevus < total ? dates[faits + prevus] : '';
  const retard = !!(prochaine && joursEntre(prochaine, jour) > 7);
  const parties = (o.bioIntitule || '').split(' ; ').filter(Boolean);
  const court = parties.length > 2 ? `${parties[0]} (+ ${parties.length - 1} analyses)` : (o.bioIntitule || 'Examen prévu');
  return { court, douteux, depart, intitule: o.bioIntitule || 'Examen prévu', rythme: o.bioRythme || 'Une seule fois', total, faits, prevus, dates, prochaine, retard, termine: faits >= total };
}

// Deux traitements portent-ils sur le même médicament ? (même fiche, ou même premier mot du nom)
function memeMedicament(a, b, MED) {
  if (a.medicamentId === b.medicamentId) return true;
  const n = id => db.normaliser((MED[id]?.nom || '').split(/[\s/]/)[0]);
  const na = n(a.medicamentId);
  return na.length >= 4 && na === n(b.medicamentId);
}
// Ordonnances d'un même médecin : la plus récente remplace les précédentes
// Même médecin : même fiche, même RPPS, ou même nom (sans « Dr », accents ni ordre des mots) — l'import peut avoir créé deux fiches
const cleNom = n => db.normaliser(String(n || '').replace(/^\s*(dr\.?|docteur|pr\.?|professeur)\s+/i, '')).split(/[\s-]+/).filter(x => x.length > 1).sort().join(' ');
function memeMedecin(idA, idB, M) {
  if (!idA || !idB) return false;
  if (idA === idB) return true;
  const a = M[idA], b = M[idB];
  if (!a || !b) return false;
  if (a.rpps && b.rpps) return a.rpps === b.rpps;
  return !!cleNom(a.nom) && cleNom(a.nom) === cleNom(b.nom);
}
function ordonnancesRemplacees(o, ordonnances, traitements, M) {
  if (!o || !o.medecinId || !o.date || !traitements.some(t => t.ordonnanceId === o.id) && !o.avecMedicaments) return { ordos: [], ts: [] };
  const ordos = ordonnances.filter(x => x.id !== o.id && !x.brouillon && memeMedecin(x.medecinId, o.medecinId, M) && x.date && x.date < o.date);
  const ids = new Set(ordos.map(x => x.id));
  const ts = traitements.filter(t => ids.has(t.ordonnanceId) && !t.arrete && traitementActif(t, o.date));
  const avecTs = new Set(ts.map(t => t.ordonnanceId));
  return { ordos: ordos.filter(x => avecTs.has(x.id)).sort((a, b) => a.date.localeCompare(b.date)), ts };
}
async function remplacerOrdonnances(nouvelle, ts) {
  const veille = ajouterJours(nouvelle.date, -1);
  const ordIds = new Set();
  for (const t of ts) {
    t.finPrevue = t.finPrevue || t.fin || '';
    t.fin = veille < (t.debut || '') ? t.debut : veille;
    t.vuTermine = true; t.remplacePar = nouvelle.id;
    await db.enregistrer('traitements', t);
    ordIds.add(t.ordonnanceId);
  }
  for (const id of ordIds) { const o = await db.lire('ordonnances', id); if (o) { o.remplaceePar = nouvelle.id; await db.enregistrer('ordonnances', o); } }
}
const listeDates = ordos => ordos.map(x => dateFr(x.date)).join(', ');

// Traitements terminés depuis peu (60 jours) et qu'aucun traitement en cours ne remplace
function terminesRecemment(traitements, MED, jour = aujourdhui()) {
  const actifs = traitements.filter(t => traitementActif(t, jour));
  return traitements.filter(t => !t.arrete && !t.vuTermine && t.fin && t.fin < jour && joursEntre(t.fin, jour) <= 60 && !actifs.some(a => memeMedicament(a, t, MED)))
    .filter((t, i, tous) => !tous.slice(0, i).some(x => memeMedicament(x, t, MED) && x.fin >= t.fin))
    .sort((a, b) => b.fin.localeCompare(a.fin));
}

function traitementActif(t, jour = aujourdhui()) {
  if (t.arrete) return false;
  if (t.debut && t.debut > jour) return false;
  if (t.fin && t.fin < jour) return false;
  return true;
}

function horsNorme(r) {
  const v = nombre(r.valeur), min = nombre(r.min), max = nombre(r.max);
  if (v == null) return false;
  return (min != null && v < min) || (max != null && v > max);
}

// ---------- Routeur ----------
function lireRoute() {
  const brut = location.hash.replace(/^#\/?/, '');
  const [chemin, requete] = brut.split('?');
  const morceaux = chemin.split('/').filter(Boolean).map(decodeURIComponent);
  const params = Object.fromEntries(new URLSearchParams(requete || ''));
  return { morceaux, params };
}

export function aller(hash) { location.hash = hash; }

let consultation = false;
let sessionMdp = ''; // mot de passe de publication, gardé en mémoire le temps de la session
async function rendre() {
  dateNaissanceConnue = (await db.reglage('dateNaissance')) || '';
  await abandonnerBrouillon(lireRoute().morceaux);
  consultation = (await db.reglage('role', 'principal')) === 'consultation';
  document.body.classList.toggle('consultation', consultation);
  const { morceaux, params } = lireRoute();
  const [page, a, b] = morceaux;
  majOnglets(page || 'jour');
  window.scrollTo(0, 0);
  try {
    if (!page || page === 'jour') await pageJour();
    else if (page === 'liste') await pageListe(a, params);
    else if (page === 'voir') await pageVoir(a, b);
    else if (page === 'modifier') await pageModifier(a, b, params);
    else if (page === 'plus') pagePlus();
    else if (page === 'mes-medicaments') await pageMesMedicaments();
    else if (page === 'urgence') await pageUrgence(a === 'modifier');
    else if (page === 'sauvegarde') await pageSauvegarde();
    else if (page === 'lecture') await pageLecture(a, b);
    else if (page === 'resultats') await pageResultats(a, b);
    else if (page === 'courbe') await pageCourbe(a);
    else await pageJour();
  } catch (e) {
    console.error(e);
    vue.innerHTML = `<section class="carte"><h2>Un problème est survenu</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Revenir à l’accueil</a></section>`;
  }
}

function majOnglets(page) {
  const onglet = { jour: 'jour', liste: null, voir: null, modifier: null }[page];
  const { morceaux } = lireRoute();
  let actif = onglet || page;
  if (['liste', 'voir', 'modifier'].includes(page)) {
    const t = morceaux[1];
    actif = t === 'ordonnances' || t === 'traitements' ? 'ordonnances' : t === 'examens' ? 'examens' : t === 'medecins' ? 'medecins' : 'plus';
  }
  if (page === 'mes-medicaments') actif = 'jour';
  if (['urgence', 'sauvegarde', 'lecture', 'courbe', 'resultats'].includes(page)) actif = page === 'lecture' ? 'ordonnances' : (page === 'courbe' || page === 'resultats') ? 'examens' : 'plus';
  $$('.onglets a').forEach(a => a.classList.toggle('actif', a.dataset.onglet === actif));
}

function entete(titre, { retour = null, action = null } = {}) {
  return `<header class="entete">
    ${retour ? `<a class="rond" href="${esc(retour)}" aria-label="Retour">${ico('retour')}</a>` : ''}
    <h1>${esc(titre)}</h1>
    ${action ? `<a class="rond plein edition" href="${esc(action.href)}" aria-label="${esc(action.label)}">${ico(action.icone || 'ajouter')}</a>` : ''}
  </header>`;
}

// ---------- Accueil ----------
async function pageJour() {
  const jour = aujourdhui();
  const d = await charger('traitements', 'medicaments', 'vaccins', 'ordonnances', 'examens', 'rendezvous', 'medecins', 'centres');
  const M = parId(d.medecins), C = parId(d.centres);
  const enCours = d.traitements.filter(t => traitementActif(t, jour));
  const duJour = enCours.filter(t => estDuJour(t, jour) && (t.frequence || 'jour') !== 'besoin');

  // Prochains rendez-vous et examens
  const rdv = d.rendezvous.filter(r => r.date >= jour).sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')));
  const exAVenir = d.examens.filter(e => e.date > jour && !e.brouillon).map(e => ({ ...e }));
  const plans = d.ordonnances.filter(o => !o.brouillon).map(o => ({ o, plan: planBio(o, d.examens, jour) })).filter(x => x.plan && x.plan.prochaine);
  for (const { o, plan } of plans) if (!plan.retard) exAVenir.push({ du: true, ordId: o.id, date: plan.prochaine < jour ? jour : plan.prochaine, intitule: plan.court, rang: `${plan.faits + plan.prevus + 1}/${plan.total}`, medecin: M[o.medecinId]?.nom });
  exAVenir.sort((a, b) => a.date.localeCompare(b.date));
  const quand = (date, heure) => {
    const j = joursEntre(jour, date);
    const rel = j === 0 ? 'aujourd’hui' : j === 1 ? 'demain' : `dans ${j} jours`;
    return `${dateFr(date, true)}${heure ? ' à ' + heure.replace(':', 'h') : ''} · ${rel}`;
  };

  // État du dossier
  const derniereOrdo = d.ordonnances.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0];
  const examensPasses = d.examens.filter(e => e.date <= jour).sort((a, b) => b.date.localeCompare(a.date));
  const dernierEx = examensPasses[0];
  const horsRef = dernierEx ? (dernierEx.resultats || []).filter(horsNorme).length : 0;
  const nbVaccins = new Set(d.vaccins.map(v => v.vaccin)).size;

  // Points à surveiller
  const alertes = [];
  for (const t of enCours) {
    if (t.fin) {
      const j = joursEntre(jour, t.fin);
      if (j <= 30) alertes.push({ cls: j <= 7 ? 'fort' : '', txt: `${libelle('medicaments', parId(d.medicaments)[t.medicamentId]) || 'Traitement'} : fin prévue le ${dateFr(t.fin)}, ordonnance à renouveler`, href: `#/voir/traitements/${t.id}` });
    }
  }
  const finis = terminesRecemment(d.traitements, parId(d.medicaments), jour);
  if (finis.length) {
    const un = finis.length === 1;
    alertes.push({ cls: 'fort', txt: un ? `${libelle('medicaments', parId(d.medicaments)[finis[0].medicamentId])} : la durée de l’ordonnance s’est terminée le ${dateFr(finis[0].fin)}. Tu le prends toujours ?`
      : `${finis.length} traitements ont atteint la fin de leur ordonnance (le ${dateFr(finis[finis.length - 1].fin)}${finis[0].fin !== finis[finis.length - 1].fin ? ' et après' : ''}). Tu les prends toujours ?`, href: '#/mes-medicaments' });
  }
  for (const v of d.vaccins) {
    if (!v.prochainRappel) continue;
    const plusRecent = d.vaccins.filter(x => x.vaccin === v.vaccin).sort((x, y) => (y.date || '').localeCompare(x.date || ''))[0];
    if (plusRecent.id !== v.id) continue;
    const j = joursEntre(jour, v.prochainRappel);
    if (j <= 30) alertes.push({ cls: j < 0 ? 'fort' : '', txt: `Rappel ${v.vaccin} ${j < 0 ? 'prévu depuis le' : 'prévu le'} ${dateFr(v.prochainRappel)}`, href: `#/voir/vaccins/${v.id}` });
  }
  for (const o of d.ordonnances) if (!o.brouillon && dateDouteuse(o.date)) alertes.push({ cls: 'fort', txt: `Une ordonnance${M[o.medecinId] ? ' de ' + M[o.medecinId].nom : ''} est datée du ${dateFr(o.date)} : date à vérifier.`, href: `#/voir/ordonnances/${o.id}` });
  for (const { o, plan } of plans) if (plan.retard) alertes.push({ cls: 'fort', txt: `${plan.court} (${plan.faits + plan.prevus + 1}/${plan.total}) : prévu depuis le ${dateFr(plan.prochaine)}`, href: `#/voir/ordonnances/${o.id}` });
  for (const o of d.ordonnances) {
    if (!o.validite) continue;
    const j = joursEntre(jour, o.validite);
    if (j >= 0 && j <= 15) alertes.push({ cls: '', txt: `Ordonnance du ${dateFr(o.date)} valable jusqu’au ${dateFr(o.validite)}`, href: `#/voir/ordonnances/${o.id}` });
  }
  const derniere = await db.reglage('derniereSauvegarde');
  if (!consultation && (d.ordonnances.length || d.examens.length) && (!derniere || joursEntre(derniere.slice(0, 10), jour) > 30)) {
    alertes.push({ cls: 'fort', txt: derniere ? `Dernière sauvegarde le ${dateFr(derniere)} : pense à en refaire une.` : 'Aucune sauvegarde pour l’instant : fais-en une pour ne rien perdre.', href: '#/sauvegarde' });
  }
  const installee = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const publieLe = consultation ? await db.reglage('publieLe') : null;
  const estIOS = /iPhone|iPad/.test(navigator.userAgent);

  const tuile = (href, chiffre, titre, detail, cls = '') => `<a class="tuile ${cls}" href="${href}"><b>${esc(chiffre)}</b><span>${esc(titre)}</span><small>${esc(detail || '')}</small></a>`;
  const ligneRdv = r => `<li><a class="item" href="#/voir/rendezvous/${esc(r.id)}"><span class="date-bloc"><b>${esc(new Date(r.date + 'T12:00').getDate())}</b>${esc(new Date(r.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short' }))}</span>
    <span class="texte"><strong>${esc(M[r.medecinId]?.nom || C[r.centreId]?.nom || r.motif || 'Rendez-vous')}</strong><small>${esc([quand(r.date, r.heure), r.motif && (M[r.medecinId] || C[r.centreId]) ? r.motif : ''].filter(Boolean).join(' · '))}</small></span></a></li>`;
  const ligneEx = e => e.du ? `<li><a class="item" href="#/voir/ordonnances/${esc(e.ordId)}"><span class="date-bloc"><b>${esc(new Date(e.date + 'T12:00').getDate())}</b>${esc(new Date(e.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short' }))}</span>
    <span class="texte"><strong>${esc(e.intitule)}</strong><small>${esc(['vers le ' + dateFr(e.date), `${e.rang} sur ordonnance`, e.medecin].filter(Boolean).join(' · '))}</small></span><span class="etiquette">À faire</span></a></li>` : `<li><a class="item" href="#/voir/examens/${esc(e.id)}"><span class="date-bloc"><b>${esc(new Date(e.date + 'T12:00').getDate())}</b>${esc(new Date(e.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short' }))}</span>
    <span class="texte"><strong>${esc(e.intitule)}</strong><small>${esc([quand(e.date), C[e.centreId]?.nom || e.type].filter(Boolean).join(' · '))}</small></span></a></li>`;

  vue.innerHTML = `
    <header class="entete jour"><div><p class="sur">${esc(dateFr(jour, true))}</p><h1>Mon dossier santé</h1></div></header>
    ${consultation ? `<aside class="bandeau consult">Données du PC du <b>${esc(publieLe ? dateFr(publieLe) : '?')}</b>. <a href="#/sauvegarde">Mettre à jour</a></aside>` : ''}
    ${!installee && estIOS ? `<aside class="bandeau">Pour l’installer : menu de la page › <b>Partager</b> › <b>Sur l’écran d’accueil</b>.</aside>` : ''}

    <a class="carte-lien" href="#/mes-medicaments">
      <span class="vignette">${ico('pilule')}</span>
      <span class="texte"><strong>Mes médicaments</strong><small>${enCours.length ? `${enCours.length} traitement${enCours.length > 1 ? 's' : ''} en cours${duJour.length ? `, ${duJour.length} à prendre aujourd’hui` : ''}` : 'Aucun traitement en cours'}</small></span>
      <span class="chevron">›</span></a>

    <section class="groupe"><div class="titre-groupe"><h2>Prochains rendez-vous</h2><a class="edition" href="#/modifier/rendezvous/nouveau">Ajouter</a></div>
      <ul class="liste">${rdv.slice(0, 4).map(ligneRdv).join('') || '<li class="discret">Aucun rendez-vous prévu</li>'}</ul>
      ${rdv.length > 4 ? `<a class="lien-suite" href="#/liste/rendezvous">Voir les ${rdv.length} rendez-vous</a>` : ''}</section>

    <section class="groupe"><div class="titre-groupe"><h2>Prochains examens</h2><a class="edition" href="#/modifier/examens/nouveau?date=${esc(ajouterJours(jour, 7))}">Ajouter</a></div>
      <ul class="liste">${exAVenir.slice(0, 4).map(ligneEx).join('') || '<li class="discret">Aucun examen prévu</li>'}</ul></section>

    <section class="groupe"><h2>État du dossier</h2>
      <div class="tuiles">
        ${tuile('#/mes-medicaments', enCours.length, 'traitements en cours', enCours.length ? `${duJour.length} aujourd’hui` : '')}
        ${tuile('#/liste/ordonnances', d.ordonnances.length, 'ordonnances', derniereOrdo ? `dernière le ${dateFr(derniereOrdo.date)}` : '')}
        ${tuile('#/liste/examens', examensPasses.length, 'examens', dernierEx ? `dernier le ${dateFr(dernierEx.date)}${horsRef ? `, ${horsRef} hors réf.` : ''}` : '', horsRef ? 'alerte' : '')}
        ${tuile('#/liste/vaccins', nbVaccins, 'vaccins', d.vaccins.length ? `${d.vaccins.length} dose${d.vaccins.length > 1 ? 's' : ''}` : '')}
        ${tuile('#/liste/medecins', d.medecins.length, 'médecins', M && Object.values(M).find(m => m.traitant)?.nom || '')}
        ${tuile('#/liste/centres', d.centres.length, 'centres d’examen', '')}
      </div></section>

    ${alertes.length ? `<section class="groupe"><h2>À surveiller</h2><ul class="liste">${alertes.map(a => `<li><a class="alerte ${a.cls}" href="${esc(a.href)}">${esc(a.txt)}</a></li>`).join('')}</ul></section>` : ''}`;
}

// ---------- Mes médicaments ----------
async function pageMesMedicaments() {
  const jour = aujourdhui();
  const d = await charger('traitements', 'medicaments', 'ordonnances', 'medecins');
  const MED = parId(d.medicaments), O = parId(d.ordonnances), M = parId(d.medecins);
  const enCours = d.traitements.filter(t => traitementActif(t, jour));
  const photos = {};
  for (const id of new Set(enCours.map(t => t.medicamentId))) {
    const docs = await db.documentsDe('medicaments', id);
    photos[id] = { comprime: docs.find(x => x.role === 'comprime'), boite: docs.find(x => x.role === 'boite') };
  }
  const freqTxt = t => t.frequence === 'mois' ? (t.intervalle > 1 ? `Tous les ${t.intervalle} mois` : 'Une fois par mois')
    : t.frequence === 'semaine' ? (t.intervalle > 1 ? `Toutes les ${t.intervalle} semaines` : 'Une fois par semaine')
    : t.frequence === 'besoin' ? 'Si besoin' : 'Tous les jours';
  const carte = t => {
    const m = MED[t.medicamentId] || {};
    const o = O[t.ordonnanceId];
    const ph = photos[t.medicamentId] || {};
    const prochaine = prochainePrise(t, jour);
    return `<article class="carte med">
      <div class="med-photos">${ph.comprime ? `<img src="${urlBlob(ph.comprime)}" alt="Comprimé">` : ''}${ph.boite ? `<img src="${urlBlob(ph.boite)}" alt="Boîte">` : ''}${!ph.comprime && !ph.boite ? `<span class="vignette grande">${ico('pilule')}</span>` : ''}</div>
      <div class="med-texte">
        <h3><a href="#/voir/medicaments/${esc(t.medicamentId)}">${esc(m.nom || 'Médicament')}</a> <small>${esc([m.dosage, m.forme].filter(Boolean).join(', '))}</small></h3>
        ${m.generique ? `<p class="sur">${esc(m.generique)}</p>` : ''}
        <p class="poso">${esc(t.posologie || '')}</p>
        <p class="meta">${esc([freqTxt(t), t.frequence === 'besoin' ? '' : momentsDe(t).map(v => MOMENTS.find(x => x.v === v)?.l).filter(Boolean).join(', ')].filter(Boolean).join(' · '))}${prochaine && prochaine !== jour ? ` · prochaine prise le ${esc(dateFr(prochaine))}` : prochaine === jour ? ' · <b>à prendre aujourd’hui</b>' : ''}</p>
        <p class="meta">${esc([o ? `Ordonnance du ${dateFr(o.date)}` : '', o && M[o.medecinId] ? M[o.medecinId].nom : '', t.fin ? `jusqu’au ${dateFr(t.fin)}` : 'au long cours'].filter(Boolean).join(' · '))}</p>
      </div></article>`;
  };
  const tri = (await db.reglage('triMedicaments')) || 'specialite';
  const rangMoment = t => t.frequence === 'besoin' ? 99 : Math.min(99, ...momentsDe(t).map(v => MOMENTS.findIndex(x => x.v === v)).filter(i => i >= 0));
  const nomMed = t => (MED[t.medicamentId]?.nom || '').toLowerCase();
  let groupes, besoin = [];
  if (tri === 'moment') {
    groupes = MOMENTS.filter(mo => mo.v !== 'besoin').map(mo => ({ l: mo.l, items: enCours.filter(t => (t.frequence || 'jour') !== 'besoin' && momentsDe(t).includes(mo.v)) })).filter(g => g.items.length);
    besoin = enCours.filter(t => t.frequence === 'besoin');
  } else {
    // Regroupement par spécialité du médecin qui a prescrit (via l'ordonnance)
    const parSpe = new Map();
    for (const t of enCours) {
      const o = O[t.ordonnanceId], med = o && M[o.medecinId];
      const cle = med ? (med.specialite || '').trim() || med.nom || 'Médecin' : 'Sans ordonnance';
      if (!parSpe.has(cle)) parSpe.set(cle, { l: cle, medecins: new Set(), items: [] });
      const g = parSpe.get(cle);
      if (med && med.specialite) g.medecins.add(med.nom);
      g.items.push(t);
    }
    groupes = [...parSpe.values()].sort((a, b) => (a.l === 'Sans ordonnance') - (b.l === 'Sans ordonnance') || a.l.localeCompare(b.l, 'fr'));
    for (const g of groupes) {
      g.l = g.l.charAt(0).toUpperCase() + g.l.slice(1);
      g.sous = [...g.medecins].join(', ');
      g.items.sort((a, b) => rangMoment(a) - rangMoment(b) || nomMed(a).localeCompare(nomMed(b), 'fr'));
    }
  }
  const finis = terminesRecemment(d.traitements, MED, jour);
  vue.innerHTML = `${entete('Mes médicaments', { retour: '#/' })}
    ${finis.length ? `<section class="groupe termines"><h2>Terminés récemment (${finis.length})</h2>
      <p class="discret">La durée prévue par l’ordonnance est passée. Si tu prends toujours ces médicaments, touche « Je le prends toujours » : ils reviennent dans ta liste jusqu’à la prochaine ordonnance.</p>
      ${finis.map(t => `<article class="carte med fini"><div class="med-texte">
        <h3><a href="#/voir/traitements/${esc(t.id)}">${esc(libelle('medicaments', MED[t.medicamentId]) || 'Médicament')}</a></h3>
        <p class="poso">${esc(t.posologie || '')}</p>
        <p class="meta">${esc([O[t.ordonnanceId] ? `Ordonnance du ${dateFr(O[t.ordonnanceId].date)}` : '', O[t.ordonnanceId] && M[O[t.ordonnanceId].medecinId] ? M[O[t.ordonnanceId].medecinId].nom : '', `terminé le ${dateFr(t.fin)}`].filter(Boolean).join(' · '))}</p>
        <div class="actions gauche edition"><button class="btn petit" data-continuer="${esc(t.id)}">Je le prends toujours</button><button class="btn secondaire petit" data-arreter="${esc(t.id)}">Je l’ai arrêté</button></div>
      </div></article>`).join('')}</section>` : ''}
    ${enCours.length ? '' : `<section class="vide-etat">${ico('pilule', 'grand')}<h2>Aucun traitement en cours</h2><a class="btn edition" href="#/modifier/ordonnances/nouveau">Ajouter une ordonnance</a></section>`}
    ${enCours.length ? `<div class="choix-tri" role="group" aria-label="Regrouper les médicaments">
      <button class="${tri === 'specialite' ? 'actif' : ''}" data-tri="specialite">Par médecin</button>
      <button class="${tri === 'moment' ? 'actif' : ''}" data-tri="moment">Par moment de la journée</button></div>` : ''}
    ${groupes.map(g => `<section class="groupe"><h2 class="etiquette-spe">${esc(g.l)} <span class="nb">${g.items.length}</span></h2>${g.sous ? `<p class="discret sous-titre">${esc(g.sous)}</p>` : ''}${g.items.map(carte).join('')}</section>`).join('')}
    ${besoin.length ? `<section class="groupe"><h2>Si besoin</h2>${besoin.map(carte).join('')}</section>` : ''}
    <p class="discret centre"><a href="#/liste/traitements">Tous les traitements, y compris terminés</a></p>`;
  brancherTermines(pageMesMedicaments);
  $$('[data-tri]').forEach(b => b.addEventListener('click', async () => { await db.definirReglage('triMedicaments', b.dataset.tri); pageMesMedicaments(); }));
}

function brancherTermines(recharger) {
  $$('[data-continuer]').forEach(b => b.addEventListener('click', async () => {
    const t = await db.lire('traitements', b.dataset.continuer);
    t.finPrevue = t.fin; t.fin = ''; t.prolonge = true;
    await db.enregistrer('traitements', t);
    toast('Remis dans tes médicaments jusqu’à la prochaine ordonnance');
    recharger();
  }));
  $$('[data-arreter]').forEach(b => b.addEventListener('click', async () => {
    const t = await db.lire('traitements', b.dataset.arreter);
    t.vuTermine = true;
    await db.enregistrer('traitements', t);
    recharger();
  }));
}

// ---------- Listes ----------
async function pageListe(type, params) {
  const s = SCHEMAS[type];
  if (!s) return pageJour();
  const d = await charger(...new Set([type, 'medecins', 'centres', 'medicaments', 'ordonnances']));
  let items = d[type].filter(o => !o.brouillon);
  const meds = parId(d.medicaments), docs = parId(d.medecins), C = parId(d.centres);
  const q = db.normaliser(params.q || '');
  const filtreType = params.type || '';

  let contenu = '';
  const filtrer = (liste, f) => q ? liste.filter(o => db.normaliser(f(o)).includes(q)) : liste;

  if (type === 'medecins') {
    items = filtrer(items, o => [o.nom, o.specialite, o.etablissement, o.type].join(' '));
    items.sort((a, b) => (b.traitant ? 1 : 0) - (a.traitant ? 1 : 0) || a.nom.localeCompare(b.nom, 'fr'));
    contenu = `<ul class="liste">${items.map(o => `<li><a class="item" href="#/voir/medecins/${esc(o.id)}">
      <span class="pastille">${esc((o.nom || '?').replace(/^(dr\.?|pr\.?)\s+/i, '').slice(0, 1).toUpperCase())}</span>
      <span class="texte"><strong>${esc(o.nom)}</strong><small>${esc([o.specialite || o.type, o.etablissement].filter(Boolean).join(' · '))}</small></span>
      ${o.traitant ? '<span class="etiquette">Traitant</span>' : ''}</a></li>`).join('')}</ul>`;
  } else if (type === 'rendezvous') {
    items = filtrer(items, o => [o.motif, docs[o.medecinId]?.nom, C[o.centreId]?.nom, o.date].join(' '));
    const j = aujourdhui();
    const li = o => `<li><a class="item" href="#/voir/rendezvous/${esc(o.id)}"><span class="date-bloc"><b>${esc(new Date(o.date + 'T12:00').getDate())}</b>${esc(new Date(o.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }))}</span>
      <span class="texte"><strong>${esc(docs[o.medecinId]?.nom || C[o.centreId]?.nom || o.motif || 'Rendez-vous')}</strong><small>${esc([o.heure ? o.heure.replace(':', 'h') : '', o.motif].filter(Boolean).join(' · '))}</small></span></a></li>`;
    const aVenir = items.filter(o => o.date >= j).sort((a, b) => (a.date + (a.heure || '')).localeCompare(b.date + (b.heure || '')));
    const passes = items.filter(o => o.date < j).sort((a, b) => b.date.localeCompare(a.date));
    contenu = `<h2 class="inter">À venir</h2><ul class="liste">${aVenir.map(li).join('') || '<li class="discret">Aucun</li>'}</ul>
      <h2 class="inter">Passés</h2><ul class="liste">${passes.map(li).join('') || '<li class="discret">Aucun</li>'}</ul>`;
  } else if (type === 'centres') {
    items = filtrer(items, o => [o.nom, o.type, o.adresse].join(' '));
    items.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    contenu = `<ul class="liste">${items.map(o => `<li><a class="item" href="#/voir/centres/${esc(o.id)}">
      <span class="vignette">${ico('centre')}</span>
      <span class="texte"><strong>${esc(o.nom)}</strong><small>${esc([o.type, (o.adresse || '').split('\n').pop()].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ul>`;
  } else if (type === 'medicaments') {
    items = filtrer(items, o => [o.nom, o.generique, o.dosage].join(' '));
    items.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
    const vign = {};
    for (const m of items) { const ds = await db.documentsDe('medicaments', m.id); const p = ds.find(x => x.role === 'comprime') || ds.find(x => x.role === 'boite'); if (p) vign[m.id] = urlBlob(p); }
    contenu = `<ul class="liste">${items.map(o => `<li><a class="item" href="#/voir/medicaments/${esc(o.id)}">
      ${vign[o.id] ? `<img class="vignette" src="${vign[o.id]}" alt="">` : `<span class="vignette">${ico('pilule')}</span>`}
      <span class="texte"><strong>${esc(libelle('medicaments', o))}</strong><small>${esc([o.generique, o.forme].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ul>`;
  } else if (type === 'ordonnances') {
    items = filtrer(items, o => [o.objet, docs[o.medecinId]?.nom, o.date].join(' '));
    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const nbT = {};
    for (const t of await db.tous('traitements')) nbT[t.ordonnanceId] = (nbT[t.ordonnanceId] || 0) + 1;
    contenu = `<label class="btn edition import-cr">${ico('lire')} Importer une ordonnance (scan, PDF ou photo)<input type="file" id="import-ordo" accept="application/pdf,image/*" hidden></label>
      <ul class="liste">${items.map(o => `<li><a class="item" href="#/voir/ordonnances/${esc(o.id)}">
      <span class="date-bloc"><b>${esc(new Date(o.date + 'T12:00').getDate())}</b>${esc(new Date(o.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' }))}</span>
      <span class="texte"><strong>${esc(docs[o.medecinId]?.nom || 'Médecin non précisé')}</strong><small>${esc([o.objet, nbT[o.id] ? `${nbT[o.id]} médicament${nbT[o.id] > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ul>`;
  } else if (type === 'traitements') {
    items = filtrer(items, o => [meds[o.medicamentId]?.nom, meds[o.medicamentId]?.generique, o.posologie].join(' '));
    const enCours = items.filter(t => traitementActif(t)), passes = items.filter(t => !traitementActif(t));
    const li = t => `<li><a class="item" href="#/voir/traitements/${esc(t.id)}"><span class="vignette">${ico('pilule')}</span>
      <span class="texte"><strong>${esc(libelle('medicaments', meds[t.medicamentId]))}</strong><small>${esc(t.posologie || '')}</small></span></a></li>`;
    contenu = `<h2 class="inter">En cours</h2><ul class="liste">${enCours.map(li).join('') || '<li class="discret">Aucun</li>'}</ul>
      <h2 class="inter">Terminés ou arrêtés</h2><ul class="liste">${passes.map(li).join('') || '<li class="discret">Aucun</li>'}</ul>`;
  } else if (type === 'examens') {
    items = filtrer(items, o => [o.intitule, o.type, o.conclusion, docs[o.prescripteurId]?.nom, C[o.centreId]?.nom, (o.resultats || []).map(r => r.nom).join(' ')].join(' '));
    if (filtreType) items = items.filter(o => o.type === filtreType);
    items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const types = [...new Set(d.examens.map(e => e.type).filter(Boolean))];
    let annee = '';
    contenu = `<label class="btn secondaire edition import-cr">${ico('lire')} Importer un compte rendu de laboratoire<input type="file" id="import-cr" accept="application/pdf,image/*" hidden></label>
      ${types.length > 1 ? `<div class="puces">${['', ...types].map(t => `<a class="puce ${t === filtreType ? 'actif' : ''}" href="#/liste/examens?type=${encodeURIComponent(t)}${params.q ? '&q=' + encodeURIComponent(params.q) : ''}">${esc(t || 'Tous')}</a>`).join('')}</div>` : ''}
      <ul class="liste">${items.map(o => {
        const a = (o.date || '').slice(0, 4);
        const sep = a !== annee ? `<li class="annee">${esc(a)}</li>` : '';
        annee = a;
        const anomalies = (o.resultats || []).filter(horsNorme).length;
        return `${sep}<li><a class="item" href="#/voir/examens/${esc(o.id)}">
          <span class="date-bloc"><b>${esc(new Date(o.date + 'T12:00').getDate())}</b>${esc(new Date(o.date + 'T12:00').toLocaleDateString('fr-FR', { month: 'short' }))}</span>
          <span class="texte"><strong>${esc(o.intitule)}</strong><small>${esc([o.type, C[o.centreId]?.nom || docs[o.prescripteurId]?.nom].filter(Boolean).join(' · '))}</small></span>
          ${anomalies ? `<span class="etiquette alerte-etq">${anomalies} hors réf.</span>` : ''}</a></li>`;
      }).join('')}</ul>`;
  } else if (type === 'vaccins') {
    items = filtrer(items, o => [o.vaccin, o.nomCommercial, o.lieu, C[o.centreId]?.nom].join(' '));
    const groupes = {};
    for (const v of items) (groupes[v.vaccin] = groupes[v.vaccin] || []).push(v);
    const noms = Object.keys(groupes).sort((a, b) => a.localeCompare(b, 'fr'));
    contenu = noms.map(n => {
      const doses = groupes[n].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      return `<section class="carte vaccin"><h2>${esc(n)}</h2><p class="sur">Dernière dose le <b>${esc(dateFr(doses[0].date))}</b>${doses[0].prochainRappel ? ` · rappel prévu le ${esc(dateFr(doses[0].prochainRappel))}` : ''}</p>
        <ul class="liste compacte">${doses.map(v => `<li><a class="item" href="#/voir/vaccins/${esc(v.id)}"><span class="texte"><strong>${esc(dateFr(v.date))}</strong><small>${esc([v.rang, v.nomCommercial, C[v.centreId]?.nom || v.lieu].filter(Boolean).join(' · '))}</small></span></a></li>`).join('')}</ul></section>`;
    }).join('');
  }

  const vide = !d[type].length;
  vue.innerHTML = `${entete(s.titre, { retour: ['medicaments', 'traitements', 'vaccins', 'centres', 'rendezvous'].includes(type) ? '#/plus' : null, action: { href: `#/modifier/${type}/nouveau`, label: `Ajouter un ${s.singulier}` } })}
    ${!vide ? `<form class="recherche" role="search"><input type="search" name="q" placeholder="Rechercher" value="${esc(params.q || '')}" aria-label="Rechercher"></form>` : ''}
    ${vide ? `<section class="vide-etat">${ico(s.icone, 'grand')}<h2>Rien pour l’instant</h2><a class="btn edition" href="#/modifier/${type}/nouveau">Ajouter un ${esc(s.singulier)}</a>
      ${type === 'examens' ? `<p></p><label class="btn secondaire edition">${ico('lire')} Importer un compte rendu de laboratoire<input type="file" id="import-cr" accept="application/pdf,image/*" hidden></label>` : ''}
      ${type === 'ordonnances' ? `<p></p><label class="btn secondaire edition">${ico('lire')} Importer une ordonnance (scan, PDF ou photo)<input type="file" id="import-ordo" accept="application/pdf,image/*" hidden></label>` : ''}</section>` : contenu || '<p class="discret centre">Aucun résultat.</p>'}`;
  const icr = $('#import-cr', vue);
  if (icr) icr.onchange = () => { if (icr.files[0]) importerCompteRendu(icr.files[0]); };
  const iord = $('#import-ordo', vue);
  if (iord) iord.onchange = () => { if (iord.files[0]) importerOrdonnance(iord.files[0]); };

  const f = $('.recherche', vue);
  if (f) {
    const champ = f.q;
    let minuteur;
    champ.addEventListener('input', () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(() => {
        const p = new URLSearchParams({ ...(filtreType ? { type: filtreType } : {}), ...(champ.value ? { q: champ.value } : {}) });
        history.replaceState(null, '', `#/liste/${type}${p.toString() ? '?' + p : ''}`);
        pageListe(type, Object.fromEntries(p)).then(() => { const c = $('.recherche input', vue); c.focus(); c.setSelectionRange(c.value.length, c.value.length); });
      }, 250);
    });
    f.addEventListener('submit', e => e.preventDefault());
  }
}

// ---------- Fiches (lecture) ----------
function ligneInfo(l, v) { return v ? `<div class="info"><dt>${esc(l)}</dt><dd>${v}</dd></div>` : ''; }
function lien(type, o) { return o ? `<a href="#/voir/${type}/${esc(o.id)}">${esc(libelle(type, o))}</a>` : ''; }

async function blocDocuments(type, id, { lecture = false, labo = false } = {}) {
  const docs = (await db.documentsDe(type, id)).filter(d => !d.role);
  return `<section class="groupe"><h2>Documents</h2>
    <div class="galerie">${docs.map(d => `<figure class="doc">
      <button class="apercu" data-voir-doc="${esc(d.id)}" aria-label="Afficher ${esc(d.nom || 'le document')}">
        ${d.mime === 'application/pdf' ? `<span class="pdf">PDF</span>` : `<img src="${urlBlob(d)}" alt="">`}</button>
      <figcaption>${esc(d.nom || '')}</figcaption>
      ${lecture ? `<a class="btn petit edition" href="#/lecture/${esc(id)}/${esc(d.id)}">${ico('lire')} Lire les médicaments</a>` : ''}
      ${labo ? `<a class="btn petit edition" href="#/resultats/${esc(id)}/${esc(d.id)}">${ico('lire')} Lire les résultats</a>` : ''}
    </figure>`).join('')}
    <label class="ajout-doc edition">${ico('ajouter')}<span>Ajouter une photo ou un PDF</span>
      <input type="file" accept="image/*,application/pdf" multiple data-ajout-doc="${esc(type)}|${esc(id)}" hidden></label></div></section>`;
}

function brancherDocuments(apresAjout) {
  $$('[data-ajout-doc]', vue).forEach(inp => inp.addEventListener('change', async () => {
    const [parentType, parentId] = inp.dataset.ajoutDoc.split('|');
    const role = inp.dataset.role || null;
    for (const f of inp.files) {
      const blob = await compresserImage(f);
      if (role) for (const ancien of (await db.documentsDe(parentType, parentId)).filter(d => d.role === role)) { await db.supprimer('documents', ancien.id); oublierUrl(ancien.id); }
      await db.enregistrer('documents', { parentType, parentId, role, nom: f.name, mime: f.type === 'application/pdf' ? 'application/pdf' : (blob.type || f.type), blob, ajouteLe: new Date().toISOString() });
    }
    toast('Document ajouté');
    apresAjout();
  }));
  $$('[data-voir-doc]', vue).forEach(b => b.addEventListener('click', () => afficherDocument(b.dataset.voirDoc, apresAjout)));
}

async function afficherDocument(id, apresSuppression) {
  const d = await db.lire('documents', id);
  if (!d) return;
  const dlg = $('#visionneuse');
  const url = urlBlob(d);
  dlg.innerHTML = `<div class="barre"><button class="btn secondaire" data-fermer>Fermer</button>
    <a class="btn secondaire" href="${url}" target="_blank" rel="noopener">Ouvrir</a>
    <button class="btn danger edition" data-suppr>${ico('poubelle')} Supprimer</button></div>
    <div class="cadre">${d.mime === 'application/pdf' ? `<iframe src="${url}" title="Document PDF"></iframe>` : `<img src="${url}" alt="${esc(d.nom || 'Document')}">`}</div>`;
  $('[data-fermer]', dlg).onclick = () => dlg.close();
  $('[data-suppr]', dlg).onclick = async () => {
    dlg.close();
    if (await confirmer('Supprimer ce document ? Cette action est définitive.', 'Supprimer', true)) {
      await db.supprimer('documents', id); oublierUrl(id); toast('Document supprimé'); apresSuppression();
    }
  };
  dlg.showModal();
}

async function pageVoir(type, id) {
  const s = SCHEMAS[type];
  const o = await db.lire(type, id);
  if (!s || !o) { vue.innerHTML = `${entete('Fiche introuvable', { retour: '#/' })}`; return; }
  const d = await charger('medecins', 'centres', 'medicaments', 'ordonnances', 'traitements', 'examens', 'vaccins', 'rendezvous');
  const C = parId(d.centres);
  const M = parId(d.medecins), MED = parId(d.medicaments), O = parId(d.ordonnances);
  const recharger = () => pageVoir(type, id);
  let corps = '', titre = libelle(type, o);

  if (type === 'medecins') {
    const ords = d.ordonnances.filter(x => x.medecinId === id).sort((a, b) => b.date.localeCompare(a.date));
    const prescrits = d.examens.filter(x => x.prescripteurId === id);
    const rdvs = d.rendezvous.filter(r => r.medecinId === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const idsOrd = new Set(ords.map(x => x.id));
    const tEnCours = d.traitements.filter(t => idsOrd.has(t.ordonnanceId) && traitementActif(t));
    const vacc = d.vaccins.filter(v => v.vaccinateurId === id);
    titre = o.nom;
    const exLi = e => `<li><a class="item" href="#/voir/examens/${esc(e.id)}"><span class="texte"><strong>${esc(e.intitule)}</strong><small>${esc(dateFr(e.date))} · ${esc(e.type || '')}</small></span></a></li>`;
    corps = `<section class="carte"><p class="sur">${esc([o.specialite || o.type, o.traitant ? 'médecin traitant' : ''].filter(Boolean).join(' · '))}</p>
      <dl>${ligneInfo('Cabinet', esc(o.etablissement))}${ligneInfo('Adresse', esc(o.adresse).replace(/\n/g, '<br>'))}
      ${ligneInfo('Téléphone', o.telephone ? `<a href="tel:${esc(o.telephone.replace(/[^\d+]/g, ''))}">${esc(o.telephone)}</a>` : '')}
      ${ligneInfo('E-mail', o.email ? `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>` : '')}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl>
      ${o.telephone ? `<a class="btn" href="tel:${esc(o.telephone.replace(/[^\d+]/g, ''))}">${ico('tel')} Appeler</a>` : ''}</section>
      <section class="groupe"><h2>Traitements en cours (${tEnCours.length})</h2><ul class="liste">${tEnCours.map(t => `<li><a class="item" href="#/voir/traitements/${esc(t.id)}"><span class="texte"><strong>${esc(libelle('medicaments', MED[t.medicamentId]))}</strong><small>${esc(t.posologie || '')}</small></span></a></li>`).join('') || '<li class="discret">Aucun</li>'}</ul></section>
      <section class="groupe"><h2>Ordonnances (${ords.length})</h2><ul class="liste">${ords.map(x => `<li><a class="item" href="#/voir/ordonnances/${esc(x.id)}"><span class="texte"><strong>${esc(dateFr(x.date))}</strong><small>${esc(x.objet || '')}</small></span></a></li>`).join('') || '<li class="discret">Aucune</li>'}</ul></section>
      <section class="groupe"><h2>Examens prescrits (${prescrits.length})</h2><ul class="liste">${prescrits.map(exLi).join('') || '<li class="discret">Aucun</li>'}</ul></section>
      ${rdvs.length ? `<section class="groupe"><h2>Rendez-vous (${rdvs.length})</h2><ul class="liste">${rdvs.map(r => `<li><a class="item" href="#/voir/rendezvous/${esc(r.id)}"><span class="texte"><strong>${esc(dateFr(r.date))}${r.heure ? ' à ' + esc(r.heure) : ''}</strong><small>${esc(r.motif || '')}${r.date >= aujourdhui() ? ' · à venir' : ''}</small></span></a></li>`).join('')}</ul></section>` : ''}
      ${vacc.length ? `<section class="groupe"><h2>Vaccinations (${vacc.length})</h2><ul class="liste">${vacc.map(v => `<li><a class="item" href="#/voir/vaccins/${esc(v.id)}"><span class="texte"><strong>${esc(v.vaccin)}</strong><small>${esc(dateFr(v.date))}</small></span></a></li>`).join('')}</ul></section>` : ''}`;
  } else if (type === 'rendezvous') {
    titre = 'Rendez-vous';
    const m = M[o.medecinId], c = C[o.centreId];
    corps = `<section class="carte"><p class="sur">${esc(dateFr(o.date, true))}${o.heure ? ' à ' + esc(o.heure.replace(':', 'h')) : ''}</p>
      <dl>${ligneInfo('Médecin', lien('medecins', m))}${ligneInfo('Lieu', lien('centres', c) || (m && m.adresse ? esc(m.adresse).replace(/\n/g, '<br>') : ''))}
      ${ligneInfo('Téléphone', (m && m.telephone) || (c && c.telephone) ? `<a href="tel:${esc(((m && m.telephone) || c.telephone).replace(/[^\d+]/g, ''))}">${esc((m && m.telephone) || c.telephone)}</a>` : '')}
      ${ligneInfo('Motif', esc(o.motif))}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>`;
  } else if (type === 'centres') {
    const exs = d.examens.filter(x => x.centreId === id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    const vacc = d.vaccins.filter(v => v.centreId === id);
    titre = o.nom;
    const tel = o.telephone ? `<a href="tel:${esc(o.telephone.replace(/[^\d+]/g, ''))}">${esc(o.telephone)}</a>` : '';
    corps = `<section class="carte"><p class="sur">${esc(o.type || '')}</p>
      <dl>${ligneInfo('Adresse', esc(o.adresse).replace(/\n/g, '<br>'))}${ligneInfo('Téléphone', tel)}
      ${ligneInfo('E-mail', o.email ? `<a href="mailto:${esc(o.email)}">${esc(o.email)}</a>` : '')}
      ${ligneInfo('Site', o.site ? `<a href="${esc(o.site)}" target="_blank" rel="noopener">${esc(o.site)}</a>` : '')}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl>
      ${o.telephone ? `<a class="btn" href="tel:${esc(o.telephone.replace(/[^\d+]/g, ''))}">${ico('tel')} Appeler</a>` : ''}</section>
      <section class="groupe"><h2>Examens réalisés ici (${exs.length})</h2><ul class="liste">${exs.map(e => `<li><a class="item" href="#/voir/examens/${esc(e.id)}"><span class="texte"><strong>${esc(e.intitule)}</strong><small>${esc(dateFr(e.date))} · ${esc(e.type || '')}</small></span></a></li>`).join('') || '<li class="discret">Aucun</li>'}</ul></section>
      ${vacc.length ? `<section class="groupe"><h2>Vaccinations (${vacc.length})</h2><ul class="liste">${vacc.map(v => `<li><a class="item" href="#/voir/vaccins/${esc(v.id)}"><span class="texte"><strong>${esc(v.vaccin)}</strong><small>${esc(dateFr(v.date))}</small></span></a></li>`).join('')}</ul></section>` : ''}`;
  } else if (type === 'medicaments') {
    const docs = await db.documentsDe('medicaments', id);
    const photo = role => { const p = docs.find(x => x.role === role); return p ? `<button class="photo-role" data-voir-doc="${esc(p.id)}"><img src="${urlBlob(p)}" alt=""></button>` : `<span class="photo-role vide">${ico('pilule')}</span>`; };
    const ts = d.traitements.filter(t => t.medicamentId === id);
    corps = `<section class="carte"><p class="sur">${esc([o.generique, o.forme].filter(Boolean).join(' · '))}</p>
      <dl>${ligneInfo('Nom générique', esc(o.generique))}${ligneInfo('Dosage', esc(o.dosage))}${ligneInfo('Forme', esc(o.forme))}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>
      <section class="photos-med">
        <div><h2>La boîte</h2>${photo('boite')}<label class="btn secondaire petit edition">Photographier<input type="file" accept="image/*" hidden data-ajout-doc="medicaments|${esc(id)}" data-role="boite"></label></div>
        <div><h2>Le comprimé</h2>${photo('comprime')}<label class="btn secondaire petit edition">Photographier<input type="file" accept="image/*" hidden data-ajout-doc="medicaments|${esc(id)}" data-role="comprime"></label></div>
      </section>
      <section class="groupe"><h2>Prescriptions (${ts.length})</h2><ul class="liste">${ts.sort((a, b) => (b.debut || '').localeCompare(a.debut || '')).map(t => { const or = O[t.ordonnanceId]; return `<li><a class="item" href="#/voir/traitements/${esc(t.id)}"><span class="texte"><strong>${esc(t.posologie || 'Posologie non précisée')}</strong><small>${esc([or ? 'ordonnance du ' + dateFr(or.date) : '', or && M[or.medecinId] ? M[or.medecinId].nom : '', traitementActif(t) ? 'en cours' : 'terminé'].filter(Boolean).join(' · '))}</small></span></a></li>`; }).join('') || '<li class="discret">Aucune</li>'}</ul></section>`;
  } else if (type === 'ordonnances') {
    const ts = d.traitements.filter(t => t.ordonnanceId === id);
    titre = `Ordonnance du ${dateFr(o.date)}`;
    const rem = ordonnancesRemplacees(o, d.ordonnances, d.traitements, M);
    const actifsIci = ts.filter(t => traitementActif(t) && !t.arrete);
    const plusRecente = actifsIci.length && o.medecinId ? d.ordonnances.filter(x => x.id !== id && !x.brouillon && memeMedecin(x.medecinId, o.medecinId, M) && x.date > o.date && d.traitements.some(t => t.ordonnanceId === x.id)).sort((a, b) => a.date.localeCompare(b.date))[0] : null;
    const remplacante = o.remplaceePar && O[o.remplaceePar];
    const docsOrdo = await db.documentsDe('ordonnances', id);
    const bandeauDate = dateDouteuse(o.date) ? `<aside class="bandeau alerte-annonce"><p>La date de cette ordonnance (<b>${esc(dateFr(o.date))}</b>) n’est pas plausible${dateNaissanceConnue && o.date === dateNaissanceConnue ? ' : c’est ta date de naissance' : ' : c’est sans doute une date de naissance lue par erreur'}.</p>
      <div class="actions gauche edition">${docsOrdo.length ? `<button class="btn petit" data-relire>Relire la date sur le document</button>` : ''}<a class="btn secondaire petit" href="#/modifier/ordonnances/${esc(id)}">Corriger à la main</a></div></aside>` : '';
    const bandeaux = bandeauDate + (remplacante ? `<aside class="bandeau remplace">Remplacée par l’<a href="#/voir/ordonnances/${esc(remplacante.id)}">ordonnance du ${esc(dateFr(remplacante.date))}</a> : ses médicaments ne sont plus dans ta liste.</aside>` : '')
      + (rem.ts.length ? `<aside class="bandeau alerte-annonce edition"><p>L’ordonnance du ${esc(listeDates(rem.ordos))} du même médecin a encore <b>${rem.ts.length} médicament${rem.ts.length > 1 ? 's' : ''} en cours</b>. Si celle-ci la remplace, ces médicaments s’arrêteront le ${esc(dateFr(ajouterJours(o.date, -1)))}.</p>
          <button class="btn petit" data-remplacer="${esc(id)}">Cette ordonnance remplace la précédente</button></aside>` : '')
      + (!rem.ts.length && plusRecente && !remplacante ? `<aside class="bandeau alerte-annonce edition"><p>Le même médecin a fait une ordonnance plus récente, le <a href="#/voir/ordonnances/${esc(plusRecente.id)}">${esc(dateFr(plusRecente.date))}</a>. Les ${actifsIci.length} médicament${actifsIci.length > 1 ? 's' : ''} de celle-ci sont toujours comptés comme en cours.</p>
          <button class="btn petit" data-remplacer="${esc(plusRecente.id)}">L’ordonnance du ${esc(dateFr(plusRecente.date))} remplace celle-ci</button></aside>` : '')
      + (actifsIci.length && !rem.ts.length && !plusRecente ? `<div class="actions gauche edition arret-ordo"><button class="btn secondaire petit" data-arreter-ordo="${esc(id)}">Je ne prends plus les médicaments de cette ordonnance</button></div>` : '');
    corps = `${bandeaux}<section class="carte"><dl>${ligneInfo('Prescripteur', lien('medecins', M[o.medecinId]))}${ligneInfo('Objet', esc(o.objet))}
      ${ligneInfo('Valable jusqu’au', esc(dateFr(o.validite)))}${ligneInfo('Renouvelable', o.renouvelable ? 'Oui' : '')}${ligneInfo('Examens prescrits', esc(o.bioIntitule))}${ligneInfo('Jusqu’au', o.bioFin ? esc(dateFr(o.bioFin)) : '')}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>
      ${(() => {
        const exs = d.examens.filter(e => e.ordonnanceId === id && !e.brouillon).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
        const carteEx = e => {
          const res = e.resultats || [];
          const hors = res.filter(horsNorme);
          const montres = (hors.length ? hors : res).slice(0, 6);
          return `<article class="carte resultat-ordo"><a class="tete-res" href="#/voir/examens/${esc(e.id)}"><span class="texte"><strong>${esc(e.intitule || e.type || 'Examen')}</strong>
            <small>${esc([dateFr(e.date), C[e.centreId]?.nom, e.date > aujourdhui() ? 'à venir' : ''].filter(Boolean).join(' · '))}</small></span>
            ${hors.length ? `<span class="etiquette alerte-etq">${hors.length} hors réf.</span>` : res.length ? '<span class="etiquette">Normaux</span>' : ''}<span class="chevron">›</span></a>
            ${montres.length ? `<table class="resultats compact"><tbody>${montres.map(r => `<tr class="${horsNorme(r) ? 'hors' : ''}"><td>${esc(r.nom)}</td><td class="num"><b>${esc(r.valeur)}</b> ${esc(r.unite || '')}</td></tr>`).join('')}</tbody></table>` : (e.conclusion ? `<p>${esc(e.conclusion)}</p>` : '')}
            ${res.length > montres.length ? `<a class="lien-suite" href="#/voir/examens/${esc(e.id)}">Voir les ${res.length} résultats</a>` : ''}</article>`;
        };
        const lies = new Set(exs.map(e => e.id));
        const suggestions = d.examens.filter(e => !e.ordonnanceId && !e.brouillon && !lies.has(e.id) && e.date >= (o.date || '') && (!o.medecinId || !e.prescripteurId || e.prescripteurId === o.medecinId))
          .sort((a, b) => (a.date || '').localeCompare(b.date || '')).slice(0, 5);
        return `<section class="groupe" id="resultats-ordo"><h2>Résultats des examens (${exs.length})</h2>
          ${exs.map(carteEx).join('') || '<p class="discret carte">Aucun examen relié à cette ordonnance pour l’instant.</p>'}
          ${suggestions.length ? `<div class="edition"><h3>Examens qui viennent peut-être de cette ordonnance</h3><ul class="liste">${suggestions.map(e => `<li><div class="item"><span class="texte"><strong>${esc(e.intitule || e.type)}</strong><small>${esc([dateFr(e.date), C[e.centreId]?.nom, M[e.prescripteurId]?.nom].filter(Boolean).join(' · '))}</small></span><button class="btn secondaire petit" data-relier="${esc(e.id)}">Relier</button></div></li>`).join('')}</ul></div>` : ''}
          <a class="btn secondaire edition" href="#/modifier/examens/nouveau?ordonnanceId=${esc(id)}&prescripteurId=${esc(o.medecinId || '')}&date=${esc(aujourdhui())}">${ico('ajouter')} Ajouter un examen lié</a></section>`;
      })()}
      <section class="groupe"><h2>Médicaments prescrits (${ts.length})</h2><ul class="liste">${ts.map(t => `<li><a class="item" href="#/voir/traitements/${esc(t.id)}"><span class="vignette">${ico('pilule')}</span><span class="texte"><strong>${esc(libelle('medicaments', MED[t.medicamentId]))}</strong><small>${esc(t.posologie || '')}</small></span>${traitementActif(t) ? '<span class="etiquette">En cours</span>' : t.arrete ? '<span class="etiquette discrete">Arrêté</span>' : t.remplacePar ? `<span class="etiquette discrete">Remplacé le ${esc(dateFr(ajouterJours(t.fin, 1)))}</span>` : t.fin && t.fin < aujourdhui() ? `<span class="etiquette discrete">Terminé le ${esc(dateFr(t.fin))}</span>` : ''}</a></li>`).join('') || '<li class="discret">Aucun pour l’instant. Ajoute une photo de l’ordonnance pour laisser l’app les lire.</li>'}</ul>
      <div class="actions gauche edition"><a class="btn secondaire" href="#/modifier/traitements/nouveau?ordonnanceId=${esc(id)}&debut=${esc(o.date)}">${ico('ajouter')} Ajouter un médicament</a>
      <a class="btn secondaire" href="#/lecture/${esc(id)}/texte">${ico('lire')} Coller le texte de l’ordonnance</a></div></section>
      ${(() => {
        const plan = planBio(o, d.examens);
        if (!plan) return '';
        const pct = Math.round(100 * plan.faits / plan.total);
        const relire = docsOrdo.length && !plan.faits ? `<p class="edition"><button class="lien" data-relire>Relire l’ordonnance</button> pour mettre à jour la date, le délai (« dans 6 mois ») et la liste des analyses.</p>` : '';
        return `<section class="groupe"><h2>Examens à faire</h2><article class="carte suivi-bio">
          <p><b>${esc(plan.intitule)}</b></p>
          <p class="discret">${esc(plan.rythme)}${plan.total > 1 ? `, ${plan.total} fois` : ''}${plan.depart > o.date ? `, à faire vers le ${esc(dateFr(plan.depart))}` : ` à partir du ${esc(dateFr(o.date))}`}</p>
          <div class="jauge-bio"><span style="width:${pct}%"></span></div>
          <p><b>${plan.faits}</b> réalisé${plan.faits > 1 ? 's' : ''} sur <b>${plan.total}</b>${plan.prevus ? `, ${plan.prevus} déjà prévu${plan.prevus > 1 ? 's' : ''}` : ''}</p>
          ${plan.douteux ? '<p class="alerte-annonce">Date de l’ordonnance à vérifier : aucune échéance n’est calculée tant qu’elle n’est pas corrigée.</p>' : plan.termine ? '<p class="ok-annonce">Tous les examens de cette ordonnance sont faits.</p>'
            : plan.prochaine ? `<p class="${plan.retard ? 'alerte-annonce' : ''}">Prochain examen ${plan.retard ? 'prévu depuis le' : 'prévu vers le'} <b>${esc(dateFr(plan.prochaine))}</b></p>
              ${relire}<a class="btn edition" href="#/modifier/examens/nouveau?ordonnanceId=${esc(id)}&prescripteurId=${esc(o.medecinId || '')}&date=${esc(plan.prochaine)}&intitule=${encodeURIComponent(plan.intitule)}&type=${encodeURIComponent(typeBio(plan.intitule))}">${ico('ajouter')} Ajouter l’examen prévu</a>` : ''}
        </article></section>`;
      })()}
      ${await blocDocuments('ordonnances', id, { lecture: true })}`;
  } else if (type === 'traitements') {
    const m = MED[o.medicamentId], or = O[o.ordonnanceId];
    titre = libelle('medicaments', m) || 'Traitement';
    corps = `<section class="carte"><p class="sur">${traitementActif(o) ? 'Traitement en cours' : 'Traitement terminé ou arrêté'}</p>
      <dl>${ligneInfo('Médicament', lien('medicaments', m))}${ligneInfo('Nom générique', esc(m?.generique))}
      ${ligneInfo('Posologie', esc(o.posologie).replace(/\n/g, '<br>'))}
      ${ligneInfo('Fréquence', esc((o.intervalle > 1 && (o.frequence === 'mois' || o.frequence === 'semaine')) ? `Tous les ${o.intervalle} ${o.frequence === 'mois' ? 'mois' : 'semaines'}` : (FREQUENCES.find(x => x.v === (o.frequence || 'jour')) || {}).l))}
      ${ligneInfo('Moments', esc(momentsDe(o).map(v => MOMENTS.find(x => x.v === v)?.l).filter(Boolean).join(', ')))}
      ${ligneInfo('Prochaine prise', traitementActif(o) && prochainePrise(o) ? esc(dateFr(prochainePrise(o))) : '')}
      ${ligneInfo('Du', esc(dateFr(o.debut)))}${ligneInfo('Au', esc(dateFr(o.fin)) || (o.debut ? 'au long cours' : ''))}
      ${ligneInfo('Ordonnance', lien('ordonnances', or))}${ligneInfo('Prescripteur', or ? lien('medecins', M[or.medecinId]) : '')}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>`;
  } else if (type === 'examens') {
    const res = o.resultats || [];
    titre = o.intitule;
    corps = `<section class="carte"><p class="sur">${esc(o.type || '')} · ${esc(dateFr(o.date))}</p>
      <dl>${ligneInfo('Prescrit par', lien('medecins', M[o.prescripteurId]))}${ligneInfo('Centre', lien('centres', C[o.centreId]))}
      ${ligneInfo('Ordonnance', lien('ordonnances', O[o.ordonnanceId]))}${ligneInfo('Motif', esc(o.motif))}
      ${ligneInfo('Conclusion', esc(o.conclusion).replace(/\n/g, '<br>'))}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>
      ${res.length ? `<section class="groupe"><h2>Résultats</h2><table class="resultats"><thead><tr><th>Analyse</th><th class="num">Résultat</th><th class="num">Référence</th><th></th></tr></thead><tbody>
        ${res.map(r => `<tr class="${horsNorme(r) ? 'hors' : ''}"><td>${esc(r.nom)}</td><td class="num"><b>${esc(r.valeur)}</b> ${esc(r.unite || '')}</td>
          <td class="num">${esc(r.min && r.max ? `${r.min} – ${r.max}` : r.max ? `< ${r.max}` : r.min ? `> ${r.min}` : '')}</td>
          <td>${nombre(r.valeur) != null ? `<a class="mini" href="#/courbe/${encodeURIComponent(r.nom)}" aria-label="Évolution de ${esc(r.nom)}">${ico('courbe')}</a>` : ''}</td></tr>`).join('')}</tbody></table>
        <p class="discret">Les valeurs signalées sortent de l’intervalle de référence saisi. Seul ton médecin peut les interpréter.</p></section>` : ''}
      ${await blocDocuments('examens', id, { labo: true })}`;
  } else if (type === 'vaccins') {
    const autres = d.vaccins.filter(v => v.vaccin === o.vaccin && v.id !== id).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    titre = o.vaccin;
    corps = `<section class="carte"><p class="sur">${esc(o.rang || '')} · ${esc(dateFr(o.date))}</p>
      <dl>${ligneInfo('Nom commercial', esc(o.nomCommercial))}${ligneInfo('N° de lot', esc(o.lot))}${ligneInfo('Vacciné par', lien('medecins', M[o.vaccinateurId]))}
      ${ligneInfo('Lieu', lien('centres', C[o.centreId]) || esc(o.lieu))}${ligneInfo('Ordonnance', lien('ordonnances', O[o.ordonnanceId]))}${ligneInfo('Prochain rappel', esc(dateFr(o.prochainRappel)))}${ligneInfo('Notes', esc(o.notes).replace(/\n/g, '<br>'))}</dl></section>
      ${autres.length ? `<section class="groupe"><h2>Autres doses</h2><ul class="liste">${autres.map(v => `<li><a class="item" href="#/voir/vaccins/${esc(v.id)}"><span class="texte"><strong>${esc(dateFr(v.date))}</strong><small>${esc(v.rang || '')}</small></span></a></li>`).join('')}</ul></section>` : ''}
      ${await blocDocuments('vaccins', id)}`;
  }

  const retour = type === 'traitements' && o.ordonnanceId ? `#/voir/ordonnances/${o.ordonnanceId}` : `#/liste/${type}`;
  vue.innerHTML = `${entete(titre, { retour, action: { href: `#/modifier/${type}/${id}`, label: 'Modifier', icone: 'modifier' } })}${corps}`;
  brancherDocuments(recharger);
  $$('[data-remplacer]').forEach(b => b.addEventListener('click', async () => {
    const nouvelle = await db.lire('ordonnances', b.dataset.remplacer);
    const rem = ordonnancesRemplacees(nouvelle, await db.tous('ordonnances'), await db.tous('traitements'), parId(await db.tous('medecins')));
    if (!rem.ts.length) return;
    if (!(await confirmer(`Arrêter les ${rem.ts.length} médicament${rem.ts.length > 1 ? 's' : ''} de l’ordonnance du ${listeDates(rem.ordos)} au ${dateFr(ajouterJours(nouvelle.date, -1))} ? Seuls ceux de l’ordonnance du ${dateFr(nouvelle.date)} resteront dans ta liste.`, 'Oui, arrêter'))) return;
    await remplacerOrdonnances(nouvelle, rem.ts);
    toast('L’ancienne ordonnance est remplacée');
    recharger();
  }));
  $$('[data-relire]').forEach(brd => brd.onclick = async () => {
    brd.disabled = true; brd.textContent = 'Lecture du document…';
    try {
      const docs = await db.documentsDe('ordonnances', id);
      const doc = docs.find(x => x.mime === 'application/pdf') || docs.find(x => /^image\//.test(x.mime || ''));
      const lignes = doc.mime === 'application/pdf' ? await lirePdf(doc.blob, null) : await lireImage(doc.blob, null);
      const ent = extraireEntete(lignes, [...(lignes.entete || []), ...(lignes.brutes || [])]);
      if (ent.naissance) { await db.definirReglage('dateNaissance', ent.naissance); dateNaissanceConnue = ent.naissance; }
      const ord = await db.lire('ordonnances', id);
      if (ent.date && !dateDouteuse(ent.date)) ord.date = ent.date;
      else if (dateDouteuse(ord.date)) { toast('Je n’ai pas trouvé de date plausible sur le document : corrige-la à la main.'); recharger(); return; }
      const bio = extraireRenouvellement(lignes.brutes && lignes.brutes.length ? lignes.brutes : lignes);
      if (ord.bioIntitule && bio.intitule) ord.bioIntitule = bio.intitule;
      if (ord.bioIntitule && bio.delai) ord.bioDebut = dateApresDelai(ord.date, bio.delai);
      else if (ord.bioDebut && dateDouteuse(ord.bioDebut)) ord.bioDebut = '';
      await db.enregistrer('ordonnances', ord);
      toast(`Ordonnance du ${dateFr(ord.date)}${ord.bioDebut ? `, examen à faire vers le ${dateFr(ord.bioDebut)}` : ''}`);
    } catch (e) { toast('Lecture impossible : ' + e.message); }
    recharger();
  });
  $$('[data-arreter-ordo]').forEach(b => b.addEventListener('click', async () => {
    const r = await demander('Arrêter les médicaments de cette ordonnance', [{ nom: 'date', libelle: 'Dernier jour de prise', type: 'date', requis: true, valeur: ajouterJours(aujourdhui(), -1) }], 'Arrêter');
    if (!r || !r.date) return;
    for (const t of (await db.tous('traitements')).filter(t => t.ordonnanceId === id && traitementActif(t) && !t.arrete)) {
      t.finPrevue = t.finPrevue || t.fin || ''; t.fin = r.date < (t.debut || '') ? t.debut : r.date; t.vuTermine = true;
      await db.enregistrer('traitements', t);
    }
    toast('Ces médicaments ne sont plus dans ta liste');
    recharger();
  }));
  $$('[data-relier]').forEach(b => b.addEventListener('click', async () => {
    const e = await db.lire('examens', b.dataset.relier);
    if (!e) return;
    e.ordonnanceId = id;
    if (!e.prescripteurId && o.medecinId) e.prescripteurId = o.medecinId;
    await db.enregistrer('examens', e);
    toast('Examen relié à l’ordonnance');
    recharger();
  }));
}

// ---------- Formulaires ----------
function champHtml(c, val, refs) {
  const id = `f-${c.k}`;
  const aide = c.aide ? `<small class="aide">${esc(c.aide)}</small>` : '';
  const req = c.requis ? 'required' : '';
  switch (c.t) {
    case 'textarea': return `<label class="champ" for="${id}"><span>${esc(c.l)}</span><textarea id="${id}" name="${c.k}" rows="3" ${req}>${esc(val || '')}</textarea>${aide}</label>`;
    case 'select': return `<label class="champ" for="${id}"><span>${esc(c.l)}</span><select id="${id}" name="${c.k}">${c.options.map(o => `<option ${o === val ? 'selected' : ''} value="${esc(o)}">${esc(o || '—')}</option>`).join('')}</select></label>`;
    case 'bool': return `<label class="interrupteur"><input type="checkbox" name="${c.k}" ${val ? 'checked' : ''}><span>${esc(c.l)}</span></label>`;
    case 'frequence': return `<label class="champ" for="${id}"><span>${esc(c.l)}</span><select id="${id}" name="${c.k}">${FREQUENCES.map(o => `<option value="${o.v}" ${o.v === (val || 'jour') ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select>${aide}</label>`;
    case 'moments': return `<fieldset class="champ"><legend>${esc(c.l)}</legend><div class="puces">${MOMENTS.map(m => `<label class="puce-case"><input type="checkbox" name="moments" value="${m.v}" ${(val || []).includes(m.v) ? 'checked' : ''}><span>${m.l}</span></label>`).join('')}</div></fieldset>`;
    case 'ref': {
      const liste = (refs[c.ref] || []).slice().sort((a, b) => c.ref === 'ordonnances' ? (b.date || '').localeCompare(a.date || '') : libelle(c.ref, a).localeCompare(libelle(c.ref, b), 'fr'));
      return `<label class="champ" for="${id}"><span>${esc(c.l)}</span><div class="ref"><select id="${id}" name="${c.k}" ${req}>
        <option value="">${c.requis ? 'Choisir…' : '— Aucun —'}</option>${liste.map(o => `<option value="${esc(o.id)}" ${o.id === val ? 'selected' : ''}>${esc(libelle(c.ref, o))}</option>`).join('')}</select>
        ${c.ref !== 'ordonnances' ? `<button type="button" class="btn secondaire petit" data-creer="${c.ref}" data-cible="${id}">Nouveau</button>` : ''}</div></label>`;
    }
    case 'resultats': return `<fieldset class="champ"><legend>${esc(c.l)}</legend><div id="resultats">${(val || []).map(ligneResultat).join('')}</div>
      <button type="button" class="btn secondaire petit" id="ajout-resultat">${ico('ajouter')} Ajouter une valeur</button>
      <small class="aide">Recopie le nom, la valeur, l’unité et l’intervalle de référence indiqués par le laboratoire.</small></fieldset>`;
    default: {
      const liste = c.liste ? `<datalist id="l-${c.k}">${c.liste.map(x => `<option value="${esc(x)}">`).join('')}</datalist>` : '';
      return `<label class="champ" for="${id}"><span>${esc(c.l)}</span><input id="${id}" name="${c.k}" type="${c.t}" value="${esc(val || '')}" ${req} ${c.liste ? `list="l-${c.k}"` : ''} ${c.t === 'tel' ? 'inputmode="tel"' : ''}>${liste}${aide}</label>`;
    }
  }
}

function ligneResultat(r = {}) {
  return `<div class="ligne-res">
    <input name="r-nom" placeholder="Analyse (ex. Glycémie)" value="${esc(r.nom || '')}" aria-label="Analyse" list="noms-resultats">
    <input name="r-valeur" placeholder="Valeur" inputmode="decimal" value="${esc(r.valeur ?? '')}" aria-label="Valeur">
    <input name="r-unite" placeholder="Unité" value="${esc(r.unite || '')}" aria-label="Unité">
    <input name="r-min" placeholder="Réf. min" inputmode="decimal" value="${esc(r.min ?? '')}" aria-label="Référence minimum">
    <input name="r-max" placeholder="Réf. max" inputmode="decimal" value="${esc(r.max ?? '')}" aria-label="Référence maximum">
    <button type="button" class="mini" data-suppr-res aria-label="Retirer cette valeur">${ico('poubelle')}</button></div>`;
}

async function pageModifier(type, id, params) {
  const s = SCHEMAS[type];
  if (!s) return pageJour();
  const nouveau = id === 'nouveau';
  const o = nouveau ? {} : await db.lire(type, id);
  if (!o) return pageJour();
  if (nouveau) {
    for (const c of s.champs) {
      if (params[c.k] != null) o[c.k] = params[c.k];
      else if (c.defautAujourdhui && c.k !== 'fin') o[c.k] = aujourdhui();
      else if (c.defaut) o[c.k] = c.defaut;
    }
  }
  const refs = await charger('medecins', 'centres', 'medicaments', 'ordonnances');
  const nomsRes = new Set(ANALYSES.map(a => a[0]));
  if (type === 'examens') for (const e of await db.tous('examens')) for (const r of e.resultats || []) if (r.nom) nomsRes.add(r.nom);

  const retour = nouveau ? (params.ordonnanceId ? `#/voir/ordonnances/${params.ordonnanceId}` : `#/liste/${type}`) : `#/voir/${type}/${id}`;
  vue.innerHTML = `${entete(nouveau ? `Nouveau ${s.singulier}` : `Modifier`, { retour })}
    <form class="formulaire" novalidate>
      ${type === 'medicaments' ? `<div class="champ"><span>Rechercher dans la base des médicaments</span><input id="cherche-bdpm" type="search" placeholder="Nom ou molécule (3 lettres minimum)" autocomplete="off"><ul class="suggestions" id="suggestions"></ul></div>` : ''}
      ${type === 'ordonnances' && nouveau ? `<label class="champ"><span>Scan, PDF ou photo de l’ordonnance</span><input type="file" id="scan-ordo" accept="application/pdf,image/*"><small class="aide">Si tu joins le scan, l’app lit ensuite le médecin, la date et les médicaments.</small></label>` : ''}
      ${s.champs.map(c => champHtml(c, o[c.k], refs)).join('')}
      <datalist id="noms-resultats">${[...nomsRes].map(n => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="actions collantes">
        ${!nouveau ? `<button type="button" class="btn danger secondaire" id="supprimer">${ico('poubelle')} Supprimer</button>` : ''}
        <button type="submit" class="btn">Enregistrer</button></div>
    </form>`;

  const f = $('form', vue);
  // Création rapide d'un médecin ou d'un médicament depuis un formulaire
  $$('[data-creer]', f).forEach(b => b.addEventListener('click', async () => {
    const ref = b.dataset.creer;
    const champs = ref === 'medecins' ? [{ nom: 'nom', libelle: 'Nom', requis: true }, { nom: 'specialite', libelle: 'Spécialité (ex. Cardiologue)' }]
      : ref === 'centres' ? [{ nom: 'nom', libelle: 'Nom', requis: true }, { nom: 'type', libelle: 'Type (laboratoire, imagerie, hôpital, pharmacie…)' }]
      : [{ nom: 'nom', libelle: 'Nom commercial', requis: true }, { nom: 'generique', libelle: 'Nom générique' }, { nom: 'dosage', libelle: 'Dosage' }];
    const r = await demander(ref === 'medecins' ? 'Nouveau médecin' : ref === 'centres' ? 'Nouveau centre' : 'Nouveau médicament', champs, 'Créer');
    if (!r || !r.nom) return;
    const typeCentre = t => /imag|radio|scan|irm|echo|écho/i.test(t) ? 'Centre d’imagerie médicale' : /h[oô]pital|clinique/i.test(t) ? 'Hôpital / clinique' : /pharma/i.test(t) ? 'Pharmacie' : /vaccin/i.test(t) ? 'Centre de vaccination' : /labo|analyse|biolog/i.test(t) || !t ? 'Laboratoire d’analyses' : 'Autre';
    const obj = await db.enregistrer(ref, ref === 'medecins' ? { nom: r.nom, specialite: r.specialite, type: /pharma/i.test(r.specialite) ? 'Pharmacien·ne' : 'Médecin' }
      : ref === 'centres' ? { nom: r.nom, type: typeCentre(r.type) } : r);
    const sel = $('#' + b.dataset.cible, f);
    sel.insertAdjacentHTML('beforeend', `<option value="${esc(obj.id)}">${esc(libelle(ref, obj))}</option>`);
    sel.value = obj.id;
  }));
  // Résultats d'examen
  const zoneRes = $('#resultats', f);
  if (zoneRes) {
    $('#ajout-resultat', f).onclick = () => { zoneRes.insertAdjacentHTML('beforeend', ligneResultat()); zoneRes.lastElementChild.querySelector('input').focus(); };
    zoneRes.addEventListener('click', e => { const b = e.target.closest('[data-suppr-res]'); if (b) b.parentElement.remove(); });
    // Unité habituelle remplie automatiquement quand on choisit une analyse connue
    zoneRes.addEventListener('change', e => {
      if (e.target.name !== 'r-nom') return;
      const a = ANALYSES.find(x => db.normaliser(x[0]) === db.normaliser(e.target.value));
      const u = e.target.parentElement.querySelector('[name="r-unite"]');
      if (a && u && !u.value) u.value = a[1];
    });
  }
  // Recherche dans la BDPM (fiche médicament)
  const cb = $('#cherche-bdpm', f);
  if (cb) {
    const nbBdpm = await db.compter('bdpm');
    if (!nbBdpm) cb.placeholder = 'Base non importée (voir Sauvegarde et réglages)';
    let minuteur;
    cb.addEventListener('input', () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(async () => {
        const res = await db.chercherBdpm(cb.value);
        $('#suggestions', f).innerHTML = res.map(r => `<li><button type="button" data-cis="${esc(r.cis)}"><strong>${esc(r.nom)}</strong><small>${esc(r.substances || '')}</small></button></li>`).join('');
      }, 200);
    });
    $('#suggestions', f).addEventListener('click', async e => {
      const b = e.target.closest('[data-cis]');
      if (!b) return;
      const r = await db.lire('bdpm', b.dataset.cis);
      const p = decomposerDenomination(r);
      f.nom.value = p.nom; f.generique.value = p.generique; f.dosage.value = p.dosage; f.forme.value = p.forme;
      $('#suggestions', f).innerHTML = ''; cb.value = '';
    });
  }

  f.addEventListener('submit', async e => {
    e.preventDefault();
    const manquant = s.champs.find(c => c.requis && !(c.t === 'ref' ? f[c.k].value : f[c.k].value.trim()));
    if (manquant) { toast(`Renseigne « ${manquant.l} »`); f[manquant.k].focus(); return; }
    const obj = { ...o };
    for (const c of s.champs) {
      if (c.t === 'bool') obj[c.k] = f[c.k].checked;
      else if (c.t === 'moments') obj.moments = $$('input[name="moments"]:checked', f).map(x => x.value);
      else if (c.t === 'frequence') obj.frequence = f[c.k].value;
      else if (c.t === 'resultats') obj.resultats = $$('.ligne-res', f).map(l => ({ nom: l.querySelector('[name="r-nom"]').value.trim(), valeur: l.querySelector('[name="r-valeur"]').value.trim(), unite: l.querySelector('[name="r-unite"]').value.trim(), min: l.querySelector('[name="r-min"]').value.trim(), max: l.querySelector('[name="r-max"]').value.trim() })).filter(r => r.nom || r.valeur);
      else obj[c.k] = f[c.k].value.trim();
    }
    if (type === 'medecins' && obj.traitant) {
      for (const m of await db.tous('medecins')) if (m.traitant && m.id !== obj.id) { m.traitant = false; await db.enregistrer('medecins', m); }
    }
    if (type === 'traitements') {
      if (obj.frequence === 'besoin') obj.moments = ['besoin'];
      else { obj.moments = (obj.moments || []).filter(x => x !== 'besoin'); if (!obj.moments.length) obj.moments = ['matin']; }
    }
    const enr = await db.enregistrer(type, obj);
    const scan = $('#scan-ordo', f);
    if (scan && scan.files[0]) { toast('Enregistré, lecture du scan…'); return importerOrdonnance(scan.files[0], enr); }
    toast('Enregistré');
    aller(type === 'traitements' && params.ordonnanceId ? `#/voir/ordonnances/${params.ordonnanceId}` : `#/voir/${type}/${enr.id}`);
  });

  const bs = $('#supprimer', f);
  if (bs) bs.onclick = async () => {
    let message = `Supprimer définitivement cette fiche ?`;
    const traitements = await db.tous('traitements');
    if (type === 'ordonnances') { const n = traitements.filter(t => t.ordonnanceId === id).length; if (n) message = `Supprimer cette ordonnance et ses ${n} traitement${n > 1 ? 's' : ''} ? Les médicaments restent dans ta liste.`; }
    if (type === 'medicaments' && traitements.some(t => t.medicamentId === id)) { toast('Ce médicament est utilisé par un traitement : supprime d’abord le traitement.'); return; }
    if (!(await confirmer(message + ' Cette action est définitive.', 'Supprimer', true))) return;
    if (type === 'ordonnances') for (const t of traitements.filter(t => t.ordonnanceId === id)) await db.supprimer('traitements', t.id);
    if (type === 'medecins' || type === 'centres') {
      for (const m of ['ordonnances', 'examens', 'vaccins', 'rendezvous']) for (const x of await db.tous(m)) {
        let modifie = false;
        for (const k of (type === 'centres' ? ['centreId'] : ['medecinId', 'prescripteurId', 'realisateurId', 'vaccinateurId'])) if (x[k] === id) { x[k] = ''; modifie = true; }
        if (modifie) await db.enregistrer(m, x);
      }
    }
    for (const doc of await db.documentsDe(type, id)) { await db.supprimer('documents', doc.id); oublierUrl(doc.id); }
    await db.supprimer(type, id);
    toast('Supprimé');
    aller(type === 'traitements' && o.ordonnanceId ? `#/voir/ordonnances/${o.ordonnanceId}` : `#/liste/${type}`);
  };
}

function decomposerDenomination(r) {
  // ex. « DOLIPRANE 1000 mg, comprimé »
  const den = r.nom || '';
  const [avantVirgule] = den.split(/,(?!\d)/); // la virgule d'un dosage (« 1,25 mg ») n'est pas un séparateur
  const m = avantVirgule.match(/^(.*?)\s+(\d+(?:[.,]\d+)?(?:\s000)*\s?(?:mg|g|µg|microgrammes?|ml|ui|unités|%)(?:\s?\/\s?\d*[\d.,]*\s?(?:ml|g|mg|dose|unités)?)?.*)$/i);
  return {
    nom: titreCase(m ? m[1] : avantVirgule),
    dosage: m ? m[2].trim() : '',
    forme: (r.forme || den.split(/,(?!\d)/).slice(1).join(',')).trim(),
    generique: (r.substances || '').toLowerCase()
  };
}

// ---------- Lecture d'ordonnance ----------
let indexBdpm = null;
async function chargerIndexBdpm() {
  if (indexBdpm) return indexBdpm;
  const tousBdpm = await db.tous('bdpm');
  indexBdpm = new Map();
  for (const r of tousBdpm) {
    const k = db.normaliser(r.nom.split(/[\s,]/)[0]);
    if (!indexBdpm.has(k)) indexBdpm.set(k, []);
    indexBdpm.get(k).push(r);
  }
  return indexBdpm;
}

const jetons = t => db.normaliser(t).split(/[^a-z0-9]+/).filter(x => x.length >= 2);
// dosages seulement (nombre suivi d'une unité) : « OZEMPIC 0,25MG STYLO SC 1 » donne 0.25, pas le « 1 » du conditionnement
const dosages = t => [...db.normaliser(t).replace(/(\d)\s+(000)/g, '$1$2').matchAll(/(\d+(?:[.,]\d+)?)\s*(mg|g|µg|ug|mcg|microgrammes?|ml|ui|u|unites?|%)(?![a-z])/g)].map(x => String(parseFloat(x[1].replace(',', '.'))));
// nombres d'un libellé, normalisés : « 0,50 » et « 0,5 » donnent tous deux « 0.5 »
const nombres = t => (db.normaliser(t).replace(/(\d)\s+(000)/g, '$1$2').match(/\d+(?:[.,]\d+)?/g) || []).map(x => String(parseFloat(x.replace(',', '.'))));

// Rapproche une ligne lue d'un médicament : d'abord ta liste, puis la base publique
async function rapprocher(p, meds) {
  const mots = jetons(p.nom);
  const motsParen = jetons(p.dci);
  const cle = mots[0] || '';
  const cleParen = motsParen[0] || '';
  p.existant = null; p.candidats = []; p.statut = 'absent'; p.correction = '';
  if (cle.length < 3) return p;
  const premierMot = m => db.normaliser(m.nom).split(/\s+/)[0];
  // un médicament de ta liste ne convient que s'il a le même dosage (Ozempic 0,25 mg n'est pas Ozempic 1 mg)
  const nbL = dosages(p.nom);
  const memeNom = meds.filter(m => premierMot(m) === cle || (cleParen.length >= 4 && premierMot(m) === cleParen));
  p.existant = (nbL.length ? memeNom.find(m => { const nm = dosages(`${m.nom} ${m.dosage || ''}`); return nm.length && nm.every(n => nbL.includes(n)); }) : memeNom[0]) || null;
  const index = await chargerIndexBdpm();
  // clés de recherche : le nom (souvent la molécule) et la mention entre parenthèses (souvent la marque)
  const cles = [];
  for (const k of [cle, cleParen]) {
    if (k.length < 3 || cles.includes(k)) continue;
    if (index.has(k)) { cles.push(k); continue; }
    if (k.length >= 5) {
      let meilleure = 9, trouvee = '';
      for (const x of index.keys()) {
        if (Math.abs(x.length - k.length) > 1) continue;
        const d = distance(k, x);
        if (d < meilleure) { meilleure = d; trouvee = x; }
      }
      if (trouvee && meilleure <= (k.length >= 7 ? 2 : 1)) { cles.push(trouvee); if (k === cle && !index.has(cleParen)) p.correction = trouvee.toUpperCase(); }
    }
  }
  if (!cles.length) return p;
  const tous = [...new Set(cles.flatMap(k => index.get(k)))];
  const nbLigne = dosages(p.nom).length ? dosages(p.nom) : nombres(p.nom), motsLigne = [...new Set([...mots, ...motsParen])].filter(m => !/^\d/.test(m) && m.length >= 3);
  const notes = tous.map(r => {
    const tr = jetons(r.nom), nr = nombres(r.nom);
    let score = 0;
    for (const m of motsLigne) if (tr.some(t => t.startsWith(m) || m.startsWith(t))) score += 1;
    for (const n of nbLigne) if (nr.includes(n)) score += 2;
    if (cleParen && index.has(cleParen) && cleParen !== cle && !index.has(cle) && tr[0] === cleParen) score += 2; // marque précisée entre parenthèses
    if (index.has(cle) && tr[0] === cle) score += 3; // le nom écrit en tête de ligne est une spécialité connue : il prime
    if (/non commercialis/i.test(r.etat || '')) score -= 3;
    return { r, score };
  }).sort((a, b) => b.score - a.score);
  p.candidats = notes.slice(0, 6).map(x => x.r);
  const dosagesDifferents = new Set(p.candidats.map(c => nombres(c.nom).join('/'))).size > 1;
  // trouvé seulement grâce à la parenthèse (« (Vitamine D3) ») et pas par le nom : à vérifier
  const parNom = cles.includes(cle) || (p.correction && cles[0] && cles[0] !== cleParen);
  p.statut = p.correction || !parNom ? 'proche'
    : nbLigne.length ? (nombres(p.candidats[0].nom).some(n => nbLigne.includes(n)) ? 'sur' : 'proche')
    : (dosagesDifferents ? 'proche' : 'sur'); // pas de dosage écrit et plusieurs dosages existent : à vérifier
  return p;
}

function ajouterDuree(iso, duree) {
  if (!iso || !duree) return '';
  const d = new Date(iso + 'T12:00:00');
  if (duree.unite === 'mois') d.setMonth(d.getMonth() + duree.n);
  else d.setDate(d.getDate() + duree.n * (duree.unite === 'semaine' ? 7 : 1) - 1);
  return d.toISOString().slice(0, 10);
}

async function pageLecture(ordonnanceId, docId) {
  const ord = await db.lire('ordonnances', ordonnanceId);
  if (!ord) return pageJour();
  const retour = ord.brouillon ? '#/liste/ordonnances' : `#/voir/ordonnances/${ordonnanceId}`;

  // Variante « Coller le texte » (Texte en direct d'iOS)
  if (docId === 'texte') {
    vue.innerHTML = `${entete('Coller le texte', { retour })}
      <section class="carte"><p>Ouvre la photo de l’ordonnance dans l’app <b>Photos</b>, fais un appui long sur le texte, touche <b>Tout sélectionner</b> puis <b>Copier</b>. Reviens ici et colle le texte ci-dessous.</p>
      <textarea id="texte-colle" rows="10" placeholder="Colle ici le texte de l’ordonnance"></textarea>
      <div class="actions"><button class="btn" id="analyser">Analyser le texte</button></div></section>`;
    $('#analyser').onclick = () => {
      const t = $('#texte-colle').value;
      if (!t.trim()) { toast('Colle d’abord le texte'); return; }
      afficherPropositions(ord, t.split(/\r?\n/), null, t);
    };
    return;
  }

  const doc = await db.lire('documents', docId);
  if (!doc) return pageJour();
  const estPdf = doc.mime === 'application/pdf';
  vue.innerHTML = `${entete('Lecture de l’ordonnance', { retour })}
    <section class="lecture">${estPdf ? '' : `<img src="${urlBlob(doc)}" alt="Ordonnance" class="ordo-image">`}
    <div id="etat-lecture" class="carte"><p>Lecture en cours sur ton iPhone… <b id="pct">0 %</b></p><div class="jauge"><span id="barre" style="width:0%"></span></div>
    <p class="discret">La première lecture charge le module (jusqu’à 30 secondes). Rien n’est envoyé sur Internet.</p></div></section>`;
  const prog = p => { const e = $('#pct'); if (e) { e.textContent = p + ' %'; $('#barre').style.width = p + '%'; } };
  let lignes;
  try {
    lignes = estPdf ? await lirePdf(doc.blob, prog) : await lireImage(doc.blob, prog);
  } catch (e) {
    $('#etat-lecture').innerHTML = `<p>La lecture n’a pas pu se faire : ${esc(e.message)}</p>`;
    return;
  }
  afficherPropositions(ord, lignes, estPdf ? null : doc);
}

async function afficherPropositions(ord, lignes, doc, texteBrut) {
  const ordonnanceId = ord.id;
  const props = extrairePropositions(lignes).filter(p => !estAnalyse(p.nom));
  const ent = extraireEntete(lignes, [...(lignes.entete || []), ...(lignes.brutes || [])]);
  const bio = extraireRenouvellement(lignes.brutes && lignes.brutes.length ? lignes.brutes : lignes);
  // sur une ordonnance de médicaments, un mot comme « glycémies » ne suffit pas : il faut une mention explicite
  const bioProbable = bio.trouve && (!props.length || bio.explicite);
  const medecins = await db.tous('medecins');
  const nomFamille = ent.nom ? db.normaliser(ent.nom.split(' ').pop()) : '';
  const medExistant = (ent.rpps && medecins.find(m => m.rpps === ent.rpps)) || (nomFamille.length >= 3 && medecins.find(m => db.normaliser(m.nom).split(/\s+/).includes(nomFamille))) || null;
  const medActuel = medecins.find(m => m.id === ord.medecinId) || null;
  const dateDiff = ent.date && ent.date !== ord.date;
  const meds = await db.tous('medicaments');
  const nbBdpm = await db.compter('bdpm');
  for (const p of props) await rapprocher(p, meds);

  const etiquette = p => p.existant ? '<span class="etat sur">Dans ta liste</span>'
    : p.statut === 'sur' ? '<span class="etat sur">Trouvé dans la base</span>'
    : p.statut === 'proche' ? `<span class="etat proche">${p.correction ? `Lu « ${esc(p.nom.split(' ')[0])} », proche de ${esc(p.correction)}` : 'Dosage à vérifier'}</span>`
    : '<span class="etat absent">Pas dans la base des médicaments</span>';

  vue.innerHTML = `${entete('Vérifier les médicaments', { retour: ord.brouillon ? '#/liste/ordonnances' : `#/voir/ordonnances/${ordonnanceId}` })}
    ${doc ? `<img src="${urlBlob(doc)}" alt="Ordonnance" class="ordo-image">` : ''}
    <section class="groupe">
    <p class="discret">Compare chaque fiche avec l’ordonnance. Les lignes incertaines sont <b>décochées</b> : coche-les seulement si elles sont justes.${nbBdpm ? '' : ' Importe la base des médicaments (Sauvegarde et réglages) pour une meilleure reconnaissance.'}</p>
    ${`<article class="carte entete-ordo"><h2>En-tête de l’ordonnance</h2>
      <label class="champ"><span>Date de l’ordonnance${ent.date ? (ent.dateSure ? ' (lue sur le document)' : ' (lue sous un tampon : vérifie-la)') : ' (non lue : vérifie-la)'}</span><input type="date" id="date-ordo" value="${esc(ent.date || ord.date)}"></label>
      ${ent.nom ? (medExistant ? `<p>Médecin reconnu : <b>${esc(medExistant.nom)}</b>, déjà dans ta liste.</p>
          ${medActuel && medActuel.id === medExistant.id ? '' : `<label class="interrupteur"><input type="checkbox" id="med-associer" checked><span>Associer l’ordonnance à ce médecin</span></label>`}`
        : `<label class="interrupteur"><input type="checkbox" id="med-creer" ${medActuel ? '' : 'checked'}><span>Créer ce médecin et l’associer à l’ordonnance</span></label>
          <div class="champs-med">
          <label class="champ"><span>Nom</span><input id="med-nom" value="${esc(ent.nom)}"></label>
          <label class="champ"><span>Spécialité</span><input id="med-spe" value="${esc(ent.specialite)}"></label>
          <label class="champ"><span>Téléphone</span><input id="med-tel" inputmode="tel" value="${esc(ent.telephone)}"></label>
          <label class="champ"><span>Adresse</span><textarea id="med-adr" rows="2">${esc(ent.adresse)}</textarea></label>
          ${ent.rpps ? `<label class="champ"><span>N° RPPS</span><input id="med-rpps" value="${esc(ent.rpps)}"></label>` : ''}</div>
          ${medActuel ? `<p class="discret">L’ordonnance est actuellement associée à ${esc(medActuel.nom)}.</p>` : ''}`) : ''}
    </article>`}
    ${(() => { const n = nombreAnnonce(lignes); return n == null ? '' : n === props.length ? `<p class="carte ok-annonce">L’ordonnance annonce ${n} médicament${n > 1 ? 's' : ''} : ${props.length} trouvé${props.length > 1 ? 's' : ''}.</p>` : `<p class="carte alerte-annonce">Attention : l’ordonnance annonce ${n} médicament${n > 1 ? 's' : ''}, l’app en a trouvé ${props.length}. Vérifie avec l’ordonnance et ajoute ceux qui manquent à la main.</p>`; })()}
    ${bioProbable || !props.length ? `<article class="carte bio-ordo"><h2>Examens prescrits</h2>
      <label class="interrupteur"><input type="checkbox" id="bio-garder" ${bioProbable ? 'checked' : ''}><span>Cette ordonnance prescrit des examens à faire (prise de sang, imagerie…)</span></label>
      <div class="champs-bio">
      <label class="champ"><span>Examens</span><input id="bio-intitule" value="${esc(bio.intitule || ord.bioIntitule || '')}" placeholder="ex. Bilan sanguin : NFS, créatinine"></label>
      <label class="champ"><span>Rythme</span><select id="bio-rythme">${Object.keys(PAS_BIO).map(r => `<option ${r === (bio.rythme || 'Une seule fois') ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      <label class="champ"><span>Premier examen à faire vers le</span><input id="bio-debut" type="date" value="${esc(bio.delai ? dateApresDelai(ent.date || ord.date || aujourdhui(), bio.delai) : '')}"><small class="aide">${bio.delai ? `L’ordonnance indique « dans ${bio.delai.n} ${esc(bio.delai.unite)} ». ` : ''}Laisse vide si l’examen est à faire tout de suite.</small></label>
      <label class="champ"><span>Nombre d’examens prévus</span><input id="bio-nombre" type="number" min="1" inputmode="numeric" value="${esc(bio.nombre || '1')}"><small class="aide">« À renouveler 11 fois » veut dire 12 examens au total.</small></label></div>
    </article>` : ''}
    ${props.length ? '' : '<p class="carte">Aucun médicament reconnu. Si l’ordonnance est manuscrite ou peu lisible, essaie « Coller le texte de l’ordonnance » ou ajoute les médicaments à la main.</p>'}
    <div id="propositions">${props.map((p, lIndex) => {
      const garder = !!(p.existant || p.statut === 'sur');
      return `<article class="carte proposition ${garder ? '' : 'incertaine'}" data-i="${lIndex}">
      <div class="tete-prop"><label class="interrupteur"><input type="checkbox" name="garder" ${garder ? 'checked' : ''}><span>Garder</span></label>${etiquette(p)}</div>
      <p class="lu">Lu : « ${esc(p.ligne)} »</p>
      <label class="champ"><span>Médicament</span><select name="choix">
        ${p.existant ? `<option value="m:${esc(p.existant.id)}" selected>Ma liste : ${esc(libelle('medicaments', p.existant))}</option>` : ''}
        ${p.candidats.map((c, j) => `<option value="b:${esc(c.cis)}" ${!p.existant && j === 0 ? 'selected' : ''}>${esc(c.nom)}</option>`).join('')}
        <option value="n:" ${!p.existant && !p.candidats.length ? 'selected' : ''}>Nouveau : nom ci-dessous</option>
      </select></label>
      <label class="champ"><span>Nom si nouveau</span><input name="nom" value="${esc(titreCase(p.nom))}"></label>
      ${p.dci ? `<p class="discret">Entre parenthèses sur l’ordonnance : ${esc(p.dci)}</p>` : ''}
      <label class="champ"><span>Posologie</span><textarea name="posologie" rows="2">${esc(p.posologie)}</textarea></label>
      <label class="champ"><span>Fréquence</span><select name="frequence">${FREQUENCES.map(o => `<option value="${o.v}" ${o.v === devinerFrequence(p.posologie) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></label>
      <div class="puces">${MOMENTS.map(m => `<label class="puce-case"><input type="checkbox" name="moments" value="${m.v}" ${devinerMoments(p.posologie).includes(m.v) ? 'checked' : ''}><span>${m.l}</span></label>`).join('')}</div>
      ${p.duree ? `<p class="discret">Fin calculée : ${esc(dateFr(ajouterDuree(ord.date, p.duree)))} (${p.duree.n} ${p.duree.unite}${p.duree.n > 1 && p.duree.unite !== 'mois' ? 's' : ''})</p>` : ''}
    </article>`; }).join('')}</div>
    <details class="carte"><summary>Texte lu en entier</summary><pre class="texte-lu">${esc(texteBrut || lignes.join('\n'))}</pre>
      ${lignes.entete && lignes.entete.length ? `<h3>Haut de la page (lecture fine)</h3><pre class="texte-lu">${esc(lignes.entete.join('\n'))}</pre>` : ''}</details>
    <div class="actions collantes">${ord.brouillon ? '<a class="btn danger secondaire" href="#/liste/ordonnances">Annuler l’import</a>' : ''}<a class="btn secondaire" href="#/modifier/traitements/nouveau?ordonnanceId=${esc(ordonnanceId)}&debut=${esc(ord.date)}">Ajouter à la main</a>
    ${true ? `<button class="btn" id="valider">${props.length ? 'Enregistrer' : 'Enregistrer l’en-tête'}</button>` : ''}</div></section>`;

  $$('.proposition [name="garder"]').forEach(c => c.addEventListener('change', () => c.closest('.proposition').classList.toggle('incertaine', !c.checked)));
  const cc = $('#med-creer');
  if (cc) { const maj = () => $('.champs-med').style.display = cc.checked ? '' : 'none'; cc.addEventListener('change', maj); maj(); }
  const dOrdo = $('#date-ordo');
  if (dOrdo && bio.delai && $('#bio-debut')) dOrdo.addEventListener('change', () => { if (dOrdo.value) $('#bio-debut').value = dateApresDelai(dOrdo.value, bio.delai); });
  const bg = $('#bio-garder');
  if (bg) { const maj = () => $('.champs-bio').style.display = bg.checked ? '' : 'none'; bg.addEventListener('change', maj); maj(); }
  // Applique l'en-tête (médecin, date) à l'ordonnance
  const appliquerEntete = async () => {
    let modifie = false;
    if ($('#med-creer') && $('#med-creer').checked && $('#med-nom').value.trim()) {
      const spe = $('#med-spe').value.trim();
      const m = await db.enregistrer('medecins', { nom: $('#med-nom').value.trim(), specialite: spe, type: 'Médecin', telephone: $('#med-tel').value.trim(), adresse: $('#med-adr').value.trim(), rpps: $('#med-rpps') ? $('#med-rpps').value.trim() : '' });
      ord.medecinId = m.id; modifie = true;
    } else if ($('#med-associer') && $('#med-associer').checked && medExistant) {
      ord.medecinId = medExistant.id; modifie = true;
    }
    const dSaisie = $('#date-ordo') && $('#date-ordo').value;
    if (dSaisie && dSaisie !== ord.date) { ord.date = dSaisie; modifie = true; }
    if ($('#bio-garder') && $('#bio-garder').checked && $('#bio-intitule').value.trim()) {
      ord.bioIntitule = $('#bio-intitule').value.trim(); ord.bioRythme = $('#bio-rythme').value; ord.bioNombre = $('#bio-nombre').value; ord.bioDebut = $('#bio-debut').value || ''; modifie = true;
      if (!ord.objet) ord.objet = ord.bioIntitule.slice(0, 80);
    }
    if (modifie) await db.enregistrer('ordonnances', ord);
    return modifie;
  };
  const bv = $('#valider');
  if (ent.naissance) { db.definirReglage('dateNaissance', ent.naissance); dateNaissanceConnue = ent.naissance; }
  if (bv) bv.onclick = async () => {
    const dv = $('#date-ordo') && $('#date-ordo').value;
    if (dv && dateDouteuse(dv) && !(await confirmer(`La date ${dateFr(dv)} n’est pas plausible pour une ordonnance (c’est peut-être une date de naissance). Enregistrer quand même ?`, 'Enregistrer quand même'))) return;
    if (ord.brouillon) { delete ord.brouillon; await db.enregistrer('ordonnances', ord); }
    brouillon = null;
    await appliquerEntete();
    let n = 0;
    const finParIndex = {};
    for (const art of $$('.proposition')) {
      if (!art.querySelector('[name="garder"]').checked) continue;
      const iProp = +art.dataset.i;
      const p = props[iProp];
      // « … pendant 4 semaines PUIS … » : le traitement suivant commence le lendemain de la fin du précédent
      const debutT = p.apres && finParIndex[iProp - 1] ? ajouterJours(finParIndex[iProp - 1], 1) : ord.date;
      const finT = ajouterDuree(debutT, p.duree);
      finParIndex[iProp] = finT;
      const [genre, val] = art.querySelector('[name="choix"]').value.split(/:(.*)/s);
      let medicamentId;
      if (genre === 'm') medicamentId = val;
      else if (genre === 'b') {
        const r = await db.lire('bdpm', val);
        const dejaLa = (await db.tous('medicaments')).find(m => m.cis === r.cis);
        medicamentId = dejaLa ? dejaLa.id : (await db.enregistrer('medicaments', { ...decomposerDenomination(r), cis: r.cis })).id;
      } else {
        const nom = art.querySelector('[name="nom"]').value.trim();
        if (!nom) continue;
        const dm = nom.match(/^(.*?)\s+(\d[\d.,\s]*\s?(?:mg|g|µg|ml|ui|u\/ml|%)\S*)/i);
        medicamentId = (await db.enregistrer('medicaments', { nom: titreCase(dm ? dm[1] : nom), dosage: dm ? dm[2] : '', generique: '' })).id;
      }
      const MEDx = parId(await db.tous('medicaments'));
      for (const ancien of (await db.tous('traitements')).filter(t => t.ordonnanceId !== ordonnanceId && traitementActif(t, ord.date) && (t.debut || '') < ord.date && !t.fin && memeMedicament(t, { medicamentId }, MEDx))) {
        ancien.fin = ajouterJours(ord.date, -1); await db.enregistrer('traitements', ancien);
      }
      await db.enregistrer('traitements', {
        medicamentId, ordonnanceId, debut: debutT, fin: finT, apresPrecedent: !!p.apres,
        posologie: art.querySelector('[name="posologie"]').value.trim(),
        frequence: art.querySelector('[name="frequence"]').value, intervalle: devinerIntervalle(p.posologie),
        moments: (() => { const fr = art.querySelector('[name="frequence"]').value; if (fr === 'besoin') return ['besoin']; const m = $$('[name="moments"]:checked', art).map(x => x.value).filter(x => x !== 'besoin'); return m.length ? m : ['matin']; })()
      });
      n++;
    }
    if (!n) { toast('En-tête enregistré, aucun médicament coché'); aller(`#/voir/ordonnances/${ordonnanceId}`); return; }
    const ordFinal = await db.lire('ordonnances', ordonnanceId);
    const rem = ordonnancesRemplacees({ ...ordFinal, avecMedicaments: true }, await db.tous('ordonnances'), (await db.tous('traitements')).filter(t => t.ordonnanceId !== ordonnanceId), parId(await db.tous('medecins')));
    if (rem.ts.length && await confirmer(`Le même médecin t’avait déjà prescrit ${rem.ts.length} médicament${rem.ts.length > 1 ? 's' : ''} encore en cours (ordonnance du ${listeDates(rem.ordos)}). Cette nouvelle ordonnance la remplace-t-elle ? Si oui, ces médicaments s’arrêtent le ${dateFr(ajouterJours(ordFinal.date, -1))} et seuls ceux de la nouvelle ordonnance restent dans ta liste.`, 'Oui, elle la remplace')) {
      await remplacerOrdonnances(ordFinal, rem.ts);
    }
    toast(`${n} traitement${n > 1 ? 's' : ''} créé${n > 1 ? 's' : ''}`);
    aller(`#/voir/ordonnances/${ordonnanceId}`);
  };
}

// ---------- Lecture d'un compte rendu de laboratoire ----------
// Un import (ordonnance ou compte rendu) reste un brouillon tant qu'il n'est pas enregistré depuis l'écran de vérification.
// Si on quitte cet écran autrement, le brouillon et son document sont supprimés.
let brouillon = null; // { type, id, page }

async function supprimerFiche(type, id) {
  if (type === 'ordonnances') for (const t of (await db.tous('traitements')).filter(t => t.ordonnanceId === id)) await db.supprimer('traitements', t.id);
  for (const doc of await db.documentsDe(type, id)) { await db.supprimer('documents', doc.id); oublierUrl(doc.id); }
  await db.supprimer(type, id);
}

async function abandonnerBrouillon(routeSuivante) {
  if (!brouillon) return;
  const { page, id } = brouillon;
  const [p, a] = routeSuivante;
  if (p === page && a === id) return; // on reste sur l'écran de vérification
  const b = brouillon; brouillon = null;
  const fiche = await db.lire(b.type, b.id);
  if (fiche && fiche.brouillon) { await supprimerFiche(b.type, b.id); toast('Import annulé'); }
}

async function nettoyerBrouillons() {
  for (const type of ['ordonnances', 'examens']) for (const f of await db.tous(type)) if (f.brouillon) await supprimerFiche(type, f.id);
}

async function importerOrdonnance(fichier, ord = null) {
  const blob = await compresserImage(fichier);
  const o = await db.enregistrer('ordonnances', { ...(ord || { date: aujourdhui() }), brouillon: true });
  brouillon = { type: 'ordonnances', id: o.id, page: 'lecture' };
  const doc = await db.enregistrer('documents', { parentType: 'ordonnances', parentId: o.id, role: null, nom: fichier.name, mime: fichier.type === 'application/pdf' ? 'application/pdf' : (blob.type || fichier.type), blob, ajouteLe: new Date().toISOString() });
  aller(`#/lecture/${o.id}/${doc.id}`);
}

async function importerCompteRendu(fichier) {
  const blob = await compresserImage(fichier);
  const ex = await db.enregistrer('examens', { date: aujourdhui(), type: 'Prise de sang', intitule: 'Bilan biologique', resultats: [], brouillon: true });
  brouillon = { type: 'examens', id: ex.id, page: 'resultats' };
  const doc = await db.enregistrer('documents', { parentType: 'examens', parentId: ex.id, role: null, nom: fichier.name, mime: fichier.type === 'application/pdf' ? 'application/pdf' : (blob.type || fichier.type), blob, ajouteLe: new Date().toISOString() });
  aller(`#/resultats/${ex.id}/${doc.id}`);
}

function trouverContact(liste, nom) {
  const mots = db.normaliser(nom).split(/[^a-z0-9]+/).filter(m => m.length >= 4 && !['docteur', 'laboratoire', 'biologie', 'medicale'].includes(m));
  if (!mots.length) return null;
  return liste.find(m => { const n = db.normaliser(m.nom); return mots.filter(x => n.includes(x)).length >= Math.min(2, mots.length); }) || null;
}

async function pageResultats(examenId, docId) {
  const ex = await db.lire('examens', examenId);
  const doc = await db.lire('documents', docId);
  if (!ex || !doc) return pageJour();
  const retour = ex.brouillon ? '#/liste/examens' : `#/voir/examens/${examenId}`;
  const estPdf = doc.mime === 'application/pdf';
  vue.innerHTML = `${entete('Lecture des résultats', { retour })}
    <div id="etat-lecture" class="carte"><p>Lecture du compte rendu… <b id="pct"></b></p><div class="jauge"><span id="barre" style="width:0%"></span></div>
    <p class="discret">Tout se passe sur cet appareil. Un PDF numérique est lu directement ; une photo ou un scan passe par la reconnaissance de texte (plus lent, moins fiable).</p></div>`;
  const prog = p => { const e = $('#pct'); if (e) { e.textContent = p + ' %'; $('#barre').style.width = p + '%'; } };
  let lignes;
  try { lignes = estPdf ? await lirePdf(doc.blob, prog) : await lireImage(doc.blob, prog); }
  catch (e) { $('#etat-lecture').innerHTML = `<p>La lecture n’a pas pu se faire : ${esc(e.message)}</p>`; return; }

  const { resultats, entete: ent } = lireCompteRendu(lignes);
  const contacts = await db.tous('medecins');
  const centres = await db.tous('centres');
  const ordos = (await db.tous('ordonnances')).filter(o => !o.brouillon);
  const examensTous = await db.tous('examens');
  const M2 = parId(contacts);
  const labo = ent.labo ? trouverContact(centres, ent.labo) : null;
  const presc = ent.prescripteur ? trouverContact(contacts, ent.prescripteur) : null;
  const dateDiff = ent.date && ent.date !== ex.date;
  const nomPresc = ent.prescripteur ? 'Dr ' + ent.prescripteur.toLowerCase().replace(/(^|[\s\-'])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()) : '';

  vue.innerHTML = `${entete('Vérifier les résultats', { retour })}
    <article class="carte entete-ordo"><h2>En-tête du compte rendu</h2>
      ${dateDiff ? `<label class="interrupteur"><input type="checkbox" id="r-date" checked><span>Date du prélèvement : ${esc(dateFr(ent.date))} (actuellement ${esc(dateFr(ex.date))})</span></label>` : ent.date ? `<p>Date du prélèvement : <b>${esc(dateFr(ent.date))}</b></p>` : ''}
      ${ent.labo ? (labo ? `<label class="interrupteur"><input type="checkbox" id="r-labo-assoc" ${ex.centreId === labo.id ? 'disabled' : 'checked'}><span>Laboratoire : <b>${esc(labo.nom)}</b> (déjà dans tes centres)</span></label>`
        : `<label class="interrupteur"><input type="checkbox" id="r-labo-creer" checked><span>Ajouter le laboratoire <b>${esc(ent.labo)}</b> à tes centres d’examen et l’associer à cet examen</span></label>`) : ''}
      ${ent.prescripteur ? (presc ? `<label class="interrupteur"><input type="checkbox" id="r-presc-assoc" ${ex.prescripteurId === presc.id ? 'disabled' : 'checked'}><span>Prescrit par : <b>${esc(presc.nom)}</b> (déjà dans ta liste)</span></label>`
        : `<label class="interrupteur"><input type="checkbox" id="r-presc-creer"><span>Créer le médecin prescripteur <b>${esc(nomPresc)}</b></span></label>`) : ''}
    </article>
    ${(() => {
      const exTous = examensTous.filter(e => e.id !== ex.id);
      const pl = Object.fromEntries(ordos.map(o => [o.id, planBio(o, exTous, ent.date || aujourdhui())]));
      const reste = o => !!(pl[o.id] && !pl[o.id].termine);
      const cand = ordos.filter(o => !ent.date || o.date <= ent.date).sort((a, b) => reste(b) - reste(a) || (presc && b.medecinId === presc.id) - (presc && a.medecinId === presc.id) || (b.date || '').localeCompare(a.date || ''));
      if (!ex.ordonnanceId) { const auto = cand.find(reste); if (auto) ex.ordonnanceId = auto.id; }
      return `<article class="carte"><label class="champ"><span>Ordonnance qui a prescrit cet examen</span><select id="r-ordo">
        <option value="">— Aucune —</option>${cand.map(o => `<option value="${esc(o.id)}" ${o.id === ex.ordonnanceId ? 'selected' : ''}>${esc(dateFr(o.date))}${M2[o.medecinId] ? ' — ' + esc(M2[o.medecinId].nom) : ''}${o.objet ? ' — ' + esc(o.objet) : ''}${pl[o.id] ? (o.objet ? '' : ` — ${esc(pl[o.id].intitule.slice(0, 40))}`) + ` (${pl[o.id].termine ? 'examens terminés' : `examen ${pl[o.id].faits + 1} sur ${pl[o.id].total}`})` : ''}</option>`).join('')}</select>
        <small class="aide">Les ordonnances qui ont encore des examens à faire sont proposées en premier, puis celles du médecin prescripteur.</small></label></article>`;
    })()}
    <section class="groupe"><h2>Résultats lus (${resultats.length})</h2>
      <p class="discret">Compare avec le compte rendu. Les mêmes résultats exprimés dans une seconde unité sont décochés par défaut.</p>
      ${resultats.length ? `<div class="scroll"><table class="resultats lecture-res"><thead><tr><th></th><th>Analyse</th><th class="num">Valeur</th><th>Unité</th><th class="num">Réf. min</th><th class="num">Réf. max</th></tr></thead><tbody>
        ${resultats.map((r, i) => `<tr data-i="${i}" class="${r.secondaire ? 'second' : ''}"><td><input type="checkbox" name="garder" ${r.secondaire ? '' : 'checked'} aria-label="Garder"></td>
          <td><input name="nom" value="${esc(r.nom)}"></td><td><input name="valeur" class="num" value="${esc(r.valeur)}"></td><td><input name="unite" value="${esc(r.unite)}"></td>
          <td><input name="min" class="num" value="${esc(r.min)}"></td><td><input name="max" class="num" value="${esc(r.max)}"></td></tr>`).join('')}
      </tbody></table></div>` : '<p class="carte">Aucun résultat reconnu. Si c’est une photo ou un scan, la reconnaissance a pu échouer : saisis les valeurs à la main (crayon sur la fiche de l’examen).</p>'}
    </section>
    <details class="carte"><summary>Texte lu en entier</summary><pre class="texte-lu">${esc(lignes.join('\n'))}</pre></details>
    <div class="actions collantes">${ex.brouillon ? '<a class="btn danger secondaire" href="#/liste/examens">Annuler l’import</a>' : ''}<button class="btn" id="enregistrer-res">Enregistrer</button></div>`;

  const fusionner = (existants, nouveaux) => {
    const res = (existants || []).slice();
    for (const n of nouveaux) {
      const i = res.findIndex(r => db.normaliser(r.nom) === db.normaliser(n.nom));
      if (i >= 0) res[i] = n; else res.push(n);
    }
    return res;
  };

  $('#enregistrer-res').onclick = async () => {
    delete ex.brouillon;
    brouillon = null;
    if ($('#r-date') && $('#r-date').checked) ex.date = ent.date;
    else if (!dateDiff && ent.date) ex.date = ent.date;
    if ($('#r-labo-creer') && $('#r-labo-creer').checked) {
      const l = await db.enregistrer('centres', { nom: ent.labo, type: 'Laboratoire d’analyses', adresse: ent.adresse, telephone: ent.telephone });
      ex.centreId = l.id;
    } else if ($('#r-labo-assoc') && $('#r-labo-assoc').checked) ex.centreId = labo.id;
    if ($('#r-ordo')) { ex.ordonnanceId = $('#r-ordo').value; const ol = ordos.find(o => o.id === ex.ordonnanceId); if (ol && !ex.prescripteurId && ol.medecinId) ex.prescripteurId = ol.medecinId; }
    if ($('#r-presc-creer') && $('#r-presc-creer').checked) {
      const m = await db.enregistrer('medecins', { nom: nomPresc, type: 'Médecin' });
      ex.prescripteurId = m.id;
    } else if ($('#r-presc-assoc') && $('#r-presc-assoc').checked) ex.prescripteurId = presc.id;
    const choisis = $$('.lecture-res tbody tr').filter(tr => tr.querySelector('[name="garder"]').checked).map(tr => {
      const v = k => tr.querySelector(`[name="${k}"]`).value.trim();
      return { nom: v('nom'), valeur: v('valeur'), unite: v('unite'), min: v('min'), max: v('max') };
    }).filter(r => r.nom && r.valeur);
    ex.resultats = fusionner(ex.resultats, choisis);
    if (ent.labo && (!ex.intitule || ex.intitule === 'Bilan biologique') && choisis.length) ex.intitule = 'Bilan biologique';
    await db.enregistrer('examens', ex);
    toast(`${choisis.length} résultat${choisis.length > 1 ? 's' : ''} enregistré${choisis.length > 1 ? 's' : ''}`);
    aller(`#/voir/examens/${ex.id}`);
  };
}

// ---------- Courbe d'un résultat ----------
async function pageCourbe(nom) {
  const cle = db.normaliser(nom);
  const points = [];
  let unite = '', min = null, max = null;
  for (const e of await db.tous('examens')) for (const r of e.resultats || []) {
    if (db.normaliser(r.nom) !== cle) continue;
    const v = nombre(r.valeur);
    if (v == null) continue;
    points.push({ date: e.date, v, id: e.id, hors: horsNorme(r) });
    unite = unite || r.unite; if (min == null) min = nombre(r.min); if (max == null) max = nombre(r.max);
  }
  points.sort((a, b) => a.date.localeCompare(b.date));
  vue.innerHTML = `${entete(nom, { retour: '#/liste/examens' })}
    <section class="carte"><p class="sur">${points.length} mesure${points.length > 1 ? 's' : ''}${unite ? ' en ' + esc(unite) : ''}${min != null && max != null ? ` · référence ${esc(min)} – ${esc(max)}` : max != null ? ` · référence < ${esc(max)}` : min != null ? ` · référence > ${esc(min)}` : ''}</p>
    <div class="fig"><svg id="graph" role="img" aria-label="Évolution de ${esc(nom)}"></svg></div></section>
    <ul class="liste">${points.slice().reverse().map(p => `<li><a class="item ${p.hors ? 'hors' : ''}" href="#/voir/examens/${esc(p.id)}"><span class="texte"><strong>${esc(String(p.v).replace('.', ','))} ${esc(unite)}</strong><small>${esc(dateFr(p.date))}</small></span>${p.hors ? '<span class="etiquette alerte-etq">hors réf.</span>' : ''}</a></li>`).join('')}</ul>`;
  const svg = $('#graph');
  const dessiner = () => {
    const W = svg.clientWidth, H = svg.clientHeight, m = { g: 44, d: 14, h: 14, b: 28 };
    if (!W || !points.length) return;
    const t0 = new Date(points[0].date).getTime(), t1 = new Date(points[points.length - 1].date).getTime() || t0 + 1;
    const vals = points.map(p => p.v).concat([min, max].filter(x => x != null));
    let vMin = Math.min(...vals), vMax = Math.max(...vals);
    const marge = (vMax - vMin) * 0.15 || Math.abs(vMax) * 0.1 || 1; vMin -= marge; vMax += marge;
    const x = t => points.length === 1 ? W / 2 : m.g + (t - t0) / ((t1 - t0) || 1) * (W - m.g - m.d);
    const y = v => H - m.b - (v - vMin) / (vMax - vMin) * (H - m.h - m.b);
    const bande = (min != null || max != null) ? `<rect x="${m.g}" width="${W - m.g - m.d}" y="${y(max ?? vMax)}" height="${Math.max(0, y(min ?? vMin) - y(max ?? vMax))}" class="bande-ref"/>` : '';
    const graduations = [vMin + marge, (vMin + vMax) / 2, vMax - marge].map(v => `<text x="${m.g - 8}" y="${y(v) + 4}" text-anchor="end" class="axe">${Math.round(v * 100) / 100}</text><line x1="${m.g}" x2="${W - m.d}" y1="${y(v)}" y2="${y(v)}" class="grille"/>`).join('');
    const chemin = points.map((p, i) => `${i ? 'L' : 'M'}${x(new Date(p.date).getTime()).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const dates = W > 520 ? points : [points[0], points[points.length - 1]];
    svg.innerHTML = `${bande}${graduations}<path d="${chemin}" class="trace"/>
      ${points.map(p => `<circle cx="${x(new Date(p.date).getTime())}" cy="${y(p.v)}" r="5" class="${p.hors ? 'pt hors' : 'pt'}"/>`).join('')}
      ${[...new Set(dates)].map((p, i, t) => `<text x="${x(new Date(p.date).getTime())}" y="${H - 8}" text-anchor="${t.length > 1 && i === 0 ? 'start' : t.length > 1 && i === t.length - 1 ? 'end' : 'middle'}" class="axe">${esc(new Date(p.date + 'T12:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' }))}</text>`).join('')}`;
  };
  const obs = new ResizeObserver(dessiner); obs.observe(svg);
}

// ---------- Plus ----------
function pagePlus() {
  const entrees = [
    ['#/liste/rendezvous', 'calendrier', 'Rendez-vous', 'à venir et passés'],
    ['#/liste/medicaments', 'pilule', 'Médicaments', 'noms, molécules, photos de boîte et de comprimé'],
    ['#/liste/traitements', 'pilule', 'Traitements', 'en cours et passés'],
    ['#/liste/vaccins', 'vaccin', 'Vaccins', 'doses, lots et rappels'],
    ['#/liste/centres', 'centre', 'Centres d’examen', 'laboratoires, imagerie, hôpitaux, pharmacies'],
    ['#/urgence', 'urgence', 'Fiche urgence', 'groupe sanguin, allergies, personne à prévenir'],
    consultation ? ['#/sauvegarde', 'sauvegarde', 'Mise à jour et réglages', 'récupérer les données publiées par le PC']
      : ['#/sauvegarde', 'sauvegarde', 'Publication, sauvegarde et réglages', 'publier vers l’iPhone, sauvegarde chiffrée, base des médicaments']
  ];
  vue.innerHTML = `${entete('Plus')}<ul class="liste grande">${entrees.map(([h, i, t, s]) => `<li><a class="item" href="${h}"><span class="vignette">${ico(i)}</span><span class="texte"><strong>${t}</strong><small>${s}</small></span></a></li>`).join('')}</ul>
    <p class="discret centre">Tes données restent sur cet appareil. Aucune information n’est envoyée sur Internet.</p>
    <p class="discret centre version">Mon dossier santé, version ${VERSION_APP} du ${DATE_VERSION}</p>`;
}

// ---------- Fiche urgence ----------
async function pageUrgence(edition) {
  const u = await db.reglage('urgence', {});
  const medecins = await db.tous('medecins');
  const traitant = medecins.find(m => m.traitant);
  const meds = parId(await db.tous('medicaments'));
  const enCours = (await db.tous('traitements')).filter(t => traitementActif(t));
  if (edition) {
    vue.innerHTML = `${entete('Fiche urgence', { retour: '#/urgence' })}<form class="formulaire">${CHAMPS_URGENCE.map(c => champHtml(c, u[c.k], {})).join('')}
      <div class="actions collantes"><button class="btn" type="submit">Enregistrer</button></div></form>`;
    $('form', vue).addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, obj = {};
      for (const c of CHAMPS_URGENCE) obj[c.k] = f[c.k].value.trim();
      await db.definirReglage('urgence', obj);
      toast('Enregistré'); aller('#/urgence');
    });
    return;
  }
  const v = k => esc(u[k] || '').replace(/\n/g, '<br>');
  vue.innerHTML = `${entete('Fiche urgence', { retour: '#/plus', action: { href: '#/urgence/modifier', label: 'Modifier', icone: 'modifier' } })}
    <section class="carte urgence">
      ${u.nom ? `<h2>${v('nom')}</h2>` : ''}${u.naissance ? `<p class="sur">Né le ${esc(dateFr(u.naissance))}</p>` : ''}
      ${u.groupeSanguin ? `<p class="groupe-sanguin"><span>Groupe sanguin</span><b>${v('groupeSanguin')}</b></p>` : ''}
      <dl>${ligneInfo('Allergies', v('allergies') || 'Non renseigné')}${ligneInfo('Antécédents', v('antecedents'))}
      ${ligneInfo('Traitements en cours', enCours.map(t => esc(libelle('medicaments', meds[t.medicamentId]))).join('<br>') || 'Aucun')}
      ${ligneInfo('Médecin traitant', traitant ? `${esc(traitant.nom)}${traitant.telephone ? `<br><a href="tel:${esc(traitant.telephone.replace(/[^\d+]/g, ''))}">${esc(traitant.telephone)}</a>` : ''}` : '')}
      ${ligneInfo('Personne à prévenir', u.contactNom ? `${v('contactNom')}${u.contactTel ? `<br><a href="tel:${esc(u.contactTel.replace(/[^\d+]/g, ''))}">${v('contactTel')}</a>` : ''}` : '')}
      ${ligneInfo('Autres informations', v('notes'))}</dl></section>
    <p class="discret">Les secours consultent en priorité la fiche médicale d’urgence de l’app Santé d’iOS, visible depuis l’écran verrouillé. Pense à la remplir aussi.</p>`;
}

// ---------- Lien Dropbox ----------
// Un lien de partage www.dropbox.com ne se télécharge pas depuis une app web (CORS) ;
// le même lien sur dl.dropboxusercontent.com, lui, le permet.
function lienDirectDropbox(lien) {
  let u;
  try { u = new URL(String(lien || '').trim()); } catch (e) { throw new Error('Ce n’est pas un lien valide. Colle le lien copié dans Dropbox.'); }
  if (!/(^|\.)dropbox\.com$|(^|\.)dropboxusercontent\.com$/.test(u.hostname)) throw new Error('Ce lien ne vient pas de Dropbox.');
  if (/\/(home|work)(\/|$)/.test(u.pathname) && !/\/(s|scl)\//.test(u.pathname)) throw new Error('C’est l’adresse d’un dossier Dropbox, pas un lien de partage. Utilise « Copier le lien ».');
  u.protocol = 'https:';
  u.hostname = 'dl.dropboxusercontent.com';
  u.searchParams.delete('raw');
  u.searchParams.set('dl', '1');
  return u.toString();
}
async function telechargerDropbox(lien) {
  let rep;
  try { rep = await fetch(lienDirectDropbox(lien), { cache: 'no-store' }); }
  catch (e) { throw new Error('Téléchargement impossible. Vérifie la connexion internet, ou que le lien Dropbox est toujours actif.'); }
  if (!rep.ok) throw new Error(rep.status === 404 || rep.status === 410 ? 'Dropbox ne trouve plus ce fichier : le lien a peut-être été supprimé. Recopie-le dans Dropbox.' : `Dropbox a répondu par une erreur (${rep.status}).`);
  const blob = await rep.blob();
  if (/text\/html/.test(rep.headers.get('content-type') || '') || blob.size < 40) throw new Error('Le lien ne mène pas au fichier publié. Recopie le lien de dossier-sante-iphone.mds dans Dropbox.');
  return new File([blob], 'dossier-sante-iphone.mds', { type: 'application/octet-stream' });
}

// ---------- Sauvegarde et réglages ----------
async function pageSauvegarde() {
  const derniere = await db.reglage('derniereSauvegarde');
  const nbBdpm = await db.compter('bdpm');
  const dateBdpm = await db.reglage('dateBdpm');
  const persist = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted().catch(() => false) : false;
  let estimation = '';
  try { const e = await navigator.storage.estimate(); estimation = `${(e.usage / 1048576).toFixed(1)} Mo utilisés`; } catch (e) { /* ignoré */ }

  const publieLe = await db.reglage('publieLe');
  const poignee = await db.reglage('fichierPublication');
  const lienDbx = await db.reglage('lienDropbox');
  const dossierSauv = await db.reglage('dossierSauvegarde');
  const dossierPub = await db.reglage('dossierPublication');
  vue.innerHTML = `${entete(consultation ? 'Mise à jour et réglages' : 'Publication et réglages', { retour: '#/plus' })}
    ${consultation ? `<section class="carte"><h2>Mettre à jour depuis le PC</h2>
      <p>${publieLe ? `Données actuelles : publication du PC du <b>${esc(dateFr(publieLe))}</b>.` : 'Aucune donnée reçue du PC pour l’instant.'}</p>
      ${lienDbx ? `<div class="actions gauche"><button class="btn" id="maj-lien">${ico('sauvegarde')} Mettre à jour depuis Dropbox</button></div>
        <p class="discret">Télécharge la dernière publication avec le lien enregistré. <button class="lien" id="changer-lien">Changer le lien</button></p>`
      : `<h3>Mise à jour en une touche (recommandé)</h3>
        <p class="discret">Dans l’app <b>Dropbox</b> de l’iPhone, touche les <b>•••</b> à côté de <b>dossier-sante-iphone.mds</b>, puis <b>Partager</b> et <b>Copier le lien</b>. Colle-le ici, une seule fois.</p>
        <label class="champ"><span>Lien Dropbox du fichier publié</span><input id="lien-dbx" type="url" inputmode="url" placeholder="https://www.dropbox.com/scl/fi/…" autocomplete="off"></label>
        <div class="actions gauche"><button class="btn" id="enreg-lien">Enregistrer le lien et mettre à jour</button></div>`}
      <details><summary>Autre méthode : choisir le fichier</summary>
      <p class="discret">Choisis le fichier <b>dossier-sante-iphone.mds</b>, puis saisis le mot de passe de publication.</p>
      <label class="btn secondaire">${ico('sauvegarde')} Choisir le fichier publié<input type="file" id="maj-pc" hidden></label></details></section>`
    : `<section class="carte"><h2>Publier vers l’iPhone</h2>
      <p>${publieLe ? `Dernière publication le <b>${esc(dateFr(publieLe))}</b>.` : 'Jamais publié.'}</p>
      ${dossierPossible() ? `<p class="emplacement">${ico('sauvegarde')} ${dossierPub && dossierPub.name ? `Dossier de publication : <b>${esc(dossierPub.name)}</b>, fichier <b>dossier-sante-iphone.mds</b>` : 'Aucun dossier choisi : il te sera demandé à la première publication.'}</p>` : ''}
      <p class="discret">Crée le fichier chiffré <b>dossier-sante-iphone.mds</b> avec toutes tes fiches. La première fois, choisis le <b>dossier</b> Dropbox où le mettre (par exemple Dropbox › Medical › Publication) : l’app le retient et remplace le fichier à chaque publication. Sur l’iPhone, l’app le relit avec « Mettre à jour », et le lien Dropbox de l’iPhone reste valable.</p>
      <div class="actions gauche"><button class="btn" id="publier">${ico('sauvegarde')} Publier maintenant</button>
      ${dossierPossible() ? `<button class="btn secondaire" id="changer-fichier">${dossierPub ? 'Changer de dossier' : 'Choisir le dossier'}</button>` : ''}</div></section>`}
    <section class="carte"><h2>Cet appareil</h2>
      <p class="discret">${consultation ? 'Mode <b>consultation</b> : les données viennent du PC, la saisie est masquée.' : 'Mode <b>saisie</b> : c’est ici que tu crées et modifies les fiches.'}</p>
      <button class="btn secondaire" id="changer-role">${consultation ? 'Passer en mode saisie' : 'Passer en mode consultation'}</button></section>
    <section class="carte edition"><h2>Sauvegarde chiffrée</h2>
      <p>${derniere ? `Dernière sauvegarde le <b>${esc(dateFr(derniere))}</b>.` : 'Aucune sauvegarde pour l’instant.'}</p>
      ${dossierPossible() ? `<p class="emplacement">${ico('sauvegarde')} ${dossierSauv && dossierSauv.name ? `Dossier des sauvegardes : <b>${esc(dossierSauv.name)}</b>` : 'Aucun dossier choisi : il te sera demandé à la première sauvegarde.'}</p>` : ''}
      <p class="discret">Le fichier <b>dossier-sante-AAAA-MM-JJ.mds</b> contient toutes tes fiches, photos et PDF, chiffrés avec ton mot de passe (AES-256). ${dossierPossible() ? 'Choisis de préférence un dossier hors du PC (Dropbox, clé USB, disque externe), différent de celui de la publication.' : 'Dans la feuille de partage, choisis « Enregistrer dans Fichiers », puis ton dossier Dropbox.'} <b>Sans le mot de passe, personne ne peut relire la sauvegarde, pas même toi : note-le en lieu sûr.</b></p>
      <div class="actions gauche"><button class="btn" id="sauver">${ico('sauvegarde')} Créer une sauvegarde</button>
      ${dossierPossible() ? `<button class="btn secondaire" id="changer-dossier">${dossierSauv ? 'Changer de dossier' : 'Choisir le dossier'}</button>` : ''}</div></section>
    <section class="carte"><h2>Restaurer une sauvegarde</h2>
      <p class="discret">Remplace toutes les données de cet appareil par celles de la sauvegarde. À utiliser sur un nouveau téléphone.</p>
      <label class="btn secondaire">Choisir le fichier de sauvegarde<input type="file" id="restaurer" hidden></label></section>
    <section class="carte edition"><h2>Base des médicaments</h2>
      <p>${nbBdpm ? `<b>${nbBdpm.toLocaleString('fr-FR')}</b> médicaments importés${dateBdpm ? ` le ${esc(dateFr(dateBdpm))}` : ''}.` : 'Non importée.'}</p>
      <p class="discret">Elle sert à reconnaître les médicaments sur les ordonnances et à remplir le nom générique. Télécharge sur base-donnees-publique.medicaments.gouv.fr (rubrique Téléchargement) les fichiers <b>CIS_bdpm.txt</b> et <b>CIS_COMPO_bdpm.txt</b>, puis sélectionne-les ici (les deux en même temps). Source : base de données publique des médicaments, ANSM.</p>
      <label class="btn secondaire">Importer les fichiers<input type="file" id="bdpm" accept=".txt,text/plain" multiple hidden></label>
      <button class="btn secondaire" id="bdpm-site">Charger depuis le dossier data du site</button>
      <p id="etat-bdpm" class="discret"></p></section>
    <section class="carte"><h2>Version</h2><p>Mon dossier santé, <b>version ${VERSION_APP}</b> du ${DATE_VERSION}.</p></section>
    <section class="carte"><h2>Stockage</h2><p class="discret">${esc(estimation)}${persist ? ' · stockage persistant accordé' : ' · stockage persistant non confirmé : fais des sauvegardes régulières'}.</p></section>`;

  let mdpMemorise = sessionMdp;
  const bp = $('#publier');
  if (bp) bp.onclick = async () => {
    let mdp = mdpMemorise;
    if (!mdp) {
      const r = await demander('Mot de passe de publication', [{ nom: 'mdp', libelle: 'Mot de passe (8 caractères minimum), le même à saisir sur l’iPhone', type: 'password', requis: true }, { nom: 'mdp2', libelle: 'Confirmer le mot de passe', type: 'password', requis: true }], 'Publier');
      if (!r) return;
      if (r.mdp.length < 8) { toast('Mot de passe trop court'); return; }
      if (r.mdp !== r.mdp2) { toast('Les deux mots de passe diffèrent'); return; }
      mdp = r.mdp;
    }
    // PC : dossier choisi une fois ; ailleurs (iPhone…) : feuille de partage
    const cible = await obtenirDossierPublication();
    if (cible === 'annule') return;
    toast('Chiffrement en cours…');
    let fichier = null;
    try {
      fichier = await creerPublication(mdp);
      sessionMdp = mdp;
      if (cible) { await ecrireDansDossier(cible, fichier); }
      else { await remettreFichier(fichier); }
      await db.definirReglage('publieLe', new Date().toISOString());
      toast(cible ? `Publié : ${cible.name}\\${fichier.name} (${Math.max(1, Math.round(fichier.size / 1024))} Ko)` : 'Publication prête');
      pageSauvegarde();
    } catch (e) {
      // l'écriture directe a échoué (dossier synchronisé, fichier verrouillé…) : on explique et on propose un enregistrement classique
      const d = $('#dialogue');
      d.innerHTML = `<form method="dialog" class="boite"><h3>La publication n’a pas pu être écrite</h3>
        <p>Le navigateur a répondu : <b>${esc(e.name && e.name !== 'Error' ? e.name + ' : ' : '')}${esc(e.message || String(e))}</b></p>
        <p class="discret">Cela arrive quand le dossier est synchronisé (Dropbox, OneDrive) et que le fichier est en « disponible en ligne uniquement » ou verrouillé. Rends le dossier « disponible hors connexion », ou choisis un autre emplacement. En attendant, tu peux enregistrer la publication dans Téléchargements puis la déplacer dans Dropbox.</p>
        <div class="actions"><button value="non" class="btn secondaire">Fermer</button>${fichier ? '<button type="button" class="btn" id="pub-telecharger">Enregistrer dans Téléchargements</button>' : ''}</div></form>`;
      d.returnValue = ''; d.showModal();
      const bt = $('#pub-telecharger', d);
      if (bt) bt.onclick = async () => { await remettreFichier(fichier); await db.definirReglage('publieLe', new Date().toISOString()); d.close(); toast('Publication enregistrée dans Téléchargements'); pageSauvegarde(); };
    }
  };
  const bc = $('#changer-fichier');
  if (bc) bc.onclick = async () => {
    const d = await obtenirDossierPublication(true);
    if (d && d !== 'annule') { toast(`Les publications iront dans le dossier ${d.name}`); pageSauvegarde(); }
  };
  const bcd = $('#changer-dossier');
  if (bcd) bcd.onclick = async () => {
    const d = await obtenirDossierSauvegarde(true);
    if (d && d !== 'annule') { toast(`Les sauvegardes iront dans le dossier ${d.name}`); pageSauvegarde(); }
  };
  $('#changer-role').onclick = async () => {
    if (!consultation && !(await confirmer('Passer cet appareil en mode consultation ? La saisie sera masquée, et « Mettre à jour » remplacera les fiches par celles du PC.', 'Passer en consultation'))) return;
    await db.definirReglage('role', consultation ? 'principal' : 'consultation');
    rendre();
  };
  // Mise à jour par lien Dropbox : téléchargement direct, sans passer par l'app Fichiers
  const majParLien = async lien => {
    const r = await demander('Mot de passe de publication', [{ nom: 'mdp', libelle: 'Mot de passe choisi sur le PC', type: 'password', requis: true }], 'Mettre à jour');
    if (!r) return;
    toast('Téléchargement depuis Dropbox…');
    let f;
    try { f = await telechargerDropbox(lien); }
    catch (err) { toast(err.message); return; }
    toast('Déchiffrement en cours…');
    try { const d = await importerPublication(f, r.mdp); toast(`Mis à jour : publication du ${dateFr(d)}`); aller('#/'); }
    catch (err) { toast(err.message); }
  };
  const bml = $('#maj-lien');
  if (bml) bml.onclick = () => majParLien(lienDbx);
  const bcl = $('#changer-lien');
  if (bcl) bcl.onclick = async () => { await db.definirReglage('lienDropbox', ''); pageSauvegarde(); };
  const bel = $('#enreg-lien');
  if (bel) bel.onclick = async () => {
    const l = $('#lien-dbx').value.trim();
    try { lienDirectDropbox(l); } catch (err) { toast(err.message); return; }
    await db.definirReglage('lienDropbox', l);
    majParLien(l);
  };

  const mp = $('#maj-pc');
  if (mp) mp.onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    const r = await demander('Mot de passe de publication', [{ nom: 'mdp', libelle: 'Mot de passe choisi sur le PC', type: 'password', requis: true }], 'Mettre à jour');
    if (!r) return;
    toast('Déchiffrement en cours…');
    try { const d = await importerPublication(f, r.mdp); toast(`Mis à jour : publication du ${dateFr(d)}`); aller('#/'); }
    catch (err) { toast(err.message); }
  };

  const bsv = $('#sauver');
  if (bsv) bsv.onclick = async () => {
    // PC : on obtient le dossier (et l'autorisation d'écrire) pendant le clic, avant le mot de passe
    const dossier = await obtenirDossierSauvegarde();
    if (dossier === 'annule') return;
    const r = await demander('Mot de passe de la sauvegarde', [{ nom: 'mdp', libelle: 'Mot de passe (8 caractères minimum)', type: 'password', requis: true }, { nom: 'mdp2', libelle: 'Confirmer le mot de passe', type: 'password', requis: true }], 'Chiffrer et enregistrer');
    if (!r) return;
    if (r.mdp.length < 8) { toast('Mot de passe trop court'); return; }
    if (r.mdp !== r.mdp2) { toast('Les deux mots de passe diffèrent'); return; }
    toast('Chiffrement en cours…');
    try {
      const fichier = await creerSauvegarde(r.mdp);
      if (dossier) {
        await ecrireDansDossier(dossier, fichier);
        await db.definirReglage('derniereSauvegarde', new Date().toISOString());
        toast(`Sauvegarde enregistrée : ${dossier.name}\\${fichier.name}`);
        pageSauvegarde();
        return;
      }
      // iOS exige un toucher récent pour ouvrir la feuille de partage : on propose un bouton dédié.
      const d = $('#dialogue');
      d.innerHTML = `<form method="dialog" class="boite"><h3>Sauvegarde prête</h3><p>${esc(fichier.name)} · ${(fichier.size / 1048576).toFixed(1)} Mo</p>
        <p class="discret">Choisis ensuite « Enregistrer dans Fichiers », puis ton dossier Dropbox.</p>
        <div class="actions"><button value="non" class="btn secondaire">Fermer</button><button type="button" class="btn" id="partager">Enregistrer le fichier</button></div></form>`;
      d.returnValue = '';
      d.showModal();
      $('#partager', d).onclick = async () => { const issue = await remettreFichier(fichier); if (issue !== 'annule') { await db.definirReglage('derniereSauvegarde', new Date().toISOString()); d.close(); toast('Sauvegarde enregistrée'); pageSauvegarde(); } };
    } catch (e) { toast('Échec : ' + e.message); }
  };
  $('#restaurer').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    if (!(await confirmer('Toutes les données actuelles de cet appareil seront remplacées par celles de la sauvegarde. Continuer ?', 'Remplacer', true))) return;
    const r = await demander('Mot de passe de la sauvegarde', [{ nom: 'mdp', libelle: 'Mot de passe', type: 'password', requis: true }], 'Restaurer');
    if (!r) return;
    try { const d = await restaurerSauvegarde(f, r.mdp); toast(`Sauvegarde du ${dateFr(d)} restaurée`); aller('#/'); }
    catch (err) { toast(err.message); }
  };
  const importer = async (textes) => {
    const etat = $('#etat-bdpm');
    etat.textContent = 'Import en cours…';
    const { cis, compo } = textes;
    if (!cis) { etat.textContent = 'Le fichier CIS_bdpm.txt est nécessaire.'; return; }
    const substances = {};
    if (compo) for (const l of compo.split(/\r?\n/)) {
      const c = l.split('\t');
      if (c.length < 7 || c[6].trim() !== 'SA') continue;
      const nom = c[3].trim();
      (substances[c[0].trim()] = substances[c[0].trim()] || new Set()).add(nom);
    }
    const objets = [];
    for (const l of cis.split(/\r?\n/)) {
      const c = l.split('\t');
      if (c.length < 3 || !/^\d+$/.test(c[0].trim())) continue;
      const code = c[0].trim(), nom = c[1].trim();
      const subs = substances[code] ? [...substances[code]].join(' + ') : '';
      objets.push({ cis: code, nom, forme: (c[2] || '').trim(), etat: (c[6] || '').trim(), substances: subs, cle: db.normaliser(nom + ' ' + subs) });
    }
    if (!objets.length) { etat.textContent = 'Aucune ligne reconnue : vérifie le fichier CIS_bdpm.txt.'; return; }
    await db.viderEtRemplir('bdpm', objets);
    indexBdpm = null;
    await db.definirReglage('dateBdpm', aujourdhui());
    toast(`${objets.length} médicaments importés`);
    pageSauvegarde();
  };
  const decoder = buf => { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } };
  $('#bdpm').onchange = async e => {
    const t = {};
    for (const f of e.target.files) {
      const txt = decoder(await f.arrayBuffer());
      if (/COMPO/i.test(f.name)) t.compo = txt; else if (/CIS_bdpm/i.test(f.name) || !t.cis) t.cis = txt;
    }
    importer(t);
  };
  $('#bdpm-site').onclick = async () => {
    try {
      const [a, b] = await Promise.all(['data/CIS_bdpm.txt', 'data/CIS_COMPO_bdpm.txt'].map(u => fetch(u).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)));
      if (!a) { $('#etat-bdpm').textContent = 'Fichiers absents du dossier data du site.'; return; }
      importer({ cis: decoder(a), compo: b ? decoder(b) : '' });
    } catch (e) { $('#etat-bdpm').textContent = e.message; }
  };
}

// ---------- Démarrage ----------
window.addEventListener('hashchange', rendre);
// Migration : les laboratoires, établissements et pharmacies quittent la liste des médecins pour celle des centres (même identifiant)
async function migrerCentres() {
  if (await db.reglage('migrationCentres')) return;
  const aDeplacer = (await db.tous('medecins')).filter(m => ['Laboratoire', 'Établissement', 'Pharmacie'].includes(m.type));
  const types = { Laboratoire: 'Laboratoire d’analyses', 'Établissement': 'Hôpital / clinique', Pharmacie: 'Pharmacie' };
  const ids = new Set(aDeplacer.map(m => m.id));
  for (const m of aDeplacer) {
    await db.enregistrer('centres', { id: m.id, nom: m.nom, type: types[m.type], adresse: m.adresse || '', telephone: m.telephone || '', email: m.email || '', notes: m.notes || '' });
    await db.supprimer('medecins', m.id);
  }
  if (ids.size) {
    for (const e of await db.tous('examens')) if (ids.has(e.realisateurId)) { e.centreId = e.realisateurId; e.realisateurId = ''; await db.enregistrer('examens', e); }
    for (const v of await db.tous('vaccins')) if (ids.has(v.vaccinateurId)) { v.centreId = v.vaccinateurId; v.vaccinateurId = ''; await db.enregistrer('vaccins', v); }
    for (const o of await db.tous('ordonnances')) if (ids.has(o.medecinId)) { o.medecinId = ''; await db.enregistrer('ordonnances', o); }
  }
  await db.definirReglage('migrationCentres', true);
}
async function migrerFrequences() {
  if (await db.reglage('migrationFrequences')) return;
  for (const t of await db.tous('traitements')) {
    if (t.frequence) continue;
    t.frequence = devinerFrequence(t.posologie);
    t.intervalle = devinerIntervalle(t.posologie);
    if (!(t.moments || []).length) t.moments = devinerMoments(t.posologie);
    await db.enregistrer('traitements', t);
  }
  await db.definirReglage('migrationFrequences', true);
}
migrerCentres().then(migrerFrequences).then(nettoyerBrouillons).catch(console.error).finally(rendre);
db.demanderPersistance();
if ('serviceWorker' in navigator) {
  // Vérifie une nouvelle version à chaque ouverture ; quand elle est installée, la page se recharge une fois toute seule.
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  let dejaRecharge = false;
  const avaitUnControleur = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!avaitUnControleur || dejaRecharge) return;
    dejaRecharge = true;
    location.reload();
  });
}
