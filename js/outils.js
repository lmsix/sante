// Petits utilitaires d'affichage
export const $ = (sel, racine = document) => racine.querySelector(sel);
export const $$ = (sel, racine = document) => [...racine.querySelectorAll(sel)];

export function esc(v) {
  return (v == null ? '' : String(v)).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function aujourdhui() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function ajouterJours(iso, n) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function dateFr(iso, long = false) {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function joursEntre(isoA, isoB) {
  return Math.round((new Date(isoB + 'T12:00:00') - new Date(isoA + 'T12:00:00')) / 86400000);
}

export function nombre(v) {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.').replace(/[^\d.\-]/g, ''));
  return isNaN(n) ? null : n;
}

export function titreCase(s) {
  return (s || '').toLowerCase().replace(/(^|[\s\-'])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase());
}

// Réduit une photo (2600 px : les petits chiffres d’un en-tête restent lisibles)
export async function compresserImage(fichier) {
  if (!fichier.type.startsWith('image/') || fichier.type === 'image/gif' || fichier.type === 'image/svg+xml') return fichier;
  try {
    const url = URL.createObjectURL(fichier);
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const max = 2600;
    const ratio = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * ratio); c.height = Math.round(img.naturalHeight * ratio);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.82));
    return blob && blob.size < fichier.size ? blob : fichier;
  } catch (e) {
    return fichier;
  }
}

const urls = new Map();
export function urlBlob(doc) {
  if (!doc || !doc.blob) return '';
  if (!urls.has(doc.id)) urls.set(doc.id, URL.createObjectURL(doc.blob));
  return urls.get(doc.id);
}
export function oublierUrl(id) {
  if (urls.has(id)) { URL.revokeObjectURL(urls.get(id)); urls.delete(id); }
}

export function toast(message) {
  let t = document.getElementById('toast');
  t.textContent = message;
  t.classList.add('visible');
  clearTimeout(t._minuteur);
  t._minuteur = setTimeout(() => t.classList.remove('visible'), 2600);
}

// Boîte de confirmation intégrée (alert/confirm sont peu pratiques en app web)
export function confirmer(message, libelleOk = 'Confirmer', danger = false) {
  return new Promise(ok => {
    const d = document.getElementById('dialogue');
    d.innerHTML = `<form method="dialog" class="boite"><p>${esc(message)}</p><div class="actions">
      <button value="non" class="btn secondaire">Annuler</button>
      <button value="oui" class="btn ${danger ? 'danger' : ''}">${esc(libelleOk)}</button></div></form>`;
    d.onclose = () => ok(d.returnValue === 'oui');
    d.returnValue = "";
    d.showModal();
  });
}

// Petite saisie (création rapide d'un médecin, mot de passe…)
export function demander(titre, champs, libelleOk = 'Valider') {
  return new Promise(ok => {
    const d = document.getElementById('dialogue');
    d.innerHTML = `<form method="dialog" class="boite"><h3>${esc(titre)}</h3>
      ${champs.map(c => `<label class="champ"><span>${esc(c.libelle)}</span>
        <input name="${esc(c.nom)}" type="${esc(c.type || 'text')}" ${c.requis ? 'required' : ''} autocomplete="${c.type === 'password' ? 'new-password' : 'off'}" value="${esc(c.valeur || '')}"></label>`).join('')}
      <div class="actions"><button value="non" formnovalidate class="btn secondaire">Annuler</button>
      <button value="oui" class="btn">${esc(libelleOk)}</button></div></form>`;
    d.onclose = () => {
      if (d.returnValue !== 'oui') { ok(null); return; }
      const res = {};
      for (const c of champs) res[c.nom] = d.querySelector(`[name="${c.nom}"]`).value.trim();
      ok(res);
    };
    d.returnValue = "";
    d.showModal();
    setTimeout(() => { const i = d.querySelector('input'); if (i) i.focus(); }, 50);
  });
}
