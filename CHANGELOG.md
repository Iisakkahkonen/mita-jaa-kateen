# Muutosloki

Jokainen muutos laskentasääntöihin ja puolueiden malleihin kirjataan tänne. Loki näytetään myös sivustolla.

## 2026-12-14

- Repo, lisenssit (MIT koodille, CC BY 4.0 datalle), tietosuojaseloste ja sivuston runko.
- Vertailuvuodeksi valittu 2027 (hallituksen vuoden 2027 talousarvio). Ks. [docs/spec.md](docs/spec.md), kohta Decisions.

## 2026-12-15

- Ansiotuloverotuksen laskenta vuoden 2027 säännöillä (Verohallinnon ennakonpidätyspäätös 2027, HE 174/2026). Testattu HE 174/2026:n veroastetaulukoita ja Veronmaksajien arvioita vastaan.
- Kulutusverot: arvonlisävero tuoteryhmittäin sekä polttoaineen ja oluen valmisteverojen muutokset. Kulutusoletukset Tilastokeskuksen kulutustutkimuksesta 2022 nykyhintoihin korotettuina.
- Puolueiden mallit: Keskusta, SDP, Vasemmistoliitto ja Vihreät (vaihtoehtobudjetit 2027). Aukot täydennetty puolueen vastalauseesta valtiovarainvaliokunnan mietintöön VaVM 28/2026 ja merkitty tulkituiksi.
- Tulossivu: tulos puolueittain, jaottelu luokittain, jokaisen toimen lähde ja laskenta sekä luettelo toimista, jotka eivät ole luvussa mukana.
- Menetelmä- ja muutoslokisivut.
- Kelan etuudet: yleistuki, yleinen asumistuki, opintoraha ja asumislisä sekä lapsilisä vuoden 2027 säännöillä. Testattu Kelan esimerkkejä ja tulorajoja vastaan.
- Puolueiden etuustoimet: indeksijäädytysten peruminen, asumistuen vuosien 2024–2025 leikkausten peruminen, suojaosat, lapsikorotukset, opiskelijoiden asumistuki ja opintorahan korotus. Aukot täydennetty vastalauseista talousarviomietintöön VaVM 39/2026.
- Jaettava tuloskuva (PNG), joka muodostetaan paikallisesti selaimessa ja sisältää vain puoluekohtaiset euromuutokset ilman syötettyjä tietoja.
- Käyttöliittymä- ja tarkistuskorjauksia: mobiilinavigaation rivittyminen, sulkemattomat `</header>`-tunnisteet menetelmä- ja muutoslokisivuilla, parametrien suomenkieliset otsikot (`lämmitysnormi` ja `ikärajat`) sekä lähdetiedostojen SHA-256-tarkistustestit.
- Perustoimeentulotuki lisätty vuoden 2027 laskentaan: perusosat Kelan 1.1.2027 euromääristä (mukaan lukien lasten ikäjaottelu 10–17 v. / alle 10 v.), kaikkien 292 Manner-Suomen kunnan vuoden 2027 asumismenojen rajat (VNA 765/2026), erillinen vesimaksu (enintään 30 €/hlö/kk), opiskelijan 850 €/kk opintolaina opintotukikuukausilta, käytettävissä oleva varallisuus ja Ahvenanmaan rajaus.
- Puolueiden toimeentulotukitoimet siirretty laskentaan Vasemmistoliitolta ja Vihreiltä: HE 116/2025 perusosien alentamisen peruminen, 150 €/kk ansiotulovähennyksen palauttaminen ja lapsilisän säätäminen etuoikeutetuksi tuloksi. Mukana myös yhteisvaikutus ensisijaisten etuuksien (yleistuki, asumistuki) kanssa.
- Liike Nyt lisätty viidenneksi oppositiopuolueeksi vuoden 2027 vaihtoehtobudjetin perusteella (työttömyysturvan 500 €/kk suojaosa laskennassa; yritysverot ja YEL-kevennys eriteltyinä).
- Kotitalousvähennys lisätty vuoden 2027 laskentaan (HE 113/2026: 40 % yritykseltä ostetusta työstä, omavastuu 150 €, enimmäismäärä 2 100 €, TVL 127 c §:n vähennysjärjestys). SDP:n (omavastuu 100 €, hoiva- ja hoitotyö 60 %) ja Vasemmistoliiton (korotuksen peruminen: 35 %, enimmäismäärä 1 600 €) toimet siirretty laskentaan.
- Sivuston viimeistely: oma SVG-ikoni (favicon), OpenGraph-kuvaukset ilman ulkoisia lähteitä, hakukelpoinen kotikuntavalitsin, tuloksen JSON-vienti testausta varten sekä parametritaulukoiden kahden desimaalin euromuotoilu (esim. `426,90`).
- Kaikkien puolueiden mallien ja laskentamoottorin tarkistus alkuperäislähteitä vasten: Vihreiden malliin lisätty puuttunut kotitalousvähennyksen noston peruminen (+77 milj. €, 35 % / enintään 1 600 €) sekä puuttuneet *ei mukana luvussa* -kohdat (terveyshaittojen verotus, vakuutuskuoret, listaamattomien osingot, metsävähennykset, lahjoitusvähennys, yrittäjävähennys, asiakasmaksut). SDP:n malliin täydennetty 6 kk työssäoloehto, arjen kipupisteet ja osasairauspäiväraha sekä täsmennetty Kela-korvausten sanamuotoa; korjattu HE 73/2023- ja HE 74/2023 -sivuviittaukset kaikissa puoluetiedostoissa.
- Ulkoasun, saavutettavuuden ja kielten uudistus (v2). Laskenta ei muuttunut: samat syötteet antavat kaikilla kielillä täsmälleen samat euromäärät.
  - Sivusto on nyt suomeksi, ruotsiksi ja englanniksi (`/sv/` ja `/en/`). Kieltä voi vaihtaa laskurissa niin, että syötetyt tiedot säilyvät. Kielivalintaa ei tallenneta mihinkään. Puolueiden toimien nimet, selitykset ja parametrien huomautukset on käännetty; lähteiden lainaukset näytetään aina alkuperäiskielellä. Jokainen käännös on sidottu suomenkieliseen tekstiin tarkistussummalla, ja testit vaativat käännöksen tarkistamista, jos suomenkielinen teksti muuttuu.
  - Kuntien ruotsinkieliset nimet Verohallinnon päätöksen ruotsinkielisestä versiosta (uusi lähde `vero-kunta-seurakunta-2027-sv`). Kotikunnan voi kirjoittaa suomeksi tai ruotsiksi kaikilla kielillä.
  - Saavutettavuus (WCAG 2.2 AA): ohituslinkki, näkyvä kohdistus, kenttien ohjeet ja virheet kytketty kenttiin, virheen kohdalle siirrytään, tulos ilmoitetaan ruudunlukijalle ja kohdistus siirtyy tulokseen, avattavien yksityiskohtien `aria-expanded`/`aria-controls`, taulukoiden otsikot, vähintään 44 pikselin painikkeet, liikkeen vähentämisen ja pakotettujen värien tuki sekä kontrastit, jotka testataan automaattisesti vaaleassa ja tummassa tilassa.
  - Uusi neutraali ulkoasu ilman puoluevärejä: musta ja harmaa paperinsävyllä, järjestelmäfontit, selkeämpi typografia ja mobiiliasettelu. Tulossivun alussa on yhteenvetotaulukko, josta pääsee kunkin puolueen erittelyyn.
  - Selkokielisemmät ohjetekstit ja virheilmoitukset. Jaettava kuva muodostetaan valitulla kielellä.
