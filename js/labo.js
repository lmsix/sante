// Lecture d'un compte rendu de laboratoire (lignes de texte issues du PDF ou de la lecture d'image).
// Format attendu, courant en France : « Nom ........ | valeur unité | référence | antériorité »

const RE_DATE_COURTE = /^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/;

function isoDepuis(j, m, a) {
  const an = a.length === 2 ? '20' + a : a;
  return `${an}-${m}-${j}`;
}

function lireValeur(txt) {
  const t = (txt || '').trim();
  const m = t.match(/^([<>≤≥]?\s*\d+(?:[.,]\d+)?)\s*(.*)$/);
  if (m) return { valeur: m[1].replace(/\s+/g, ''), unite: m[2].trim() };
  return { valeur: t, unite: '' };
}

// « 136 à 145 », « 3.5 - 5.1 », « < 5.18 », « > 90 »
function lireReference(txt) {
  const t = (txt || '').replace(/,/g, '.').trim();
  let m = t.match(/^(\d+(?:\.\d+)?)\s*(?:à|-|–)\s*(\d+(?:\.\d+)?)/);
  if (m) return { min: m[1].replace('.', ','), max: m[2].replace('.', ',') };
  m = t.match(/^[<≤]\s*(\d+(?:\.\d+)?)/);
  if (m) return { min: '', max: m[1].replace('.', ',') };
  m = t.match(/^[>≥]\s*(\d+(?:\.\d+)?)/);
  if (m) return { min: m[1].replace('.', ','), max: '' };
  return null;
}

function nettoyerNom(n) {
  return n.replace(/\.{2,}.*$/, '').replace(/\s*\.+\s*$/, '').replace(/\s+/g, ' ').trim();
}

export function lireCompteRendu(lignesBrutes) {
  const lignes = lignesBrutes.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const resultats = [];
  const anteriorites = {}; // date ISO → [{nom, valeur, unite}]
  let dateAnt = null, dernier = null, iDernier = -9;

  for (const [iLigne, l] of lignes.entries()) {
    const seul = l.match(RE_DATE_COURTE);
    if (seul) { dateAnt = isoDepuis(seul[1], seul[2], seul[3]); continue; }
    const cols = l.split(' | ').map(c => c.trim());
    const premier = cols[0];

    // Ligne principale : « Nom ...... | valeur unité | … »
    if (cols.length >= 2 && (/\.{3,}/.test(premier) || /^[A-ZÀ-Þ][^|]{1,60}$/.test(premier) && /^[<>≤≥]?\s*\d/.test(cols[1]))) {
      let nom = nettoyerNom(premier);
      if (!nom || /^(page|valeurs de r[ée]f|ant[ée]riorit)/i.test(nom)) continue;
      const v = lireValeur(cols[1]);
      // « Soit (standardisation IFCC) » : autre expression du résultat précédent
      if (/^soit\b/i.test(nom) && dernier) nom = `${dernier.nom} (${v.unite || nom})`;
      const r = { nom, valeur: v.valeur, unite: v.unite, min: '', max: '' };
      let reste = cols.slice(2);
      if (reste.length) {
        const ref = lireReference(reste[0]);
        if (ref) { Object.assign(r, ref); reste = reste.slice(1); }
      }
      // une valeur textuelle (« Limpide ») sans référence : la colonne suivante est l'antériorité
      if (reste.length && dateAnt && /^[<>]?\s*[\d.,]+$|^[A-Za-zÀ-ÿ]+$/.test(reste[0])) {
        (anteriorites[dateAnt] = anteriorites[dateAnt] || []).push({ nom, valeur: reste[0].replace(/\s+/g, ''), unite: r.unite, min: r.min, max: r.max });
      }
      resultats.push(r);
      dernier = r; iDernier = iLigne;
      continue;
    }

    // Ligne secondaire : même analyse dans une autre unité (« 9,0 mg/L | 7.3 à 11.8 | 10,9 »)
    if (dernier && iLigne - iDernier <= 3 && /^\d+(?:[.,]\d+)?\s*\S+$/.test(premier)) {
      const v = lireValeur(premier);
      // une unité : pas d'espace, courte, pas un nom de ville en majuscules
      if (!v.unite || v.unite.length > 15 || /\s/.test(v.unite) || (/^[A-Z]{4,}$/.test(v.unite))) continue;
      iDernier = iLigne;
      const base = dernier.nom.replace(/\s*\([^)]*\)$/, '');
      const r = { nom: `${base} (${v.unite})`, valeur: v.valeur, unite: v.unite, min: '', max: '', secondaire: true };
      let reste = cols.slice(1);
      if (reste.length) { const ref = lireReference(reste[0]); if (ref) { Object.assign(r, ref); reste = reste.slice(1); } }
      if (reste.length && dateAnt && /^[<>]?\s*[\d.,]+$/.test(reste[0])) (anteriorites[dateAnt] = anteriorites[dateAnt] || []).push({ nom: r.nom, valeur: reste[0], unite: r.unite, min: r.min, max: r.max });
      resultats.push(r);
      continue;
    }
  }

  // En-tête
  const texte = lignes.join('\n');
  const ent = { date: '', labo: '', adresse: '', telephone: '', prescripteur: '' };
  const d = texte.match(/Pr[ée]lev[ée]\s+le\s+(\d{2})\/(\d{2})\/(\d{2,4})/i) || texte.match(/(?:Date de pr[ée]l[èe]vement|Pr[ée]l[èe]vement du)\s*:?\s*(\d{2})\/(\d{2})\/(\d{2,4})/i);
  if (d) ent.date = isoDepuis(d[1], d[2], d[3]);
  const lab = lignes.find(l => /^(LBM|LABM|SELAS|SELARL|LABO|BIOGROUP|CERBALLIANCE|EUROFINS|SYNLAB|INOVIE|UNILABS)\b/i.test(l) && !/biologistes|RCS/i.test(l))
    || lignes.find(l => /laboratoire/i.test(l) && l.length < 60);
  if (lab) ent.labo = lab.split(' | ')[0].trim();
  const iLab = lab ? lignes.indexOf(lab) : -1;
  if (iLab >= 0) {
    const adr = lignes.slice(iLab + 1, iLab + 4).filter(l => /\b(rue|avenue|bd|boulevard|place|all[ée]e|chemin|route|quai)\b/i.test(l) || /^\d{5}\s/.test(l));
    ent.adresse = adr.map(a => a.split(' | ')[0]).join('\n');
    const t = lignes.slice(iLab, iLab + 6).join(' ').match(/T[ée]l\.?\s*:?\s*((?:\+33\s?|0)\d(?:[\s.]?\d{2}){4})/i);
    if (t) ent.telephone = t[1].replace(/[\s.]/g, '').replace(/(\d{2})(?=\d)/g, '$1 ').trim();
  }
  for (const l of lignes) {
    if (/valid|biologiste|co-responsable/i.test(l)) continue;
    for (const c of l.split(' | ')) {
      const m = c.match(/^(?:DR|Dr\.?|Docteur)\s+([A-ZÀ-Þa-zà-ÿ'’\- ]{3,40})$/);
      if (m) { ent.prescripteur = m[1].trim(); break; }
    }
    if (ent.prescripteur) break;
  }
  return { resultats, anteriorites, entete: ent };
}
