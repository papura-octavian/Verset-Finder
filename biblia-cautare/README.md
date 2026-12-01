# Verset Finder — aplicația

Web app **statică** (React + Vite + Tailwind) pentru căutare în Biblie, studiu și
predici. Traduceri: **Cornilescu corectată (RCCV)** și **American Standard
Version (ASV)**. Funcționează **offline** (un singur `index.html`, deschis prin
dublu-click) și **online** (GitHub Pages — versetfinder.study). Fără backend.

Lista completă de funcții: vezi [README-ul principal](../README.md).

## Dezvoltare

```bash
npm install
npm run dev      # http://localhost:5173
```

## Build (offline + online)

```bash
npm run build    # => dist/index.html (totul inline într-un singur fișier)
```

- **Offline:** deschide `dist/index.html` prin dublu-click — fără server, fără internet.
- **Online:** publicat automat pe GitHub Pages prin `.github/workflows/static.yml`.

## Date (regenerare)

Sursele brute stau local în `../data-src/` (nu intră în git — vezi
`../THIRD_PARTY_NOTICES.md` pentru proveniență și licențe):

```bash
node scripts/convertBibles.mjs    # ron-rccv.usfx.xml + eng-asv.zefania.xml → src/data/{rccv,asv}.json
node scripts/convertOriginal.mjs  # wlc/*.xml (OSHB) + Nestle1904.csv → src/data/original.json + original-words.json
node scripts/buildLexicon.mjs     # stepbible/tbes*.txt + scripts/data/glosses-ro.tsv → src/data/lexicon.json
node scripts/buildCrossRefs.mjs   # trimiteri_cornilescu_VT.txt + trimiteri_cornilescu.tsv (Cornilescu, RomCor) → src/data/crossrefs.json
node scripts/buildPeople.mjs      # theographic/{people,verses}.json → src/data/people.json
node scripts/buildPlaces.mjs      # theographic + naturalearth → src/data/{places,events,basemap}.json
```

## Structură

- `src/data/rccv.json` / `src/data/asv.json` — textele Bibliei RO / EN (generate).
- `src/data/original.json` — textul original: VT ebraică/aramaică (WLC), NT greacă (Nestle 1904).
- `src/data/crossrefs.json` — trimiterile din Cornilescu (VT + NT), grupate pe cuvânt (generate).
- `src/data/books.js` — mapări `abbrev → { nume, testament, ordine }` RO + EN (66 cărți).
- `src/lib/translations.js` — registrul traducerilor selectabile.
- `src/lib/hash.js` — schema URL cu hash (`#rccv/jo.3.16`, `#rccv/r/jo.3`, `#rccv/q=...`),
  cu aliasuri pentru id-urile vechi (`vdc`→`rccv`, `kjv`→`asv`).
- `src/lib/buildIndex.js` / `search.js` — indexul de căutare + normalizare diacritice.
- `src/lib/reference.js` — căutarea după referință (`@ioan 3:16`).
- `src/lib/reader.js` — acces text pe capitol + navigare carte↔capitol.
- `src/lib/annotations.js` — semne de carte / evidențieri / note (localStorage).
- `src/lib/sermons.js` — predicile (IndexedDB, cu fallback localStorage).
- `src/lib/crossrefs.js` — accesul la trimiteri.
- `src/data/people.json` / `src/lib/people.js` — personajele (familie, strămoși, versete).
- `src/data/places.json` / `src/lib/places.js` — locurile; `src/data/basemap.json` — harta.
- `src/data/events.json` / `src/lib/events.js` — evenimentele cronologiei, pe epoci.
- `scripts/lib/roNames.mjs` — deducerea numelor românești din RCCV (comună scripturilor).
- `src/lib/speech.js` — citirea cu voce tare (Web Speech API).
- `src/lib/backup.js` — backup / restaurare pentru datele personale.
- `src/components/` — UI: căutare (`SearchBar`, `ResultList`, `VerseCard`),
  cititor (`Reader`, `ChapterView`, `VerseActions`, `CrossRefsList`),
  pagini (`SavedView`, `SermonsView`), navigație (`NavDrawer`), `Markdown`.

## Licență / atribuire

Codul aplicației: **MIT** (vezi `../LICENSE`). Sursele și licențele datelor
(texte biblice — domeniu public; trimiteri — Biblia Cornilescu):
`../THIRD_PARTY_NOTICES.md`.
