# an-calcs

Berakningsrepo for materialuppdelade ingenjorsfunktioner.

## Utvecklingsskill

[an-calcs-function](skills/an-calcs-function/SKILL.md) beskriver arbetsflödet
för nya och befintliga beräkningsfunktioner, från standard och indata till
panel, redovisning, riktade tester och leverans. Skillens referens och
UI-metadata följer med i samma mapp.

## Kontrakt

En berakningsfunktion i `an_calcs` ska vara oberoende av notebook- och
presentationskod. Grundkontraktet ar:

```python
details = funktion(px)
```

- `px` ar funktionens indata i dokumenterad ordning.
- returvardet ar en standardiserad `details`-dictionary.
- `details` ska kunna lasas av `an_print.CalcBlock`.

`details` innehaller normalt sektionerna:

- `metodbeskrivning`
- `indata`
- `delresultat`
- `slutresultat`
- `ekvationer`

Sektionerna `indata`, `delresultat` och `slutresultat` innehaller `items` med
poster enligt:

```python
{
    "namn": "...",
    "latex": "...",
    "value": ...,
    "unit": "...",
    "etikett": "...",
}
```

## Panel-schema

En berakningsfunktion kan dessutom ha ett frivilligt `panel_schema`-attribut.
Detta ar inte krav for att funktionen ska vara giltig, men gor funktionen
kompatibel med `an_print.Panel`.

`panel_schema` ska vara ren Python-data och far inte importera `ipywidgets`
eller annan UI-kod.

Minsta struktur:

```python
funktion.panel_schema = {
    "title": "Visningsnamn",
    "px": ["a", "b", "lasttyp"],
    "fields": [
        {"name": "a", "type": "float", "label": "A", "unit": "m", "default": 1.0},
        {"name": "b", "type": "float", "label": "B", "unit": "m", "default": 2.0},
        {
            "name": "lasttyp",
            "type": "choice",
            "label": "Lasttyp",
            "default": "PS",
            "options": [
                {"label": "Punktlast", "value": "PS"},
                {"label": "Linjelast", "value": "VS"},
            ],
        },
    ],
}
```

Stodda falttyper ar:

- `float`
- `int`
- `text`
- `bool`
- `choice`
- `table`

For `table` kan en tabell bygga flera parallella listor till `px`, till exempel
`dz_lista`, `Ek_lista` och `gamma_m_lista`.

Panelerna använder en gemensam formgivning i `an-print`, med etiketter över
fälten och kolumner som anpassas till notebookens bredd. Bäddmodul grupperar
last, grundmått och jordlager. Tvärkraft dymlingsförband har avsnitt för
förband, anslutna delar, förbindare, placering och kompletterande värden;
Del 1 och Del 2 visas sida vid sida när utrymmet räcker.

**Beräkningsfall** och **Redovisning** öppnas via respektive rubrik. Där finns
de tidigare funktionerna för att spara fall och välja metodbeskrivning,
indata, delresultat, ekvationer och slutresultat. Befintliga `Panel(...)`-anrop
och sparade fall fungerar med den nya formen. Uppdatera både `an-calcs` och
`an-print` och starta om notebookens kernel för att använda den.

Grupperingen beskrivs med frivilliga `sections` i schemat: `title`, `fields`,
`columns` (1–3), `collapsible`, `collapsed` och eventuella underavsnitt i
`sections`. Ett fält kan ange `span` och en kortare `display_label`. Detta är
presentationsmetadata; `px` styr fortfarande ordningen för beräkningsindata.

For funktioner med flera befintliga `px`-format kan `panel_schema["px"]`
beskriva ett separat panelvanligt superset-format, sa lange funktionen sjalv
kan tolka detta format och fortfarande returnerar `details` enligt
grundkontraktet.

Foreslagen projektstruktur:

- `src/an_calcs/tra` for tra
- `src/an_calcs/stal` for stal
- `src/an_calcs/betong` for betong
- `src/an_calcs/geo` for geoteknik
- `src/an_calcs/common` for gemensamma hjalpmoduler
- `tests/` for tester
- `notebooks/` for exempel och utvecklingsnotebooks
- `docs/` for dokumentation

## Upplagstryck i trä

```python
from an_calcs.tra import upplagstryck_tra
from an_print import Panel

panel = Panel(upplagstryck_tra)
panel
```

Välj mittupplag eller ändupplag under **Indata**. Avståndet till ändträkanten
visas vid ändupplag. För `l_1` kan du ange ett mått i mm eller skriva `lang`
om längden är tillräcklig för fullt tillägg och minst `2h`. Lämna kontaktkraften
`F_c_90_Ed` tom för att bara beräkna bärförmågan `F_c_90_Rd`. Under
**Beräkningsinställningar** väljer du upplagsfall och kan aktivera EKS-valet
som låser `k_mod` och `gamma_M` till 1.

Måttskissen följer indata och visar fysisk upplagsyta, tillägg till effektiv
upplagslängd och kontaktkraften. Under **Beräkningsinställningar** visar en
separat skiss det valda upplagsfallet. Skisserna använder samma stöd för
dynamiska figurer i `an-print` som Betongtvärsnitt.

## Pålfundament: projektering i 3D

Installera `an-calcs[notebook]`. Kör i Jupyter med WebGL 2:

```python
from an_calcs.notebook import Palfundament

fund = Palfundament(titel="PF01", cc=1500, alpha_target=58)
fund
```

Förvalet är två vertikala pålar i x-led med lika reaktioner per lastfall.
Ange ULS och SLS **per påle** i kN, mått i mm utom pållängden i meter.
För en centrerad pelare eller vägg med jämnt tryck placeras övre noder i
respektive halvas tyngdpunkt: x = ±bₓ/4, y = 0, djup t/2. En vägg löper
i y-led över hela fundamentbredden. I Plan visas båda delytorna.

Fackverkshöjden före avrundning är `(cc/2 - b_x/4) * tan(alpha_target)`
(vinkel i grader). Fundamenthöjden inkluderar t/2 och avståndet från
underkant till dragbandets tyngdpunkt. Höjden avrundas uppåt (förval
50 mm, 0 stänger av avrundning). Felslagning `delta` är en symmetrisk
förskjutning utåt per påle efter höjdvalet. Faktisk vinkel och krafter
räknas om med slutlig geometri. Pålpositioner anges från fundamentcentrum.
Välj **Felslagning**: Ingen, Symmetrisk (standard) eller Individuell.
I individuellt läge kan du dra en påle i **Plan** eller ange signerade mått:
`fund.uppdatera(felslagning="individuell", dx_1=-40, dy_1=30, tolerans=100)`.
Δr är avståndet till projekterat centrum. Toleransen är en egen radie i mm,
inte ett normkrav. Noll stänger av cirkeln. **Nollställ felslagning** tar
bort alla förskjutningar.

Armeringen ligger kvar i projekterat läge oavsett felslagning. Vid fyra pålar
används teoretiskt pålavstånd `s_p = cc` mellan armeringsremsorna även för
täckskikt, fritt avstånd och böjsnittets bredd. Dragbanden i fackverket följer pålnoderna.
Överföringen mellan dessa och armeringsremsorna verifieras inte. Vid två
pålar eller fyrpålsvägg med individuell felslagning behålls vertikal jämvikt och den horisontella
komponenten projiceras på bandet. Om tvärkraft återstår visas endast
jämförelsevärden och inga armeringsförslag. För fyrpålsfundament med pelare
löses de två bandkrafterna gemensamt per pålnod, även vid sneda band.

Snittvyerna är ortogonala projektioner. Armeringsböjar visas schematiskt.
Dra med nedtryckt mushjul för att panorera, rulla för att zooma.
**Mät** (linjalen) mäter mellan två klick i mm. I plan och snitt visas
projektionen i vyns plan, i 3D det rumsliga avståndet. **Snäpp** söker
även innanför betongen, t.ex. noder, kanter och raka stångaxlar.
När **Nodzoner** eller **Projicerad yta** visas kan du snäppa till
hörn, kanter och centrum. Välj **Area** och peka på en yta för geometrisk
area i mm², oberoende av vy. Detta ändrar inte verksam tryckarea.
Tab och Skift+Tab växlar träff när pekaren ligger kvar. Esc rensar,
ytterligare Esc avslutar. Mått är tillfälliga och sparas inte i projektet.
Växla mellan ortogonal projektion och perspektiv i 3D. Plan och snitt
är alltid ortogonala. Fackverket blir slankare vid inzoomning i 3D och plan.
Snitten använder alltid den tunna stilen. När **Nodzoner** visas begränsas
nodsymbolens diameter i snitt och närbild till 30 % av zonhöjden t eller u.
Detta påverkar inte nodlägen, armeringsmått eller beräkningar.
Menyn vid **Mått** styr fundament, pålavstånd,
påltvärsnitt, överbyggnad och måttkedjan för N1 och N2 i plan.
Webbläsaren minns valen under **Visa** och **Mått**, opacitet, vy och
3D-projektion vid omstart på samma Jupyter-adress. Valen gäller alla
fundament och lagras inte i projektfilen. HTML-rapporter har separata visningsval.
**Krafter** visar brottlasterna (ULS): total pelar- eller vägglast,
reaktion per påle och stavkrafter. I plan betyder ⊗ nedåt och ⊙ uppåt.

Under **Laster** kan du välja olika pålreaktioner och låsa pelar- eller
vägglasten separat i ULS. Exempel för två pålar:

```python
fund.uppdatera(lika_laster="nej", R_Ed_1=950, R_Ed_2=850,
               R_SLS_1=590, R_SLS_2=630, N_Ed=1600)
```

Vid fyra pålar används även suffixen `_3` och `_4`. Auto (`None`) summerar
ULS-reaktionerna. Eget `N_Ed` styr det jämnt fördelade anliggningstrycket,
inte stavkrafterna. I SLS används bara pålreaktionerna. Fältet `N_SLS`
ignoreras i äldre projekt och notebook-anrop.
Differensen ΣR − N kan exempelvis bero på en anslutande platta. Denna
lastöverföring modelleras inte separat.

