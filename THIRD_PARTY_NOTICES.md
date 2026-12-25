# Third-Party Notices

Acest proiect include date derivate din următoarele surse. Fișierele-sursă brute
NU sunt incluse în repository (stau local în `data-src/`); în aplicație intră
variantele convertite din `biblia-cautare/src/data/`.

## 1. Textul biblic românesc — RCCV

- **Traducere:** Romanian Corrected Cornilescu Version (RCCV) — ediția cu
  corecturi ortografice a traducerii Dumitru Cornilescu (1924), versiunea
  2013-09-09.
- **Sursă:** eBible.org (`ron-rccv`, format USFX); distribuită și prin proiectul
  Zefania XML (sourceforge.net/projects/zefania-sharp).
- **Statut:** domeniu public. Conform declarației eBible.org pentru textul
  Cornilescu 1924, copyright-ul a expirat — textul „is in the public domain and
  may be copied and distributed freely".
- **Fișier în repository:** `biblia-cautare/src/data/rccv.json`
  (convertit cu `biblia-cautare/scripts/convertBibles.mjs`).

## 2. Textul biblic englezesc — ASV

- **Traducere:** American Standard Version (1901).
- **Sursă:** Zefania XML Bible Markup Language
  (sourceforge.net/projects/zefania-sharp; publisher: Free Bible Software Group).
- **Statut:** domeniu public (copyright-ul SUA pentru ediția 1901 a expirat).
- **Fișier în repository:** `biblia-cautare/src/data/asv.json`
  (convertit cu `biblia-cautare/scripts/convertBibles.mjs`).

## 2b. Textul în limbile originale — „Original" (RAW)

- **Vechiul Testament (ebraică + aramaică):** Westminster Leningrad Codex (WLC
  4.20), prin Open Scriptures Hebrew Bible
  (https://github.com/openscriptures/morphhb, folderul `wlc/`), inclusiv
  `VerseMap.xml` pentru maparea versificării WLC → KJV.
- **Statut VT:** textul WLC este în domeniul public. Lemmele și morfologia
  cuvintelor vin din OSHB (Open Scriptures Hebrew Bible), licență Creative
  Commons Attribution 4.0 (CC BY 4.0); atribuirea apare și în panoul cuvântului.
- **Modificări VT:** accentele de cantilație și meteg-ul eliminate (vocalele
  păstrate), la ketiv/qere se afișează qere, versetele renumerotate după KJV
  (ca RCCV/ASV).
- **Noul Testament (greacă koine):** Eberhard Nestle, *Novum Testamentum Graece*
  (1904), textul de bază realizat de Diego Renato dos Santos, prin
  https://github.com/biblicalhumanities/Nestle1904 (`morph/Nestle1904.csv`,
  CC0 pentru adnotări; textul Nestle 1904 este în domeniul public).
- **Modificări NT:** câteva versete realiniate la versificarea KJV/RCCV (Fapte
  19:40–41, 2 Corinteni 13:12–14, 3 Ioan 14–15, Apocalipsa 12:18/13:1); finalul
  scurt al lui Marcu nu este inclus.
- **Fișiere în repository:** `biblia-cautare/src/data/original.json` (textul) și
  `original-words.json` (lema + morfologia fiecărui cuvânt), convertite cu
  `biblia-cautare/scripts/convertOriginal.mjs`.

## 2c. Lexiconul cuvintelor din textul Original

- **Sursă:** STEPBible — „Translators Brief lexicon of Extended Strongs" pentru
  greacă (TBESG) și ebraică/aramaică (TBESH),
  https://github.com/STEPBible/STEPBible-Data (folderul `Lexicons`).
- **Licență:** Creative Commons Attribution 4.0 (CC BY 4.0). Atribuirea apare
  în aplicație, în panoul fiecărui cuvânt: „Lexicon: STEPBible (CC BY 4.0)".
- **Modificări:** păstrate doar lemmele folosite în text; definițiile scurtate
  și transformate în text simplu; sensurile scurte traduse în română pentru
  lemmele frecvente (`biblia-cautare/scripts/data/glosses-ro.tsv`).
- **Fișier în repository:** `biblia-cautare/src/data/lexicon.json` (generat cu
  `biblia-cautare/scripts/buildLexicon.mjs`).

## 3. Trimiterile biblice (cross-references)

