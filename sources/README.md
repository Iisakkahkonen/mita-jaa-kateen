# Lähteet

Tallennetut lähdeasiakirjat ja taulukot, jotta jokainen laskurin luku voidaan jäljittää.

- `manifest.json` luettelee kaikki lähteet, niiden tunnisteet (`id`), julkaisijat, URL-osoitteet ja mahdolliset Tilastokeskuksen PxWeb-kyselyt.
- `files/` sisältää haetut alkuperäiset tiedostot sellaisinaan.
- `index.json` kirjaa jokaisen haetun tiedoston lopullisen URL-osoitteen, hakupäivän, tavukoon ja SHA-256-tarkistussumman.

Lähteet haetaan skriptillä `node scripts/fetch-sources.js`, ja `npm test` (`tests/sources.test.js`) tarkistaa, että jokaisen tallennetun tiedoston koko ja SHA-256 vastaavat `index.json`-kirjausta.

Lähteet pysyvät alkuperäisten julkaisijoidensa ehtojen alaisina.