Diagonalens kraft bestäms ur lokal nodjämvikt vid respektive påle.
Största lokala ändbehovet styr varje dragband, separat i ULS och SLS.
Övre horisontella strävor antas ha samma kraftbelopp som motsvarande band.
Kontroller och beräkningar redovisar bara styrande fall per kontrolltyp och
riktning. Styrande diagonal väljs efter tryckspänning med vald areamodell.
Minsta vinkel mot dragband i hela modellen används för gemensam nodgräns.
Under **Stavkrafter** jämförs med en global minsta kvadratlösning där
övre nodreaktioner är fria i tre riktningar i stället för övre strävor.
Rang och residualnorm avser enbart detta system (båda delsystemen ihop för
fyrpålsvägg) och visas under **Beräkningar → Fackverkskrafter**. Lokala
maxvärden är inte en verifiering av global jämvikt eller lastvägen.

I **Beräkningar** visar avsnittens rubriker kontrollstatus och, där det är
relevant, högsta utnyttjande. Fäll ut ett avsnitt för ekvationer, insatta
värden, referenser och numeriska jämförelser. Fackverksgeometri, båda
nodkontrollerna och sprickbredd har egna principskisser (ej skalenliga).
Formlerna visas med MathML även i HTML-exporten. Värden avrundas bara för
visning. Under **Kontroller** öppnar ett klick motsvarande beräkningsrad.

**Vinklar:** θ₁₃ anger trycksträvans lutning mot horisontalplanet (N1–N3).
α₁₃₄ är vinkeln mellan trycksträvan och dragbandet (N1–N3–N4), med
vinkelspets i den mittersta noden N3. Vid N4 används θ₂₄ och α₂₄₃.
Vinklarna sammanfaller i detta symmetriska tvåpålsfall. Målvinkel och
rekommenderat intervall avser α. I `Palfundament_kontroll` är indata
fortfarande `theta` (θ) och `theta_min` (αₘᵢₙ, minsta vinkel mot dragband).

Under **Pålar** väljs kvadratisk betongpåle eller cirkulärt stålrör.
Exempel: `fund.uppdatera(paltyp="stal", profil="RR220", t_p=10, a_pl=300, t_pl=30)`.
För stål mäts kantmått från plattan och hela den kvadratiska plattan antas
fördela lasten. Rör, platta och infästning dimensioneras inte här.
`h_ing` (100 mm som förval) mäts till överkant påle eller platta.
Under **Fundament** anger `a_p` fritt avstånd från denna nivå till undersidan
av stående korgbygel eller, utan korg, nedersta bärlager. Förvalet är 0 mm.
Exempel: `fund.uppdatera(a_p=25)`. Nodhöjden `u` mäts fortfarande från påltoppen
eller tryckplåten.
Sidotäckskiktet jämförs separat med valt krav, inte ett normbestämt förval.

**Fundament → Undre nodhöjd** har Auto som förval för nya fundament (`u=None`).
Det antar en symmetrisk nodzon från ÖK påle eller tryckplåt med
`u = 2 · (y_s − h_ing)`. För två pålar och för fyra pålar med vägg är
`y_s` dragbandets tyngdpunkt från UK fundament. För fyra pålar med pelare
används den gemensamma fackverksnoden: medelvärdet av stålnivåerna i X och Y
eller en manuellt låst `y_s`. Ett tal låser nodhöjden i mm. Sparade mått och
Auto-val behålls. Äldre filer utan fältet `u` får det tidigare förvalet 80 mm.

**Sprickvidd (SLS)** samlar gränsen `w_max`, snittbredder och modellval.
Auto (`None`) ger `min(n*s, B)` för två pålar. För fyra pålar används
`min(n*s, B-cc, cc)` per X-band och motsvarande med L i stället för B
per Y-band (endast pelare). Egen bredd ska rymma stånggruppen, ligga
inom fundamentet och inte överlappa en parallell remsa. Den gäller även
vid armeringsförslag. Exempel: `fund.uppdatera(b_sprick_x=750, b_sprick_y=None)`.
Äldre projekt får Auto, `varaktighet="lang"`, `vidhaftning="god"` och
`sprickregel="EKS12"`. Alternativen är `"kort"`, `"slat"` respektive `"EC2"`
(endast k₃ i 7.11). **Spricktvärsnitt** visar remsor i plan och 3D samt
effektiv dragzon, neutralaxel och stålcentrum i snitt tvärs respektive band.

**Korgarmering** finns för två och fyra pålar, med pelare eller vägg.
Nya fall har stående C-byglar Ø12 med högst 300 mm c/c och ett par
liggande C-byglar vid halva höjden. Äldre projekt behåller sitt
tidigare bygelval. Stående korg och liggande sammanhållning väljs oberoende.

```python
fund.uppdatera(korg="ja", phi_k=12, s_k=300, sammanhallning="nej")
fund.uppdatera(korg="nej", sammanhallning="ja", phi_h=12, n_k=2)
```

Stående byglar går tvärs det understa bärlagret. Undersidan av det lagret
hamnar på `h_ing + a_p + phi_k` från UK med korg, annars `h_ing + a_p`. Stålnivåer och sprickkontroll följer
med, liksom automatisk nodnivå och höjd. Ett manuellt `y_s` ligger kvar.
Endast bärarmeringen räknas in i dragbandets area.

Varje nivå har två motstående liggande C-byglar. `n_k=2` ger fyra byglar
vid h/3 och 2h/3, `n_k=0` enbart stående. Placering, böjar och överlapp
är schematiska. Kontrollera montage, upplag och kollisioner separat.
**Bärarmering**, **Korg** och **Sammanhållning** styr bara visningen.
Välj `korg="nej", sammanhallning="nej"` för att stänga av båda.

Under **Grundgeometri** styrs **Auto** separat för längd, bredd och höjd.
Med en 270 mm påle och 250 mm kantmått blir bredden 770 mm. Avmarkera
Auto för B och ange 800 mm så blir kantmåtten 265 mm. I Python:
`fund.uppdatera(B=800)`, återställ med `fund.uppdatera(B=None)`.
Egna L och B ersätter motsvarande kantmått. Egen h ersätter målvinkel
och höjdavrundning. Teoretiska pållägen och överbyggnad är fortfarande centrerade.

**Föreslå antal järn** söker minsta antal per lager (2–100) för dragbandets
ULS och SLS, med vald diameter, c/c och lagerantal. Fritt avstånd och
**Täckskikt sidor** (TB) måste uppfyllas. Förslaget ändrar inget förrän
det tillämpas. Kontrollera nodtryck och övriga krav separat.

Projekterat c/c före felslagning jämförs med riktvärden, inte bindande krav.
En varning döljer inte modellen. Kontrollera alltid geotekniska förutsättningar.

