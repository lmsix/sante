// Sauvegarde chiffrée (AES-GCM 256, clé dérivée du mot de passe par PBKDF2-SHA-256).
import { MAGASINS, tous, viderEtRemplir, definirReglage, reglage } from './db.js';

const ENTETE = new TextEncoder().encode('MDS1');
const ITERATIONS = 310000;
const A_SAUVER = MAGASINS.filter(m => m !== 'bdpm'); // la base des médicaments se réimporte

function blobVersBase64(blob) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ko(r.error);
    r.readAsDataURL(blob);
  });
}

async function base64VersBlob(dataUrl) {
  const rep = await fetch(dataUrl);
  return rep.blob();
}

async function deriverCle(motDePasse, sel) {
  const brut = await crypto.subtle.importKey('raw', new TextEncoder().encode(motDePasse), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: sel, iterations: ITERATIONS, hash: 'SHA-256' },
    brut, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function compresser(octets) {
  if (typeof CompressionStream === 'undefined') return { octets, gz: 0 };
  const flux = new Blob([octets]).stream().pipeThrough(new CompressionStream('gzip'));
  return { octets: new Uint8Array(await new Response(flux).arrayBuffer()), gz: 1 };
}

async function decompresser(octets) {
  const flux = new Blob([octets]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(flux).arrayBuffer());
}

export async function creerSauvegarde(motDePasse) {
  const contenu = await rassembler('mon-dossier-sante', A_SAUVER);
  const date = new Date().toISOString().slice(0, 10);
  return new File([await chiffrer(contenu, motDePasse)], `dossier-sante-${date}.mds`, { type: 'application/octet-stream' });
}

// Publication PC → iPhone : tout sauf les prises cochées et la base des médicaments ; seule la fiche urgence parmi les réglages
const A_PUBLIER = ['medecins', 'centres', 'medicaments', 'ordonnances', 'traitements', 'examens', 'rendezvous', 'vaccins', 'documents'];
export async function creerPublication(motDePasse) {
  const contenu = await rassembler('mon-dossier-sante-publication', A_PUBLIER);
  contenu.urgence = await reglage('urgence', {});
  return new File([await chiffrer(contenu, motDePasse)], 'dossier-sante-iphone.mds', { type: 'application/octet-stream' });
}

export async function importerPublication(fichier, motDePasse) {
  const contenu = await dechiffrer(fichier, motDePasse);
  if (contenu.format !== 'mon-dossier-sante-publication') throw new Error('Ce fichier n’est pas une publication du PC. Pour une sauvegarde complète, utilise « Restaurer une sauvegarde ».');
  for (const m of A_PUBLIER) {
    const objets = contenu.magasins[m] || [];
    if (m === 'documents') for (const d of objets) { if (typeof d.blob === 'string') d.blob = await base64VersBlob(d.blob); }
    await viderEtRemplir(m, objets);
  }
  await definirReglage('urgence', contenu.urgence || {});
  await definirReglage('publieLe', contenu.creeLe);
  await definirReglage('role', 'consultation');
  return contenu.creeLe;
}

async function rassembler(format, magasins) {
  const contenu = { format, version: 1, creeLe: new Date().toISOString(), magasins: {} };
  for (const m of magasins) {
    let objets = await tous(m);
    // les emplacements de fichiers mémorisés (poignées) sont propres à ce PC : on ne les sauvegarde pas
    if (m === 'reglages' && typeof FileSystemHandle !== 'undefined') objets = objets.filter(o => !(o.valeur instanceof FileSystemHandle));
    if (m === 'documents') {
      for (const d of objets) { if (d.blob) { d.blob = await blobVersBase64(d.blob); } }
    }
    contenu.magasins[m] = objets;
  }
  return contenu;
}

async function chiffrer(contenu, motDePasse) {
  const clair = new TextEncoder().encode(JSON.stringify(contenu));
  const { octets, gz } = await compresser(clair);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cle = await deriverCle(motDePasse, sel);
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, octets));
  const sortie = new Uint8Array(4 + 1 + 16 + 12 + chiffre.length);
  sortie.set(ENTETE, 0); sortie[4] = gz; sortie.set(sel, 5); sortie.set(iv, 21); sortie.set(chiffre, 33);
  return sortie;
}

async function dechiffrer(fichier, motDePasse) {
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const entete = new TextDecoder().decode(octets.slice(0, 4));
  if (entete !== 'MDS1') throw new Error('Ce fichier n’est pas un fichier de l’application.');
  const gz = octets[4], sel = octets.slice(5, 21), iv = octets.slice(21, 33), chiffre = octets.slice(33);
  const cle = await deriverCle(motDePasse, sel);
  let clair;
  try {
    clair = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cle, chiffre));
  } catch (e) {
    throw new Error('Mot de passe incorrect ou fichier endommagé.');
  }
  if (gz) clair = await decompresser(clair);
  return JSON.parse(new TextDecoder().decode(clair));
}

