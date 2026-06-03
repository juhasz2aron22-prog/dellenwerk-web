# Dellenwerk — Website

Modern, többoldalas weboldal a Dellenwerk KFZ-szakműhelynek (Seiersberg/Graz).
Statikus HTML — nincs build-lépés. Csak fájlok feltöltése egy webtárhelyre.

## Stack
- Egy közös `style.css` + `app.js` (modul)
- 3D: **Three.js** (lakk-panel, „heal-on-scroll" — görgetésre kisimulnak a horpadások)
- Animáció: **GSAP + ScrollTrigger**, sima görgetés: **Lenis** (mind CDN-ről)
- Nincs framework, nincs node_modules — bármilyen statikus tárhelyen fut.

## Oldalak
`index.html` · `hagelschaden.html` · `lack-kratzer.html` · `glas.html` ·
`interieur.html` · `versicherung.html` · `kontakt.html` · `impressum.html` · `datenschutz.html`

## Helyi futtatás
Bármelyik statikus szerver, pl.:
```
npx serve .
```
(A Claude Code preview a `dellenwerk` néven indítja, 8100-as port.)

## MÉG KITÖLTENDŐ a tulajdonossal (placeholderek `[...]` szögletes zárójelben)
1. **Impressum** (`impressum.html`): Firmenbuchnummer, UID, Gewerbeberechtigung/WKO,
   zuständige Behörde, Berufsbezeichnung — pótolni a `[...]` helyeket.
2. **Datenschutz** (`datenschutz.html`): Hosting-Anbieter neve; jogi átnézés ajánlott.
3. **Kontakt-űrlap**: jelenleg `mailto:` — megnyitja a látogató levelezőjét és
   office@dellenwerk.at-ra küld. Ha szerveroldali küldés kell (pl. Formspree,
   saját PHP/endpoint), az `app.js` `contactForm()` részét kell átírni.
4. **Valódi anyagok beépítve** (a dellenwerk.at-ról, `assets/`):
   - `logo.png` — a valódi DELLENWERK logó (fej- és láblécben). A márkaszín ennek
     megfelelően **arany/sárga** (#F5C400), nem narancs.
   - `anfahrtsplan.png` — a valódi útvonal-térkép a Kontakt oldal „Anfahrt" szekciójában.
   - `ins-*.png` — 12 valódi biztosító-logó (Allianz, UNIQA, Generali, Donau, GRAWE,
     Wiener Städtische, Zürich, Helvetia, VAV, Basler, Wüstenrot, OÖV) a Versicherung
     szekcióban. A tényleges partnerlistát érdemes a tulajjal megerősíteni.
   - `photo-*.jpg` / `slider-*.jpg` — a dellenwerk.at valódi szakfotói (jégkáros
     felület, polírozás, szélvédő-javítás, bőr-belső, Unfallbericht) a kezdőlap
     szolgáltatás-blokkjaiban és minden Leistung-oldal hero alatt.
   - Ami még jó lenne: saját **vorher/nachher** (előtte–utána) munkafotók, ha vannak.

## Megjegyzés
A `.reveal` elemek csak akkor rejtettek, ha fut a JS (`html.js`), és van egy
failsafe időzítő — a tartalom JS nélkül vagy hiba esetén is mindig látszik.
A 3D `prefers-reduced-motion` esetén statikus, makulátlan panelt mutat.