- **Sursă:** trimiterile marginale ale Bibliei Cornilescu (Vechiul și Noul
  Testament), exportate din modulul SWORD „RomCor” (CrossWire Bible Society,
  https://www.crosswire.org/sword/modules/ModInfo.jsp?modName=RomCor) cu
  `pysword`: VT ca text (`data-src/trimiteri_cornilescu_VT.txt`), NT ca TSV
  (`data-src/trimiteri_cornilescu.tsv`).
- **Statut:** modulul RomCor declară: „Copyright of the Cornilescu Bible © 1924
  belongs to British and Foreign Bible Society”, ediția revizuită fiind ©
  Societatea Biblică Interconfesională din România, iar licența de distribuire
  a modulului este „Copyrighted. Distribution permitted to CrossWire”.
  Atribuirea apare și în aplicație, în panoul de trimiteri: „Trimiteri: Biblia
  Cornilescu”.
- **Modificări:** referințele convertite la abrevierile aplicației, validate pe
  numerotarea RCCV; intervalele păstrate doar în același capitol.
- **Fișier în repository:** `biblia-cautare/src/data/crossrefs.json`
  (convertit cu `biblia-cautare/scripts/buildCrossRefs.mjs`).
- Versiunile anterioare foloseau trimiterile OpenBible.info (CC-BY, derivate din
  Treasury of Scripture Knowledge); acestea au fost eliminate.

## 3b. Cuvintele lui Isus (textul roșu)

- **Sursă:** marcajele „words of Jesus" din Noul Testament Cornilescu 1924
  publicat de eBible.org (https://ebible.org/ron1924/).
- **Statut:** domeniu public, conform declarației de pe pagina sursei.
- **Modificări:** păstrate doar pozițiile cuvintelor, nu și textul; potrivite
  automat pe textul RCCV, cu marginile prinse de ghilimele.
- **Fișiere în repository:** `biblia-cautare/scripts/data/words-of-jesus-1924.txt`
  și `biblia-cautare/src/data/redletter.json` (generat cu
  `biblia-cautare/scripts/buildRedLetters.mjs`).

## 4. Personajele Bibliei (pagina „Personaje")

- **Sursă:** Theographic Bible Metadata — Robert Rouse / Viz.Bible
  (https://github.com/robertrouse/theographic-bible-metadata): persoanele din
  Biblie, relațiile de familie, versetele în care apar și textele din Easton's
  Bible Dictionary (1897, domeniu public).
- **Licență:** Creative Commons Attribution-ShareAlike 4.0 International
  (CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/). Atribuirea
  apare și în aplicație, la finalul paginii fiecărui personaj.
- **Modificări:** set restrâns la câmpurile folosite, referințele convertite la
  abrevierile aplicației și nume românești adăugate automat (deduse din textul
  RCCV). Fișierul derivat se distribuie sub aceeași licență, CC BY-SA 4.0.
- **Fișiere în repository:** `biblia-cautare/src/data/people.json`,
  `places.json` (locurile, cu coordonatele OpenBible.info incluse în același set)
  și `events.json` (evenimentele cronologiei, cu titluri traduse în română),
  convertite cu `biblia-cautare/scripts/buildPeople.mjs` și `buildPlaces.mjs`.

## 5. Harta de fundal (pagina „Locuri")

- **Sursă:** Natural Earth (https://www.naturalearthdata.com), straturile 1:10m
  pentru uscat, lacuri și râuri (prin github.com/nvkelso/natural-earth-vector).
- **Statut:** domeniu public.
- **Modificări:** decupate pe regiunea lumii biblice și simplificate.
- **Fișier în repository:** `biblia-cautare/src/data/basemap.json`
  (convertit cu `biblia-cautare/scripts/buildPlaces.mjs`).

---

Versiuni anterioare ale proiectului foloseau fișiere JSON derivate din
repository-ul `thiagobodruk/bible` (licență MIT). Acele fișiere au fost
eliminate și înlocuite cu sursele de mai sus.

## 6. Fontul Literata (textul biblic și titlurile)

- **Font:** Literata (TypeTogether, pentru Google), subseturile latin, latin-ext,
  greek și greek-ext, în format woff2, incluse în aplicație.
- **Sursă:** Google Fonts (https://fonts.google.com/specimen/Literata).
- **Licență:** SIL Open Font License 1.1 (https://openfontlicense.org).
- **Fișiere în repository:** `biblia-cautare/src/assets/fonts/literata-*.woff2`.
