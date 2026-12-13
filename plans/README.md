# Puolueiden mallit

Yksi tiedosto per malli, esim. `sdp-vaihtoehtobudjetti-2027.yaml`. Tiedosto listaa vain sen, mikä poikkeaa vertailutasosta (vuoden 2027 laki).

Jokaisella parametrilla on:

- arvo
- lähteen URL ja sivunumero
- lyhyt ote lähteen sanamuodosta
- luotettavuus: `exact` (tarkka), `interpreted` (tulkittu) tai `not_calculable` (ei laskettavissa)

Ensisijainen lähde on puolueen vaihtoehtobudjetti. Vaaliohjelma täydentää vain kohtia, joita budjetti ei kata, ja ne merkitään `interpreted`. Epämääräiset toimet (euromäärä ilman veroastetta tai kohdetta) listataan erikseen, niitä ei arvata. Yrityksiin kohdistuvat verot listataan erikseen, eivät henkilön tulokseen.

Tiedostomuoto vahvistetaan rakennusvaiheessa 5. Lisenssi CC BY 4.0, ks. [LICENSE-data](../LICENSE-data).
