# Tikkun Generator

**Live:** https://tikkun.kahal-masorti.org

A web tool for Ba'alei Kriyah and anyone who wants to practice Torah reading. Enter any Shabbat, weekday, or holiday and get a two-column practice sheet — vowelized text alongside the unpointed scroll text — plus a large-font Bima Tikkun for use at the reading desk.

## What you can do with it

- **Practice any reading** — select a parasha, holiday, or fast day from the dropdown, or type in a specific verse reference to jump straight there
- **Shabbat and weekday readings** — toggle between the full Shabbat kriyah and the Monday/Thursday reading for the same parasha
- **Step through the year** — the ‹ › arrows walk every reading in date order: Shabbat, the week's Monday/Thursday reading, Rosh Chodesh, holidays and fast days (Shacharit and Mincha)
- **Triennial or Full Kriyah** — switch between the CJLS triennial cycle and the full reading
- **Diaspora or Israel** — separate schedules where they differ
- **Print** — printer-friendly output, side-by-side, always correctly centered on the page
- **Either-Or practice mode** — hide one column and reveal it word by word for active practice
- **Trope colors** — color the vowelized text by trope. You decide which tropes belong together and which color each group gets (🎨 next to the toggle); the default follows the usual teaching groups — thirteen groups, one color each: Sof Pasuk, Etnachta, Zakef Katon (with Pashta), Zakef Gadol, Yetiv, Revi'i, Segol (with Zarka and Shalshelet), Tevir (with Darga), Azla-Geresh, Gershayim, Telisha Gedola, Telisha Ketana, and Pazer (with Karnei Para); the remaining servants take the color of the trope they lead into. Your colors are saved in your browser. Hover a word to see its trope's name. The scroll column always stays plain
- **Listen** — a ▶ Listen button on every aliyah plays Rabbi Jeremy Wieder's recording of it from [vayavinu.com](https://www.vayavinu.com/main-leining-page), in Ashkenazit or Sephardit pronunciation. Works for triennial, weekday and combined-week aliyot too: you get the recording that contains your verses, with a note when it covers more than your aliyah. If YouTube asks you to sign in inside the player, "Open on YouTube ↗" plays it on youtube.com instead
- **Your own reading** — "✏️ Custom" lets you type in your own title (e.g. "Shabbat Reading", "Bar Mitzvah") and your own aliyah division — added aliyot (hosafot) after Shvi'i included, for a minyan that divides the aliyot its own way, a Bar/Bat Mitzvah, or a class. It opens with the reading you're looking at already filled in, so moving one aliyah boundary is a single edit. The result works like any other reading: Tikkun Korim, Bima Tikkun, print, trope colors, Listen, and the 🔗 link shares it
- **A whole year for the Bima** — "📅 Full year" builds one printable Bima Tikkun for a whole Hebrew year: choose the year, Diaspora or Israel, Shabbat, weekday and holiday readings, and which holidays to include, then print it or save it as a PDF
- **Jump to any verse** — look up any Torah reference (e.g. Numbers 25:10) and go directly to the right parasha and aliyah
- **Fast day readings** — all five public fasts with their Shacharit and Mincha readings; the sections customarily repeated by the congregation are highlighted in blue, in both Tikkun Korim and the Bima Tikkun (on fast days only — Ki Tisa and Chol HaMoed read the same verses without it)
- **Holiday readings** — all major Yamim Tovim, Chol HaMoed, Chanukka, Purim, and Yom Kippur Mincha
- **Rosh Chodesh** — every Rosh Chodesh is a stop of its own (a two-day Rosh Chodesh is one stop); the reading is always Numbers 28:1–15

## Features

