# Mitä jää käteen

Ilmainen verkkosivu, jolla kuka tahansa näkee euroina vuodessa, mitä nykyinen laki ja kunkin puolueen malli tarkoittaisivat juuri hänelle.

- **Yksityinen.** Kaikki lasketaan selaimessasi. Mikään kirjoittamasi ei lähde laitteeltasi: ei palvelinta, ei analytiikkaa, ei evästeitä, ei kolmannen osapuolen skriptejä.
- **Avoin.** Koodi, laskusäännöt, puolueiden parametrit ja lähteet ovat kaikki tässä repossa.
- **Läpinäkyvä.** Jokainen euro tuloksessa johtaa sääntöön ja lähdesivuun.
- **Puolueeton.** Samat säännöt ja oletukset jokaiselle puolueelle. Epävarmat kohdat merkitään, niitä ei arvata.

Vertailuvuosi on 2027 (hallituksen vuoden 2027 talousarvio). Malli on staattinen: se ei arvioi käyttäytymis-, kasvu- tai työllisyysvaikutuksia.

## Rakenne

| Kansio | Sisältö |
| --- | --- |
| `site/` | Verkkosivu (HTML, CSS, JS) suomeksi, ruotsiksi (`site/sv/`) ja englanniksi (`site/en/`), ei ulkoisia riippuvuuksia |
| `engine/` | Laskentamoottori, ajetaan selaimessa |
| `plans/` | Puolueiden mallit, yksi tiedosto per puolue, jokaisella parametrilla lähde ja sivunumero |
| `data/` | Lähtötason parametrit: veroasteikot, kuntaverot, etuuksien määrät, kulutusoletukset |
| `sources/` | Tallennetut lähdeasiakirjat, URL ja hakupäivä |
| `tests/` | Testihenkilöt, joita verrataan Veron ja Kelan laskureihin |
| `docs/` | Määrittely ja menetelmäkuvaus |

## Ajaminen paikallisesti

Tarvitset Node.js:n (versio 22 tai uudempi). Riippuvuuksia ei ole.

```
npm start
```

Avaa sitten http://localhost:8080.

Ruotsin- ja englanninkielinen laskurisivu muodostetaan suomenkielisestä sivusta. Jos muutat tiedostoa `site/index.html` tai tekstejä kansiossa `site/js/i18n/`, aja:

```
node scripts/i18n-pages.js
```

Testit:

```
npm test
```

## Lisenssit

- Koodi: MIT, ks. [LICENSE](LICENSE)
- Data ja puolueiden mallit: CC BY 4.0, ks. [LICENSE-data](LICENSE-data)

## Virheet ja korjaukset

Löysitkö virheen? Avaa issue. Jokainen korjaus kirjataan julkiseen muutoslokiin.

Tekijä: Iisak Kähkönen. Ei puoluekytköstä, ei puoluerahoitusta.
