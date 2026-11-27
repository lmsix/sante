// Stockage local IndexedDB — aucune donnée ne quitte l'appareil.
const NOM_BASE = 'mon-dossier-sante';
const VERSION = 3;
export const MAGASINS = ['medecins', 'centres', 'medicaments', 'ordonnances', 'traitements', 'examens', 'rendezvous', 'vaccins', 'documents', 'prises', 'reglages', 'bdpm'];

let promesseBase = null;

function ouvrir() {
  if (promesseBase) return promesseBase;
  promesseBase = new Promise((resoudre, rejeter) => {
    const req = indexedDB.open(NOM_BASE, VERSION);
    req.onupgradeneeded = () => {
      const base = req.result;
      for (const nom of MAGASINS) {
        if (!base.objectStoreNames.contains(nom)) {
          const cle = (nom === 'reglages') ? { keyPath: 'cle' } : (nom === 'bdpm') ? { keyPath: 'cis' } : { keyPath: 'id' };
          const magasin = base.createObjectStore(nom, cle);
          if (nom === 'documents') magasin.createIndex('parent', ['parentType', 'parentId']);
          if (nom === 'prises') magasin.createIndex('date', 'date');
          if (nom === 'traitements') magasin.createIndex('ordonnanceId', 'ordonnanceId');
        }
      }
    };
    req.onsuccess = () => {
      const base = req.result;
      base.onversionchange = () => base.close();
      resoudre(base);
    };
    req.onerror = () => rejeter(req.error);
  });
  return promesseBase;
}

function attendre(req) {
  return new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
}

async function tx(magasin, mode, fn) {
  const base = await ouvrir();
  return new Promise((ok, ko) => {
    const t = base.transaction(magasin, mode);
    let resultat;
    Promise.resolve(fn(t)).then(r => { resultat = r; }, ko);
    t.oncomplete = () => ok(resultat);
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error);
  });
}

export function nouvelId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}

export async function tous(magasin) {
  return tx(magasin, 'readonly', t => attendre(t.objectStore(magasin).getAll()));
}

export async function lire(magasin, id) {
  if (id == null) return null;
  return tx(magasin, 'readonly', t => attendre(t.objectStore(magasin).get(id)));
}

export async function enregistrer(magasin, objet) {
  if (!objet.id && magasin !== 'reglages' && magasin !== 'bdpm') objet.id = nouvelId();
  objet.majLe = new Date().toISOString();
  await tx(magasin, 'readwrite', t => attendre(t.objectStore(magasin).put(objet)));
  return objet;
}

export async function supprimer(magasin, id) {
  return tx(magasin, 'readwrite', t => attendre(t.objectStore(magasin).delete(id)));
}

export async function documentsDe(parentType, parentId) {
  return tx('documents', 'readonly', t => attendre(t.objectStore('documents').index('parent').getAll([parentType, parentId])));
}

export async function prisesDu(date) {
  return tx('prises', 'readonly', t => attendre(t.objectStore('prises').index('date').getAll(date)));
}

export async function reglage(cle, defaut = null) {
  const r = await lire('reglages', cle);
  return r ? r.valeur : defaut;
}

export async function definirReglage(cle, valeur) {
  return tx('reglages', 'readwrite', t => attendre(t.objectStore('reglages').put({ cle, valeur })));
}

export async function viderEtRemplir(magasin, objets) {
  return tx(magasin, 'readwrite', t => {
    const m = t.objectStore(magasin);
    m.clear();
    for (const o of objets) m.put(o);
  });
}

export async function compter(magasin) {
  return tx(magasin, 'readonly', t => attendre(t.objectStore(magasin).count()));
}

// Recherche simple dans la base des médicaments (BDPM) importée
export async function chercherBdpm(texte, limite = 12) {
  const q = normaliser(texte);
  if (q.length < 3) return [];
  const base = await ouvrir();
  return new Promise((ok, ko) => {
    const res = [];
    const t = base.transaction('bdpm', 'readonly');
    const req = t.objectStore('bdpm').openCursor();
    req.onsuccess = () => {
      const c = req.result;
      if (!c || res.length >= limite) { ok(res); return; }
      const v = c.value;
      if (v.cle.includes(q)) res.push(v);
      c.continue();
    };
    req.onerror = () => ko(req.error);
  });
}

export function normaliser(s) {
  return (s || '').toString().normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export async function demanderPersistance() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch (e) { /* ignoré */ }
  return false;
}