- Etuuksien kelpoisuussäännöt tarkistettu voimassa olevista laeista (Finlex, ajantasainen lainsäädäntö) ja korjattu laskentaan. Aiemmin laskuri saattoi antaa opiskelijalle yleistukea kesältä ja yleistä asumistukea opiskelukuukausilta.
  - Opiskelu kysytään nyt yhdellä valinnalla: en opiskele, koko vuoden, keväällä (sitten valmistun tai lopetan) tai aloitan syksyllä. Lisäksi kysytään käytettävissä olevat opintotukikuukaudet. Muut kysymykset näytetään vain, kun ne vaikuttavat tulokseen.
  - Päätoiminen korkeakouluopiskelija ei saa yleistukea opintojen aikana eikä lukukausien välisenä kesänä, kun opinnot jatkuvat (työttömyysturvalaki 2 luku 10 §, uusi lähde `finlex-tyottomyysturvalaki-1290-2002`).
  - Asumislisään oikeutettu opiskelija ei saa yleistä asumistukea, ei myöskään tällaisena kesänä; kun tukikuukaudet loppuvat tai opinnot päättyvät, lasketaan yleinen asumistuki (laki yleisestä asumistuesta 8 §, `finlex-asumistukilaki-938-2014`).
  - Yleistuen 7 päivän omavastuuaika ja ilman ammatillista tai korkeakoulututkintoa 21 viikon odotusaika, kun työttömyys alkaa vuoden aikana; vanhempien luona asuvan 35 %:n tuki ja sen tuloraja; alle puolen päivärahan kuukausierää ei makseta (yleistukilaki 48/2026, 12, 14, 18 ja 24 §, `finlex-yleistukilaki-48-2026`).
  - Uusi asumismuoto *vanhempieni luona*: opintoraha 43,15 € (alle 20 v.) tai 90,85–204,42 € kuukaudessa vanhempien tulojen mukaan (opintotukilaki 11 §, `finlex-opintotukilaki-65-1994`), ei asumislisää eikä yleistä asumistukea, toimeentulotuessa vanhempien luona asuvan perusosa.
- Perustoimeentulotuki lasketaan nyt kuukausi kerrallaan, kuten Kela sen myöntää (`kela-toimeentulotuki-tulot-ja-varat`), eikä vuoden keskiarvona. Tulot kohdistetaan niille kuukausille, joilta ne maksetaan. Näin tuki näkyy kuukausilta, joina tulot jäävät alle menojen, esimerkiksi keväällä valmistuneen kesällä tai opiskelijan lukukausien välisenä kesänä. Opiskelijan kesän toimeentulotuen edellytykset ja perusosan mahdollinen alentaminen kerrotaan tuloksessa (uusi lähde `kela-toimeentulotuki-voitko-saada`). Lomakkeeseen ei tullut uusia kysymyksiä.
