// Sauvegarde chiffrée (AES-GCM 256, clé dérivée du mot de passe par PBKDF2-SHA-256).
import { MAGASINS, tous, viderEtRemplir, definirReglage } from './db.js';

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
  const contenu = { format: 'mon-dossier-sante', version: 1, creeLe: new Date().toISOString(), magasins: {} };
  for (const m of A_SAUVER) {
    const objets = await tous(m);
    if (m === 'documents') {
      for (const d of objets) { if (d.blob) { d.blob = await blobVersBase64(d.blob); } }
    }
    contenu.magasins[m] = objets;
  }
  const clair = new TextEncoder().encode(JSON.stringify(contenu));
  const { octets, gz } = await compresser(clair);
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cle = await deriverCle(motDePasse, sel);
  const chiffre = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cle, octets));
  const sortie = new Uint8Array(4 + 1 + 16 + 12 + chiffre.length);
  sortie.set(ENTETE, 0); sortie[4] = gz; sortie.set(sel, 5); sortie.set(iv, 21); sortie.set(chiffre, 33);
  const date = new Date().toISOString().slice(0, 10);
  return new File([sortie], `dossier-sante-${date}.mds`, { type: 'application/octet-stream' });
}

export async function restaurerSauvegarde(fichier, motDePasse) {
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const entete = new TextDecoder().decode(octets.slice(0, 4));
  if (entete !== 'MDS1') throw new Error("Ce fichier n'est pas une sauvegarde de l'application.");
  const gz = octets[4], sel = octets.slice(5, 21), iv = octets.slice(21, 33), chiffre = octets.slice(33);
  const cle = await deriverCle(motDePasse, sel);
  let clair;
  try {
    clair = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, cle, chiffre));
  } catch (e) {
    throw new Error('Mot de passe incorrect ou fichier endommagé.');
  }
  if (gz) clair = await decompresser(clair);
  const contenu = JSON.parse(new TextDecoder().decode(clair));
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
