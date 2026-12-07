# Simulátor parkovacej garáže (Parkovací systém B)

Interaktívny prototyp k dokumentu **Detailný návrh riešenia (DNR) – Parkovací systém B**, verzia 1.1.
Predmet: softvérové inžinierstvo.

**Online:** https://karafnik.github.io/parking_simulator_inzinierstvo/

## Čo simulátor ukazuje

Jedna stránka bez servera a databázy. Beží celá v prehliadači.

- **Pôdorys garáže** s 24 miestami (4 s nabíjaním), stavom z rezervácií a senzorov a obsadenosťou s hranicou 80 %.
- **Zákazník:** vyhľadanie miesta (F.01), rezervácia (F.02), automatický výber (F.03), opakovaná rezervácia (F.04), dynamická cena (F.05), predplatné (F.06), upozornenia na voľné miesto (F.07), úhrada cez simulovanú platobnú bránu (F.13).
- **Správca:** zmena dostupnosti miest a vyhradenie pre skupiny VIP a zamestnanci (F.08).
- **Zariadenia:** kamera EČV a rampy (F.11), senzory obsadenosti (F.09), nabíjacie stanice (F.10), ukončenie rezervácie a presun na iné miesto (F.12).
- **Denník** prejazdov, platieb, notifikácií a zmien správcu.

Pravidlá a ilustračné hodnoty (2 €/h, prirážka ×1,5 od 80 %, vjazd 15 minút vopred, doplatok 4 € za začatú hodinu, nabíjanie 1 €/h) pochádzajú z kapitoly 6 dokumentu. Ceny predplatených balíkov a rozsah mesačného a ročného predplatného sú vymyslené.

## Štruktúra kódu

Kód je rozdelený rovnako ako aplikačný model v DNR (kapitola 8): **jeden súbor a jedna trieda na modul**.
Modul vlastní svoje dátové objekty a ostatným ponúka len svoje služby. Závislosti medzi modulmi
zodpovedajú tabuľke tokov údajov z DNR.

```
index.html                       HTML kostra stránky
css/style.css                    vzhľad
src/
  moduly/                        moduly z DNR kap. 8
    pouzivatelia-a-skupiny.js    Používatelia a skupiny
    parkovacie-miesta.js         Parkovacie miesta
    notifikacie.js               Notifikácie
    cenotvorba.js                Cenotvorba
    rezervacie.js                Rezervácie
    platby-a-predplatne.js       Platby a predplatné
    vjazd-a-vyjazd.js            Vjazd a výjazd
  jadro/                         spoločné služby (čas, denník, rada identifikátorov, pomocné funkcie)
  simulacia/
    simulacia.js                 zloženie modulov a posun času
    ukazkove-data.js             ukážkové dáta na začiatku simulácie
  ui/app.js                      používateľské rozhranie, volá služby modulov
test/test.js                     testy logiky
```

Každý modul má v hlavičke zapísané, ktoré dátové objekty vlastní, od ktorých modulov číta a komu poskytuje.
Metódy nesú čísla prípadov použitia (napr. `vytvorit` je UC2, `automatickyVybrat` je UC3).

```mermaid
flowchart LR
  P[Používatelia a skupiny] --> M[Parkovacie miesta]
  P --> N[Notifikácie]
  P --> PL[Platby a predplatné]
  M --> N
  M --> C[Cenotvorba]
  M --> R[Rezervácie]
  C --> R
  PL --> R
  R --> V[Vjazd a výjazd]
  R -.-> M
  R -.-> N
  C -.-> V
```

Plné čiary sú toky z tabuľky v DNR. Bodkované sú závislosti, ktoré kód potrebuje a v tabuľke tokov chýbajú:
Rezervácie → Parkovacie miesta (stav „rezervované“ sa počíta z rezervácií), Rezervácie → Notifikácie
(potvrdenie rezervácie, oznámenie o inom mieste) a Cenotvorba → Vjazd a výjazd (doplatok).

## Spustenie

Stránka používa ES moduly, preto sa po dvojkliku na `index.html` (adresa `file://`) nenačíta.
Beží na GitHub Pages (odkaz hore) alebo cez lokálny server:

```
python3 -m http.server 8080      # potom http://localhost:8080
node test/test.js                # testy logiky
```

## Obmedzenia

- Čas simulácie ide len dopredu, tlačidlo *Obnoviť simuláciu* vráti všetko na začiatok.
- Test súbehu beží v jednom vlákne, ukazuje kontrolu prekrytia rezervácií (N.05, I.01), nie skutočnú súbežnosť.
- Údaje sú ukážkové a po zavretí stránky sa neukladajú.
