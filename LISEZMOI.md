# Mon dossier santé — app web PC (saisie) + iPhone (consultation)

Ordonnances, médicaments, traitements, examens et interventions, vaccins, médecins et fiche urgence.
**Toutes les données restent sur l'iPhone** (IndexedDB). Le site ne sert qu'à livrer le code de l'application.


## Fonctionnement PC + iPhone (version 3)

- **PC = saisie.** Installe l'app sur le PC depuis Edge : ouvre l'adresse, puis menu « … » › Applications › « Installer ce site en tant qu'application ». C'est sur le PC que tu crées les fiches, importes les PDF et lances la lecture des ordonnances.
- **Publier.** Plus › Publication et réglages › « Publier maintenant ». La première fois, choisis un mot de passe de publication et l'emplacement du fichier dans ton dossier Dropbox (par exemple `Dropbox\Sante\dossier-sante-iphone.mds`). Ensuite l'app réécrit directement ce fichier, sans rien redemander pendant la session.
- **iPhone = consultation.** Plus › Mise à jour et réglages : « Passer en mode consultation » (une seule fois), puis « Choisir le fichier publié » dans Dropbox et saisir le mot de passe. Les fiches sont remplacées par celles du PC, les prises cochées sur l'iPhone sont conservées. En mode consultation, les boutons de saisie sont masqués.

## Lecture d'ordonnance (version 3)