### Core
- Auto-generates on load and on every control change
- **Parasha selector** grouped by year and book, current week onward (~1.5 years of upcoming Shabbatot); holidays grouped per year alongside parshiot
- **Holiday readings** — all major Yamim Tovim, Chol HaMoed, Chanukka weekdays (correctly labeled "Day 1–8"), Purim, Rosh Chodesh, Yom Kippur Mincha; pre-baked, no extra API calls
- **Monday/Thursday weekday Torah reading** — a "Shabbat / Weekday" toggle shows the open parasha's weekday reading, fetched live from Hebcal on demand
- **‹ › arrows in true date order** — every Shabbat, holiday, fast day (Shacharit and Mincha as separate stops) and weekday reading. In a regular week Monday and Thursday are one stop, shown as "Mon 21 / Thu 24 Dec 2026"; if a holiday, fast or Rosh Chodesh takes one of the two days, that day shows its own reading and the other day is a stop of its own. Rosh Chodesh is one stop per month, two-day Rosh Chodesh included ("Rosh Chodesh Adar I · Sun 7 / Mon 8 Feb 2027"); a Rosh Chodesh day on Shabbat belongs to the Shabbat stop
- **All public fast days** — Tzom Gedaliah, Asara B'Tevet, Ta'anit Esther, Tzom Tammuz, and Tisha B'Av, each with its own correctly-sourced Mincha reading. All Mincha leyning comes directly from Hebcal's `/leyning` endpoint, not hardcoded
- **Congregation-repeat coloring on fast days** — in the Vayechal Moshe reading (Exodus 32:11–14 + 34:1–10, Shacharit and Mincha of every public fast, Tisha B'Av Mincha included), the three word spans the congregation says aloud first and the Ba'al Kriyah then repeats are shown in blue: Exodus 32:12 from "Shuv" (שׁוּב), 34:6 from "Adonai, Adonai" (ה׳ ה׳) through 34:7 "venakeh" (וְנַקֵּה), and 34:9 from "vesalachta" (וְסָלַחְתָּ). The color sits inline in the text flow (no extra line breaks), and a note at the top of each affected aliyah explains it. Blue appears only for that reading — never on Ki Tisa, Chol HaMoed, or any other book's chapter 32/34 — in Tikkun Korim, the Bima Tikkun, print, and a custom reading that divides the Vayechal passage differently
- **Rosh Chodesh** — one entry in the dropdown (the reading is always Numbers 28:1-15); choosing it opens the next Rosh Chodesh from today, and the arrows stop on every Rosh Chodesh with its date, name and Hebrew date(s)
- **Triennial / Full Kriyah** toggle (remembered across sessions); auto-switches to full reading for holidays
- **Regular Maftir override for Triennial mode** — toggleable, only shown when Triennial is active and no holiday is selected
- **Diaspora / Israel** toggle — separate parasha and holiday schedules for each
- Honors special maftirs: Arba Parashiot, Shabbat Rosh Chodesh, Shabbat Chanukka
- **Hebrew date in the meta line** for all readings — parashiot, holidays, and fast days all show their Hebrew date (e.g. `17 Tamuz 5786 · 2026-07-02`), sourced from Hebcal and stored at build time

### Text accuracy
- **Ketiv-Qere resolved correctly** — scroll column shows the ketiv; vowelized column shows the qere with a small ketiv annotation
- Manuscript-variant footnotes stripped entirely
- Maqaf-joined words rendered as a real space in the scroll column

### Reading & practice tools
- **Line-synced columns** — scroll and vowelized columns wrap at identical points; recomputed live on resize; print uses its own fixed-width computation so output is identical regardless of device
- **Justified block format** — every line stretches to fill the full column width; last line of each reading is unstretched
- **Open-parasha (פ) paragraph breaks** render as an actual line break; marker never stranded alone on its line
- **Closed-parasha (ס) gets a visual mid-line gap**, scaled to the glyph's rendered width; word-pulling from adjacent lines in most cases to avoid landing at a line edge
- **Bima Tikkun is fully justified** with the same petucha/setuma paragraph handling as Tikkun Korim
- **Chapter:verse indicator** — full `chapter:verse` at the start of every chapter, every 15th verse, and at any reading beginning mid-chapter; bare verse number elsewhere
- **Custom reading** — "✏️ Custom" (next to Verse and Full Year) opens a dialog: a free-text title (tap a chip below it to fill in Shabbat Reading, Weekday Reading, Bar Mitzvah, Bat Mitzvah or B'nei Mitzvah, then edit as you like) and one row per aliyah — which aliyah (Rishon … Shvi'i, then Hosafah 1 … 13 for added aliyot, and Maftir — up to 20 aliyot plus Maftir), the book, and the verses ("28:13-15", "28:13-29:2", "28:13"; "." works instead of ":" for phone keyboards). Prefilled with the reading on screen; reopening it while a custom reading is showing edits that one. Every range is checked against the Torah's verse counts before anything is fetched (no chapter 51 of Genesis, no Genesis 28:30, no range ending before it starts, no aliyah twice). The header shows the title and "Custom reading", the meta line the whole span ("Custom reading · Genesis 28:13-22"). Triennial/Full Kriyah and Diaspora/Israel don't apply and are greyed out; the dropdown, the ‹ › arrows, Shabbat/Weekday and verse lookup all leave the custom reading. Shared links carry it as `ct=<title>&cr=2_Genesis.28.13-28.15,3_Genesis.28.16-28.19,…`
- **Full-Year Tikkun (Bima)** — "📅 Full year" (next to Verse and Custom) opens a dialog: Hebrew year (only years fully inside the embedded data), Diaspora/Israel, which readings to include (Shabbat, Weekday, Holidays), per-holiday checkboxes with Select all / Select none / Reset to suggested (the suggested set leaves out weekday Chol HaMoed and Chanukah days 2–6), and Triennial/Full Kriyah for the Shabbat readings. "Build & Print" fetches every reading from Sefaria in the browser and opens the print dialog with one long Bima Tikkun in date order; a full year takes a minute or two. Each minor fast's Mincha is the same text as its Shacharit, so the two print as one entry; Tisha B'Av keeps separate Shacharit and Mincha entries. Weekday readings: with Shabbat in Full Kriyah, small gold diamonds inside Rishon mark where the Monday/Thursday aliyot end; otherwise they print as pages of their own. Bima view only
- **Simchat Torah honours** — on Simchat Torah the aliyah ending the Torah (Deuteronomy …-34:12) is labelled **Chatan Torah** and the one reading Genesis 1:1-2:3 **Chatan Bereshit**, in both the Diaspora and the Israel calendar (which number them differently); Triennial or Full Kriyah makes no difference, since holidays always use the holiday reading. In a custom reading the same names appear by passage: an aliyah ending at Deuteronomy 34:12 is Chatan Torah, and an aliyah from Genesis 1:1 is Chatan Bereshit when the same reading also ends the Torah
- **Verse lookup** — a "🔍 Verse" button next to the dropdown (on phones the three buttons 🔍 Verse, 📅 Full year, ✏️ Custom share one row under the dropdown) opens a modal where you can enter any Torah book, chapter, and verse. The tool validates the reference against a hardcoded verse-count table (so "Deuteronomy 10:50" is rejected immediately), then finds the correct parasha and aliyah from the pre-baked fullkriyah range index — no runtime API call. Always navigates in Full Kriyah mode; scrolls to and briefly highlights the specific verse in gold
- **Jump to aliyah** — a "↓ Jump to aliyah" dropdown in the controls bar (e.g. "Rishon · Genesis 26:23-26:29") scrolls straight to that aliyah; aliyot hidden by the aliyah selector are left out
- **Verse count** — every aliyah header shows how many verses it has, e.g. "Genesis 24:10-24:14 (5 v.)"
- **Aliyah multi-select** — "All Aliyot" button opens a popover; unchecking it deselects everything so you can quickly pick one or two; the "at least one" guard on individual checkboxes prevents an accidental blank screen
- **Shareable links** — the 🔗 button next to the nav arrows copies a link that reproduces exactly what you're looking at: date (for a weekday reading, its Monday/Thursday), weekday/holiday view, Diaspora/Israel, Triennial/Full Kriyah, Regular Maftir, a narrowed aliyah selection, and your scroll position (whichever aliyah is centered on your screen). Opening that link scrolls the recipient straight to that aliyah, pinned at the top so they have room to read on from there. The cycle and maftir in a Shabbat link always win over the recipient's own saved settings. Trope colors are included when switched on, so a teacher can send a student a colored view. Other display preferences (theme, Practice/Bima tab, layout) are deliberately left out — they stay whatever the recipient already has set
- **Link previews name the reading** — a shared link's preview card (WhatsApp, Telegram, Facebook, …) shows its title, date(s), verses and Diaspora/Israel, e.g. "Beshalach · Weekday Reading"; the start page keeps the general card. Each parasha (Shabbat and weekday), holiday and Rosh Chodesh has its own picture with its name in the scroll font (`img/cards/`); custom readings use the general one
- **Side-by-Side / Either-Or layout toggle** for Tikkun Korim — Either-Or collapses to single column with a Scroll/Tikkun sub-toggle for cover-and-check practice. The Bima Tikkun is always a single tikkun column, so on that tab the toggle is greyed out and the Scroll/Tikkun sub-toggle doesn't appear
- **Trope colors** — "Plain / Trope colors" toggle plus a 🎨 color editor: groups with a name and a color each (14-color preset palette or any custom color), a dropdown per trope — servants included — to choose its group (or no color), and a switch for whether servants left without a group take the color of the trope they lead into. Tipcha is assignable separately before Etnachta and before Sof Pasuk; Munach Legarmeh (munach + paseq) is its own entry. Names follow Ashkenazi usage — the geresh sign is "Azla" after a kadma and "Azla-Geresh" on its own. The scheme lives in `localStorage` (`tropeScheme`); dark mode automatically uses a lighter shade of each color. Applies to the vowelized column, Bima Tikkun and print — never the scroll column. Shared links carry `tc=1` (colors on) but not the scheme. Switching or editing never moves a line break
- **Audio (vayavinu.com)** — every aliyah header has a ▶ Listen button that opens a panel with the matching recording(s) by Rabbi Jeremy Wieder. Matching is by verse range against the exact full-kriyah aliyah ranges of every recording (from `@hebcal/leyning`), so triennial, Monday/Thursday, combined-week (Chukat-Balak, Matot-Masei, …) and holiday readings all find the right recording; Yom Tov readings prefer the Yom Tov recordings, and Rosh Hashana / Yom Kippur only ever get High-Holiday-trope recordings (never the Shabbat-trope recording of the same verses). Ashkenazit/Sephardit choice is remembered. Two-click privacy: nothing is loaded from YouTube until you press "Load player", and it then uses youtube-nocookie.com. Next to it, "Open on YouTube ↗" opens the same recording on youtube.com, for when YouTube shows its "Sign in to confirm you're not a bot" check inside the embedded player (VPNs, iCloud Private Relay, shared networks, strict privacy settings): the embedded player can't see your YouTube login, youtube.com itself can. Hidden in print
- Both toggles in a **floating widget** (bottom-right, always visible while scrolling)
- Tab switcher between Tikkun Korim and Bima Tikkun (last tab remembered); tab switcher lives just above the tikkun content, not buried in the header
- Print button per tikkun — printer-friendly (white headers, no color fills); always forces Side-by-Side; columns centered and precisely pin-sized to `PRINT_REF_WIDTH` regardless of paper size (A4 or Letter)

### UI / controls layout
- All reading controls live in a **sticky header** centered on both desktop and mobile:
  - Row 1: nav arrows · date · 🔗 · parasha name · jump-to-parasha dropdown · Verse · Full Year (one line on desktop; wraps on mobile)
  - Row 2: Triennial/Full Kriyah · Shabbat/Weekday · Diaspora/Israel · Side-by-Side/Either-Or · Plain/Trope colors
  - Row 3 (after content loads): All Aliyot selector · "↓ Jump to aliyah" dropdown · Regular Maftir (only in Triennial)
- Controls bar slides away on scroll-down, reappears on scroll-up

### Mobile
- **Defaults to Either-Or / Tikkun view** below 680px
- The aliyah row stays on one line, down to 320px wide
- Aliyah headers wrap only between book name, verse range and "(N v.) ▶ Listen", never inside a range

### Technical
- Hebrew text set in **Shlomo SemiStam** (SIL Open Font License), embedded
- Favicon: a tav (ת) rendered in the same embedded font, gold-on-dark
- Dark mode support — always follows your system's light/dark setting, including live if you change it mid-session; no manual override to keep in sync
- No build step; the app itself is static, and the only server code is the link-preview function
- Footer shows the **Powered by Sefaria** badge (dark or light version to match the theme) and credits the text edition and its license; hidden in print

## Sources

- Leyning data: [Hebcal.com](https://hebcal.com)'s `/leyning` endpoint (Eisenberg/CJLS triennial system) — single unified source for Shabbat, holiday, and weekday readings
- Torah text: *Miqra according to the Masorah* (MAM), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), fetched live through [Sefaria](https://www.sefaria.org)'s public API
- Hebrew font: Shlomo SemiStam by Shlomo Orbach, based on Ezra SIL SR — [SIL Open Font License 1.1](https://scripts.sil.org/OFL)

<a href="https://www.sefaria.org"><picture><source media="(prefers-color-scheme: dark)" srcset="img/powered-by-sefaria-light.png"><img src="img/powered-by-sefaria-dark.png" alt="Powered by Sefaria" width="140"></picture></a>

## Known gaps

- A setuma can occasionally still land at a line edge on a tight column — accepted as permanent, glyph stays in both columns
- Simchat Torah: Chatan Torah and Chatan Bereshit are labelled, but the custom of repeating the opening aliyot of VeZot HaBerakhah many times (and Kol HaNe'arim) is not shown
- **Audio is per full-kriyah aliyah** — the recordings follow the full-kriyah division, so for a triennial or weekday aliyah the player starts at the beginning of the full aliyah that contains it (the panel says which verses the recording covers); there is no verse-level seeking (vayavinu.com publishes no verse timings). Yitro's Shvi'i exists in Ashkenazit only

## Deploy & maintenance

Hosted on **Cloudflare Pages** (project `tikkun-generator`, custom domain tikkun.kahal-masorti.org). Any push to `main` deploys to production; every branch gets a preview at `<branch>.tikkun-generator.pages.dev`. Static files, no build process, plus one Pages Function (`functions/index.js`, logic in `share-card.mjs`) that fills in the link-preview tags for `/`.

Tests (`tests/`, Playwright): tokenizer, paragraph breaks, print geometry, custom reading, navigation/header, trope colors (UI), audio, congregation blue, share card and share links run on every push and pull request via GitHub Actions (`test.yml`); `validate-print-layout` and `validate-trope` are run locally before merging (`node tests/<name>.js`). Changes go branch → pull request → merge.

Schedule data (parshiot, holidays and fasts, and every Rosh Chodesh date) is embedded in `index.html` and refreshed automatically via **GitHub Actions** (`refresh_data.py`) on **Jan 1 and Jul 1**, fetching ~1.5 years ahead. Can be triggered manually from the Actions tab. To rebuild by hand without moving the window: `python refresh_data.py --start YYYY-MM-DD --end YYYY-MM-DD`.

## Impressum

Kahal Masorti e.V. · c/o Ufferfilge/Bubeck · Baumeisterstr. 11 · 26122 Oldenburg · Amtsgericht Potsdam, VR 10083 P
Verantwortlicher gemäß §18 Abs. 2 MStV: David Schapiro · david@schapiro.org
