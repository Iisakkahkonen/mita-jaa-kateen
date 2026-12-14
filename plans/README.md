# Puolueiden mallit

Kukin puolueen malli on oma JSON-tiedostonsa (`plans/<id>.json`), ja `plans/index.json` luettelee käytössä olevien mallien tunnisteet. Tiedosto listaa vain sen, mikä poikkeaa vertailutasosta (vuoden 2027 laki tiedostoissa `data/2027/*.json`).

Lisenssi on CC BY 4.0, ks. [LICENSE-data](../LICENSE-data).

## Lähdesääntö

- **Ensisijainen lähde on puolueen vuoden 2027 vaihtoehtobudjetti.** Jos se kertoo toimen tason tai verokannan yksiselitteisesti, toimi merkitään `"confidence": "exact"`.
- **Aukkojen täydentäminen:** jos vaihtoehtobudjetti kertoo vain toimen suunnan tai euromäärän ilman tarkkaa tasoa, toteutustapa haetaan puolueen vastalauseesta valtiovarainvaliokunnan mietintöön (verolakien osalta VaVM 28/2026, talousarvion ja etuuksien osalta VaVM 39/2026) tai puolueohjelmasta. Silloin toimi merkitään `"confidence": "interpreted"` ja tulkinta selitetään kentässä `note`.
- **Epämääräiset toimet** (euromäärä ilman veroastetta tai tasoa, eikä täydennystä löydy) kirjataan listaan `notCalculable`. Niitä ei arvata.
- **Yrityksiin kohdistuvat verot** kirjataan listaan `companyLevel`, ja **laskurin ulkopuolelle jäävät toimet** listaan `outOfScope`.

## Tiedostomuoto

```json
{
  "id": "puolue",
  "party": "Puolueen koko nimi",
  "document": {
    "title": "Asiakirjan nimi",
    "source": "lahde-id"
  },
  "supplementary": [
    {
      "title": "Täydentävän asiakirjan nimi",
      "source": "lahde-id"
    }
  ],
  "measures": [ ... ],
  "notCalculable": [ ... ],
  "companyLevel": [ ... ],
  "outOfScope": [ ... ]
}
```

Tiedoston nimen on oltava `<id>.json` ja tunnisteen on esiinnyttävä tiedostossa `plans/index.json`.

### Laskettava toimi (`measures[]`)

| Kenttä | Pakollinen | Kuvaus |
| --- | --- | --- |
| `id` | Kyllä | Puolueen sisällä yksilöllinen tunniste (kebab-case). |
| `title` | Kyllä | Toimen tiivis suomenkielinen nimi käyttöliittymään. |
| `category` | Kyllä | Yksi arvoista: `incomeTax`, `benefits`, `vat`, `fuelAndExcise`, `other`. |
| `confidence` | Kyllä | `exact` tai `interpreted`. |
| `changes` | Kyllä | Muutokset moduuleittain: `{ incomeTax?, consumption?, benefits? }`. |
| `sources` | Kyllä | Vähintään yksi lähdeviite (`{ id, locator, excerpt }`). |
| `note` | Jos `interpreted` | Selitys tulkinnasta tai lisätieto laskennasta. |

### Parametrimuutokset (`changes`)

`changes` sisältää avaimia laskentamoduuleista (`incomeTax`, `consumption`, `benefits`), ja jokaisen moduulin sisällä muutettavat parametrit vertailutasosta (`data/2027/income-tax.json`, `consumption.json`, `benefits.json`).

- **Yhdistäminen (`engine/params.js`):** tavalliset objektit yhdistetään syvästi (*deep merge*), joten vain muuttuvat kentät tarvitsee kirjoittaa. Taulukot ja yksittäiset arvot korvaavat vertailutason arvon kokonaan.
- **Erityiskartat:** `consumption.vatGroupRates` ja `consumption.priceChanges` käyttävät avaiminaan `data/2027/spending.json`-tiedoston tuoteryhmiä. `benefits.asumistuki.maxCosts` ja `municipalityGroups` sallivat uuden kuntaryhmän (esim. `helsinki`) lisäämisen.

### Lähdeviitteet (`sources[]`)

```json
{
  "id": "lahde-id",
  "locator": "s. 12, kohta 3.1",
  "excerpt": "Suora lainaus lähdeasiakirjasta ... toinen katkelma"
}
```

- `id` viittaa tiedoston `sources/manifest.json` lähteeseen (tallennettu hakemistoon `sources/files/`).
- `excerpt` on **sanatarkka lainaus** lähdeasiakirjasta. Pois jätetyt kohdat merkitään `...`, ja taulukon solujen välissä käytetään välimerkkiä `·`.

### Luvun ulkopuoliset listat (`notCalculable`, `companyLevel`, `outOfScope`)

Kunkin listan alkio sisältää kentät:

- `title` (pakollinen): toimen kuvaus.
- `amount` (valinnainen): puolueen ilmoittama budjettivaikutus tekstinä, esim. `"+180 milj. €"`.
- `reason` (valinnainen): selitys miksi toimi ei ole mukana luvussa.
- `sources` (pakollinen): vähintään yksi lähdeviite samassa muodossa kuin yllä.

## Tarkistukset

- `npm test` (`tests/plans.test.js`) tarkistaa, että jokainen mallitiedosto on `plans/index.json`-listassa, kaikki muutetut parametripolut löytyvät vertailutasosta, lähdeviitteet osoittavat tunnettuihin lähteisiin ja tulkituilla toimilla on `note`.
- `node scripts/dev/check-excerpts.mjs <repo> <txtdir>` tarkistaa lainausten sanatarkkuuden tekstiksi puretuista lähdeasiakirjoista.

## Käännökset

Toimien nimet, selitykset ja syyt on käännetty ruotsiksi ja englanniksi tiedostoissa `plans/i18n/sv.json` ja `plans/i18n/en.json` (vertailutason huomautukset ja tuoteryhmien nimet: `data/2027/i18n/`). Suomenkielinen teksti tässä kansiossa on aina lähde; lähteiden lainauksia (`excerpt`) ei käännetä.

- Toimet tunnistetaan tunnisteella (`id`), luvun ulkopuoliset listat järjestysnumerolla.
- Jokaisessa käännöksessä on kenttä `src`, joka on suomenkielisen tekstin tiiviste. Jos muutat suomenkielistä tekstiä, `npm test` kertoo, mitkä käännökset pitää tarkistaa.
- Lisää tai korjaa käännös ja aja `node scripts/i18n-stamp.js` (uudet kohdat) tai `node scripts/i18n-stamp.js --restamp sv` / `--restamp en` (kun olet tarkistanut muuttuneet käännökset).