- Photo, **PDF** (texte intégré ou scan) ou **texte collé** (Texte en direct d'iOS).
- Reconnaît l'**en-tête** : nom du médecin, spécialité, téléphone, adresse, n° RPPS et date de l'ordonnance. Propose de créer le médecin s'il n'existe pas, ou de l'associer s'il existe déjà.
- Chaque médicament est rapproché de la base publique (nom, dosage, molécule). Les lignes incertaines ou absentes de la base (dispositifs médicaux, mots mal lus) arrivent **décochées**.
- La date de fin est calculée à partir de « pendant N jours/semaines/mois ».

## Accueil (version 6)

- **Accueil** : lien vers « Mes médicaments », prochains rendez-vous, prochains examens (examens datés dans le futur), état du dossier (traitements, ordonnances, examens, vaccins, médecins, centres) et points à surveiller (fins de traitement à renouveler, rappels de vaccins, ordonnances qui expirent, sauvegarde).
- **Mes médicaments** : chaque traitement en cours avec photos, molécule, posologie, fréquence, moment de la journée, ordonnance et médecin, prochaine prise.
- **Ordonnance ↔ examen** : la fiche d'une ordonnance liste les examens qu'elle a prescrits (avec leurs résultats) et propose « Ajouter un examen lié » ; la lecture d'un compte rendu permet de choisir l'ordonnance d'origine.
- **Rendez-vous** (menu Plus ou bouton Ajouter de l'accueil) : date, heure, médecin, lieu, motif, notes.

## Publication dans un dossier (version 32)

- La publication se règle maintenant par dossier, comme la sauvegarde : « Choisir le dossier » / « Changer de dossier » ouvre un sélecteur de dossier, et l'app écrit elle-même dossier-sante-iphone.mds dedans (remplacé à chaque publication). Choisir le dossier ne crée aucun fichier.

## Type de fichier (version 31)

- La fenêtre « Enregistrer » de la publication ne propose plus que des fichiers .mds (avant : *.mds;*.com;*.exe;*.bin, à cause du type générique déclaré).

## Publication contrôlée (version 30)

- Après l'écriture de la publication (ou d'une sauvegarde), l'app vérifie que le fichier sur le disque a la bonne taille. Le message de réussite indique la taille.
- En cas d'échec, une fenêtre affiche le message exact du navigateur et propose d'enregistrer la publication dans Téléchargements.

## Médicaments à plusieurs dosages et relecture (version 29)

- Un médicament de ta liste n'est proposé que s'il a le même dosage que la ligne lue (Ozempic 0,25 mg n'est plus pris pour Ozempic 1 mg). « 0,50 » et « 0,5 » sont reconnus comme identiques ; le nombre de stylos ou de boîtes n'est plus pris pour un dosage.
- « … pendant 4 semaines PUIS … » : le médicament suivant commence le lendemain de la fin du précédent.
- Posologies nettoyées : « + 4 AIG », « 1 Boîte. », « 1 dose | fois » ; la posologie qui suit une ligne de quantité n'est plus perdue (Humalog).
- Le nom en tête de ligne prime sur la mention entre parenthèses (UVEDOSE n'est plus pris pour une autre vitamine).
- Bouton « Relire l'ordonnance » dans « Examens à faire » : met à jour la date, le délai (« dans 6 mois ») et la liste des analyses d'une ordonnance déjà enregistrée.

## Dates impossibles et ordonnances de biologie (version 28)

- Une date d'ordonnance de plus de 5 ans, dans le futur, ou égale à ta date de naissance est signalée : bandeau sur la fiche, alerte sur l'accueil, et aucune échéance d'examen n'est calculée à partir d'elle.
- « Relire la date sur le document » relit le PDF ou la photo de l'ordonnance et corrige la date (et le délai « dans N mois »).
- À l'import, une date impossible demande confirmation avant d'être enregistrée. La date de naissance lue sur une ordonnance est retenue pour être reconnue ensuite.
- Dates écrites en abrégé comprises (« Le 19 nov. 2026 »). Numéro de téléphone sans « Tél » reconnu (« 01.42.25.62.51 »).
- Ordonnance de biologie : toutes les analyses listées sont reprises, l'intitulé ne garde plus « dans 11 mois », et une ligne de bilan n'est plus prise pour un médicament. L'accueil affiche un intitulé court (« BILAN… (+ 25 analyses) »).

## Ordonnances de biologie « dans 6 mois » (version 27)

- Nouveau champ « Premier examen à faire vers le ». À la lecture, « Faire pratiquer dans 6 mois », « dans 15 jours », « à 3 mois »… le remplit à partir de la date de l'ordonnance ; le suivi, l'accueil et le bouton « Ajouter l'examen prévu » partent de cette date.
- Sur les ordonnances bizones (ALD), les examens sont lus sous « (AFFECTION EXONERANTE) » et « (MALADIES INTERCURRENTES) ».
- Une ordonnance d'examens ne propose plus de remplacer une ordonnance de médicaments.
- Sur une ordonnance de médicaments, la partie « Examens prescrits » n'est plus cochée d'office à cause d'un simple mot comme « glycémies ».

## Remplacement d'ordonnance, suite (version 26)

- Le « même médecin » est reconnu même si l'import a créé deux fiches pour lui (même nom écrit différemment, ou même RPPS).
- Sur toute ordonnance dont des médicaments sont en cours, un bouton « Je ne prends plus les médicaments de cette ordonnance » les arrête à la date choisie.

## Nouvelle ordonnance du même médecin (version 25)

- Quand une ordonnance est lue et que le même médecin avait une ordonnance plus ancienne dont des médicaments sont encore en cours, l'app demande si la nouvelle la remplace. Si oui, les anciens médicaments s'arrêtent la veille de la nouvelle ordonnance.
- Pour les ordonnances déjà enregistrées : un bandeau sur la fiche de l'ordonnance (ancienne ou nouvelle) propose « Cette ordonnance remplace la précédente ». L'ancienne affiche ensuite « Remplacée par l'ordonnance du… ».

## Dossier des sauvegardes (version 24)

- Sur le PC, la sauvegarde s'enregistre directement dans un dossier choisi une fois (« Choisir le dossier » ou à la première sauvegarde), sous le nom dossier-sante-AAAA-MM-JJ.mds. Le nom du dossier est affiché ; « Changer de dossier » permet d'en prendre un autre.
- La publication affiche toujours son bouton « Choisir l'emplacement » ou « Changer d'emplacement ».
- Les emplacements mémorisés ne sont plus inclus dans les sauvegardes (ils sont propres à chaque PC).

## Correctif date d'ordonnance (version 23)

- La lecture d'une ordonnance ne prend plus la date de naissance du patient (« né le… », « date de naissance », « DDN ») pour la date de l'ordonnance, ni une date de plus de 5 ans.

## Médicaments groupés par médecin (version 22)

- « Mes médicaments » regroupe les traitements en cours par spécialité du médecin prescripteur (Cardiologue, Endocrinologue…), avec le nom du médecin sous l'étiquette. Les médicaments sans ordonnance sont dans « Sans ordonnance ».
- Un sélecteur en haut permet de revenir au classement « Par moment de la journée » ; le choix est retenu.

## Correctif (version 21)

- La visionneuse des documents (ordonnances, comptes rendus) affiche de nouveau ses boutons Fermer et Ouvrir ; ils étaient écrasés depuis la version 17.
- En mode consultation (iPhone), le bouton Supprimer de la visionneuse est masqué.

## Mise à jour de l'iPhone par lien Dropbox (version 20)

- Sur l'iPhone (mode consultation), « Mise à jour et réglages » accepte le lien de partage Dropbox du fichier dossier-sante-iphone.mds. Dans l'app Dropbox : ••• à côté du fichier › Partager › Copier le lien, puis coller dans l'app, une seule fois.
- Ensuite, « Mettre à jour depuis Dropbox » télécharge la dernière publication directement, sans passer par l'app Fichiers. Le lien reste valable à chaque nouvelle publication du PC.
- L'ancienne méthode (choisir le fichier) reste disponible sous « Autre méthode ».

## Traitements arrivés en fin d'ordonnance (version 19)

- Quand la durée d'une ordonnance est passée (ex. « pendant 6 mois »), le médicament n'est plus « en cours ». Il apparaît alors dans « Terminés récemment » (Mes médicaments) et dans « À surveiller » sur l'accueil.
- « Je le prends toujours » le remet dans la liste jusqu'à la prochaine ordonnance ; à l'import de la nouvelle ordonnance, l'ancien traitement s'arrête automatiquement la veille.
- « Je l'ai arrêté » le retire de cette liste.

## Résultats sur la fiche de l'ordonnance (version 18)

- La fiche d'une ordonnance affiche, juste sous le prescripteur, « Résultats des examens » : chaque examen relié, avec ses valeurs hors référence (ou les premières valeurs) et un lien vers tous les résultats.
- Les examens non reliés du même médecin, faits après l'ordonnance, sont proposés avec un bouton « Relier ».

## Ordonnances d'examens à renouveler (version 17)

- Une ordonnance peut prescrire des examens répétés (ex. une prise de sang par mois pendant un an). Sur la fiche de l'ordonnance, renseigne « Examens à faire », « Rythme » et « Nombre d'examens prévus » (ou « Ou jusqu'au »).
- À la lecture d'une ordonnance, l'app repère les mentions comme « à renouveler 11 fois » (12 examens au total), « tous les mois pendant 1 an » ou « QSP 1 an » et pré-remplit ce suivi.
- La fiche de l'ordonnance affiche « N réalisés sur M », la date du prochain examen et un bouton « Ajouter l'examen prévu ».
- L'accueil affiche le prochain examen à faire, et le signale dans « À surveiller » s'il a plus de 7 jours de retard.
- À l'import d'un compte rendu de laboratoire, l'ordonnance qui a encore des examens à faire est choisie d'office (« examen 5 sur 12 »).

## Fréquence des traitements (version 6)

- Chaque traitement a une **fréquence** : tous les jours, une fois par semaine, une fois par mois, ou si besoin, avec un intervalle (« tous les 2 mois »).
- Hebdomadaire : la prise revient le même jour de la semaine que le début. Mensuel : le même jour du mois que le début (le dernier jour du mois si le mois est plus court).
- Sans moment indiqué, la prise est placée **le matin** (2 fois par jour : matin et soir ; 3 fois : matin, midi et soir).
- L'écran Aujourd'hui n'affiche une prise hebdomadaire ou mensuelle que le jour où elle tombe ; la fiche du traitement indique la prochaine date.
- Les traitements déjà saisis reçoivent leur fréquence automatiquement d'après leur posologie, à la première ouverture.

## Médecins et centres d'examen (version 6)

- **Médecins** : les professionnels (médecins, pharmaciens, infirmiers, kinés, dentistes…).
- **Centres d'examen** (menu Plus) : laboratoires d'analyses, centres d'imagerie, hôpitaux et cliniques, centres de vaccination, pharmacies.
- Un examen a un champ **Centre** (où il a été fait) et, à part, le **médecin** qui l'a réalisé s'il y en a un (radiologue, chirurgien…).
- À la première ouverture de la version 6, les laboratoires, établissements et pharmacies déjà rangés dans les médecins sont déplacés automatiquement dans les centres, sans perdre les liens avec les examens.

## Comptes rendus de laboratoire (version 4)

- Examens › « Importer un compte rendu de laboratoire » (ou « Lire les résultats » sous un PDF déjà joint à un examen).
- Un PDF numérique est lu directement (sans reconnaissance d'image) : analyse, valeur, unité, valeurs de référence.
- En-tête : date du prélèvement, laboratoire (créé ou associé comme « Réalisé par »), médecin prescripteur.
- Les « antériorités » du compte rendu ne sont jamais transformées en examens : seuls les résultats du jour sont enregistrés.
- Saisie manuelle : liste des analyses courantes proposée, unité remplie automatiquement. Les valeurs de référence ne sont jamais inventées : elles viennent du compte rendu.

## 1. Mettre l'app en ligne (GitHub Pages, gratuit)

GitHub Pages est gratuit pour un dépôt **public**. Seul le code de l'app y est publié, jamais tes données.

1. Crée un compte sur github.com (si tu n'en as pas).
2. Crée un nouveau dépôt, par exemple `sante`, en **Public**.
3. Dans le dépôt : **Add file › Upload files**, puis glisse **le contenu** du dossier `pwa` (pas le dossier lui-même) : `index.html`, `app.css`, `sw.js`, `manifest.webmanifest`, `.nojekyll` et les dossiers `js`, `icons`, `lang`, `vendor`, `data`. Valide avec **Commit changes**.
4. **Settings › Pages** : sous « Build and deployment », Source = **Deploy from a branch**, branche `main`, dossier `/ (root)`, puis **Save**.
5. Au bout d'une minute ou deux, l'adresse s'affiche : `https://<ton-identifiant>.github.io/sante/`.

Variante : n'importe quel serveur web en **HTTPS** convient (par exemple le dossier web de ton serveur 4D), en copiant le contenu de `pwa` tel quel.

## 2. Installer sur l'iPhone

1. Ouvre l'adresse dans **Safari**.
2. Touche **Partager › Sur l'écran d'accueil**, laisse « Ouvrir comme app web » activé, puis **Ajouter**.
3. Ouvre toujours l'app **depuis son icône** : c'est là que tes données sont stockées (Safari a un stockage séparé).

## 3. Premiers pas conseillés

1. **Plus › Sauvegarde et réglages › Base des médicaments** : télécharge `CIS_bdpm.txt` et `CIS_COMPO_bdpm.txt` sur base-donnees-publique.medicaments.gouv.fr (rubrique Téléchargement), puis importe-les (les deux en même temps). Cela permet de reconnaître les médicaments et de remplir le nom générique. Autre solution : dépose-les dans le dossier `data` du site, puis touche « Charger depuis le dossier data du site ».
   Note : en janvier 2027 la base devient « Info Médicament » et ses formats de fichiers évoluent. Si l'import ne reconnaît plus les fichiers, le code à adapter est dans `js/app.js` (fonction `importer`).
2. **Médecins** : crée ton médecin traitant.
3. **Ordonnances › +** : crée l'ordonnance, ajoute sa photo, puis touche **Lire les médicaments**. La lecture se fait sur l'iPhone (Tesseract.js, modèle français) et ne fonctionne que sur les ordonnances **imprimées**. **Vérifie chaque ligne** avant de valider.
4. **Plus › Fiche urgence** : remplis-la (pense aussi à la fiche médicale d'urgence de l'app Santé d'iOS).
5. **Plus › Sauvegarde et réglages › Créer une sauvegarde** : choisis un mot de passe, puis « Enregistrer dans Fichiers › Dropbox ».

## 4. Sauvegarde et changement de téléphone

- Le fichier `.mds` est chiffré en AES-256-GCM, avec une clé dérivée du mot de passe par PBKDF2-SHA-256 (310 000 itérations). **Sans le mot de passe, il est illisible : note-le en lieu sûr.**
- Sur un nouveau téléphone : installe l'app, puis **Restaurer une sauvegarde** et choisis le fichier dans Dropbox.
- L'écran Aujourd'hui te rappelle de faire une sauvegarde si la dernière a plus de 30 jours.

## 5. Mettre à jour l'app

Remplace les fichiers sur GitHub. Le numéro de version est affiché dans Plus (en bas) et dans Publication et réglages ; il correspond à `VERSION_APP` dans `js/app.js` et à `VERSION` dans `sw.js` (`dossier-sante-v7`), à augmenter ensemble. L'app récupère la nouvelle version à l'ouverture suivante (connexion requise). Tes données ne sont pas touchées.

## Structure

```
index.html, app.css, manifest.webmanifest, sw.js (hors ligne)
js/app.js        écrans, navigation, formulaires, lecture d'ordonnance, import BDPM
js/db.js         stockage IndexedDB
js/schemas.js    description des fiches (champs)
js/sauvegarde.js sauvegarde et restauration chiffrées
js/ocr.js        lecture d'ordonnance (Tesseract.js) et découpage des lignes
js/outils.js     utilitaires (dates, images, dialogues)
vendor/tesseract Tesseract.js 7.0.0 et son moteur (licence Apache-2.0)
vendor/pdfjs     PDF.js 6.5.438 (licence Apache-2.0)
lang/            modèle français (tessdata_best_int)
```

Limites connues : pas de notifications de rappel de prise (une app web ne peut pas les programmer sans serveur ; utilise l'app Rappels ou la section Médicaments de l'app Santé d'iOS). Les valeurs « hors référence » se basent uniquement sur les intervalles que tu saisis, et l'app ne fait aucune interprétation médicale.