export async function restaurerSauvegarde(fichier, motDePasse) {
  const contenu = await dechiffrer(fichier, motDePasse);
  if (contenu.format === 'mon-dossier-sante-publication') return importerPublication(fichier, motDePasse);
  if (contenu.format !== 'mon-dossier-sante') throw new Error('Format de sauvegarde inconnu.');
  for (const m of A_SAUVER) {
    const objets = contenu.magasins[m] || [];
    if (m === 'documents') {
      for (const d of objets) { if (typeof d.blob === 'string') d.blob = await base64VersBlob(d.blob); }
    }
    await viderEtRemplir(m, objets);
  }
  return contenu.creeLe;
}

// Remet le fichier à l'utilisateur : feuille de partage iOS si possible (Enregistrer dans Fichiers → Dropbox), sinon téléchargement.
export async function remettreFichier(fichier) {
  if (navigator.canShare && navigator.canShare({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier], title: fichier.name });
      return 'partage';
    } catch (e) {
      if (e.name === 'AbortError') return 'annule';
    }
  }
  const url = URL.createObjectURL(fichier);
  const a = document.createElement('a');
  a.href = url; a.download = fichier.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return 'telechargement';
}

// PC : écrit directement dans le fichier choisi (ex. dossier Dropbox), mémorisé pour les fois suivantes.
// À appeler pendant le clic de l'utilisateur (le navigateur l'exige), avant le chiffrement.
export async function obtenirPoignee(nomSuggere) {
  if (!window.showSaveFilePicker) return null;
  let poignee = await reglage('fichierPublication');
  if (poignee) {
    try {
      if ((await poignee.requestPermission({ mode: 'readwrite' })) === 'granted') return poignee;
    } catch (e) { /* on redemande un emplacement */ }
  }
  try {
    poignee = await window.showSaveFilePicker({ suggestedName: nomSuggere, types: [{ description: 'Publication Mon dossier santé', accept: { 'application/x-mon-dossier-sante': ['.mds'] } }] });
  } catch (e) { return e.name === 'AbortError' ? 'annule' : null; }
  await definirReglage('fichierPublication', poignee);
  return poignee;
}

export async function ecrirePoignee(poignee, fichier) {
  const flux = await poignee.createWritable();
  try { await flux.write(fichier); } catch (e) { try { await flux.abort(); } catch (e2) { /* rien */ } throw e; }
  await flux.close();
  // contrôle : le fichier sur le disque doit avoir la taille de ce qu'on a écrit
  try {
    const ecrit = await poignee.getFile();
    if (ecrit.size !== fichier.size) throw new Error(`le fichier enregistré fait ${ecrit.size} octets au lieu de ${fichier.size}`);
  } catch (e) { if (/octets/.test(e.message)) throw e; }
}

export async function oublierFichierChoisi() { await definirReglage('fichierPublication', null); }

// PC : dossier des sauvegardes, choisi une fois et mémorisé. Chaque sauvegarde y crée un fichier daté.
export const dossierPossible = () => typeof window.showDirectoryPicker === 'function';
export const obtenirDossierSauvegarde = (changer = false) => obtenirDossier('dossierSauvegarde', 'sauvegardes-sante', changer);
// PC : dossier de la publication pour l'iPhone (ex. Dropbox\Medical\Publication), choisi une fois ; on y écrit dossier-sante-iphone.mds
export const obtenirDossierPublication = (changer = false) => obtenirDossier('dossierPublication', 'publication-sante', changer);
async function obtenirDossier(cle, idSelecteur, changer) {
  if (!dossierPossible()) return null;
  let dossier = changer ? null : await reglage(cle);
  if (dossier && typeof dossier.requestPermission === 'function') {
    try {
      if ((await dossier.requestPermission({ mode: 'readwrite' })) === 'granted') return dossier;
    } catch (e) { /* on redemande le dossier */ }
  }
  try {
    dossier = await window.showDirectoryPicker({ id: idSelecteur, mode: 'readwrite', startIn: 'documents' });
  } catch (e) { return e.name === 'AbortError' ? 'annule' : null; }
  await definirReglage(cle, dossier);
  return dossier;
}
export async function ecrireDansDossier(dossier, fichier) {
  const f = await dossier.getFileHandle(fichier.name, { create: true });
  await ecrirePoignee(f, fichier);
}
