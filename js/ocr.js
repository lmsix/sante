// Lecture d'ordonnance sur l'appareil (Tesseract.js, modèle français local). Rien n'est envoyé sur Internet.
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

export async function lireImage(blob, progression) {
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
  const { data } = await travailleur.recognize(blob);
  return data.text || '';
}

const RE_DOSAGE = /\b\d+(?:[.,]\d+)?\s?(?:mg|g|µg|mcg|ml|ui|%|mg\/ml)\b/i;
const RE_FORME = /\b(comprim[ée]s?|cp|g[ée]lules?|sachets?|collyre|sirop|pommade|cr[èe]me|gel|ampoules?|injectable|suppositoires?|patch|spray|solution|lyoc|orodispersible)\b/i;
const RE_POSO = /\b(par jour|\/\s?j(?:our)?|matin|midi|soir|coucher|fois|pendant|toutes les|prendre|appliquer|si douleurs?|si besoin|avant|apr[èe]s|au repas)\b/i;
const RE_IGNORE = /\b(docteur|dr\.?|rpps|adeli|t[ée]l|t[ée]l[ée]phone|fax|rue|avenue|bd|boulevard|cedex|ordonnance|n[ée]e? le|patient|mme|m\.|madame|monsieur|date|signature|renouvel|qsp|bizone|affection)\b/i;

// Découpe le texte lu en propositions { ligne, posologie }
export function extrairePropositions(texte) {
  const lignes = texte.split(/\r?\n/).map(l => l.replace(/[|_•·*]+/g, ' ').replace(/\s+/g, ' ').trim()).filter(l => l.length > 2);
  const res = [];
  for (let lIndex = 0; lIndex < lignes.length; lIndex++) {
    const l = lignes[lIndex];
    if (RE_IGNORE.test(l) && !RE_DOSAGE.test(l)) continue;
    const estMedicament = RE_DOSAGE.test(l) || (RE_FORME.test(l) && /[A-Za-zÀ-ÿ]{4,}/.test(l) && !RE_POSO.test(l));
    if (!estMedicament) continue;
    const poso = [];
    for (let lIndex1 = lIndex + 1; lIndex1 < Math.min(lIndex + 3, lignes.length); lIndex1++) {
      const suiv = lignes[lIndex1];
      if (RE_POSO.test(suiv) && !RE_DOSAGE.test(suiv.split(' ').slice(0, 2).join(' '))) poso.push(suiv); else break;
    }
    res.push({ ligne: l, posologie: poso.join(' ') });
  }
  return res;
}

// Premier mot significatif d'une ligne (souvent le nom commercial)
export function motCle(ligne) {
  const mots = ligne.normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^A-Za-z0-9-]+/).filter(m => m.length >= 4 && !/^\d/.test(m));
  return mots[0] || '';
}
