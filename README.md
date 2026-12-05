<div align="center">

<img src="build/icon.png" width="120" alt="Fazant Champions logo">

# Fazant Champions

**Je eigen runes, builds en summoner spells voor League of Legends: automatisch klaar in champ select, met een slimme overlay in de game.**

[![Download](https://img.shields.io/badge/Download-Windows%20installer-c8aa6e?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/juppejong/fazant-companion/releases/latest)

![Versie](https://img.shields.io/badge/versie-1.2.0-0ac8b9?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Windows-0f1d38?style=flat-square&logo=windows)
![Electron](https://img.shields.io/badge/gebouwd%20met-Electron-0f1d38?style=flat-square&logo=electron)
![Taal](https://img.shields.io/badge/taal-Nederlands-c8aa6e?style=flat-square)

</div>

---

## ✨ Wat doet het?

Je maakt in Fazant Champions **presets**: runes, een item set en summoner spells voor een champion, eventueel per rol of tegen een specifieke tegenstander. Zodra je in champ select je champion kiest, zet de app alles voor je klaar in de League-client. In de game houdt een kleine overlay bij wat je moet kopen en wanneer. Na de game krijg je een rapport met wat goed ging en wat beter kan.

<div align="center">
<img src="docs/screenshots/runes.png" width="850" alt="Preset bewerken met uitleg bij een rune">
<br><sub>Presets bewerken. Ga met je muis over een rune voor uitleg.</sub>
</div>

---

## 🎯 Functies

### In champ select
- ⚡ **Automatisch toepassen**: runes, item set en summoner spells staan direct goed als je je champion kiest
- 🤖 **Slimme keuze**: de app kiest de beste preset op basis van je champion, je rol en je lane-tegenstander
- ✋ **Of kies zelf**: wissel met één klik naar een andere preset in de balk bovenaan
- 🛟 **Reserve**: geen preset? Dan gebruikt de app de aanbevolen runes van Riot
- ✅ **Match automatisch accepteren** (aan of uit te zetten)

### Presets maken
- 🧩 Per champion, per rol en per matchup (bijvoorbeeld *Miss Fortune tegen Jinx*)
- 🔗 **Matchup-presets volgen een basis**: pas je de basis aan, dan veranderen alle matchups mee
- 📝 **Notities per matchup** die in champ select en in de overlay verschijnen
- 🎓 **Skills & combo's**: je skill-volgorde en combo's per champion
- 📦 67 **standaardpresets** om mee te beginnen, plus import en export om presets te delen

### Uitleg bij items en runes
- 🔍 **Ga met je muis over een item of rune** voor de prijs, de stats (in het Nederlands), passives en onderdelen
- 🗂️ **Items op categorie**: Mana, Health, Kracht (AD), AP, Burst, Aanvalssnelheid, Crit, Ability haste, Armor, Magic resist, Levensroof en Snelheid
- 🚫 **Items met een active verbergen**: standaard aan, zodat je nooit per ongeluk een item kiest dat je moet indrukken

<div align="center">
<img src="docs/screenshots/items.png" width="850" alt="Items kiezen op categorie met uitleg">
<br><sub>Mana + Kracht geeft precies de items die je zoekt, met uitleg erbij.</sub>
</div>

### In de game: de overlay
Een smalle balk boven in je scherm, die bijna niets van je beeld afdekt:
- 🛒 Je **volgende item** met de stats, een **goudbalk** en **hoe lang het nog duurt** voor je het kunt betalen
- 💰 **Melding om terug te gaan**: de balk gloeit goud op zodra je genoeg goud hebt voor je item of een flink onderdeel ervan
- ⚡ **Sterke momenten**: level 3, je ult op level 6, een voorsprong in level op je lane-tegenstander, of een kernitem dat klaar is

<div align="center">
<img src="docs/screenshots/overlay.png" width="820" alt="De overlay in de game">
</div>

| Sneltoets | Wat het doet |
|---|---|
| `Ctrl` + `Alt` + `O` of `Ctrl` + `Shift` + `F9` | Overlay aan of uit |
| `Ctrl` + `Alt` + `M` of `Ctrl` + `Shift` + `F10` | Overlay verplaatsen |

> De overlay werkt als League in **borderless** of **windowed** staat.

### 📺 Live scherm (voor je tweede scherm)
Open het met **📺 Live scherm** bovenaan. Het venster opent vanzelf op je tweede scherm en onthoudt waar je het neerzet.
- Tijdens de game: je K/D/A, CS per minuut en kill participation vergeleken met je gemiddelde op die champion, je lane tegenover je tegenstander, je volgende item, het scorebord met de itemwaarde per speler, een grafiek van het verloop, gebeurtenissen en timers voor draak en Baron
- Tussen games: je resultaat van vandaag, je winrate, je reeks en je laatste games

### Na de game: je rapport
- 📊 Uitslag, K/D/A, CS per minuut, **CS op 10 minuten** en wanneer je level 6 werd
- ⏱️ Wanneer **elk item uit je build** klaar was
- 💸 Wanneer je **goud liet liggen** (lang rondlopen met 1300+ goud)
- ☠️ Wanneer en door wie je **doodging**
- ✅ **Wat ging goed** en 🎯 **waar winst te halen valt**

<div align="center">
<img src="docs/screenshots/rapport.png" width="850" alt="Rapport na de game">
</div>

### Statistieken
- 🍩 **Overzicht** met je winrate, je vorm (laatste 20 games met champion-icoontjes), je top-champions en tegels met CS, schade, goud en kill participation, elk vergeleken tussen winst en verlies
- 📈 **Trends**: grafieken per game voor CS per minuut, KDA, schade, goud, vision en meer, plus je winrate per dag, per tijd van de dag en per hoeveelste game achter elkaar
- 🎮 **Games**: elke game als kaartje met je items, K/D/A en tegenstander
- Je winrate per champion, matchup, item, keystone en preset, met inzichten zoals je moeilijkste matchup. Zonder instellingen gebruikt de app de games uit je League-client. Met een (optionele) Riot API-sleutel haalt hij tot 100 games op.

---

## 📥 Installeren

1. Download **`Fazant-Champions-Setup-x.x.x.exe`** bij [Releases](https://github.com/juppejong/fazant-companion/releases/latest).
2. Start het bestand. Toont Windows *"Windows heeft uw pc beschermd"*? Klik dan op **Meer info → Toch uitvoeren**. De installer is niet digitaal ondertekend, daarom deze melding.
3. Open de League-client. Fazant Champions vindt hem vanzelf.

**Updaten:** sluit de app eerst af via het icoontje bij de klok (rechtsklik → *Afsluiten*) en installeer daarna de nieuwe versie. Je presets blijven bewaard.

---

## 🔒 Privacy en Riot-regels

- Alles blijft **op je eigen pc**. De app praat alleen met je eigen League-client en met de officiële Live Client Data van Riot tijdens de game.
- Een Riot API-sleutel is optioneel, staat alleen op je pc en gaat alleen naar Riot.
- De overlay gebruikt alleen informatie die je in de game zelf ook ziet: je goud, je items en de levels op het scorebord. Hij leest geen geheugen uit, speelt niet voor je en neemt geen beslissingen voor je.

---

## 🛠️ Zelf bouwen

Je hebt [Node.js](https://nodejs.org) nodig.

```bash
npm install        # benodigdheden installeren
npm start          # de app starten
npm run dist       # Windows-installer maken (in de map dist/)
```

<details>
<summary><b>Projectstructuur</b></summary>

| Bestand | Wat zit erin |
|---|---|
| `main.js` | Electron-hoofdproces: vensters, overlay, sneltoetsen, systeemvak, Data Dragon-cache |
| `renderer.js` | De hele interface: presets, champ select, overlay-logica, statistieken en rapport |
| `lcu.js` | Praat met de League-client (runes, item sets, spells) en met de Live Client Data API |
| `stats.js` | Games ophalen uit de client of via de Riot API |
| `overlay.html` / `overlay.js` | De balk in de game |
| `livescreen.html` / `livescreen.js` | Het live scherm voor je tweede scherm |
| `templates.js` | Startpakketten voor nieuwe champions |
| `assets/default-presets.json` | De standaardpresets |

</details>

---

<div align="center">
<sub>Gemaakt voor en door Fazanten 🐦</sub>
<br><br>
<sub><i>Fazant Champions isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.</i></sub>
</div>