- Betong: [Hercules 4/2026, 3.3, tabell 3](https://hercules.se/wp-content/uploads/2026/03/2174-2004-brochure-hercules-betongpalehandboken-webb.pdf#page=14).
  Ange `pallangd` och `verkningssatt` (spets, friktion eller kohesion).
  Faktorn hämtas ur tabellen. Modellen använder pålsidan `a_0` som referensmått.
- Stål: [Ruukki 3/2014, 4.2](https://s3-eu-west-1.amazonaws.com/hsd-sites/aikab/Tillhorandehandling_RUUKKI_stalrorspalar_-_Anvisningar_for_projektering_....pdf#page=21).
  Linjär interpolering på ytterdiameter inom respektive serie RR75–RR220
  och RD90–RD220. Inga extrapolerade värden.

Klicka på ett villkor i **Kontroller** för att öppna tillhörande rad i
**Beräkningar**. Även offline-exporten innehåller formler och insatta värden.

Valda lastfall och mått är exempel. Fliken Kontroller använder den lokala
kontrollen nedan (CCT och CCC), inte en fullständig dimensionering.
Med `an-print` installerat ger `fund.panel("P1")` en redigerbar kopia,
inte en dubbelriktad länk. Pålkraft och diagonal avser vald påle,
medan dragbandet dimensioneras för båda ändarna.

```python
fund.uppdatera(typ="vagg", b_x=300, lika_laster="ja", R_Ed=800, R_SLS=560, N_Ed=None)
fund.spara("PF01.json")
fund.exportera_html("PF01.html")  # fristående resultatvy, låsta indata
fund = Palfundament.oppna("PF01.json")
```

**Indata → Projektuppgifter** sparar projekt, projektnummer, fundamentbeteckning,
projektskede, beräkningsansvarig, revision, datum och separata kommentarer med fallet.
Välj **Programhandling**, **Systemhandling** eller **Bygghandling** för att
märka A3-bladet och varje A4-sida. **Ej angivet** (förval även för äldre fall)
utelämnar märkningen. I Python anges exempelvis `projektskede="Bygghandling"`
i projektuppgifterna eller som argument till `exportera_pdf`.
`kommentar_projektering` visas bara på A3 och `kommentar_berakning` bara i
beräkningsrapporten (högst 160 tecken vardera). Äldre `kommentar` fyller båda
fälten om de inte angetts separat. Tomt datum ger
exportdagen. En ny nyckel i samma projektfil ärver projektnamn, nummer och
beräkningsansvarig från det senast tillagda fallet.

**Exportera PDF** ger två separata underlag eller båda i samma fil.
Fliken **Beteckningar** visar en sökbar förteckning med aktuella värden och
enheter. Den kan inkluderas som bilaga i beräkningsunderlaget. PDF-exporten
körs i notebookens kernel med lokal Chrome, Edge eller Chromium
(`python -m playwright install chromium`). Inga externa resurser hämtas.

- **Projekteringsunderlag**: liggande A3 med måttsatt plan, snitt, 3D,
  material, teoretiska pålkoordinater, principiell armering, pållast i ULS och
  största beaktade radiella felslagning (inte tolerans). Mängder per fundament:
  bruttovolym betong (L × B × h) och uppskattad armeringsvikt (7 850 kg/m³)
  för bärjärn och valda byglar. Vikten följer modellens centrumlinjer inklusive
  bockar och ritade överlapp, utan tillägg för spill eller extra skarvar. Skriv ut i
  faktisk storlek. Skedesvalet ändrar inte innehållet eller detaljnivån.
- **Beräkningsunderlag**: stående A4 med länkad kontrollöversikt, modell,
  föreskrivna förskjutningar (med planfigur vid felslagning), laster, lokal nodjämvikt, nodkontroller,
  armering och sprickbredd. Översikten länkar till en kontroll av alla vinklar
  mellan trycksträvor och dragband mot intervallet 45–70° för aktuella pållägen.
  Vid avvikelse mellan summerade pålreaktioner och pelar- eller vägglast i ULS
  nämns möjlig last från anslutande bottenplatta under pålreaktionstabellen.
  Rang och residualnorm visas i GUI:t, inte i PDF-rapporten.

```python
fund.projektuppgifter = dict(projekt="Hus A", projektnr="26001", berakningsansvarig="AN", revision="A")
fund.exportera_pdf("PF01.pdf")
fund.exportera_pdf("PF01-A3.pdf", underlag="projektering")
fund.exportera_pdf("PF01-A4.pdf", underlag="berakning", nomenklatur=False)
```

**Spara projekt** i Jupyter sparar namngivna fall i en lokal JSON-fil
relativt kernelns arbetsmapp. Grundplan och Pålfundament kan använda samma
projektfil, även om filen skapades i en äldre version. Varje vy visar och
ändrar bara sina egna fall. Samma nyckel kan användas i båda vyerna.
**Öppna** väljer ett fall eller importerar
en portabel JSON-fil. **Exportera JSON** laddar ner enbart det aktuella fallet.
Använd **Kopiera projekt + key** för att återställa fallet i en ny kernel:

```python
fund = Palfundament(state_file="Hus A.json", key="PF01")
fund.spara()  # uppdatera enbart PF01
```

Beräkningen finns i `fund.details`, eller direkt via
`an_calcs.betong.palfundament.projektering.projektera_tvapal({})`.
Three.js 0.180.0 och Lucide 0.468.0 ingår lokalt i
`notebook/palfundament_assets/vendor.js`. Vid ombyggnad av `vendor-entry.js`
använd esbuild 0.25.12 med `--bundle --format=iife --global-name=PF --minify`
och behåll licenstexterna i början av filen.

### Fältpålefundament: endast ritningsunderlag

Välj **Grundgeometri → Fundamenttyp → Fältpålefundament**. Pålen är centrerad.
Totalhöjden `h` inkluderar bottenplattan `t_bot`. Inga laster, fackverk eller
dimensioneringskontroller beräknas. ÖK-armeringen föreskrivs efter separat
dimensionering i FEM-Design. PDF-export ger bara projekteringsunderlag i A3.

```python
fund = Palfundament(n_p=1, L=800, B=800, h=570, t_bot=200,
                    paltyp="stal", profil="RR170", a_pl=300,
                    phi_k=12, n_k_x=4, n_k_y=5, sammanhallning="nej",
                    phi_nat=10, s_nat=100, extra_ok="ja", phi_extra=10, s_extra=100)
fund.exportera_pdf("FP01.pdf")
```

Under **Korgarmering** styr `n_k_x` och `n_k_y` antalet stående C-byglar med
bottenstång i X respektive Y. Auto (`None`) följer max c/c `s_k` per riktning.
Manuellt antal (2–100) ersätter max c/c i den riktningen. X ligger underst.
`n_k` anger fortfarande antalet nivåer för liggande sammanhållning.
Under **Bottenplatta** anges basnät och eventuell centrerad förstärkning
(`extra_ok="nej"`, `"x"`, `"y"` eller `"ja"` för båda). Förstärkningen har samma
utbredning som basnätet men egen diameter och delning. I 3D och snitt tonas
bara basnätet ned. Förstärkningen visas i rött. Planen visar korgen utan nätet.
På A3-ritningen anges höjden i snitten och avsnitt 05 som totalhöjd inklusive
bottenplattan, utan delmått. Avsnitt 06 visar ingjutning och pålläge utan
att föreskriva pålprofil eller dimensioner på tryckplåten.
Avsnitt 08 hänvisar till bottenplattans
armeringsunderlag för diameter och delning för basnät och eventuell förstärkning.

### Fyrpålsfundament: geometri, krafter och lokala kontroller

Välj **Grundgeometri → Fundamenttyp → Fyrpålsfundament** eller kör:

```python
fund = Palfundament(n_p=4, cc=1500, alpha_target=58, s=60)
fund
```

**Vägg:** Välj **Pelare / vägg → Överbyggnad → Vägg** eller ange
`Palfundament(n_p=4, typ="vagg", b_x=300, s=60)`. Väggen är centrerad,
har tjocklek `b_x` och löper längs hela B i Y. Två plana fackverk i X
beräknas var för sig med reaktionerna för P1/P2 respektive P4/P3.
Anliggningen antas ta halva vägglasten per rad.
Övre noder ligger vid x = ±bₓ/4 i respektive pålrads plan vid symmetrisk
felslagning. I individuellt läge ligger övre noder kvar vid y = ±cc/2. Höjden beräknas som för två pålar. Armering anges per dragband.

Undre noder räknas som CCT med rektangulär projektion. För övre CCC-noder
antas en centrerad tryckremsa per rad med bredd `min(s_f, B − s_f)`,
där `s_f = cc + 2·delta` vid symmetrisk felslagning. Vid individuell
felslagning används `s_p` för de övre noderna. Bredden begränsas av kanten och av att remsorna
inte får överlappa. Detta är ett modellantagande. Lastöverföringen från
väggen till dessa remsor, böjning längs väggen och tvärarmering i Y måste
bedömas separat.

**Pelare:** Grundfallet har kvadratiskt pålmönster, centrerad rektangulär pelare
och lika reaktioner per påle. N1–N4 ligger i respektive fjärdedels centrum
på djupet t/2. N5–N8 ligger över pålarna på en antagen gemensam nivå
`y_s` från underkant. Felslagning `delta` är utåtförskjutning **per axel**.
Egna L, B och h kan anges oberoende av varandra.

Automatisk höjd utgår från minsta vinkeln mot de två dragbanden vid
varje påle före avrundning och felslagning. Vid N5 är det α₁₅₆ och α₁₅₈.
θ₁₅ mäts mot horisontalplanet. Fliken Vinklar visar alla åtta kombinationer.
Stavkrafter omfattar fyra diagonaler, fyra dragband och fyra övre
trycksträvor. I Python finns de i `fund.result["members"]`.

Utan angivet `y_s` används medelvärdet av stånggruppernas tyngdpunktsnivåer
i fackverket. Dragbanden har egna effektiva höjder i sprickkontrollen.
Välj undre grupp med `underst="x"` eller `"y"` och separata armeringsdata med
`lika="nej"`. Vid felslagning visas även teoretiska pållägen (X₀, Y₀).

**Kontroller** visar lokala tryckytor vid påle (CTT) och pelare (CCC),
dragbandsarmering, avstånd och sprickbredd i båda riktningarna. Under
**Beräkningar** visas modellantaganden och insatta värden. För diagonalens
nodarea väljer `nodarea="auto"` romb vid 45° i plan, annars rektangel.
Sexhörningen är hela den geometriska projektionen, endast för jämförelse.
Nodzonerna och projektionen kan visas i modellen. Minimiarmering, förankring
och strävor i fält ingår inte. Den fristående panelen gäller endast två pålar.

## Pålfundament: lokal kontroll

```python
from an_calcs.betong.palfundament import Palfundament_kontroll
from an_print import Panel

panel = Panel(Palfundament_kontroll, key="Pålrad 1")
```

De fem avsnitten under **Indata** kan fällas ihop var för sig utan att
kontrollerna stängs av. På breda skärmar visas upp till tre fält i bredd
intill principskisserna. Skisserna följer inmatningen men är inte skalenliga.
Den övre nodens skiss visas när du aktiverar kontrollen med kryssrutan.

Punktunderstrukna etiketter visar en kort förklaring vid hovring eller
tangentbordsfokus med uppdaterat `an-print`. Välj nodtyp och ange verkliga vinklar.
Nya fall visar endast **Slutresultat** som förval. Under **Redovisning**
kan du visa indata, delresultat, metod och ekvationer. Sparade fall behåller
tidigare visningsval. Med uppdaterat `an-print` visas varje kontroll på en
egen LaTeX-rad i notebooken. HTML-exporten behåller resultattabellen.
Varje tryckkontroll visar nodtypen inom parentes: vald nodtyp vid pålen
och CCC vid den övre noden.
Indata, delresultat och ekvationer har samma gruppordning: material,
fackverksgeometri, undre nod, eventuell övre nod, dragbandsarmering (ULS)
och sprickbredd (SLS). Grupperna visas med linjer och underrubriker.
Direktanrop med samma beräkningsgång (exempel, inte verifierad dimensionering):

```python
px = dict(
    betong="C40/50", stal="B500B", nodtyp="CCT",
    a_0=270, u=80, t=150, theta=56.31, theta_min=56.31,
    R_Ed=1200, C_Ed=1442.22,
    T_Ed=800, T_SLS=560, phi=20, n=8, lager=1, s=100,
    h=1000, w_max=0.2, bredd="auto",
)
details = Palfundament_kontroll(px)
```

Ange positiva kraftbelopp i kN, vinklar i grader, längder i mm, areor i mm²
och spänningar i MPa. Fullständigt listformat: `Palfundament_kontroll.panel_schema["px"]`.
Ingen global jämviktslösning ingår. Kontrollera att krafterna kommer från
samma lastfall per gränstillstånd och att dragbandets SLS-modell är motiverad.

- **Geometri:** Symmetriska nodzoner ger `a_c=t/2` och `a_t=u/2`.
  Fackverkshöjden mäts till dragbandets tyngdpunkt: `z=d-a_c`.
  Panelen antar 100 mm ingjutning och att första lagret ligger på påltoppen
  (`c=100`). Med `m` lika lager blir `d=h-c-(m*phi+(m-1)*s_v)/2`.
  Vid flera lager anges fritt vertikalt avstånd `s_v` (förval 25 mm).
  Kontrollera detta vid återläsning: panelen räknar om äldre fall med dessa mått.
  Direktanrop med explicita `d` och `c` utan `s_v` behåller äldre geometri.
  Utan övre kontroll är förvalet för `t` 150 mm.
- **Nodtryck:** SS-EN 1992-1-1:2005, 6.5.4.
  `theta` är diagonalens lutning. `theta_min` är minsta lokala vinkel mot
  dragband i CCT eller CTT. Endast nodgränsen för dessa två fall höjs 10 %
  vid minst 55°. Välj nodtyp och motivera effektiv rektangel i strävans plan.
  Diagonalen kontrolleras endast vid pålnoden med `A_2 = a_0 (a_0 sin θ + u cos θ)`,
  inte i fält. För övre CCC-nod ange `ovre=True`, `t`, `C_h`, `N_Ed`, `b_x` längs
  strävan och `b_y` tvärs strävan för pelare. För `typ="vagg"` ange väggtjocklek
  `b_x` och fundamentbredd `b_fund` i stället för separat `b_y`.
  Endast nodens två tryckytor kontrolleras: `A_0=b_x b_y` och `A_h=b_y t`.
  Äldre fall läses med uppdaterat `an-print` som motsvarande rektangulär pelare
  med `b_y=b_eff` och `b_x=A_0/b_eff`. Kontrollera måtten vid omräkning.
- **Dragband:** 6.5.3 och 9.8.1. `n` är antal verksamma stångsnitt per
  likadant lager i vald riktning. `n_ULS` är antalet stänger som krävs för
  dragkraften i brottgränstillståndet. Förankring och detaljutformning verifieras separat.
  Panelen varnar vid för litet avstånd och visar kontrollerna i Delresultat.
  Fritt avstånd i sidled `s-phi` och mellan lager `s_v` jämförs med
  `max(phi, d_g + 5, 20)` i mm enligt 8.2(2) med rekommenderade koefficienter.
  Ange största ballaststorlek `d_g` under Beräkningsinställningar (förval 16 mm
  även för äldre fall). För ett lager kontrolleras bara avståndet i sidled.
- **Minimiarmering** i hela snittet verifieras separat. Kontrollen av
  stångdiameter för valt dragband finns kvar.
- **Sprickbredd endast för valt dragband:** 7.3.4. Sprucket böjsnitt med
  samma bredd i tryckzon, neutralaxelberäkning och effektiv dragzon.
  Förvalet är `n*s` per lager (modellantagande, inte en EC2-regel).
  Med `bredd="manuell"` styr `b_sprick` hela böjsnittet.
  Tidigare separat `b` används inte längre, vilket kan ändra resultaten.
  Kontrollera remsans utbredning i plan. Tyngdpunkten ligger på djup `d`,
  ingen krypreduktion ingår. `c` mäts till
  yttersta dragjärnets yta. Över gränsavståndet i (7.11) används (7.14).
  EC2:s rekommenderade värden och analytiska uttryck i tabell 3.1 används.
  `sprickregel="EKS12"` (förval) använder 7ϕ enligt EKS 12 avd. D 22 §
  endast i (7.11); `"EC2"` använder 3,4c. Kontrollera projektets nationella val.

## Pelarholk

`an_calcs.betong.Pelarholk` (alias `pelarholk`) löser kraftspelet för **släta
fogytor enligt EC2 10.9.6.3, figur 10.7b**. Funktionen beräknar sidokontakttryck
i igjutning och holkbetong med projektets triangulära kontakt-/spridningsmodell.
Vid **Fristående holk** beräknas erforderlig böjarmering i högra väggen från
`F1`. Tvärkrafterna `V_Ed_1=F1` (höger) och `V_Ed_2=F2` (vänster)
redovisas separat till `Tvärkraft()`. Vid plattansluten holk utgår
böjarmeringsberäkningen och endast `V_Ed_2` redovisas. Lastavståndet
`a_v_2=0.1*l+t_ig_b` hör till vänstra väggen och inkluderar separat
bottenigjutningstjocklek. Kraftreduktionen görs i `Tvärkraft()`.
Slutresultat visar maxtryck för igjutning och holkbetong, utan
utnyttjandegrader. Enskilda kontakttryck finns under delresultat.
Ekvationerna visas en storhet per rad, utan
enhetsomräkningsfaktorer. Insticksdjupet får en kompakt resultatkontroll;
vid `l < 1,2h` blir hjälptexten röd och endast kontrollen redovisas.

```python
from an_calcs.betong import Pelarholk
from an_print import Panel

panel = Panel(Pelarholk, key="Holk1")
panel
```

Panelen innehåller en måttskiss som uppdateras när geometrifälten ändras,
en principiell kontaktzonsfigur, en friläggning för högra holkväggens
böjarmering, en separat figur för vänstra väggens lastavstånd och EC2:s
originalfigur 10.7. Friläggningen och lastavståndsfiguren är samlade under
**Holkväggar – böjarmering och lastavstånd**. Friläggningen visas endast vid
fristående holk. Figurerna är kompakta och följer med paketet.
**Uppdaterat `an-print` med stöd för dynamiska figurer,
formaterade bildtexter, fältkontroller och ekvationsnoter behövs.**
Indata är öppet från början; referensfigurer och beräkningsinställningar kan
fällas ut. `D` är kontaktdjupet ut ur snittet och låses till 1000 mm för vägg.
`B=b2+h+b1`, `H` och anslutande plattas `t_p` används endast i skissen.
Skissen har samma skala i höjd och bredd, med schematiskt förstärkt igjutning.

Ren beräkning med mm, kN, kNm och dimensionerande sträckgräns i MPa:

```python
details = Pelarholk({
    "typ": "pelare", "fristaende": True,
    "M": 98.4, "Fv": 630, "Fh": 30,
    "h": 300, "l": 500, "D": 400, "t_ig": 20, "t_ig_b": 30,
    "b1": 300, "c_nom": 35, "phi": 16,
    "f_yd": 400, "mu": 0.2,
})
# F1=240, F2=90, F3=600 kN; V_Ed_1=240, V_Ed_2=90 kN; a_v_2=80 mm;
# Fs=506.329 kN; As_req=1265.823 mm².
```

För `typ="vagg"` anges laster i kN/m och kNm/m; armeringsarea redovisas i
mm²/m. Talvärden skalas inte när läget byts. Se
[modell, indata och avgränsningar](docs/pelarholk.md). Beräkningsfunktionen
är oberoende av panelen och kan redovisas direkt med `CalcBlock(details)`.

## Tvärkraft i betong

`an_calcs.betong.Tvärkraft` beräknar bärförmåga enligt **SS-EN 1992-1-1:2005,
6.2.2 och 6.2.3** för normalbetong med konstant tvärsnitt, utan förspänning eller
foderrör. ASCII-aliaset `tvarkraft` avser samma funktion.

Välj **enbart 6.2.2**, **enbart 6.2.3** eller **båda** (förval) i panelen.
Valet styr indata, validering, resultat och ekvationer. Längsarmeringen för
6.2.2 anges som **Area direkt**, **Antal och diameter** eller **cc och diameter**.
Det sista valet beräknar `n_l = floor(b_w / cc_l + 1)` (avrundning nedåt till
heltal) och därefter `A_sl = n_l * pi * phi_l**2 / 4`. Centrumavståndet anges
i mm. Antalet järn och arean redovisas som delresultat.

Panelens inmatningsfält och figurer samlas under **Indata**, som är utfällt
från början och kan fällas ihop via rubriken. Beräkningsinställningar och
Redovisning har egna rubriker och beräkningsknappen är alltid tillgänglig.
Panelen visar EC2:s statiska originalfigurer intill relevanta fält:
för 6.2.2 visas figur 6.3 vid längsarmeringen och figur 6.4 vid lastreduktion;
för 6.2.3 visas figur 6.5 vid tvärkraftsarmeringen och figur 6.6 vid antalet
verksamma byglar vid lastreduktion. När båda metoderna är valda visas båda
metodernas figurer. Figur 6.4 och 6.6 visas endast vid aktiverad lastreduktion.
Figurerna visas till vänster om inmatningen på bred skärm och ovanför på
smal skärm. Bilderna följer med
paketet och kräver varken PDF-filen eller nätåtkomst i notebooken.
Uppdatera även `an-print` för detta frivilliga figurstöd i `panel_schema`.

Knappen **<i>b</i><sub>w</sub>-1m strimla** låser `b_w` till **1 000 mm** och visar krafter och
bärförmågor i **kN/m**. Ange laster, betongarea och längsarmering för denna
meterstrimla. För tvärkraftsarmering anges `n_skar` som summan av verksamma skär
per bygelrad över strimlans bredd, `s` som radavstånd längs strimlan och `m_eff`
som antal verksamma rader i centrala 0,75 a_v. Talvärden för last och armering
behålls när läget ändras; den tidigare bredden återställs när knappen stängs av.
Indexet i kryssrutans etikett visas med HTML i en uppdaterad `an-print`;
äldre paneler använder notebookens matematikrendering.
I dictionaryformat aktiveras läget med `plattstrimla=True`, och `b_w` kan utelämnas.

```python
from an_calcs.betong import Tvärkraft
from an_print import Panel

panel = Panel(Tvärkraft, key="Balk1")
panel

# Kortformat för ren kapacitetsberäkning:
# [b_w, d, f_ck, A_sl, phi_w, n_skar, s, f_ywk]
details = Tvärkraft([300, 500, 30, 2000, 8, 2, 200, 500])

# Enbart 6.2.2, med A_sl beräknad från fyra Ø25:
details = Tvärkraft({
    "metod": "6.2.2", "b_w": 300, "d": 500, "f_ck": 30,
    "A_sl_inmatning": "jarn", "n_l": 4, "phi_l": 25,
})

# Längsarmering Ø16 cc200 i en meterstrimla ger n_l=6:
details = Tvärkraft({
    "metod": "6.2.2", "plattstrimla": True, "d": 200, "f_ck": 30,
    "A_sl_inmatning": "cc", "cc_l": 200, "phi_l": 16,
})

# Enbart 6.2.3 behöver ingen A_sl:
details = Tvärkraft({
    "metod": "6.2.3", "b_w": 300, "d": 500, "f_ck": 30,
    "phi_w": 8, "n_skar": 2, "s": 200, "f_ywk": 500,
    "cot_theta": 2.5,
})

# Namngivna indata med lastkontroll och reduktion nära upplag:
details = Tvärkraft({
    "metod": "bada",
    "b_w": 300, "d": 700, "f_ck": 30, "A_sl": 2000,
    "phi_w": 8, "n_skar": 2, "s": 200, "f_ywk": 500,
    "V_Ed": 1700, "reducera_tvarkraft": True, "a_v": 300,
    "m_eff": 1,  # faktiskt antal verksamma byglar i centrala 0,75 a_v
})
```

Mått anges i mm, areor i mm², hållfastheter i MPa och krafter i kN. Det sista
exemplet ger `beta=0.25` och `V_Ed_red=425` kN; detta betyder inte att bärförmågan
är tillräcklig. Reduktionsläget förutsätter att hela lasten är reducerbar enligt
figur 6.4/6.6, påförs på ovansidan och att längsarmeringen är fullt förankrad.
`d` återanvänds från tvärsnittet. `m_eff` anges i armeringsdelen och används för
(6.19); det beräknas inte genom avrundning av bygelavståndet.

Resultaten `V_Rd_c`, `V_Rd_s`, `V_Rd_max` och `V_Rd=min(V_Rd_s,V_Rd_max)`
redovisar ordinarie bärförmågor för valda metoder. Vid reduktion kontrolleras reducerad last mot
`V_Rd_c` respektive (6.19), medan oreducerad last kontrolleras separat mot (6.5)
respektive (6.9). Det största delutnyttjandet styr slutkontrollen för respektive
metod. Redovisningen visar lasterna mot respektive bärförmåga, utan omräknade
kapaciteter med suffixet `_last`. För `a_v > 2d` används ordinarie modell.
`eta_6_2_2` och `eta_6_2_3` redovisas i procent när lastkontroll är aktiverad.

Beräkningsinställningarna innehåller vald `cot_theta`, automatiskt/manuellt `z`
samt `gamma_c`, `gamma_s` och `alpha_cc`. Gränserna **1,0 ≤ cot(θ) ≤ 2,5** är
fasta. Högre cot(θ) ökar `V_Rd_s` och minskar `V_Rd_max`; `V_Rd_c` påverkas inte.
Ändpunkterna motsvarar 45° respektive 21,8° mot balkens längdaxel.
Hjälptexten under fältet kräver en uppdaterad `an-print` med stöd för `help`.
Förvalen är EC2:s rekommenderade värden för varaktig/tillfällig situation,
utan implicit val av svensk nationell bilaga. `N_Ed != 0` kräver `A_c` för 6.2.2
och manuellt `z` för 6.2.3; `sigma_cp >= 0.2 f_cd` avvisas när 6.2.2 ingår.
`n_skar=0` anger inga byglar.

När **6.2.2** ingår kan **Kontrollera minsta längsarmering enligt
9.2.1.1(1)** aktiveras. Valet är **avstängt från början**. I dictionaryformat
används `kontrollera_min_langsarmering=True`.
Den angivna eller beräknade `A_sl` jämförs med EC2:s rekommenderade minimivärde:

`A_s_min = max(0.26 * f_ctm / f_yk * b_t * d, 0.0013 * b_t * d)` enligt (9.1N).

- Längsarmeringens **`f_yk`** anges separat, med förval **500 MPa**.
- **`b_t_auto=True`** använder `b_t=b_w`. Avmarkera för att ange
  **`b_t_manuell`**, medelbredden av den dragna delen i mm. I automatiskt
  läge används även meterstrimlans låsta bredd på 1 000 mm.
- **`f_ctm_auto=True`** beräknar medeldraghållfastheten utan mellanavrundning
  från tabell 3.1: `0.30 * f_ck**(2/3)` till och med C50/60, därefter
  `2.12 * ln(1 + (f_ck + 8)/10)`, i MPa. Avmarkera för att i stället ange
  **`f_ctm_manuell`** i MPa.

Kontrollen har egen status och använder hela angivna/beräknade `A_sl`,
före begränsningen av `rho_l` i 6.2.2. Den ändrar inte tvärkraftsbärförmågan.
När den är avstängd ignoreras och döljs dess kompletterande indata; tidigare
värden behålls i panelen och sparade fall. Sprickarmering enligt 7.3.2,
fullständig böjkontroll och alternativet 1,2 gånger erforderlig armering
ingår inte i denna minimikontroll.

I beräkningsredovisningens **Indata** visas använt **`f_ctm` i MPa** en gång,
oavsett om värdet beräknas enligt tabell 3.1 eller anges manuellt.
Raderna för beräkningsbredd, längsarmeringens inmatningssätt, aktivering av
längsarmeringskontrollen samt val av `b_t` och `f_ctm` utelämnas där.
Vald beräkningsmetod, aktuella numeriska indata och På/Av för tvärkraftsreduktion
redovisas fortsatt. Inmatningspanelens val och sparade fall påverkas inte.

När **6.2.3** ingår kan kryssrutan **Kontrollera minimiarmering och
bygelavstånd (9.2.2)** aktiveras. Den är **avstängd från början**. I
dictionaryformat används `kontrollera_minimiarmering=True`.
Valet aktiverar följande separata kontroller enligt **balkreglerna i 9.2.2**,
med EC2:s rekommenderade värden:

- **(5), minimiarmering:** `rho_w = A_sw / (s * b_w * sin(alpha))` jämförs
  med `rho_w_min = 0.08 * sqrt(f_ck) / f_ywk`. Minsta armeringsmängd
  `(A_sw/s)_min` redovisas i mm²/m. Här används karakteristisk sträckgräns.
- **(6), avstånd i längdled:** angivet `s` jämförs med
  `s_l_max = 0.75 * d * (1 + cot(alpha))`.
- **(8), avstånd i tvärled:** `s_t` jämförs med
  `s_t_max = min(0.75 * d, 600)` mm. Ange största verkliga cc-avstånd mellan
  bygelben; det härleds inte från bredd eller antal skär. Utelämnat värde,
  `None` eller `0` ger **Ej kontrollerad**, inte ett godkänt resultat.

Dessa kontroller utförs när valet är aktiverat, även utan angiven last, och
har egna statusrader; de ändrar inte bärförmågan eller dess utnyttjandegrad.
Vid **enbart 6.2.2** redovisas ingen kontroll enligt 9.2.2.
När valet är avstängt döljs `s_t` och
detaljkontrollerna utelämnas ur beräkning, ekvationer och resultat. Tidigare
inmatat tväravstånd behålls i panelen och sparade fall.
Meterstrimleläget ändrar bara bredd och
kraftenheter: detaljkontrollerna avser fortfarande balkreglerna i 9.2.2.
Plattors särskilda detaljregler enligt 9.3.2 ingår inte. Övrig detaljutformning,
förankringsdimensionering och kontroll av längsarmeringens totala dragkraft
ingår inte.

Dictionaryformatet rekommenderas för metodval. `A_sl_inmatning="area"` är
förval; `"jarn"` använder angivet `n_l`, medan `"cc"` beräknar antalet från
`b_w` och `cc_l`. Båda använder `n_l * pi * phi_l**2 / 4`. I strimleläget
används den låsta bredden 1 000 mm även för antalsberäkningen. Inaktiva indata
ignoreras. Panelens fullformat har 36 värden i ordningen
`Tvärkraft.panel_schema["px"]`, med längsarmeringens sex nya fält efter
det tidigare 30-formatet. Äldre 24-, 26-, 27-, 28-, 29- och 30-värdeslistor
stöds med längsarmeringskontrollen avstängd. 30-formatets val för minsta
tvärkraftsarmering bevaras; äldre format utan detta val använder Av.
29-formatet har `s_t`, 28-formatet har `cc_l`, 27-formatet har `plattstrimla`,
och 24-formatets tidigare cot-gränser ignoreras.
Det fullständiga positionsformatet finns i funktionens docstring och
`Tvärkraft.panel_schema["px"]`.

## Formfaktorer för väggar

`an_calcs.common.formfaktorer_vaggar` beräknar utvändiga formfaktorer
**cₚₑ,₁₀ och cₚₑ,₁ för zon A–E** enligt avsnitt 1.9.1, figur 1.6 och
tabell 1.13 i bildunderlaget. Detta motsvarar SS-EN 1991-1-4, 7.2.2,
figur 7.5 och tabell 7.1 ([referenstext, s. 36–37](https://www.phd.eng.br/wp-content/uploads/2015/12/en.1991.1.4.2005.pdf#page=37)).

```python
from an_calcs.common import formfaktorer_vaggar
from an_print import Panel

panel = Panel(formfaktorer_vaggar, key="Hus1 – vind längs d")
panel
```

Panelen har exakt tre indata, samtliga i meter:

| Ordning | Mått | Betydelse |
| --- | --- | --- |
| 1 | d | Byggnadslängd i vindriktningen |
| 2 | b | Byggnadsbredd vinkelrätt mot vinden |
| 3 | h | Byggnadshöjd |

Direktanrop: `details = formfaktorer_vaggar([20, 10, 10])`.
Slutresultat innehåller exempelvis `c_pe_10_D` och `c_pe_1_D` för zon D.
Exemplet ger D: 0,7333 / 1,0 och E: −0,3667 / −0,3667.
Positivt värde betyder tryck och negativt värde sug.

Delresultat visar `h/d`, `e = min(b, 2h)`, aktiva zoner och zonlängder
på vardera sidoväggen. A–C räknas från lovartskanten; D är lovart och E lä.
Alla fem zoners tabellvärden visas. Zoner med noll längd märks
**utgår för vald geometri** och ska inte tillämpas på byggnaden.

För `h/d ≤ 0,25` används nedersta tabellraden. Mellan 0,25, 1 och 5
interpoleras linjärt. Funktionen avvisar `h/d > 5` eftersom det ligger
utanför den implementerade tabellen; ingen extrapolation görs.
Modellen gäller vertikala väggar på byggnader med rektangulär planform.
Den redovisar båda areafallen utan interpolation för belastad area och
utan reduktion för bristande korrelation. Vindtryck, invändigt tryck och
total vindkraft ingår inte.

Se även [exempelnotebooken](notebooks/Formfaktorer_vaggar.ipynb).

## Sättning

`sattning()` använder samma måttbeteckningar och panelgruppering som
`baddmodul()`: grundbredd bₓ, grundlängd bᵧ, jordlager uppifrån och ned
och **Beräkningsinställningar** för beräkningsskiktets tjocklek.

```python
from an_calcs.geo import sattning
from an_print import Panel

panel = Panel(sattning, key="Sula1")
panel

# Oförändrad ordning för direktanrop:
# [typ, t_skikt, dz_lista, Ek_lista, gamma_m_lista, F, bx, by]
details = sattning(["PS", 0.1, [1, 1], [10, 15], [1, 1], 500, 2, 3])
```

Lasten anges som resultantlast i kN för pelarsula och linjelast i kN/m för
väggsula. För väggsula visas bᵧ låst till 1 m; det tidigare redigerbara värdet
återställs vid byte tillbaka till pelarsula och följer med sparade fall.
Äldre direktanrop för VS med `by=None` fungerar fortfarande.

Beräkningsmetod, standardvärden och sättningsresultat är oförändrade.
Slutresultatet redovisas i mm med två decimaler. Ekvationerna visar vald
spridningsmodell och omvandlingarna MPa → kPa och m → mm.
De tekniska nycklarna `b1`/`b2` i `details` och panelstate behålls för
bakåtkompatibilitet; synliga beteckningar är `b_x`/`b_y`.

## Bäddmodul

`baddmodul()` beräknar grundstyvhet direkt från geometri och jordlager med
2:1-metoden. Modulerna är lastoberoende; någon last eller referenslast behövs
inte. Funktionen delar skiktindelning med `sattning()` men använder direkt
summan av delskiktens eftergivlighet, `C`.

```python
from an_calcs.geo import baddmodul
from an_print import Panel

panel = Panel(baddmodul, key="Hus1")
panel
```

Ange beräkningsmodell, bₓ, bᵧ och jordlager uppifrån och ned. Tabellen
innehåller tjocklek i m, karakteristisk E-modul i MPa och materialfaktor för
varje lager. `Ed = Ek / gamma_m`. **Beräkningsinställningar** innehåller
beräkningsskiktets tjocklek, förvalt 0,1 m.

Välj redovisningsform i panelen:

| Modell | Form | Slutresultat | Enhet |
| --- | --- | --- | --- |
| PS – pelarsula | `yta` | `k = 1 / (A C)` | kN/m^2/m |
| PS – pelarsula | `punkt` | `K_punkt = 1 / C = k A` | kN/m |
| VS – väggsula | `yta` | `k = 1 / (bx C)` | kN/m^2/m |
| VS – väggsula | `linje` | `K_linje = 1 / C = k bx` | kN/m/m |

För PS är `A = bx * by` och
`C = sum(dz_i / (Ed_i * (bx + z_i) * (by + z_i)))`.
För VS är `C = sum(dz_i / (Ed_i * (bx + z_i)))`.
Här anges Ed i kN/m², dz i m och z_i är delskiktets mittdjup under grundytan.
VS har spridning endast i x-led; bᵧ är alltid låst till 1 m. Vid byte tillbaka
till PS återställs det tidigare bᵧ-värdet, även efter sparande och omladdning.
Ett styvhetsval som inte gäller för den nya modellen återgår till ytstyvhet.

Slutresultatet är vald styvhet, i tiopotensform med två decimaler i mantissan.
Det numeriska värdet behåller full precision. Delresultaten visar area,
dimensionerande moduler, skiktantal och eftergivlighet per jordlager.
Alla fem redovisningsblock kan användas. Den lastfria beräkningen redovisar
ingen faktisk sättning eller spänningsökning.

Nytt direktanrop:

```python
# [namn, typ, form, bx, by, dz_lista, Ek_lista, gamma_m_lista, t_skikt]
details = baddmodul([
    "Hus1", "PS", "punkt", 3.8, 2.7,
    [0.8, 1.5], [45, 30], [1.3, 1.3], 0.1,
])
```

Det ger `K_punkt = 2.11 · 10^5 kN/m`. Byt `"punkt"` mot `"yta"` för
`k = 2.06 · 10^4 kN/m^2/m`. Utelämnas form helt (8 värden) används ytstyvhet.
`"linje"` tillåts bara för VS och `"punkt"` bara för PS.

**Bakåtkompatibilitet:** Det äldre formatet med numerisk last på tredje
plats stöds fortfarande, med samma indata, delresultat, ekvationer och
slutresultat som tidigare:

```python
# Äldre format: [namn, typ, F, bx, by, dz_lista, Ek_lista, gamma_m_lista, t_skikt]
details = baddmodul([
    "Hus1", "PS", 1163, 3.8, 2.7,
    [0.8, 1.5], [45, 30], [1.3, 1.3], 0.1,
])
# s = 5.50 mm och k = 2.06 · 10^4 kN/m^2/m
```

Äldre anrop använder fortsatt `sattning()` och positiv last i kN (PS) eller
kN/m (VS). Sparade panelfall behåller sina nycklar, grundmått, jordlager och
redovisningsinställningar. De öppnas i den nya lastfria panelen med ytstyvhet
som standard. Ett äldre sparat `F` bevaras vid omsparande men visas och används
inte av den nya panelen. Läsning ändrar inte state-filen.

Modellen förutsätter fast geometri och konstanta moduler per lager; den tar
inte hänsyn till konsolideringstid, krypning eller spänningsberoende styvhet.
Uppdatera både `an-calcs` och `an-print` och starta om notebookens kernel.
Panelen använder `options_if` för modellberoende redovisningsval och
`preserve_state_fields` för att behålla äldre lastvärden.

## Styvhetsgränser

`styvhetsgranser()` använder den lastoberoende 2:1-beräkningen i `baddmodul()`
för att ta fram undre och övre gräns för stödets vertikalstyvhet.

```python
from an_calcs.geo import styvhetsgranser
from an_print import Panel

panel = Panel(styvhetsgranser, key="Hus34")
panel
```

Ange minsta och största grundmått. Lika ändpunkter anger ett fast mått.
För kvadratisk grundyta följer bᵧ bₓ. Välj ett homogent lager med valfri
jordmäktighet eller ange flera fasta lager uppifrån och ned.

Välj **Redovisningsform** efter stödtyp. För punkt- och linjestyvhet styr
minsta grundmåtten den undre gränsen. För ytstyvhet styr största grundmåtten
den undre gränsen eftersom punkt- eller linjestyvheten fördelas över en
större yta. För ett homogent lager styr normalt största jordmäktigheten
den undre gränsen för samtliga redovisningsformer. Vid grov skiktindelning
för PS och H-GR prövas även möjliga extremvärden inom djupintervallet.

| Stödtyp | Slutresultat | Enhet |
| --- | --- | --- |
| Alla | Ytstyvhet `k_min`, `k_max` | kN/m²/m |
| PS – pelarsula | Punktstyvhet `K_min`, `K_max` | kN/m |
| VS – väggsula | Linjestyvhet `K_min`, `K_max` | kN/m/m |
| H-GR – gemensam hissgropsplatta | Punktstyvhet `K_min`, `K_max` och/eller omräknad linjestyvhet `K_linje_min`, `K_linje_max` | kN/m respektive kN/m/m |

För H-GR anges hela plattans kontaktyta. Vid linjestyvhet anges också
stödlinjernas sammanlagda längd. Omräkningen `K_linje = K / L_stod` avser
gemensam vertikal translation.
Panelen visar styvhetsgränserna direkt under beräkningsknappen. Styrande
jordmäktighet och eftergivlighet finns under **Redovisning → Delresultat**.

```python
# [namn, typ, bx_min, bx_max, kvadratisk, by_min, by_max, L_stod,
#  jordprofil, h_min, h_max, Ek, gamma_m, dz_lista, Ek_lista, gamma_m_lista, t_skikt, form]
details = styvhetsgranser([
    "Hus34", "PS", 0.8, 3.0, True, None, None, None,
    "homogen", 1.2, 1.2, 45, 1.3, None, None, None, 0.1, "punkt",
])
bounds = {post["namn"]: post["value"] for post in details["slutresultat"]["items"]}
# K_min ≈ 46 247 kN/m, K_max ≈ 363 536 kN/m
```

Mått anges i m och karakteristiska jordmoduler i MPa. För `"lager"` används
`dz_lista`, `Ek_lista` och `gamma_m_lista`. För `"homogen"` används `h_min`,
`h_max`, `Ek` och `gamma_m`. Fält som är inaktiva i valt läge kan anges som
`None`. För VS används en 1 m-remsa. Resultatvärdena behåller full precision.
För `form` kan `"yta"` väljas i alla modeller, `"punkt"` för PS,
`"linje"` för VS och `"punkt"`, `"linje"` eller `"punkt_linje"` för H-GR.
Utan `form` och i äldre sparade fall används punktstyvhet för PS,
linjestyvhet för VS och båda för H-GR.

## Interaktiv grundplan i JupyterLab

`Grundplan` visar en PDF eller bild med klickbara taggar för väggsulor och
pelarsulor. Varje tagg har egna indata och använder
`an_calcs.geo.allmanna_barighetsekvationen` i Python-kerneln.

**Importera/Uppdatera lasteffekt** läser stödens Brott-, Bruk- och EQU-laster
från JSON. Befintliga littera får uppdaterade laster och vägglängd; nya sulor
placeras med ett klick per stöd. Anpassa övriga indata före beräkning.
**Radera samtliga sulor** rensar sulorna i vyn efter bekräftelse.
En redigerbar tabell längst ned visar alla sulors indata och delar markering
med ritningen. Ändra en cell på en markerad rad för att ge alla markerade
sulor samma värde i kolumnen. Resultaten uppdateras automatiskt vid varje
ändring; eventuella fel visas per sula.
Se [importformat och arbetsgång](docs/grundplan.md#importera-lasteffekter).

Resultatpopupen delar upp vertikallasten i yttre last och fundamentets
egentyngd. Grundplan använder egentyngdsfaktor 1,2 i brott för jord och isolering.
Varje referensgrupp för vanliga väggsulor har en gemensam väggtjocklek Bₓ.

Installera från GitHub i samma Pythonmiljö som notebookens kernel.
Kör följande i terminalen, från mappen där din `.venv` finns:

```sh
source .venv/bin/activate
uv pip install --upgrade --refresh "an-calcs[notebook] @ git+https://github.com/Nordlofen/an-calcs.git"
```

Starta om notebookens kernel efter uppdatering. För lokal utveckling kan du
i stället köra `uv pip install -e ".[notebook]"` från repositoryts rot
med rätt virtuella miljö aktiverad.

```python
from an_calcs.notebook import Grundplan

plan = Grundplan()  # Välj PDF/bild och ange projektfil/key när du sparar.
plan
```

**Importera/Uppdatera ritning** ersätter PDF/bild även när sulor redan finns.
Indata, resultat och relativa placeringar behålls. Kalibrera mätverktyget på
nytt efter uppdatering; den nya ritningen sparas och följer med exporterna.

Sökvägen kan också anges direkt i notebookcellen.

```python
plan = Grundplan("grundplan.pdf", key="Hus A", titel="Grundläggning")
plan
```

Välj **+ Väggsula** eller **+ Pelarsula** och klicka på ritningen. Ange
littera och indata och tryck **Minimera**. Klicka på taggen för att ändra
värden. Sulan beräknas automatiskt vid placering och när indata ändras.
Indata är grupperade i utfällbara avsnitt. Dra dialogens rubrik för att
flytta den; dra i ritningen för att panorera och använd **Shift + scroll**
eller zoomknapparna för att förstora. Shift + scroll zoomar kring muspekaren.
Shift + vänsterdrag ritar en urvalsruta för flerredigering. Shift + drag
eller Shift + klick lägger till omarkerade etiketter och avmarkerar markerade.
Varje Grundplan använder en ritning i sin Jupytercell. Välj en ensidig PDF
eller en bild. Exporterna återger ritningen som är öppen i Grundplan.
Klicka på **Littera** eller **Status / U** i tabellen för att sortera.
Ett nytt klick vänder ordningen. Sulverktyget avslutas efter en placering.
Klicka på den valda sulknappen igen eller tryck Escape för att avbryta.

**Mät** kalibreras genom två klick på ett känt mått och inmatning av avståndet
i meter. Därefter visar två klick en längd med en decimal, även efter zoom
och panorering. Kalibreringen följer med när projektet sparas och exporteras
till HTML. HTML-vyn har också **Exportera PDF** för att ladda ned ritningen
med etiketterna från exporttillfället, utan Jupyter eller internet.

Indata innehåller **Laster – Brott**, **Laster – Bruk** och **Isolering**.
Moment anges direkt vid sulan; inget momentbidrag från horisontallast
gånger hävarm läggs till. Horisontallaster i brott påverkar fortfarande
jordens bärighet.

**L_stöd** är den ursprungliga lastgivande stödlängden och låses efter import.
**bᵧ** är sulans verkliga längd och följer initialt L_stöd. Aktivera
**Justerad längd** för att ändra bᵧ i popupen, tabellen eller flerredigeringen.
Välj **Startpunkt** eller **Slutpunkt** som ska flyttas när längden ändras.
Byte mellan start- och slutpunkt flyttar den befintliga justeringen direkt.
Avmarkering återställer både bᵧ och konturens utgångsläge. Även stöd kortare än en meter behåller
sin verkliga importerade längd; valet Minst 1 m finns inte längre.
Lastintensiteten härleds som `v_ny = v_ursprunglig × L_stöd / bᵧ` så att hela
reaktionen stannar på samma sula. Etiketten visar **Omräknad last** och både
aktuella och ursprungliga värden. bᵧ visas inte i etiketter eller grupperingar
för väggsulemodellen. EQU och glidning inkluderar fortfarande egentyngden i
indatan, utan ytterligare påslag. Se [lastkonventionen](docs/grundplan.md#lastkonvention-och-resultat).

Aktivera **Underliggande isolering** för att ange `f_d.brott` och `f_d.bruk`
i kPa samt separata långtidslaster. Isoleringens tryck beräknas som
`V / (bₓ,eff × bᵧ,eff)` för pelarsulor och
`V_total / (bₓ,eff × bᵧ,eff)` för väggsulor, för respektive
lastkombination. Resultatet visar
jordkontrollen och båda isoleringskontrollerna. Etiketten visar littera,
isoleringssymbol och **Med/utan isolering** på första raden. Andra raden
visar högsta utnyttjandegrad, bₓ och tjocklek t. Pelarsulor och
väggsulor med ändrat bᵧ visar även bᵧ, med varje mått separat betecknat.
Alla beräknade sulor utom **Endast H-stabilitet** visar även en tredje rad
med styrande kontroll, exempelvis **Styrande: Jord · brott**.
Kontrollen visas också i dialogen och hovringstexten. Utseendet följer med
i HTML- och PDF-exporten. Se lastantagandena i
[användningsbeskrivningen](docs/grundplan.md#isolering-under-sulan).

Etiketten visar också ifyllda yttre laster som inte är noll, grupperade i
**Brott** och **Bruk** (med isolering). Vertikallast betecknas **V**.
**Visa definitionsskiss** förklarar sulans lokala x/y-axlar och anpassas till
väggsula eller pelarsula. Resultatets **Effektiv area – planvy** visar
lastresultanten, momentens bidrag till excentriciteten och den effektiva
rektangeln. Med isolering kan du växla mellan brott och bruk. Skisserna
följer med HTML-exporten. Befintliga momenttecken och beräkningar bevaras.

**Glidningskontroll** aktiverar separata globala kontroller i X-led och Y-led.
Välj riktningarna och ange motsvarande horisontallast i EQU. Under **Glidning**
i varje sulas dialog väljer du motståndsriktning och anger vertikallast i EQU
(inklusive egentyngd), dimensionerande friktionskoefficient och, för väggsulor,
hela väggsulans längd. Isolerade sulor bidrar alltid med noll.

**Färggruppering** färgar etiketternas bakgrund efter tjocklek, bₓ, bᵧ eller
vertikallast i Brott/Bruk/EQU. **Isolering** skiljer med isolering (inget bidrag)
från utan isolering med inget glidbidrag, bidrag i X_g, Y_g eller båda riktningarna.
Grupperna följer valda bidragsriktningar under **Glidning**.
Mått grupperas per unikt värde och laster med
egna intervall, separat för pelarsulor (kN) och väggsulor (kN/m). Klicka på
en färgruta för att välja färg. **Visa legend** visar en flyttbar och skalbar
färglegend. Prick och kant behåller kontrollstatusen. Senaste inställningen
återkommer efter av/på och sparas med projektet, inklusive legendens läge
och storlek. Färger och legend följer med PDF- och HTML-exporten. Sulor med
Endast H-stabilitet ingår inte när t, bₓ eller bᵧ finns bland valda kategorier.

**Lägg till kommentarer** visar en flyttbar och skalbar sammanställning med
littera och kommentar för endast sulor med ifylld kommentar. Rutan uppdateras
automatiskt, sparas med projektet och följer med PDF och resultat-HTML.

**Endast H-stabilitet** under **Geometri** undantar en sula från jordens
bärighetskontroll och isoleringskontrollen och sätter den till **Utan isolering**.
Kategorin **Isolering** döljs. Sulan bidrar fortfarande i sina
valda glidningsriktningar. Valet kan även ändras för markerade rader i tabellen;
övriga indatavärden behålls när läget växlas.
Sulmått, Brukslast och jordprofil är tillgängliga för sättnings- och styvhetsberäkning även i detta läge.

Koordinatsymbolen kan dras och förstoras med hörnhandtaget. Dra resultatrutans
rubrik för att flytta den och dra dess hörnhandtag för att ändra storlek på
hela rutan inklusive texten. Rutan visar last, summerat motstånd, utnyttjandegrad
och antal bidragande sulor i vyn. Etiketterna visar respektive
bidrag i två kompakta kolumner. Inställningar, placeringar och storlekar sparas med
projektet och visas i PDF- och HTML-exporterna. Se
[glidningsmodell och lastantaganden](docs/grundplan.md#global-glidningskontroll).

Dra en etikett för att flytta den. **Kopiera sula** i indatadialogen tar med
alla indata till en ny sula som placeras med ett klick på ritningen. Kopian
får eget littera och kan ändras oberoende av originalet. Reglaget
**Etikettstorlek** justerar etiketternas grundstorlek. Etiketterna förstoras
och förminskas tillsammans med ritningen när du zoomar. Positioner och
grundstorlek sparas i projektet.

**Shift + vänsterdrag** eller **Shift + klick** väljer ett urval av etiketter.
Ett vanligt klick på en etikett öppnar alltid objektets redigering.
**Ändra markerade** öppnar gemensamma indata: välj endast de fält som ska
ersättas, exempelvis isolering, väggbredd eller pelarsulornas bₓ/bᵧ.
Övriga värden behålls per sula. **Tillämpa** räknar automatiskt om urvalet
och redovisar eventuella fel per sula. Lastfält kräver samma sultyp i urvalet.
Se [gemensam redigering](docs/grundplan.md#ändra-flera-sulor-samtidigt).

**Spara projekt** öppnar en ruta med obligatoriska fält för **Projekt**
och **Fall (key)**. Välj en befintlig sparfil/key eller ange en ny, exempelvis
`26017 - Norrbodahöjden`. Filändelsen `.json` läggs till om den saknas.
Relativa sökvägar avser kernelns arbetsmapp.
**Kopiera projekt + key** kopierar argumenten att klistra in i notebookcellen:

```python
plan = Grundplan(state_file="hus_a.grundplan_state.json", key="Hus A")
plan
```

Nästa körning läser automatiskt in projektet, även efter kernelomstart.
Ritningen ingår; originalfilen behöver inte finnas kvar. Spara före omstart:
ändringar sparas först när du trycker Spara. Från Python används `plan.spara()`
när en sparplats är vald. Filen visas i `plan.state_file`.

**Exportera JSON** laddar ned en portabel kopia. **Öppna projekt** läser en
sådan kopia, som därefter kan sparas under den aktuella nyckeln.
En sparad notebook ersätter inte projektfilen. Portabla kopior från Python:

```python
plan.spara("grundplan.json")
plan = Grundplan.oppna("grundplan.json")
plan
```

**Exportera PDF** laddar ned vyns ritningssida med fasta etiketter.
PDF-underlaget visas även i gränssnittet och resultat-HTML som SVG, med
vektorlinjer och textkonturer som förblir skarpa vid inzoomning. Sparade
placeringar och måttkalibrering bevaras när äldre projekt öppnas.
Etiketternas positioner, storlek och aktuella status följer med. PDF-originalets
sidformat och vektorinnehåll bevaras. Etiketter och widgetar använder interfacets
HTML/CSS och typsnitt, inklusive radbrytningar och skuggor, och exporteras som
vektorer med sökbar text. PDF-exporten använder Playwright och en lokal Chromium,
Chrome eller Edge. Om ingen webbläsare finns, kör `python -m playwright install chromium`
i notebookens Pythonmiljö efter installation av `an-calcs[notebook]`.
Exporten kan även göras från Python:

```python
plan.exportera_pdf("grundplan_med_etiketter.pdf")
```

**Exportera HTML** ger en fristående resultatvy med zoom, panorering och
klickbara etiketter. Indata och resultat visas i utfällbara avsnitt;
tabellen följer också med som en låst och sorterbar vy. Markera flera etiketter
med Shift + klick/drag för att framhäva deras tabellrader. Beräkningsvärdena
kan inte ändras. Den valda ritningssidan bäddas in, så filen
kan öppnas utan internet eller Jupyter:

```python
plan.exportera_html("grundplan_resultat.html")
```

Se [exempelnotebooken](notebooks/Sulgrundlaggning.ipynb) och
[användning, lastkonventioner och begränsningar](docs/grundplan.md).

Notebookvyn ligger separat i `an_calcs.notebook`. Tilläggsbiblioteken
importeras inte när vanliga beräkningsfunktioner används. Detta är
Jupyterversionen; export till en fristående beräkningsbar HTML-fil ingår
ännu inte.

## Betongtvärsnitt

`an_calcs.betong.betongtvarsnitt` analyserar pålar, balkar och plattremsor.
Under **Analysmodell** kan du välja stadium II för elastisk böjstyvhet med
tryckzon eller stadium III för momentkapacitet vid given normalkraft.
Panelen samlar huvudval och laster överst, med måttskiss och material intill
armeringen. Spänningsprofilen visas under inmatningen.
Balk har alltid bygel. Balk och plattremsa kan ha
flera lager i över- och underkant. Lagren placeras från täckskikt, stångdiameter
och fritt höjdavstånd. Stadium III visar balanskontrollen för dragarmeringen och
om lastmomentet ryms inom momentkapaciteten vid angiven normalkraft.

```python
from an_calcs.betong import betongtvarsnitt
from an_print import Panel

Panel(betongtvarsnitt, key="Snitt 1")
```

Se [modell, indata och exempel](docs/betongtvarsnitt.md).

## Böjstyvhet - Betongpålar

`an_calcs.betong.bojstyvhet_betongpalar` beräknar modifierad nominell böjstyvhet för en
kvadratisk betongpåle med fyra likadana huvudarmeringsjärn i hörnen.
Koefficienterna och summan av betongens och armeringens bidrag utgår från
avsnitt 5.6 i [underlaget, sida 11](https://kth.diva-portal.org/smash/get/diva2%3A1597682/FULLTEXT01.pdf).
Tryckzonen bestäms med modellen i det kompletterande bildunderlaget,
figur B7.14 (transformerat tröghetsmoment på sida B236). Betongens och
armeringens tröghetsmoment beräknas sedan separat kring den gemensamma
transformerade tyngdpunkten `x_tp`. `K_c` används som ytterligare reduktion.
`K_c` och `K_s` kan även ersättas var för sig med manuella värden.

Användning i notebook med Panel:

```python
from an_calcs.betong import bojstyvhet_betongpalar
from an_print import Panel

panel = Panel(bojstyvhet_betongpalar)
panel
```

Materialvärdena och det effektiva kryptalet anges direkt i Panel.
Startvärdena är ett beräkningsexempel och ska anpassas till aktuellt fall.
Antalet huvudarmeringsjärn är alltid fyra och behöver inte matas in.
I standardläget beräknas `K_c = k_1*k_2/(1+phi_eff)` och `K_s = 1`.
Markera **Ange Kc manuellt** eller **Ange Ks manuellt** i Panel för att visa
respektive värdefält. Ett manuellt värde ersätter faktorn direkt i `EI`.
Tillåtna värden är ändliga tal från noll och uppåt, utan övre gräns.
Avmarkera valet för att återgå till automatläget; ett dolt manuellt värde ignoreras.

| Ordning i `px` | Storhet | Enhet |
| --- | --- | --- |
| 1 | `b` – pålsida | mm |
| 2 | `c_nom` – täckskikt till bygelns utsida | mm |
| 3 | `phi_b` – bygeldiameter | mm |
| 4 | `phi_h` – huvudarmeringsdiameter | mm |
| 5 | `l_0` – knäckningslängd | m |
| 6 | `N_d` – dimensionerande normalkraft, positiv i tryck | kN |
| 7 | `f_ck` – karakteristisk cylindertryckhållfasthet | MPa |
| 8 | `f_cd` – dimensionerande betongtryckhållfasthet | MPa |
| 9 | `E_cd` – dimensionerande elasticitetsmodul för betong | MPa |
| 10 | `E_s` – elasticitetsmodul för armering | MPa |
| 11 | `phi_eff` – effektivt kryptal | – |
| 12 | `M` – böjande moment kring hela pålens geometriska mittaxel | kN·m |

`M` ska avse samma lastkombination som `N_d`. Positiva och negativa moment
ger samma styvhet för det symmetriska tvärsnittet; koordinaterna räknas från
mest tryckt kant. I Panel visas momentfältet intill normalkraften.
Äldre direkta anrop med elva värden behöver kompletteras med `M` sist i `px`.
Anrop med tolv värden fortsätter att använda automatläget. För manuella faktorer
läggs fyra värden till (Panel använder alltid detta utökade format):

| Ordning i `px` | Storhet | Typ |
| --- | --- | --- |
| 13 | `K_c_override` – aktivera manuellt Kc | `True`/`False` |
| 14 | `K_c_manuell` – manuell betongfaktor | tal ≥ 0 |
| 15 | `K_s_override` – aktivera manuellt Ks | `True`/`False` |
| 16 | `K_s_manuell` – manuell armeringsfaktor | tal ≥ 0 |

Direkt anrop och redovisning med CalcBlock:

```python
from an_calcs.betong import bojstyvhet_betongpalar
from an_print import CalcBlock

px = [300, 30, 8, 20, 3, 300, 30, 20, 30000, 200000, 2, 30]
details = bojstyvhet_betongpalar(px)
cb = CalcBlock(details)
cb.SR(visa=True, etikett=True)
```

Exempel på manuella faktorer:

```python
# Ersätt Kc med 0.25 och Ks med 0.75.
details = bojstyvhet_betongpalar(px + [True, 0.25, True, 0.75])
# Ersätt endast Ks; det inaktiva värdet för Kc ignoreras.
details = bojstyvhet_betongpalar(px + [False, None, True, 0.75])
```

Exemplet med automatiska faktorer ger `x = 184,300 mm`, `x_tp = 100,278 mm`, `EI_c = 66,615`,
`EI_s = 3242,440` och totalt `EI = 3309,056 kN·m²`.
Slutresultatet innehåller styvhetsbidragen och tryckzonens höjd `x` i mm.
På samma rad anges `reducerad (x < b)` eller `oreducerad (x = b)` i etiketten
efter `tryckzonens höjd`. Visa etiketter för SR för att se kommentaren.
Tryckzon, transformerade snittkonstanter, tröghetsmoment, enhetsomvandlingar, koefficienter och
använda ekvationer redovisas i samma `details`-struktur via Panel eller CalcBlock.
Aktiva manuella faktorer visas under Indata. Delresultat visar både grundmodellens
`K_c_auto`/`K_s_auto` och de använda `K_c`/`K_s`. Metodbeskrivningen och ekvationerna
anger om respektive faktor är automatisk eller manuellt vald.
Delresultat visar även `sigma_min_b` i MPa, märkt `sigma_min(x=b)`:
minsta kantspänning beräknad med hela tvärsnittets transformerade snittkonstanter
före eventuell reduktion av tryckzonen. Positivt värde betyder tryck och negativt
värde drag. Värdet sparas före iterationen även när slutligt `x` blir mindre än `b`.

Tryckzonsberäkningen använder linjärelastiska material, dragfri betong och
modulkvoten `alpha = E_s/E_cd`. Två järn finns i vardera armeringsraden.
Vid lösning av `x` behandlas järnen som koncentrerade areor, enligt bilden.
Armering inne i tryckzonen får faktorn `alpha-1` och armering utanför den får
faktorn `alpha`. Därmed hanteras även fall där båda raderna är tryckta eller dragna.
Momentet flyttas till `x_tp` och tryckzonens höjd bestäms genom bisektion:

```text
M_tp = abs(M)*10^6 + N_d*1000*(x_tp - b/2)
N_d*1000/A_II - M_tp/I_II*(x - x_tp) = 0
```

Det transformerade `I_II` används endast för tryckzonsberäkningen.
De slutliga tröghetsmomenten beräknas enligt:

```text
I_c = b*x^3/12 + b*x*(x/2 - x_tp)^2
I_s = 4*I_phi + (A_s/2)*((d' - x_tp)^2 + (d - x_tp)^2)
EI  = (K_c*E_cd*I_c + K_s*E_s*I_s)/10^9  [kN·m²]
```

Slutligt `I_c` beräknas utan armeringsavdrag och slutligt `I_s` inkluderar
järnens egna tröghetsmoment. Förskjutningen av beräkningsaxeln kan öka
armeringens bidrag; lägre betongbidrag innebär därför inte nödvändigtvis
lägre total styvhet. Automatiskt `K_c` använder effektivt kryptal som tidigare.
Manuellt `K_c` ersätter hela denna faktor, utan ytterligare krypreduktion eller
begränsning. Tryckzonslösningen påverkas varken av kryptalet eller K-faktorerna.
Detta är en modifierad modell,
inte den oförändrade nominella Eurokodmetoden.

`A_c`, armeringsinnehållet och slankheten baseras fortsatt på hela pålen.
Metoden kräver `A_s/A_c >= 0,002` även vid manuella faktorer.
`k_2` begränsas till högst `0,20` vid beräkning av grundmodellens `K_c_auto`.
Vid helt tryckt tvärsnitt används hela höjden `x=b` och `x_tp=b/2`.
Här betecknar `x` verksam betonghöjd, inte neutralaxelns läge utanför snittet.
`N_d = 0` tillåts: vid ren böjning löses tryckzonen utan division med normalkraft,
men automatiskt `K_c=0` ger endast armeringens slutliga styvhetsbidrag.
Ett manuellt `K_c` används även i detta fall.
Vid `N_d=M=0` används hela betonghöjden som beräkningskonvention.
Funktionen beräknar varken andra ordningens moment eller betongens sprickmoment.
Ogiltiga indata, överlappande järn och för lågt armeringsinnehåll ger `ValueError`,
som Panel visar vid beräkning.
