# AGENTS.md — Engineering memory for the Tikkun Generator

This file exists so that a future Claude session (or any future contributor)
can pick up this project without re-discovering the same bugs, re-falling
for the same false leads, or repeating the same workflow mistakes. It is
**not** user-facing documentation — see `README.md` for that. This is
internal engineering memory: what we tried, what worked, what didn't, and
why.

If you are an AI agent starting a fresh session on this repo: **read this
entire file before making any change.** It will save you (and the person
you're working with) real time and real frustration.

---

## 1. Project shape, in one paragraph

A single-file HTML/CSS/JS web app (`index.html`, currently ~137KB) that
generates Torah/holiday reading practice sheets ("tikkunim"). No build step,
no framework, no backend. Data (parasha schedules, holiday leyning, the
Hebrew font) is fetched live from Sefaria/Hebcal at runtime *or* embedded as
base64/JSON directly in the file. Hosted on Cloudflare Pages (project
"tikkun-generator", custom domains tikkun.kahal-masorti.org and
tikkun.schapiro.org; branch previews at <branch>.tikkun-generator.pages.dev).
A GitHub Action refreshes the embedded schedule data twice a year.

Impressum (the `#impressumDialog` in index.html): publisher is Kahal Masorti
e.V., registered at Amtsgericht Potsdam as VR 10083 P (entry 30.09.2026).
The Verein is represented by the majority of the board, so all five board
members are listed. Keep it in sync with the association website
(davidschapiro/kahal-masorti-website, content/site.json), which is the
source of truth for these facts. Cite § 5 DDG, not the old TMG.

---

## 2. Critical domain knowledge (Hebrew text specifics)

This is the part most likely to bite a future agent who doesn't know it.

### Ketiv/Qere (כתיב/קרי)
Some words in the Torah are *written* one way (ketiv) but *read aloud*
another way (qere). Sefaria encodes both: `<span class="mam-kq-k">(written)
</span> <span class="mam-kq-q">[read]</span>` (order varies — sometimes
ketiv-then-qere, sometimes qere-then-ketiv; this is just an artifact of how
different sections of Sefaria's source data were transcribed, not
semantically meaningful — handle both orderings).

- **Scroll column** must show only the ketiv.
- **Vowelized column** must show the qere (with its real vowels/cantillation)
  plus a small ketiv annotation alongside.
- **Edge case, 2 occurrences in the whole Torah** (Genesis 30:11,
  Deuteronomy 33:2): the qere is *multiple words* mapping to a *single*
  ketiv word. If you don't special-case this, you get a silent word-count
  mismatch between columns. Fixed by gluing multi-word qere together with
  U+2060 (WORD JOINER — invisible, and critically *not* matched by `\s` in a
  regex split) before attaching the ketiv annotation, so the whole thing
  survives as one atomic token.

### Paseq (פסק, U+05C0, renders as `׀`)
A cantillation/pause mark used in *printed* vocalized texts. **Not written
in an actual sefer Torah.** Must be stripped from scroll, kept in vowelized.
Always appears as its own standalone space-separated token, wrapped in
`<b>` or `<small>` tags by Sefaria. **The naive fix (just strip the
character) is wrong** — it leaves an empty "word" that gets filtered out of
the scroll array but not the vowel array, shifting every subsequent token's
index alignment for that verse. Correct fix: convert to a placeholder
(`##PASEQ##`) *before* any stripping, so both columns keep the same word
count; resolve the placeholder differently per column at final render
(`׀` for vowel, empty string for scroll).

### Inverted nun (נון הפוכה, U+05C6, renders as `׆`)
Brackets the "ויהי בנסע" passage (Numbers 10:35–36). Historically debated
whether it's literally written in scrolls or is a Masoretic/print
convention only. **We left this one alone** — it survives in both columns
currently. If someone reports this as wrong, it's the same class of issue
as paseq and should be fixed the same way (placeholder technique), but
verify with a rabbi/sofer first since the sources are genuinely mixed,
unlike paseq which is unambiguous.

### Maqaf (מקף, U+05BE, renders as `־`)
Hyphenates two words into one (e.g. `אֶל־מֹשֶׁה`). In the vowelized column,
keep it as the real hyphen character. In the scroll column, the visual
convention is to show it as a *space* — but it must **stay as a single
atomic token**, not be split into two array entries. (Naively converting
maqaf to a space *before* splitting on whitespace creates exactly this
bug — we hit it once.) Convert maqaf to a space only at final render, after
tokenization, within that one token's own string.

### Footnote/manuscript-variant notes
Sefaria embeds editorial notes like `<sup class="footnote-marker">*</sup>
<i class="footnote">(spelling variant in Sephardi/Ashkenazi mss...)</i>`.
These are not text to be read at all — strip them entirely, in both
columns, before any other processing.

### Paragraph markers (פ/ס)
`{פ}` (petucha) and `{ס}` (setuma) mark section breaks. Rendered in both
columns as a small gold `<span class="pm">`. Uses the same placeholder
technique as everything above (`##PE##` / `##SAM##`).

### Verse-number display format (chapter:verse vs. bare number)
`buildTokens` (tokenizer.js) decides, per verse, whether to show a bare
verse number (`15`) or the full `chapter:verse` form (`19:15`) as the
`<sup class="vn">` content. Rule: full form at the start of every chapter
(`v === 1` — Torah verses always restart at 1 for a new chapter, so this
alone correctly catches every transition, including ones that happen
mid-aliyah), every 15th verse as a periodic orientation aid (`v % 15 ===
0`), and always for the very first verse of whatever `verses` array was
passed in (even if it doesn't start at `v === 1` — e.g. an aliyah
beginning mid-chapter at verse 10 still needs to tell the reader which
chapter they're in, immediately, not wait for the next periodic mark).
Bare number everywhere else. Requires the caller to supply `ch` per verse
(`{ch, v, he}`, matching `index.html`'s real `fetchVerses` exactly) — if
`ch` is omitted (as in some older test fixtures, see the `v: i+1` note
below), it silently falls back to bare numbers throughout, same as
before this feature existed. Verified: full-Torah scan confirms 492
chapter-display + 5354 bare-display verse-number tokens = 5846 total,
exactly the known total verse count in the Torah, zero malformed.

### The general pattern
**Every one of the above bugs had the same shape**: a Sefaria HTML
annotation that, if naively stripped or processed, either (a) leaks
unwanted text into the rendered output, or (b) silently changes the word
count in one column but not the other, breaking 1:1 token-index alignment
between scroll and vowel. **If you add ANY new text transformation to this
pipeline, ask: does this change word count? Does it survive identically in
both columns where it should?** Then validate against the full Torah
(see §4) before trusting it.

---

## 3. Architecture: how the line-sync mechanism actually works

(Full design rationale and history: see `line-sync/README.md` on the
`line-sync-tikkun` branch — kept for reference, not merged, since its git
history diverged from main; see §6.)

- `buildTokens(verses)` is the **single source of truth** for both Bima
  and Practice rendering. It returns `{tokens, mismatches}` where each
  token is `{vowel, scroll, verseNum}` and index `i` means the *same
  logical word* in both `vowel` and `scroll`.
- **Bima** (`buildBimaFlow`): tokens joined with natural spaces, no
  break-syncing, single column, fully responsive.
- **Practice**: tokens are registered in `window.__aliyahTokenRegistry`,
  keyed by a generated `data-token-id`. Empty column containers are
  inserted into the DOM first; `syncAllPracticeColumns()` runs *after*
  insertion (measurement needs real layout) and calls
  `renderSyncedColumns(tokens, vowelEl, scrollEl)` per aliyah:
  1. Render vowel tokens as `<span class="ttok">` inline-blocks.
  2. Measure `offsetTop` to detect line membership → break indices.
  3. Rebuild *both* columns with identical `<br>` tags at those indices.
- Recompute triggers: debounced window resize (150ms), and explicitly on
  Side-by-Side ↔ Either-Or toggle (the available column width changes
  from half to full — **this does not happen automatically**, you must
  call `syncAllPracticeColumns()` whenever anything changes the column's
  effective width).
- **Robustness fixes baked in** — don't remove these without understanding
  why they're there:
  - If the vowel column is `display:none` (Either-Or + Scroll-view mode)
    when a recompute fires, `offsetTop` reads are meaningless.
    `renderSyncedColumns` temporarily force-shows it via inline style,
    measures, then restores.
  - If the *whole* Practice section is hidden (Bima tab active),
    `syncAllPracticeColumns` skips silently rather than measuring a
    layout-less subtree; the tab-switch handler recomputes when Practice
    becomes visible again, catching up on anything missed.
- **The initial-load timing bug** (see §5 for the full story): the very
  first measurement on freshly-inserted content is unreliable. Fixed with
  `setTimeout(syncAllPracticeColumns, 0)` after the first call — a
  same-tick double-call does **not** work, you need a real event-loop
  yield. Root cause not fully isolated (likely font glyph-shaping or
  layout settling on first paint) — this is a verified-working fix, not a
  fully-understood one. Don't "simplify" it away without re-testing across
  multiple fresh page loads.

---

## 4. Testing methodology — this is what actually catches bugs here

**Every real bug in this codebase was caught by one of two techniques.
Opinions, code review, or "this looks right" reasoning caught none of
them.**

### Technique A: full-Torah token validation
Whenever you touch `processHeToWords`, `wordToHtml`, `resolveKetivQere`,
or `buildTokens`: extract the *exact* function bodies from `index.html`
(don't trust a separately-maintained copy — they can silently diverge),
run them against all 5,846 verses of the Torah, and check for word-count
mismatches between the vowel and scroll arrays.

```bash
python3 -c "
with open('index.html') as f:
    html = f.read()
start = html.index('function resolveKetivQere(s, forScroll) {')
end = html.index('function buildBimaFlow')
extracted = html[start:end]
with open('extracted.js', 'w') as f:
    f.write(extracted)
    f.write('\nmodule.exports = { buildTokens, processHeToWords, wordToHtml };\n')
"
node validate.js   # full-Torah reference data needed — see below
```

The full-Torah reference dataset (`[ref, rawHebrewHtml]` pairs, fetched
from Sefaria) is committed at
`line-sync/full-torah-reference.json` on the `line-sync-tikkun` branch
(1.6MB — too big for GitHub's API to inline as base64; fetch it via
`raw.githubusercontent.com/.../line-sync-tikkun/line-sync/full-torah-reference.json`,
not the Contents API, which silently returns empty for files >1MB).

**0 mismatches is the bar.** Every fix in this project's history that
claimed correctness was verified at 69,561/69,561 tokens, 0 mismatches,
before being trusted.

### Technique B: headless browser (Playwright), real data, real DOM reads
Playwright + Chromium is available in this environment
(`playwright install chromium --with-deps`). For anything touching
rendering, layout, or interactivity:

1. Write the test as a real `.py` script using `sync_playwright()`.
2. Load the *actual* `index.html` (or a copy at `/tmp/test_index.html` —
   convenient for iterating without re-pushing).
3. Interact with real selectors (`page.click`, `page.select_option`,
   `page.set_viewport_size`).
4. Read real computed values: `bounding_box()`, `getComputedStyle()`,
   `.locator(...).count()`, `inner_html()`, `inner_text()`. Never assume —
   read what the browser actually did.
5. **Run trials, not just one pass.** The initial-load timing bug only
   showed up reliably across *repeated* fresh page loads — a single test
   run would have looked fine by luck roughly half the time in early
   debugging.

**Take screenshots and actually look at them** (`page.screenshot(...)`,
then view the image) before claiming a visual bug is fixed. Several bugs
in this project were only correctly diagnosed by looking at a screenshot
the user provided — text descriptions of "it's misaligned" are not enough
to locate the actual cause.

### Things that do NOT count as testing
- "The code looks correct."
- Testing only the standalone extracted function without re-confirming it
  matches what's actually in `index.html`.
- Testing one scenario (e.g. Side-by-Side) and assuming Either-Or,
  holidays, Bima, resize, and print all inherit correctness for free. They
  don't — several of the worst bugs in this project were exactly this
  class of false assumption (Either-Or used stale Side-by-Side breaks;
  Bima-tab-hidden broke measurement; resize-while-Scroll-view-active broke
  measurement).
- **Reading `getComputedStyle()` from the wrong media-query context.**
  Real bug, shipped to `main`, only caught by the user looking at an
  actual printed PDF (June 2026): `refreshPrintColumns()` runs during
  NORMAL page viewing (not inside `@media print`), so `getComputedStyle()`
  on a `.col-vowel-print`/`.col-scroll-print` element at that point
  reports whatever CSS applies OUTSIDE `@media print` — which, for a
  property only declared INSIDE that media query (their padding), is the
  unset default (0), not the real print-time value. The resulting width
  compensation silently undercounted by the full padding amount, making
  every printed line wrap far too early. `page.emulateMedia({media:
  'print'})` in a Playwright test (or just generating a real PDF via
  `page.pdf()` and looking at it) would have caught this; a unit-style
  check of the JS logic in isolation would not have, since the bug was
  entirely about WHICH CSS cascade was active at measurement time, not
  the JS math itself. **Lesson: any JS that reads computed style for
  values that differ between media-query contexts must either run with
  that context actually active, or use a hardcoded constant proven to
  match the relevant CSS rule — never read computed style from a context
  where the rule in question isn't even applied.**
  `tests/validate-print-geometry.js` (added specifically for this) uses
  real `emulateMedia('print')` plus real DOM measurement of the actual
  rendered print columns — not a synthetic probe at an assumed width —
  to assert content width is pinned to `PRINT_REF_WIDTH`, the two columns
  are centered (margins equal), and no real line overflows. Run it
  alongside the other two test files for any future print-path change.
- **Accessing `generate()`-scoped variables from `renderOutput()`.**
  `renderOutput()` is a standalone function defined outside `generate()`.
  It has no closure access to variables declared inside `generate()` like
  `leyningData`, `isHoliday` (only as a parameter), etc. Any time
  `renderOutput()` needs data that originates in `generate()`, it must
  receive it via parameter or via the `p` object — never by assuming the
  variable is accessible by name. The specific bug: `leyningData.hdate`
  was referenced inside `renderOutput()`, but `leyningData` lives in
  `generate()`'s scope. Silent in normal flow (Shabbat parashiot don't
  trigger that branch), only crashes on holiday/fast-day selection.
  The fix was to read `p.leyning.hdate` instead, which is always present
  on the `p` object passed into `renderOutput()`. **Lesson: when adding
  any reference inside `renderOutput()` to data that might only exist in
  `generate()`, immediately check whether that variable is actually in
  scope — "it works on Shabbat" is not evidence it's in scope.**
- **Sub-verse annotation requires word-level splits, not verse-level marks.**
  The congregation-repeat coloring for Vayechal Moshe went through three
  failed approaches before the right architecture was found. The wrong ones,
  in order:
  1. *Verse-level markers (`__marker` pseudo-objects in the verse array,
     segment-split into separate `.practice-body` grids)* — colored whole
     verses instead of the required sub-verse word spans, and the `isCong`
     flag was placed on the wrong segment (the pre-marker one, not the
     post-marker congregation content), causing an empty first grid and a
     banner/color appearing before the wrong text.
  2. *Banner divs between segments* — visual blocks the user explicitly
     rejected; abandoned in favor of text color.
  3. *Segment-split grids with `.cong-segment` CSS class* — the gaps
     between block-level grid divs were the problem: even with no banner,
     each congregation span becoming its own block element creates a visible
     paragraph break that simply cannot be avoided with block layout.
  The correct approach: call `injectCongregationMarkers` to split verse
  `he` strings at specific word boundaries (using `stripHe()` to match
  stripped Hebrew patterns), tag the resulting pseudo-verse objects with
  `v.cong = true`, then call `buildTokens` on the full annotated array and
  post-process with `markCongTokens()` to stamp `.cong = true` on individual
  tokens. The rendering functions (`measurableTokenHtml`,
  `buildJustifiedColumnHTML`, `buildBimaFlow`) then wrap congregation tokens
  in `<span class="cong-token">` inline — `word-spacing` on the outer
  justified span cascades correctly through nested spans, so justification
  is unaffected. No separate grids, no gaps, no paragraph breaks.
  One more sub-lesson: `buildTokens` sets `verseNum` on the first token of
  every input pseudo-verse, including sub-verse congregation splits — which
  produces a spurious mid-verse number. Fix in `markCongTokens`: track which
  `ch:v` pairs have already emitted a verse number and suppress repeats.
  The flag `v.cong` on the pseudo-verse is the source of truth; the parallel
  `congByIdx` array (built in `markCongTokens` from `annotatedVerses`) maps
  verse-index transitions (tracked via `t.verseNum !== null`) to `t.cong`
  on individual tokens.
- **Event listeners dropped during restructuring are silent failures.**
  The `layoutToggle` (Side-by-Side/Either-Or) click handler was completely
  lost when the toggle was moved from the floating widget into the header
  controls bar. The button existed in the DOM, rendered fine, and caused
  no JS errors — it just did nothing when clicked. This class of bug
  ("element is there, but has no listener") is invisible to syntax checks
  and integration tests. The only detection method is an explicit behavioral
  test: click the button, assert the expected state change happened.
  Lesson: any time a control moves between containers, explicitly verify its
  event listener is still wired.
- **CSS merge can silently drop selector lines.** When two branches both
  touch the same CSS area and get merged, the opening selector of a rule
  (e.g. `.verse-lookup-btn{`) can be swallowed while the property block
  survives. The result is properties that apply to the wrong rule, which
  is a visual regression that passes all JS tests. Always screenshot the
  affected UI element after a non-trivial merge, not just after individual
  commits.
- **Numeric range comparison doesn't validate verse existence.** The
  verse-lookup range check converts `ch:v` to `ch*1000+v` and tests
  whether it falls between the aliyah start and end. This correctly
  finds ranges across chapter boundaries, but also accepts impossible
  references: `Deuteronomy 10:50` converts to `10050` which falls between
  `10001` (10:1) and `11025` (11:25), even though Deuteronomy 10 only has
  22 verses. Fix: validate `ch:v` against a hardcoded Torah verse-count
  table (5 books, 187 chapters — tiny) before the range search.
- **CSS animation on inline sup elements is unreliable; use inline style.**
  Three attempts at animating a `<sup>` element with a CSS class
  (`box-shadow`, `background`, `@keyframes`) produced no visible effect,
  even with `display:inline-block` on the class and explicit `!important`.
  The root cause is layout context: `<sup>` inside a justified word-spacing
  span can have its box-model effects clipped or ignored by the browser's
  inline rendering. Direct `element.style.color/fontSize/fontWeight`
  changes cannot be clipped and always render correctly. Use inline style
  manipulation for programmatic highlights on deeply nested inline elements.
- **Scroll timing: `section.scrollIntoView()` then `match.scrollIntoView()`.**
  Scrolling to the aliyah section first (so the lazy-rendered columns start
  populating) then polling for the specific `vn` sup and scrolling to IT
  once found is the correct two-phase approach for long aliyot. Scrolling
  only to the section top leaves the target verse off-screen if it's deep
  in the aliyah. The poll itself needs a scroll to the match element with
  `block: 'center'`, plus a ~600ms delay before the highlight fires so the
  smooth scroll has time to settle before the highlight draws attention.

---

## 5. False leads — what we tried that DIDN'T work (so you don't repeat it)

Documented honestly, including the wrong turns, because the wrong turns
are exactly what wastes a future session's time if not written down.

- **Theory: font-loading race (`font-display: swap`) caused the
  initial-load break-count bug.** Disproven — `document.fonts.status`
  showed `"loaded"` immediately, yet the bug persisted. Don't assume font
  loading is the cause of a first-paint-only layout bug without checking
  `document.fonts.status` first.
- **Fix attempt: call `syncAllPracticeColumns()` twice, same tick, no
  delay.** Did not work — confirmed across 5 trials, still wrong every
  time. A same-tick re-invocation gives the browser zero opportunity to do
  whatever it needs to do between calls.
- **Fix attempt: chain 3 `requestAnimationFrame` callbacks before
  recomputing.** Did not work either — still wrong. Whatever needs to
  settle takes longer than ~3 paint frames.
- **What actually worked: `setTimeout(syncAllPracticeColumns, 0)`** — a
  genuine macrotask boundary, not just "more frames" or "more calls."
  **The exact root cause of why this is needed was never fully isolated.**
  If you have spare capacity and want closure on this, it's worth
  revisiting — but don't break the working fix while investigating.
- **Initial misdiagnosis trap**: early debugging calls that ran *before*
  `generate()` had finished its async Sefaria fetches were silent no-ops
  (the DOM elements didn't exist yet), which initially looked like
  evidence for a completely different (wrong) theory. **If a test result
  doesn't match your theory, check whether your test ran before the
  relevant DOM elements even existed.**
- **Attempting a `git merge` via GitHub's API between a long-lived feature
  branch and `main`** after `main` had moved on with unrelated commits
  → `409 Conflict` (diverged history), even though the branch's actual
  *content* was a verified superset of `main`. Don't fight the merge API
  in this situation — compare the actual file content first
  (`/repos/{repo}/compare/main...branch`), and if the content is
  genuinely correct, push it directly as a content update rather than
  trying to force a clean git-level merge. (See §6 for the right way to
  avoid this happening again.)
- **Test scripts must use `v: i+1` (bare integer) for verseNum, matching
  production exactly — not the full English reference string.** Several
  one-off verification scripts in `scripts/` build `verses` from
  `full-torah-reference.json`, whose first element is a full reference
  like `"Exodus 26:2"`. Passing that directly as `v` to `buildTokens`
  (production passes a bare integer, see `index.html` line ~569:
  `verses.push({ch, v:i+1, he:...})`) sets `verseNum` to the full string,
  which itself contains a space ("Exodus" + " " + "26:2") — when stripped
  of tags by `countSpaceGaps()`, that embedded space gets miscounted as
  an inter-word gap that doesn't exist in real data. This produced a
  convincing but entirely artifactual reproduction of a "paseq line still
  broken after the fix" report — the real fix worked fine; only the debug
  reproduction's fixture was wrong. Always construct test verses the same
  way `index.html` actually does (`{ch, v: i+1, he}`), not by reusing a
  reference-string field from an unrelated JSON fixture for convenience.
- **GitHub Pages build occasionally errors transiently** (status:
  `errored`, generic "Page build failed" message, no useful detail) and
  then **succeeds on a retry with identical content** — this has happened
  3+ times across this project's history. It is NOT caused by `.nojekyll`
  absence (added it once to test that theory — didn't fix it, confirming
  it's unrelated). If a build errors, check `/pages/builds?per_page=5` for
  the pattern (errored → built on retry); if you see that pattern, just
  trigger a new commit (even a no-op one) rather than debugging the repo
  contents. The PAT used in this project does not have Pages-write scope,
  so manually requesting a rebuild via `/pages/builds` POST returns 403 —
  the only available retry mechanism is a new commit. (New occurrence:
  the paseq-fix commit 16dcbe2 never appeared in `/pages/builds` at all —
  not even as an `errored` entry, just silently absent, with the build
  list jumping straight from the prior commit to the next one after it.
  Different failure shape than the previously-documented errored→retry
  pattern, but the same fix worked: push another commit, e.g.
  `git commit --allow-empty`.)
- **Print-time reference width: 680px was wrong, badly, and the mistake
  shipped before being caught.** When building line-sync Step 4
  (print-time break computation, see §3/§9 history), the original
  README's note "~650-700px reference print-page width" was misread as a
  *single column's* width and hardcoded directly as the probe width fed
  to `computeBreaksAtWidth`. It is NOT a single column's width — it's
  (approximately) the FULL two-column printed page's content width.
  Feeding the full-page figure into a single-column probe let roughly
  *twice* as much text fit per computed "line" as a real printed column
  can actually hold, so each pre-broken `<br>`-delimited line silently
  re-wrapped a second time inside the real narrow column at print time —
  producing exactly the "jumbled, misaligned" output a user will report
  after printing, while every automated test still passed (the tests
  checked internal consistency — same breaks on both columns, viewport-
  independence — not real-world physical wrap-fit, which no DOM
  measurement catches without literally generating a paginated PDF).
  **Caught by:** generating a real PDF via `page.pdf({format:'Letter'})`
  (NOT `page.emulateMedia({media:'print'})` alone — that only flips which
  CSS rules match, it does NOT simulate real print pagination/margins, so
  measuring `.col-vowel-print`'s `getBoundingClientRect().width` under
  plain `emulateMedia` gave 407px with implied zero margins, which is
  *also* not trustworthy as a real-world figure) and rendering it to a
  PNG (`pdftoppm`) for actual visual inspection. **Fix:** added an
  explicit `@page { margin: 0.5in; }` so the printable area is
  deterministic instead of depending on whatever margin the browser/OS
  print dialog defaults to, then picked a deliberately conservative
  per-column width (300px, calculated as roughly 327px available, used
  300 as safety margin) — erring short is the safe failure direction
  (wastes a little paper) vs. erring long (jumbled re-wrap). **If you
  ever touch `PRINT_REF_WIDTH` again: verify with an actual rendered PDF
  page, on both Letter and A4, not just an automated test asserting
  internal consistency between the two columns.** Internal consistency
  and real-world physical correctness are different claims, and only one
  of them is checked by `tests/validate-print-layout.js`.

---

## 6. GitHub/git workflow — do's, don'ts, and gotchas specific to this repo

- **Always branch fresh off current `main`** before starting new work. Do
  not resume work on an old branch whose base has since diverged from
  `main` — this is exactly what caused the `409 Conflict` in §5. If you
  must continue old branch work, re-pull `main` into a *new* branch first.
- **The PAT needs `Contents: Read and write` at minimum.** It does NOT
  have `Pages: write` (manual rebuild trigger returns 403) or
  `Actions: write` (can't push `.github/workflows/*.yml` via API — must be
  added through the GitHub web UI directly).
- **Files over ~1MB**: the Contents API returns `encoding: "none"` and an
  empty `content` field. Use the `download_url` (or
  `raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}`) instead.
- **Verify before pushing, every time** — extract the actual code that
  will ship, run it against the full-Torah validation, run the Playwright
  suite, *then* push. This project's entire low-defect track record comes
  from this discipline; the one time a fix was pushed based on reasoning
  alone without re-validation (paseq, first attempt), it shipped a real
  bug (357 mismatches).
- **`/mnt/user-data/outputs/` can intermittently throw I/O errors** in
  this environment (observed at least once). If it does, keep working from
  `/home/claude/` and retry the outputs copy later — it's recovered every
  time so far.
- **Push access in a Claude Code sandbox session is gated by the Claude
  GitHub App being installed/linked for the org — not by the PAT.**
  (Oct 2026.) A valid PAT with confirmed `push`/`admin` permissions on
  this repo still got refused on every write path — `git push`, `gh pr
  create`, and even a raw REST API write (`POST .../git/refs`) — with
  either "Claude doesn't have GitHub access to
  davidschapiro/tikkun-generator for your organization" or "Write access
  to this GitHub API path is not permitted through this proxy." This is
  the sandbox's own outbound proxy enforcing the App's org-level
  authorization *before* your token's permissions are even checked — no
  token, however well-scoped, gets around it. `add_repo`'s own
  `push_check` field tells you this upfront (`"refused"` vs. allowed) —
  believe it; don't waste a cycle re-testing with a "better" token.
  **Fix (same session): once the user installs/links the Claude GitHub
  App** (`github.com/apps/claude/installations/select_target`, or
  reconnects at `claude.ai/customize/connectors?auth_start=github`),
  `git push` starts working immediately with no other change needed —
  confirmed end-to-end: branch pushed, PR opened via
  `gh api repos/{owner}/{repo}/pulls -X POST` (plain `gh pr create` still
  403s — it calls GraphQL, which is blocked separately; use the REST
  endpoint), PR merged via
  `gh api repos/{owner}/{repo}/pulls/{n}/merge -X PUT`.
  `/repos/{owner}/{repo}/pages/builds` stayed proxy-blocked even after
  the App was linked — don't rely on checking Pages build status from
  inside the session; ask the user to check the live site instead, or
  look for the errored→retry pattern already documented above only if
  they report it.
- **A shallow clone's default fetch refspec only tracks `main`**
  (`+refs/heads/main:refs/remotes/origin/main`), so `git fetch` silently
  never creates a remote-tracking ref for any other branch — even one
  you yourself just pushed. `git branch -vv` on that branch shows no
  `[origin/...]` annotation, and a plain `git fetch` reports the branch
  only as `FETCH_HEAD`, which looks exactly like "the push didn't really
  happen" even though it did (verify independently against the GitHub
  API's `/git/ref/heads/{branch}` if in doubt — that's ground truth,
  local git state isn't, under a restrictive refspec). Fix: `git config
  --add remote.origin.fetch '+refs/heads/*:refs/remotes/origin/*'` once,
  then `git fetch` behaves normally for every branch.

---

## 7. Long-term risks of the single-file architecture

Honest assessment, not a recommendation to rewrite anything right now.

**What's worked well so far:**
- Zero build step, instant deploy, easy to reason about for a small
  project.
- Trivial to give a person the whole app as one downloadable file.
- An AI agent (i.e. me) can hold the entire app in context and make
  surgical edits without a build/bundler step getting in the way.

**Risks that will compound as the project grows:**

1. **Editing fragility.** Every edit so far has been a find-and-replace on
   a giant string. We've repeatedly hit "old_block not found" errors from
   whitespace mismatches, and at least once accidentally deleted an
   entire working function (`aliyahSection`) because it sat between two
   *other* functions being replaced in the same edit. This risk gets worse,
   not better, as the file grows — there is no compiler or linter catching
   "you just deleted something you didn't mean to."

2. **No real separation of concerns.** Data (embedded JSON schedules, the
   base64 font), markup, styles, and logic are all interleaved in one
   file. A change intended to touch only the rendering logic has no
   structural barrier preventing it from also touching data or styles by
   accident.

3. **Testing requires re-extraction, which is itself a manual step that
   can silently go stale.** Every validation run in this project's history
   re-extracted the tokenizer functions from the live file rather than
   trusting a separately maintained copy — *because* separately maintained
   copies have already drifted from the live file at least once in this
   project. This is a correct safeguard, but it's manual and easy to skip
   under time pressure.

4. **Git diffs and merges get harder, not easier, over time.** We already
   hit a real merge conflict (`409`) caused by two branches independently
   modifying overlapping regions of one giant file. With multiple files
   (e.g. `tokenizer.js`, `ui.js`, `data.json` as separate files), unrelated
   changes would usually not even touch the same file, let alone the same
   lines — conflicts would become rarer and smaller when they do happen.

5. **Bundle bloat with no code-splitting.** Currently ~137KB total,
   including embedded multi-year schedule data and an embedded font. Every
   visitor downloads all of it on every visit regardless of which single
   day they actually want. This is fine at the current size, but if
   schedule data, holiday detail, or future features (e.g. more festivals,
   more granular leyning options) grow substantially, there's no
   mechanism to lazy-load anything — it all ships in one block.

6. **Steeper onboarding for a future human contributor** who isn't an AI
   agent with full conversation history. A 137KB+ single file with no
   inline architectural map is a much harder thing to "get into" than a
   small multi-file project with obvious entry points — which is a
   meaningful part of why this very file (AGENTS.md) exists.

**Mitigations available without a full rewrite, if/when this becomes a
real problem:**
- Extract the tokenizer (`resolveKetivQere`, `processHeToWords`,
  `wordToHtml`, `buildTokens`) into a real standalone `tokenizer.js` file,
  loaded via `<script src="tokenizer.js">`. This alone would remove the
  "re-extract before testing" manual step entirely, since the test suite
  could just `require()` the real shipped file directly.
- Move the embedded schedule JSON out of inline `<script>` tags into
  separate `.json` files, fetched once at runtime and cached in
  `localStorage`. Removes the biggest chunk of dead weight from the HTML
  itself.
- Neither of these requires a build step or framework — just `<script
  src>` and `fetch()`, which is a small, low-risk migration whenever it's
  worth the time. **Not urgent at the current size and complexity**, but
  worth revisiting if the project keeps growing at its current pace.

---

## 8. Quick-reference checklist for any future change

- [ ] Pull fresh `main` into a *new* branch (don't resume an old diverged one)
- [ ] If touching text-processing logic: re-extract the live functions,
      run full-Torah validation (§4A), confirm 0 mismatches
- [ ] If touching rendering/layout/interactivity: write a Playwright test,
      run multiple trials if timing could matter, take screenshots and
      actually look at them
- [ ] Check the bug isn't a repeat of §2 (token-count mismatch) or §5
      (a false lead already ruled out)
- [ ] Push to the branch first; only merge/push to `main` after the person
      using the tool confirms it actually looks right in a real browser
- [ ] If GitHub Pages build errors, check for the errored→built-on-retry
      pattern before assuming the content is broken


---

## 9. Update: tokenizer extracted to a standalone file (post-AGENTS.md v1)

`resolveKetivQere`, `processHeToWords`, `wordToHtml`, `buildTokens` now
live in `tokenizer.js`, loaded via `<script src="tokenizer.js"></script>`
in `index.html`, not inline. GitHub Pages serves separate `.js`/`.css`/
`.json` files exactly like any static host — no CORS issue, same-origin.

This removes the single biggest fragility called out in §7: tests no
longer need to re-extract code from the HTML string before validating —
`tests/validate-tokenizer.js` does a plain `require('../tokenizer.js')`
against the *actual shipped file*. There is no longer a "the test copy
silently drifted from the real file" failure mode for this part of the
codebase. Run it with `node tests/validate-tokenizer.js`; needs
`full-torah-reference.json` (1.6MB, fetch via `raw.githubusercontent.com`
if missing — see §4A, same as before).

**Deliberately NOT extracted**: the font (stays embedded base64 — was
embedded specifically to avoid a network dependency, extracting it would
be a regression, not an improvement). The rendering/sync logic
(`renderSyncedColumns`, `syncAllPracticeColumns`, etc.) — left inline for
now since it's tightly coupled to the DOM structure rendered by the rest
of `index.html`; a future session could extract this too, but it's lower
priority than the tokenizer was, since it was never the thing going stale
between test runs.

**Not yet done, lower priority, consider if the project keeps growing:**
- CI: a GitHub Actions workflow running `node tests/validate-tokenizer.js`
  on every push. Needs `Actions: write` PAT scope (not available via API —
  must paste the YAML into the GitHub web UI directly, same as the
  biannual refresh workflow).
- Moving embedded schedule data (`PARASHA_LISTS`, `HOLIDAY_DATA`) to
  separate `.json` files fetched at runtime — the single biggest remaining
  chunk of `index.html`'s size, but works fine as-is; only worth doing if
  size becomes a real problem.

## 10. A note on context window economics

This entire project (tikkun.kahal-masorti.org) has been built across one
very long conversation. By this point in that conversation, every new
message carries the full accumulated history — hundreds of tool calls,
file contents, screenshots — which makes every subsequent message
significantly more expensive than it needs to be.

**If you are an agent starting fresh on this repo: you almost certainly
don't need that history.** Read this file, read `README.md`, and you have
the actual institutional knowledge without the conversational overhead.
**Strongly prefer starting a new conversation for new work** rather than
continuing an already-long one — point it at this file first.


---

## 11. TODO — consolidated, single source of truth

If you're starting a fresh conversation, this section is the answer to
"what's left to do." Everything else in this file is *why* and *how*;
this is *what*.

**Done, November 2026 session — trope colors, PR #4, merged to `main` on David's OK (Nov 4):**
- **Trope (cantillation) colors with a user-editable color scheme.**
  First version (same night) had two fixed schemes, "groups" and
  "hierarchy". David's review: hierarchy (Emperors/Kings/…) is useless to
  actual readers; what's useful is letting each reader decide which tropes
  share a color and which colors — e.g. Zakef Katon and Zakef Gadol sound
  different even though textbooks group them, and the first palette's
  orange and yellow were too close. So the current design is:
  - `trope.js` classifies each vowelized word into a KEY: every
    disjunctive is its own key, except tipcha (split by context into
    `tipcha-etnachta` / `tipcha-sof` — whichever of the two comes next)
    and munach-before-paseq (`legarmeh`); every conjunctive is its own
    key too (`munach`, `mercha`, …, `none` for the one unaccented word,
    Deut 32:6 "הַ") and also records its MASTER, the key of the nearest
    following disjunctive. Word HTML → `<span class="tw tk-<key>[ tc
    tm-<master>]" title="…">`. Zarqa is encoded both as U+0598 and U+05AE
    in Sefaria's MAM text — both map to `zarka`.
  - **Names follow Ashkenazi usage** (David's correction): the geresh
    sign is "Azla" right after a kadma (kadma ve-azla) and "Azla-Geresh"
    on its own. The tooltip picks the right one; "previous word" must
    skip paseq tokens (6 Torah verses have kadma ׀ azla — caught by the
    full-Torah test).
  - Scheme = `{v, followMaster, groups:[{id,name,color,keys}]}` in
    `localStorage.tropeScheme`, validated by `Trope.normalizeScheme`
    (corrupt/old data → default; a key can be in only one group).
    `Trope.schemeToCss` generates `<style id="tropeSchemeStyle">`;
    with followMaster, servants are colored via `.tc.tm-<master>`,
    otherwise via their own `.tk-<key>`. Dark mode uses
    `color-mix(in oklab, <color> 62%, white)` under the same two dark
    selectors the rest of the file uses.
  - On/off is `html[data-trope]` (`localStorage.tropeColors`, link
    `?tc=1`; old `fam`/`lvl` values and links map to on). **Design
    choice that matters for line-sync:** classes are always present and
    every color decision is CSS — turning on/off and every editor action
    re-render and re-measure nothing. Verified: every column's innerHTML
    (vowel, scroll, both print twins, Bima) byte-identical across all of
    it.
  - Editor: `<dialog id="tropeEditor">` (🎨 in the toggle-group, also
    "Edit colors" at the end of the legend). Group rows (swatch → palette
    of `Trope.PALETTE` + native color input, name, delete), "+ New
    group", a dropdown per trope, servants-follow checkbox, reset.
    Servants are ALWAYS listed (David: Darga and Telisha Ketana were
    missing): a servant put into a group always takes that group's
    color — its `.tw.tc.tk-X` rule is emitted after all follow rules
    (`.tw.tc.tm-Y`, same specificity) so it wins; a servant in no group
    follows its master if the switch is on, else stays ink. Default has
    Yetiv and Gershayim in their own groups (David's call). Darga sits
    with Tevir by default and Telisha Ketana has its own color: both
    are servants with a melody of their own — a darga without a tevir
    after it must not "disappear" into the next trope's color. Telisha
    Gedola is its own group too — 13 default groups (David asked for
    "12 colors, 12 tribes", but the count with every split is 13;
    kept all 13 and told him).
- **Mobile header (Nov 2026):** "🔍 Look up a verse" and "📅 Full-year
  Tikkun" share one row under the dropdown, equal width, same look
  (previously one full-width and one stray half-row button).
    User-entered names are HTML-escaped (`escHtml`).
  - Scroll column never wrapped (no trope in a sefer Torah — coloring
    it would give the answer away). Petucha/setuma/paseq tokens never
    wrapped (`PETUCHA_HTML`/`SETUMA_HTML` are compared with `===`). The
    petucha glyph פ IS a Hebrew letter — excluded via `class="pm"`.
  - Master lookahead is NOT reset on `t.verseNum` (congregation-repeat
    passages split a verse into pseudo-verses); scanning right-to-left,
    the previous verse's own sof pasuk resets the trackers naturally.
  - Congregation-repeat words keep a background tint while trope colors
    own the text color.
  - Tests: `tests/validate-trope.js` (full Torah: last word of every
    verse is sof pasuk, ≤1 etnachta per verse except the Decalogue,
    every servant has a master, no unresolved tipcha, Azla naming,
    non-word tokens byte-identical, shalshelet = 4 / karnei para = 1 /
    yerach ben yomo = 1, chapter-at-once == verse-by-verse, split-verse
    invariance, scheme/CSS helpers) and `tests/validate-trope-ui.js`
    (Playwright on live data: HTML unchanged through every editor
    action, colors applied, servants-follow on/off, persistence, dark
    mode, reset, Bima, `?tc=1` and legacy `?tc=fam`, no console errors).
    `validate-trope-ui.js` is in CI since Nov 21 2026 (`validate-trope.js`
    still runs by hand only — see the CI entry in §11). Workflow files
    can't be pushed from the sandbox; add steps via the web UI.
  - Test gotcha: the active tab is persisted (`localStorage.tikkunTab`),
    so a second page in the same browser context opens on whatever tab
    the first one left — a Bima tab renders the practice columns hidden
    and yields different breaks. Reset the tab before comparing pages.
- **Hosting fact check (Nov 2026):** `tikkun.kahal-masorti.org` is still
  GitHub Pages (Strato DNS: CNAME → `davidschapiro.github.io`), but a
  Cloudflare Pages project `tikkun-generator` already exists, connected
  to this repo, serving `tikkun.schapiro.org` — and it builds every
  branch: preview any branch at `https://<branch>.tikkun-generator.pages.dev`.
  The planned move of the kahal-masorti domain to Cloudflare (Aug 7
  plan: add the custom domain in Cloudflare first, then switch the
  Strato CNAME, then drop GitHub Pages) has NOT happened yet. The
  "Cloudflare Pages auto-injects a RUM beacon" wording further down is
  wrong for the main domain — that beacon is the Cloudflare Web
  Analytics script tag added by hand.

**Done, November 2026 session — on branch `audio-vayavinu` (PR, awaiting David's OK; stacked on `trope-colors`):**
- **Audio wired up (vayavinu.com, Rabbi Jeremy Wieder).** David chose
  vayavinu over waiting for Adat Shalom (no reply to his scrollscraper
  email as of Nov 2026 — the do-not-automate note below still stands).
  - **The Aug 2026 scrape was in the WRONG ORDER.** `vayavinu-audio.json`
    stores each page's video ids in page-layout order — two columns, so
    1,3,5,7,2,4,6 — not aliyah order, for every single page. Wiring
    "video i = aliyah i+1" would have played Shlishi for Sheni, etc.
    Caught by fetching each video's YouTube title via oEmbed
    (`youtube.com/oembed?url=…`, all 942 ids returned 200, i.e. live and
    embeddable) — titles carry the aliyah number ("bereishit ashk 3",
    "YT Pesach Ashk 1,5", "Leining Yom Kippur #2 - Ashkenazit"). Titles
    are committed as `vayavinu-titles.json` and are now the source of
    truth for ordering. Also found from titles: Yitro (Sephardit) links
    its Shvi'i slot to the Ta'am HaTachton video and has no real Shvi'i
    video; Yitro/Va'etchanan carry an extra ta'am-tachton Decalogue
    video (dropped — the numbered Shishi/Revi'i is the ta'am elyon);
    Shavuot pages include Akdamut / Yatziv Pitgam (dropped); Chol HaMoed
    Pesach labels its 4th aliyah "M" (it IS the Numbers passage).
  - `scripts/build-audio-data.js` → `audio-data.js` (a `<script src>`
    defining `window.AUDIO_DATA`, so it also works under file:// in
    tests). Each recording carries its exact full-kriyah aliyah ranges
    from `@hebcal/leyning` (npm, same data as Hebcal's /leyning).
    Re-run only if the scrape changes (instructions in the script).
  - **Matching is by verse overlap, never by aliyah number**
    (`audioMatchesForRange` in index.html). This is what makes triennial,
    weekday, combined weeks and holiday readings work with recordings
    that only exist in the full-kriyah division. If one recording covers
    the whole on-screen aliyah, only the shortest such is offered;
    otherwise every overlapping one is listed in order. On a holiday,
    holiday recordings win; on Shabbat, parasha recordings win.
  - **Nusach guard:** recordings flagged `hh` (Rosh Hashana, Yom Kippur)
    are offered only when `state.holidayKey` is a Rosh Hashana/Yom
    Kippur reading, and regular recordings never are for those days.
    VeZot HaBerakhah in Yamim Noraim trop was left out (minority custom,
    and its last video is a partial "06a").
  - UI: "▶ Listen" in each aliyah header → panel below the header with
    Ashkenazit/Sephardit toggle (remembered: `localStorage.audioNusach`),
    one entry per matching recording with a plain note about what it
    covers, and a "Load player" button. **Two-click privacy:** the
    youtube-nocookie.com iframe is only created on that click — the test
    asserts zero YouTube requests before it. Hidden in print.
  - Coverage: `tests/validate-audio.js` checks all 2,256 aliyot (full +
    triennial, Diaspora + Israel) in `PARASHA_LISTS` get ≥1 overlapping
    recording, that every video's title names the aliyah it is filed
    under, the click-to-load behaviour, nusach switching, the
    High-Holiday guard, print hiding, zero console errors. In CI since
    Nov 21 2026.
  - Known limitation: no verse-level seeking — a triennial aliyah inside
    a long full-kriyah aliyah starts playback at the recording's start.
    vayavinu has no verse markers or timestamps: per its leining page,
    each aliyah is one YouTube video with the text highlighted phrase by
    phrase *inside the video image*, which is not machine-readable. Seeking
    would need timestamps from vayavinu or our own alignment; then
    `&start=` on the embed URL would do it.

**Done, October 2026 session:**
- **Fixed a real live-site bug: prev/next arrows couldn't reach any
  holiday/fast falling on a non-Saturday.** `prevBtn`/`nextBtn` always
  shifted `state.refDate` by exactly 7 days and unconditionally cleared
  `state.holidayKey` — so they only ever walked Shabbat-to-Shabbat.
  Concretely reported: clicking Next could never land on Hoshana Raba
  (7th day of Sukkot, a Friday in 5787) — it sits between the Shabbat of
  Sukkot I and the Shabbat of Shmini Atzeret and was skipped on every
  single click, no matter how many times. **This is the same root
  pattern as the dropdown-cutoff bug already documented above** ("Tzom
  Tammuz... wrongly excluded as past" — Separate dropdown bug, June
  2026 session): code that conflates "the current/next Shabbat date"
  with "the current/next reading date" breaks silently the moment a
  holiday falls on a weekday. **If you're auditing this codebase for
  more instances of the same class of bug, that's the question to ask
  of any date-math touching `state.refDate` or `toShabbat()`: does this
  assume every reading occasion is a Saturday?**
  Fix: `buildChronologicalEntries(locKey)` merges every embedded
  `PARASHA_LISTS` date with every embedded dated `HOLIDAY_DATA` entry
  (Rosh Chodesh excluded here at the time — superseded Nov 2026: every
  occurrence is now a stop, see "Rosh Chodesh stops" at the end) into one sorted list, and
  `navigateReading(dir)` steps to the immediate neighbor in that list
  rather than a fixed week-sized hop. Falls back to the original plain
  7-day shift whenever the current position isn't found in the embedded
  ~1.5-year window (keeps Shabbat nav unbounded into the far past/future,
  exactly as before — this fallback matters, don't drop it chasing a
  "purer" always-use-the-list design). Same-day ties (a fast's Shacharit
  vs. its own Mincha reading) use the same tie-break `rebuildDropdown()`
  already applies.
  Also fixed along the way, same root cause: `generate()`'s `holidayKey`
  branch (and the Yom-Tov-on-Shabbat fallback branch inside the
  `fetchParasha()` catch) never updated the big date-display header —
  only `updateParashaName()` was called. Harmless when reached via the
  dropdown (whose option text already shows the date), but genuinely
  misleading once the arrows can land directly on a holiday: content
  would be correct while the header still said "Shabbat &lt;stale
  date&gt;". Added one shared `setDateDisplayForDate()` helper, used by
  all three branches that can render a holiday.
  Verified: real headless-browser run against *live* Hebcal/Sefaria data
  (not a mock) — clicking Next 9 times from Ha'azinu (2026-09-19) lands
  exactly on Sukkot Final Day (Hoshana Raba) (2026-10-02) with correct
  header text and real rendered Hebrew Torah text underneath; Prev 9
  times returns symmetrically to the start. Confirmed in both Diaspora
  and Israel locales (Israel's shorter Sukkot/no-second-day-Yom-Tov
  schedule interleaves correctly too). Confirmed the far-future/past
  fallback (outside the embedded window) still does a plain unbounded
  week shift. Full existing regression suite (tokenizer,
  paragraph-breaks) still passes — expected, since this touches only
  navigation/display, never the tokenizer or line-sync pipeline.
  PR: davidschapiro/tikkun-generator#1, merged to `main`.
- **Fixed a real live-site bug: Diaspora/Israel locale toggle threw
  "⚠ Holiday data not found for this location" during Chol HaMoed.**
  Concretely reported (with a live screenshot, mobile browser, Oct 1
  2026): toggling locale while viewing "Sukkot Chol ha-Moed Day 5"
  (Israel) threw this error instead of switching. Root cause, confirmed
  via a direct key comparison of `HOLIDAY_DATA.israel` vs.
  `HOLIDAY_DATA.diaspora`: `state.holidayKey` is the literal
  `"YYYY-MM-DD|Title"` string key into `HOLIDAY_DATA[locKey]`, and that
  key is **locale-specific**, not just in title wording but in which
  date maps to which day-number — Israel's 1-day Yom Tov vs. Diaspora's
  2-day Yom Tov shifts every subsequent Chol HaMoed day-count by one, so
  the exact same date (2026-10-01) is `"...Day 5"` in Israel's data and
  `"...Day 4"` in Diaspora's, with zero exact-key overlap. The toggle
  handler carried the old locale's key forward unchanged into the new
  locale's lookup, where it simply didn't exist. (The user's own
  workaround — "used the arrows to scroll and content appeared
  normally" — wasn't a real fix: `navigateReading`'s own
  `currentEntryIndex` *also* fails to find the stale cross-locale key,
  so it falls through to a plain unbounded date shift that clears
  `holidayKey` entirely, accidentally escaping the broken state rather
  than resolving it correctly.)
  Fix: `remapHolidayKeyToLocale(oldKey, newLocKey)` — on locale toggle,
  if the exact key doesn't exist in the new locale's data, re-resolve by
  date instead (strip the date out of the old key, find all keys in the
  new locale starting with that date), preferring whichever candidate
  matches the old key's Mincha/non-Mincha-ness (so toggling locale while
  viewing a fast's Mincha reading doesn't silently land on its
  Shacharit, or vice versa). Rosh Chodesh's dateless generic key is left
  alone (returns null → falls through to the existing "holiday not
  found, drop to parasha" path, correct since Rosh Chodesh isn't
  locale-dependent anyway). `#locToggle`'s click handler calls this
  before `generate()` and reassigns `state.holidayKey` to the result.
  Verified: real headless-browser runs across three distinct real
  scenarios, not just the reported one — (1) pure renumbering (Israel
  "Day 5" → Diaspora "Day 4" → back to "Day 5", zero errors either
  direction), (2) still-Yom-Tov-in-one-locale (2026-09-27: Israel
  "Sukkot Chol ha-Moed Day 1" ↔ Diaspora "Sukkot II" — same date, wholly
  different occasion names), (3) completely different occasion entirely
  (2026-10-02: Israel "Erev Simchat Torah" ↔ Diaspora "Sukkot Final Day
  (Hoshana Raba)"). Zero errors before/after the toggle in all three
  cases, both directions. Full existing regression suite unaffected.
  PR: davidschapiro/tikkun-generator#2, merged to `main`.
- **Fixed a CI-only false failure in `tests/validate-print-geometry.js`**
  (not a site bug — this test was failing on `main` itself, at the exact
  commit that had just been verified and merged, with every real
  geometry assertion showing PASS). Root cause: the test fails on *any*
  browser console/page error with zero filtering, and Cloudflare Pages
  auto-injects a RUM analytics beacon
  (`<script type=module src=static.cloudflareinsights.com/beacon.min.js>`)
  into every page it serves — GitHub Actions' runner network policy
  blocks that request with a CORS preflight failure, which the browser
  logs as a console error, failing the whole test on noise unrelated to
  anything it actually measures. Fix: `page.route()` intercepts requests
  to `cloudflareinsights.com` and fulfills them locally with an empty,
  correctly-typed (`contentType: 'application/javascript'`) response, so
  the beacon never fails and never logs anything. **First attempt
  fulfilled with a bare empty 204 body and no content-type — this didn't
  work, it just traded the CORS console error for a different one**
  ("Failed to load module script: ... MIME type checking is enforced for
  module scripts") — because the real `<script>` tag is `type="module"`,
  and a module script with no/wrong MIME type is itself a load error.
  Caught by actually re-running the test after the first fix attempt,
  not by assuming the fix worked. Lesson for this class of fix: stubbing
  out a blocked third-party request needs to satisfy whatever the
  calling code expected to receive (here: a parseable JS module), not
  just return *something* with a 2xx status.
  Verified: all three aliyot still PASS with zero console errors;
  tokenizer and paragraph-breaks suites unaffected.
  PR: davidschapiro/tikkun-generator#3, merged to `main`.

**Done, September 2026 session:**
- **Fixed a real live-site bug: Impressum content permanently visible on
  every page load.** `<dialog id="impressumDialog">` was missing its
  opening tag — the Impressum `<div class="modal-inner">` sat bare in
  `<body>` with an orphaned `</dialog>` after it that the HTML parser
  silently drops (an unmatched end tag is just discarded, not an error).
  A plain `<div>` has no default `display:none` the way an unopened
  `<dialog>` does, so the German legal notice was genuinely rendered on
  every load — easy to miss since it sits after all real content with
  no visual framing, but confirmed via `offsetParent !== null` in a
  live page, not just inferred from the markup. This is also why it
  showed up at the bottom of every generated Bima Tikkun PDF page (see
  below) — one root cause, one fix, verified against both symptoms.
  Footer's Impressum link still opens/closes the dialog correctly.
- **`tools/bima-5787/` — never merged; superseded the same day by the
  in-app Full-Year Tikkun (corrected Nov 2026).** A Playwright script that
  drove the live app in headless Chromium, one page load per occasion via
  the share-link URL scheme (`?d=`/`?h=`), and merged the PDFs into one
  5787 booklet (Diaspora, triennial year 2). The script and its
  `occasions.json` live only on branch `bima-5787-diaspora` (commit
  9917634, 9 Sep 2026); only the docs commit describing it (0b06b61)
  reached `main`, which is why README/AGENTS.md said `tools/` existed when
  it didn't. Also on 9 Sep the same job was built into the app itself
  ("📅 Full year", see "Full-Year Tikkun (Bima)" at the end of §11), so the
  script is obsolete; don't merge that branch.
  The content decisions made for the script carried over into the in-app
  feature (fast-day Mincha merge, the suggested holiday set):
  - The four minor fasts (Tzom Gedaliah, Asara B'Tevet, Ta'anit Esther,
    Tzom Tammuz) each have a Mincha reading that is byte-identical to
    their own Shacharit reading — confirmed by comparing `HOLIDAY_DATA`
    entries directly, not assumed. Occasions.json merges each pair into
    one entry, relabeled "(Shacharit + Mincha)" via a `titleSuffix`
    field the generator patches onto the rendered `.ph-he`/`.ph-en`
    title text — no changes to the live app's rendering needed.
  - **Tisha B'Av is the one exception** — its Shacharit is the special
    Deuteronomy 4:25-40 + Lamentations reading; only its Mincha matches
    the generic fast-day Vayechal reading. Both entries stay separate.
    If asked to "fix the fast day duplication" again, don't assume all
    five public fasts collapse the same way.
  - Weekday Chol HaMoed readings (Sukkot Chol HaMoed Days 1-4, Pesach
    Chol HaMoed Days 2-4) are dropped from the booklet entirely — kept
    only Sukkot's Hoshana Raba and Pesach's Shabbat Chol HaMoed reading
    (the two that carry more communal weight: last day of Sukkot, and a
    Shabbat reading rather than an ordinary weekday one).
  - Chanukah's plain weekday days (2-6) are dropped; kept only Day 7
    (on Rosh Chodesh), since that's the one with a distinct combined
    reading, not just the everyday Chanukah insert.
  - A systematic torah-content diff across all 5787 holiday entries
    found no other duplicates. One near-miss: Sukkot I (on Shabbat) and
    Sukkot II cover the same overall verse range but split it into 7
    vs. 5 aliyot respectively — genuinely different readings, correctly
    NOT merged.
  - Sandbox note (not relevant to real deployments): Playwright's
    Chromium needs `ignoreHTTPSErrors: true` in this dev sandbox because
    its network proxy does TLS interception that Chromium doesn't trust
    by default — every `fetch()` to Sefaria silently failed without it,
    hanging each page on `waitForSelector` for its full timeout with no
    visible error. Cost real time to diagnose; if PDF generation hangs
    again with zero output and no errors, check this first.
  - Also hit: this sandbox does not reliably keep background processes
    (a backgrounded local HTTP server, a `nohup`'d long-running script)
    alive *across* separate tool-call boundaries, even with `disown`.
    Anything that needs to run for more than one call has to either
    complete within a single call, or be made resumable (skip-if-exists
    on output files) and re-invoked in bounded chunks.


- **Shareable links.** `syncUrl()` reflects the full reading state into
  the URL via `history.replaceState` after every render: `d` (Shabbat
  date), `wd` (weekday-reading flag), `h` (holiday key), `il` (Israel
  calendar), `mode` and `maftir` (regular maftir toggle; both always
  written on Shabbat links since Dec 2026, see the end of this file), `al` (aliyah filter, only when a strict subset is
  selected), `sc` (scroll position). `init()` parses the same params on
  load, with graceful fallback to today's Shabbat on malformed/missing
  input — verified with a standalone Node harness against six cases
  (normal, all-secondary-params-set, weekday, holiday, malformed date,
  no params) before shipping. 🔗 Copy Link button next to prev/next nav;
  clipboard-API with a `prompt()` fallback if unavailable.
  **Scroll position is deliberately asymmetric, not a plain round-trip**:
  captured as whichever aliyah's span currently contains the *viewport
  center* (`centeredAliyahKey()` — scrollspy-style, contains-check with
  nearest-distance fallback for gaps between sections), but *restored*
  with `scrollIntoView({block:'start'})`, pinning that aliyah to the
  *top* on open. This was a real back-and-forth in the session — first
  built top/top, then changed to center/center per an ambiguous request,
  then corrected to center/top once the actual intent (matches this
  app's existing jump-chip behavior, gives the recipient reading room
  below) was clarified. If asked to touch this again, don't assume
  symmetry is correct by default.
  Aliyah-filter/scroll restore can't run inside `init()` itself — the
  checkboxes and `.aliyah` sections don't exist until after `generate()`
  renders — so both are stashed in a one-shot `pendingRestore` global and
  applied via `applyPendingRestore()` right after the first render
  completes; a link naming aliyot that don't exist on that particular
  reading falls back to "show all" rather than showing nothing.
  Explicitly NOT in the link (local display prefs, not reading state):
  theme, active tab (Practice/Bima), Side-by-Side vs Either-Or layout.
- **Theme always matches system, no persisted override.** Previously a
  manual Light/Dark toggle click saved to `localStorage` and overrode
  system preference on every future load — removed. The toggle is now
  session-only (click still previews a theme immediately, just doesn't
  persist); every load, and any live OS theme change including
  mid-session, always reflects `prefers-color-scheme`. The live
  `matchMedia('change')` listener no longer checks `localStorage` first —
  it unconditionally re-syncs, so a live OS switch overrides even a
  theme picked seconds earlier in that same session.

**Done since last update — shipped to `main`:**
- **Mid-verse petucha token-gluing fixed** (Numbers 26:1, Genesis 35:22).
  Root cause: source data embeds a literal `<br>` right after the
  petucha span, with no surrounding whitespace, when the petucha falls
  mid-verse and more text follows in the same string. The generic
  tag-strip in `processHeToWords` dropped `<br>` with zero replacement
  (unlike `&nbsp;`, which becomes a space), gluing the next word onto
  `##PE##` into one token — silently breaking the `isPetucha` check
  downstream and skipping the forced line-break. Fixed by treating
  `<br>` as whitespace before the tag-strip. Confirmed via full-Torah
  scan these were the only two real cases.
- **Paragraph-final-line justification exemption.** A line ending in a
  petucha marker is a paragraph's last line, not just any line — per
  typesetting convention it should never be stretched to fill the
  column, same as the column's true last line. Added
  `isParagraphFinalLine`, detected via the existing forced-break
  invariant (line whose last token is the petucha marker).
- **Hebcal UTC/local date-boundary bug fixed.** `dateStr()` built the
  API query date via `d.toISOString().split('T')[0]` (UTC), while
  `toShabbat()` finds "this Saturday" via `getDay()`/`setDate()` (local
  time). For anyone in a timezone ahead of UTC (e.g. CEST), between
  local midnight and 2am the two disagreed: the Saturday was correct in
  local terms, but the ISO conversion rolled its calendar date back by
  one, sending FRIDAY's date to Hebcal. Hebcal answered correctly with
  `items:[]` (no `parashat` category on a non-Saturday), which then
  threw "Could not reach Hebcal" — a connectivity-sounding message for
  what was actually an empty, correctly-answered query for the wrong
  date. Explained a real user-reported symptom exactly: a ~2-hour
  local-time window reproducing every day, not network flakiness. Fixed
  by building the date string from local Y/M/D components.
- **Mobile defaults to Either-Or / Tikkun view.** Side-by-Side squeezes
  both columns to half-width each — cramped on a phone. Below 680px
  (matching the existing mobile breakpoint elsewhere in this file),
  defaults to Either-Or instead, via the real click handler rather than
  a duplicated state change. Desktop default (Side-by-Side) unchanged.
- **Aliyot filter: single-select dropdown → multi-select popover.**
  Originally tried as an always-expanded chip row; user feedback was
  that it took up visible header space and lost the verse range that
  was in the old dropdown option text. Replaced with a closed-by-default
  trigger button matching the old dropdown's exact footprint/styling,
  opening a checkbox popover on tap (verse range restored in each row)
  and closing on outside-click. A bold "All Aliyot" checkbox sits at
  the top, above a divider — reflects reality (checked only when every
  aliyah actually is selected, auto-unchecking the moment even one
  isn't) and clicking it always restores every aliyah at once. The
  filter is global across both tabs (Practice and Bima share the same
  `.aliyah[data-aliyah]` keys), and reuses the exact same `display:none`
  mechanism the print CSS already respects, so printing whatever's
  currently selected needed zero extra plumbing. Guards against
  deselecting the last remaining checkbox.
- **Print buttons show selection count when narrowed**, e.g.
  "Print (3/6)". Deliberately not a permanent on-screen notice — the
  selection resets to "all" on every parasha/date change (rebuilt fresh
  inside `generate()`), so the real risk isn't forgetting a narrowed
  selection from last week, it's narrowing mid-session to check
  something and printing without remembering to widen back. Both tabs'
  print buttons update together, same reason as the filter being global.
- **"Regular Maftir" toggle for Triennial mode.** Some communities read
  the regular (full-kriyah) maftir even on a triennial week, rather
  than the triennial cycle's own maftir — confirmed real and not
  hypothetical against live Hebcal data for Parashat Pinchas: triennial
  maftir is `Numbers 26:48-26:51` (just a repeat of the tail of
  triennial aliyah 7), regular maftir is `Numbers 29:35-30:1` (the
  special "occurring after 17 Tammuz" reading) — genuinely different
  verses, not a no-op toggle. Checkbox shown only when Triennial mode
  is active AND no holiday is currently selected (meaningless under
  Full Kriyah or on a holiday, both of which already always use the
  regular maftir regardless); persists via `localStorage` like the
  other toggles. Visibility is set from inside `generate()` itself,
  tied to the same `isHoliday` the rendering logic actually branches
  on — not a separate, easier-to-drift check in `init()` keyed only off
  `state.mode` (an earlier version of this had exactly that gap:
  Triennial + holiday-selected showed the checkbox with no effect that
  week; fixed and verified end-to-end against live Hebcal data,
  including selecting an actual holiday from the real dropdown and
  confirming the checkbox hides, then reappears switching back).
- **All four minor fast days added** (Tzom Gedaliah, Asara B'Tevet,
  Ta'anit Esther, Tzom Tammuz) — previously entirely missing, root
  cause: `refresh_data.py`'s Hebcal query used `mf=off`. Confusingly,
  Hebcal's "minor holidays" flag is `min` (Chanukah candle nights,
  Purim, Tu BiShvat — these WERE showing) and minor FASTS are a
  separate flag, `mf` — easy to misread as the same thing, which is
  presumably how `mf=off` went unnoticed this long. Flipped to `mf=on`.
- **Mincha reading added for all five public fasts** (the four minor
  fasts + Tisha B'Av), not just Tisha B'Av as initially requested —
  added for all five since they share the identical Mincha structure,
  confirmed against multiple halachic sources rather than assumed: the
  "Vayechal Moshe" Torah portion (Exodus 32:11-14, 34:1-10) and the
  haftarah "Dirshu Hashem" (Isaiah 55:6-56:8). Hebcal's API never
  exposes a separate Mincha leyning object for these (same gap as Yom
  Kippur, which `refresh_data.py` already hand-fixed) — generalized
  that existing YK-Mincha special-case into a loop covering all five.
  For the four minor fasts, Mincha is literally Shacharit's own reading
  repeated (reused directly, not re-derived); Tisha B'Av's Shacharit is
  a different portion (Devarim 4:25-40), so its Mincha Vayechal Moshe
  needed supplying directly, using the exact same verse split Hebcal
  itself uses for the minor fasts' Shacharit. Verified end-to-end
  (not just the data): selected an actual minor fast and Tisha B'Av
  (Mincha) from the real dropdown, confirmed both generate real text
  starting "ויחל משה" with no errors.
- **Separate dropdown bug found and fixed along the way**, distinct
  from the missing data above: `rebuildDropdown()`'s holiday filter
  reused `currentDateStr` (the UPCOMING Shabbat, via `toShabbat(new
  Date())`) as its "is this in the past" cutoff — correct for parshiot,
  which only ever fall on a Saturday, but wrong for holidays, which can
  fall on any weekday. A fast falling between today and the coming
  Shabbat (e.g. Tzom Tammuz, a Thursday, with this coming Saturday
  being later than that) was wrongly excluded as "past" even though it
  was still genuinely upcoming. Fixed by using today's actual date
  (`dateStr(new Date())`) as the holiday-specific cutoff instead.
  Confirmed live: Tzom Tammuz the week of this fix went from absent to
  present in the dropdown and generated correctly once fixed.
- **Dropdown now groups holidays alongside each year's parshiot**,
  instead of every year's parshiot first followed by every year's
  holidays dumped at the very end of the whole multi-year list — which
  buried this year's own upcoming holidays behind 1-2 years of
  unrelated future parshiot. `rebuildDropdown()` now computes the union
  of years present in either the parasha or holiday data, and for each
  year (sorted) appends that year's book-optgroups followed immediately
  by that year's Holidays optgroup, rather than two fully separate
  top-level loops. Confirmed via Playwright: optgroup order is now
  `2026 · Numbers, 2026 · Deuteronomy, 2026 · Genesis, 2026 · Holidays,
  2027 · Exodus, ...` etc., and a real selection from a regrouped
  Holidays optgroup still generates correctly.

**Done since last update — shipped to `main` (was: in progress on branch `setuma-edge-pull`):**

Setuma (ס, closed parasha) visual treatment, in two steps plus a final
tuning decision:

- **Step 1: gap-width/overflow bug, fixed.** Gave the setuma a gap
  sized in samech-glyph-widths rather than a flat em/px guess, measured
  live per column/font via `measureNaturalWidth`, so it looks the same
  shape regardless of column width, screen vs print, or font. This
  surfaced a real bug along the way: the break-DETECTION pass (offsetTop
  measurement in `renderSyncedColumns`/`computeBreaksAtWidth`) was
  rendering the bare, undersized setuma glyph while the RENDER pass
  (`buildJustifiedColumnHTML`) separately swelled it to the full gap —
  so a line that measured as "fits" during detection would then
  overflow once the real margin was applied, and the browser silently
  shoved the overflow word onto its own orphan line. Fixed by factoring
  both passes through one shared function, `measurableTokenHtml`, so
  detection and render always agree on the setuma's true width.

- **Step 2: edge-pull, implemented, working better than not at all but
  not 100%.** A setuma sitting as the very first or last token of a
  line is visually indistinguishable from a petucha (which always sits
  at a line edge by design) UNLESS the glyph itself disambiguates it —
  see the gap-size decision below for why this stopped being a hard
  blocker. Added `pullSetumaCompanion`, modeled on the existing
  `pullPetuchaCompanion` word-shift but bidirectional — pull the
  previous line's last word forward if the setuma starts a line, pull
  the next line's first word backward if it ends one, do both at once
  if the setuma is alone on a single-token line. Each shift is verified
  against the REAL, FULL candidate line's natural width (not just the
  moved pair) before being applied, with a modest compression allowance
  (reusing the existing `-3px/gap` `COMPRESSION_FLOOR_PX`, not a bigger
  invented tolerance), and bails out — leaving the edge case
  cosmetically imperfect rather than risking an overflow regression —
  if there's no token safe to pull or the result wouldn't fit.

- **Gap-size decision: settled on 1x samech-width per side** (down from
  an initial 3x, then 1.5x as a midpoint). The original reasoning for a
  wide gap was a "no-glyph" end-goal — make the gap itself wide enough
  to read unambiguously as a setuma even with the gold פ/ס glyphs
  eventually removed from the scroll column (real Torah scrolls don't
  print paragraph markers). That end-goal is now SHELVED, not
  abandoned outright but explicitly deprioritized: the glyph is staying
  permanently as the real disambiguator, because removing it would mean
  a setuma stuck at a line edge reads as an actual petucha with no way
  to tell otherwise — not cosmetic at that point, genuinely wrong. Once
  the glyph stays, the gap only needs to be visible breathing room, not
  self-sufficient, so smaller became strictly better: more slack for
  the edge-pull, less of the line's width consumed.

  Confirmed via a real Playwright reproduction against Numbers 20:11-13
  (Mei Merivah) at a 320px phone column, instrumenting
  `pullSetumaCompanion` directly rather than guessing: at 3x the gap
  measured ~49.7px each side (~a third of the line's width before any
  Hebrew word is placed) and both edge cases bailed out. At 1.5x
  (~24.8px each side) both still bailed, but the shortfall on one case
  dropped from ~36.5px to ~20px. At 1x (~16.6px each side) one of the
  two cases now succeeds outright (needed 284.9px against a 285.8px
  threshold); the other still falls short by ~20px. Accepted as a
  residual edge case (not a bug to keep hunting) rather than loosening
  the compression allowance further to force it through — a whole
  extra Hebrew word's width will sometimes exceed what any reasonable
  gap size leaves room for on a narrow column, and inflating the
  compression tolerance to paper over that risks real overflow
  elsewhere just to win one passage.

  Repro script for this exact scenario (real tokens, real
  Playwright-measured `renderSyncedColumns` against Numbers 20:7-21,
  with optional console.log instrumentation patched into
  `pullSetumaCompanion`'s decision points) is reusable if this gets
  revisited — see chat history for the harness if not preserved in
  `scripts/`.

  Still outstanding, deferred: a dedicated petucha+setuma test covering
  both open and closed paragraph behavior together (one test, not two
  separate passes — the repo's hard-won lesson, repeated multiple times
  now: an automated pass/fail check is not sufficient, always also
  eyeball a real screenshot at a real device width). The "remove the
  glyphs entirely" end-goal is shelved per above, not deferred to a
  specific trigger — would need the edge-pull to work essentially
  always, not just more often than before, which is a meaningfully
  bigger problem than gap-tuning (possibly needs reserving slack near a
  setuma DURING line-breaking itself, rather than hoping it's there
  afterward) and isn't currently planned.

**Done, June 2026:**
- **Weekday readings.** Shipped. Rosh Chodesh and all Mincha leyning
  (5 public fasts + Yom Kippur) now come from a single rebuilt
  `refresh_data.py` sourced entirely from the dedicated
  `https://www.hebcal.com/leyning` endpoint — NOT `/hebcal`, which never
  returns weekday data at all. `/leyning` returns Shabbat, holiday, and
  Monday/Thursday weekday items together in one stream (disambiguated by
  `item.type`), and gives Rosh Chodesh + Mincha for free with no separate
  flags or hand-built fallback logic (the old `VAYECHAL_MOSHE` synthesis
  block is gone entirely — deleted, not migrated).
  Monday/Thursday readings are deliberately NOT embedded at build time —
  embedding ~150 dates per 1.5-year window would only bloat the dropdown
  for a reading that's always "the one belonging to whatever parasha is
  currently open," never something worth scrolling a list to find.
  Instead, `index.html` has a live `fetchWeekdayReadingForShabbat()` that
  hits `/leyning?date=...` on demand, mirroring how `fetchParasha()`
  already fetches a single Shabbat's leyning live. UI is a "Shabbat /
  Weekday" toggle (same visual family as Triennial/Full Kriyah and
  Diaspora/Israel) sitting in its own fixed-order row so its label-width
  difference can't reflow other controls — that was a real, observed bug
  in an earlier iteration (Diaspora/Israel and the Regular Maftir
  checkbox visibly jumped position on every toggle click) before the
  controls-bar layout was restructured into explicit stacked rows.
  One non-obvious halachic fact this all hinges on: a parasha's own
  Monday/Thursday instance falls in the week BEFORE its Shabbat, not
  after — Mon/Thu always reads the UPCOMING Saturday's first aliyah.
  Getting this backwards was the actual first bug in this feature: toggling
  Weekday while viewing Pinchas initially showed Matot-Masei's reading
  instead, because the date math walked forward from today instead of
  backward from the open Shabbat. Fixed by computing both the Thursday
  (Shabbat date − 2) and Monday (− 5) of that preceding week and trying
  Thursday first (content is identical either day); falls back to
  whichever day actually resolves to a real `weekday`-type item, in case
  a holiday happens to override one of the two that particular week.
  Also note: `refresh_data.py`'s fetch window dropped from ~3 years to
  1.5 years (paginated in ≤175-day chunks, since `/leyning` truncates at
  180 days per request) — the long dropdown was already a problem the
  user wanted fixed, and 1.5 years still leaves a full year of buffer
  before the next biannual (Jan 1 / Jul 1) refresh runs.

**Not started / open:**
- **(SUPERSEDED Nov 2026 — see the November entry above; the scrape's order was wrong.)** **Audio integration — vayavinu.com scrape complete, not yet merged/wired.**
  Rabbi Jeremy Wieder has recorded the entire Torah in both Havarah
  Ashkenazit and Havarah Sephardit, per-aliyah, as YouTube videos, all
  linked from vayavinu.com. Scraped Aug 2026 (see session log below):
  `vayavinu-audio.json` (video IDs, all 42 parshiot + Yamim Tovim +
  Ta'anit Tzibbur) and `vayavinu-parasha-map.json` (name→slug mapping)
  live on branch `vayavinu-audio-data`, **not merged to `main`**. Still
  needed before this is user-facing: (1) the ▶ button UI per aliyah
  header, (2) a real fix for the three combined weeks (Chukat-Balak,
  Matot-Masei, Nitzavim-Vayeilech) — vayavinu has no combined recording,
  only the two parshiot separately with different aliyah verse
  boundaries than the combined reading; current plan is verse-range
  matching against each combined aliyah's actual range (already in
  `PARASHA_LISTS`), not simple concatenation. Weekday nusach NOT covered
  by vayavinu — Wieder only recorded Shabbat aliyot.
- **Adatshalom scrollscraper (adatshalom.net) — exact-verse-range audio,
  pending permission, do not automate against it.** A different site,
  `scrollscraper.adatshalom.net/buildmp3.cgi`, generates audio for *any*
  arbitrary verse range (not just full-parasha aliyot) — would solve the
  combined-week problem above exactly, and could extend to weekday/
  triennial audio too, all in one consistent nusach. Its `robots.txt`
  explicitly disallows `/buildmp3.cgi`, `/scrollscraper.cgi`, and
  `/sedrot.cgi` — confirmed real, checked directly. **Do not script
  requests to these endpoints even for testing/reverse-engineering the
  `flags` parameter** — that's the same load/consent problem as
  production scraping, just smaller. David is emailing the site owner to
  ask about permitted use; resolve this before building anything on top
  of it. If they say yes, this is the better long-term audio source and
  the vayavinu integration above may become unnecessary/secondary. If
  no/no-response, fall back to the vayavinu approach.
- **CI workflow** — `test.yml` (added Aug 2026) runs on every push to
  `main` and every pull request into it. Since Nov 22 2026 it runs eight
  tests: tokenizer, paragraph-breaks, print-geometry (since Aug 2026),
  custom-reading, nav-header, trope-ui, audio (Nov 21) and congregation
  (Nov 22), all added by David via the web UI; first full runs green.
  Still by hand only: `validate-print-layout.js`
  and `validate-trope.js`. The playwright tests load live Sefaria/Hebcal
  data, so a red run can be an outage rather than a code bug — check the
  failing step's log before debugging. The workflow file can't be pushed
  from the sandbox (no `Actions: write` through the proxy): give David
  the YAML lines and the edit URL
  (`github.com/davidschapiro/tikkun-generator/edit/main/.github/workflows/test.yml`).

**Nothing currently known to be broken on `main`.**

**Done, July 2026 session (this is now the current state of main):**
- **Data source rewrite:** `refresh_data.py` now uses `/leyning` as the
  single source for Shabbat, holiday, and weekday data (replaced dual
  `/hebcal` calls). 1.5-year window, paginated in ≤175-day chunks. Biannual
  GitHub Action (Jan 1 / Jul 1) unchanged.
- **Weekday Mon/Thu reading:** live Shabbat/Weekday toggle in the UI;
  fetches the open parasha's own weekday instance (S−2 Thursday, S−5 Monday)
  on demand. Not embedded — no reason to pre-bake something that's always
  "whichever one is currently open."
- **Rosh Chodesh:** single generic entry in dropdown (reading is always
  identical; listing every month was noise). No date shown in meta.
  (Since Nov 2026 the dropdown entry opens the next dated Rosh Chodesh stop
  and the arrows stop on every Rosh Chodesh — see "Rosh Chodesh stops".)
- **Hebrew dates in meta line** for all holidays/fast days. Previously
  showed the secular date twice; fix was storing `item.hdate` from `/leyning`
  in `HOLIDAY_DATA` at build time and reading from `p.leyning.hdate` in
  `renderOutput()` (not from the out-of-scope `leyningData` variable —
  see §4 for that scope-trap lesson).
- **Aliyah jump chips:** colored row of buttons in the sticky header,
  one per aliyah, matching header colors. Pure scroll anchors — no filter
  side-effect. Chips for deselected aliyot hide automatically.
- **"All Aliyot" uncheck deselects all** — previously a no-op.
- **UI restructuring:** centered sticky header with three rows (nav+dropdown
  on one line on desktop; toggles row; aliyah row). Tikkun/Bima tab switcher
  moved back above the output area. All controls centered on mobile too.
- **Print column centering fix** (+ regression test `validate-print-geometry.js`):
  the `getComputedStyle()` read-outside-print-media bug; replaced with
  explicit constants. See §4 for the documented lesson.
- **Bima Tikkun** fully justified with petucha/setuma paragraph handling
  (was plain ragged-right with no paragraph awareness).
- **Favicon:** tav (ת) in ShlomoSemiStam, gold-on-dark.
- **Verse lookup:** "🔍 Verse" button opens a modal (Book/Chapter/Verse).
  Validates against a hardcoded Torah verse-count table; finds the parasha
  and aliyah from the pre-baked fullkriyah range index in `PARASHA_LISTS`
  (ranges/triennial now stored there since July 2026 — `refresh_data.py`
  was updated to persist them). Always navigates in Full Kriyah mode.
  Scrolls to and highlights the specific verse `vn` element via inline style
  (not CSS animation — see §4 lesson). Mobile: full-width "Look up a verse".
- **Congregation-repeat coloring (Vayechal Moshe):** word-level blue
  coloring for the three spans in Ex 32:12, 34:6–7, 34:9 that the
  congregation reads first then the Ba'al Kriyah repeats. Inline token
  coloring (`.cong-token` span) — no segment grids, no gaps. See §4 for
  the documented wrong turns (verse-level markers, banner divs, block grids).
- **Three-test suite:** tokenizer, paragraph-breaks, print-geometry. All
  passing. Run all three before any change to the rendering pipeline.
  (Superseded: CI now runs eight tests — see the CI workflow entry.)
- **Dark/Light mode toggle:** floating `Light | Dark` toggle-group at
  bottom-left, symmetric with the `Scroll view | Tikkun view` widget at
  bottom-right. Follows system preference by default; persists manual
  override to `localStorage`; live `matchMedia` change listener.
- **Side-by-Side/Either-Or moved to header toggle-row.** Scroll/Tikkun
  view stays at bottom-right, only shown when in Either-Or mode.
- **Help modal:** `?` button in top-right of header fetches and renders
  `README.md` live from GitHub (`cache: 'no-cache'` to bypass mobile
  browser cache). One source of truth — no separate help content to
  maintain. Minimal Markdown parser handles headers, bold, bullets,
  links; skips Deploy/Technical/Impressum sections as developer-facing.
  `display:flex` must be on `dialog[open]`, NOT on `dialog` — otherwise
  `dialog.close()` can't hide it because the explicit display overrides
  the browser's `display:none`.
- **Verse lookup** (added above in §11, repeated here for completeness):
  aliyah ranges now pre-baked in `PARASHA_LISTS` via `refresh_data.py`.
- **README restructured:** short user-facing "What you can do with it"
  summary at the top (written for Ba'alei Kriyah, not developers),
  followed by the existing technical feature list. Keep these in sync.
- **GitHub Pages outage (Aug 6, 2026):** GitHub Actions/Pages had a
  major incident (webhook throttled to ~15%, ~30-40% of jobs failing).
  We attempted a switch from legacy to Actions-based Pages deployment
  during the incident which compounded the problem — the Actions workflow
  `deploy-pages@v4` was hanging because Pages was in an errored state
  from the custom domain re-entry. Reverted to legacy branch deployment.
  Lesson: never change deployment infrastructure during an active
  outage. The Node.js 20 deprecation warning in the legacy build is
  cosmetic only (GitHub forces Node 24 transparently) and not worth
  switching deployment strategies over.

**Nothing currently known to be broken on `main`.**

2. **Lower priority, only if the project keeps growing:**
   moving embedded schedule data to separate fetched JSON files. (CI is
   done — eight tests, see the CI workflow entry.)
- **Vowel-vs-scroll width assumption — RETRACTED, then reopened as a
  confirmed real bug.** Originally claimed "verified closed, zero
  overflows" via `scripts/check-vowel-vs-scroll-width.js` (still in
  repo). **That result was invalid**: the script launched a blank
  Playwright page and never loaded `index.html`, so it measured every
  line using the browser's fallback font (Arimo/sans-serif), NOT the real
  embedded ShlomoSemiStam font actually used in production. Caught while
  building block-justify format (below): a line that the real font
  measured at 688.77px natural width — genuinely wider than the 680px
  container, no justify math involved at all — had been silently passing
  the fallback-font version of the same check. **Re-verified properly**
  (load the real `index.html`, use real fonts) via
  `scripts/check-justify-overflow.js`, restricted to the three widths
  that are actually reachable in production (300/400/530px — confirmed
  empirically that `.content{max-width:1100px}` caps the real column
  width at ~530px even on a 2400px-wide screen, so the earlier script's
  680px test case was also testing an impossible scenario on top of using
  the wrong font): **found ~3,859 real cases** across the full Torah
  where vowel's break point does not leave scroll enough room, causing
  scroll to silently wrap a second time on screen. This is a **live,
  pre-existing bug already on `main`**, predating both the justify work
  and this AGENTS.md entry's original (wrong) claim — promoted to item 1
  of open work below. Lesson for next time: a Playwright check that
  doesn't `page.goto()` the real file is not testing the real fonts —
  always load the actual page, not just reimplement its logic
  standalone, when the result depends on real glyph metrics.

**Done since last update:**
- Block-justify format. Every line in both columns now stretches to fill
  the full column width (CSS `text-align:justify` was already set but
  does NOTHING for our hard-`<br>`-broken lines — confirmed by direct
  measurement that every major browser excludes forced-break lines from
  justification, same exclusion as a block's true last line — so this
  required manual per-line word-spacing computation in JS, not a CSS
  fix). Last line of each column and any line with nothing to add space
  between are left unstretched, per design. Two real bugs found and fixed
  during full-Torah verification (see `scripts/check-justify-overflow.js`
  history/commit message for both): (1) undercounting stretchable gaps —
  CSS word-spacing affects every space character including ones INSIDE a
  single token's HTML (maqaf-converted space in scroll, ketiv-annotation
  space in vowel), not just inter-token boundaries; (2) wrapping a line
  in a `word-spacing:calc(...)` span measurably widened it even at ~0
  intended extra, enough to overflow an already-razor-thin natural fit —
  fixed by skipping the wrapper entirely when there's nothing meaningful
  to stretch. Confirmed both fixes via instrumentation: every remaining
  test-script failure has zero stretch applied (see next item — it's a
  separate, pre-existing bug, not caused by this work).

**Done since last update:**
- **Vowel-vs-scroll overflow — fixed, by compression, not re-breaking.**
  Was ~3,859 lines across the full Torah (max ~7.4px overflow — genuinely
  tiny). Two real bugs fixed, plus a three-stage design process worth
  remembering in full:
  1. The actual root bug: `computeBreaksAtWidth`'s probe never set
     `word-spacing` (defaulted to `normal`/0), while real rendering
     always applies a 0.05em baseline — making break-detection think
     lines were narrower than they'd actually render, letting one too
     many tokens onto borderline lines. A real, independent,
     deterministic bug (not flaky/timing-related) — fixed by setting
     `word-spacing:0.05em` on the probe to match.
  2. **The actual fix that shipped**: `buildJustifiedColumnHTML` now
     allows `extraPerGap` to go NEGATIVE (slightly compress word-spacing
     below baseline) when scroll's natural width for a line slightly
     exceeds the column, floored at `COMPRESSION_FLOOR_PX = -3` (real
     worst-case need confirmed empirically: ~1.6px/gap at the narrowest
     width, 300px — the floor leaves ~2x headroom). No break list is
     touched; no word ever moves to a different line. Applies to the
     LAST line too (never stretched, but still protected from
     overflowing) — see the `isLastLine && extraPerGap >= 0` check.
  - **Two earlier attempts were built, tested, shown to the user, and
    explicitly rejected** — both inserted extra line breaks instead of
    compressing, and both looked wrong on a real device despite passing
    every automated check:
    - *Attempt A (blanket union)*: take the union of vowel's AND
      scroll's independently-computed natural breaks, applied
      everywhere. Provably zero-overflow, but broke far more lines than
      necessary (~75% more lines overall) — any line where EITHER
      column's own greedy-wrap wanted an earlier break got shortened,
      producing visibly sparse 1-2-word lines on mobile.
    - *Attempt B (surgical re-break)*: only insert an extra break where
      a SPECIFIC line's scroll text would actually overflow (much more
      targeted — only 1-5% of lines touched). Better, but still visibly
      wrong: moving an entire word to a new line to fix an overflow
      that's only ever a few pixels is wildly disproportionate, and
      produces orphaned single-word "rogue" lines even where there's no
      open-paragraph reason for one. The user caught this immediately on
      a real device; the automated overflow-count test had no way to
      flag it, since by its own metric (zero overflow) attempt B was a
      complete success.
    - The pattern across both rejections: **an automated test that only
      checks "did it overflow" cannot tell you "does it look right."**
      Both attempts needed an actual screenshot on a real narrow
      viewport to reveal the problem. If touching this code again,
      get a visual on mobile width before considering it done, no matter
      how clean the numbers look.
  - Verified (final, shipped version): zero overflows across the full
    Torah at all three realistic widths, line counts at every width
    EXACTLY match the original pre-fix counts (13267/9753/7256 — meaning
    not one single line moved), full existing regression suite passes,
    visual check at desktop/mobile/print all match the original
    pre-bug-fix quality with no orphans, no sparse lines, nothing visibly
    different at all except the (invisible, sub-2px) spacing compression
    on the handful of lines that needed it.
- **Dropdown no longer shows past parshiot/holidays.**
  `rebuildDropdown()` filters `PARASHA_LISTS`/`HOLIDAY_DATA` to only
  entries `>= dateStr(toShabbat(new Date()))`, computed fresh on every
  call — so the list is naturally self-updating week to week with no
  extra state to maintain. **A first attempt added a separate pinned
  "★ This week: ..." option at the top instead of filtering** — user
  immediately called it redundant and asked for the actual filtering
  instead, which is what shipped. Manual prev/next date navigation still
  works for past dates (the filter only affects the dropdown's jump-
  list, not navigation); verified both Diaspora and Israel calendars
  correctly start at the current week's real parasha.

**Decided closed, June 2026 — not being pursued further:**

- **Setuma gap-edge residual cases: accepted as permanent, not a bug to
  keep chasing.** `pullSetumaCompanion` already exists and works in the
  common case; the remaining cases where a setuma still lands at a line's
  start/end (123/100/66 lines at 300/400/530px respectively, per
  `tests/validate-paragraph-breaks.js`) are staying as-is. No further
  word-shifting, slack-reservation, or line-breaking work planned here.
- **Glyph removal from the scroll column: will NOT happen.** The gold
  פ/ס markers stay permanently in both columns. The earlier "remove the
  glyph, rely on line-break/gap alone" end-goal (§11 history above) is
  fully abandoned, not just shelved — the glyph is the disambiguator and
  is staying.
- **Dedicated petucha+setuma test: DONE.**
  `tests/validate-paragraph-breaks.js` covers both together in one pass,
  per the ordering decision recorded above. Checks, across the full Torah
  at 300/400/530px: every petucha followed by a forced break (0
  violations), no petucha ever alone on its line (0 violations), setuma
  at a line edge (informational count, not a failure — see "accepted as
  permanent" above), and zero internal line overflow in either column.
  Run with `node tests/validate-paragraph-breaks.js`. All three widths
  PASS as of this writing (69,563 tokens, 0 tokenizer mismatches, 291
  petucha / 379 setuma markers).

**Open work, in priority order:**

1. **Paragraph style as visual line-breaking, not glyphs.** Currently
   open/closed parasha breaks (פ/ס) still render as a small gold `<span
   class="pm">` glyph inline (§2, "Paragraph markers") — that part is
   unchanged. Replacing it with physical-Torah-style visual layout,
   applied identically to *both* scroll and vowel/tikkun columns, in
   sub-steps:

   **Step 1 — DONE: open parasha (petucha, פ) forces a new line.**
   Implementation went through two versions — the second one is what
   shipped, and the difference matters if this code is touched again:
   - *First version (had a real bug, caught by the user on a live
     screenshot)*: computed vowel's natural breaks first, then unioned
     in an extra break right after each petucha marker
     (`addPetuchaBreaks`, since removed). This looked correct in
     automated testing (289/289 petucha markers followed by *a* break)
     but produced a "rogue" single-word line immediately AFTER several
     petuchot — e.g. "וַיֵּשֶׁב" alone, with the rest of that same verse
     ("יִשְׂרָאֵל בַּשִּׁטִּים...") pushed to the line after. Root cause:
     the segment after the inserted break was whatever tokens were LEFT
     OVER from the original, un-split natural line — not a fresh
     width-constrained wrap starting at that point. The existing
     overflow-style check (does every line fit) had no way to flag this,
     since the leftover segment obviously fits (it's short) — the
     automated test simply wasn't checking the right thing.
   - **Second version (shipped)**: the petucha rule is now baked
     directly into the measurement phase itself — an actual `<br>` is
     inserted right after the marker's span when building the
     offsetTop-measurable token spans (both in `renderSyncedColumns` for
     screen and `computeBreaksAtWidth` for print), instead of being
     unioned in after natural breaks are already computed. The browser's
     own line-wrapping engine then correctly continues a fresh,
     width-constrained wrap for everything after the forced break — the
     same way it already handles continuing after any other break.
     `PETUCHA_HTML` constant + the `isPetucha` check are the only moving
     parts now; no separate union/patching function exists anymore.
   Verified (second version): all 289 petucha markers in the full Torah
   still followed by a break at all three realistic widths; a dedicated
   full-Torah scan specifically for "is the line right after any petucha
   exactly 1 word" → zero everywhere; zero overflow regressions; real
   visual check on the EXACT case the user flagged (Numbers 25:1, after
   "...לְדַרְכּוֹ: פ") on screen (desktop + mobile) and in an actual
   rendered print PDF.
   **Lesson, worth repeating since it's now happened three times in this
   project (print width, vowel-vs-scroll overflow, and now this): an
   automated check that only verifies one property (here: "is there *a*
   break after every petucha") can pass cleanly while something else
   about the result still looks wrong. Get an actual visual — on a real
   narrow viewport and via the real print path — before considering a
   line-breaking change done, not just a passing test count.**

   **Still open — not yet built:**
   - **DONE since this note was written: petucha-never-alone rule.**
     `pullPetuchaCompanion(tokens, breaks, containerWidthPx, fontSpec)`
     ensures a petucha is never left as the sole occupant of its line —
     if natural wrapping would otherwise push it onto an empty line by
     itself (because the line before it was already full), the boundary
     shifts back by one token so the previous line's last word joins the
     petucha instead. Real, confirmed cases — NOT a hypothetical: 15
     instances at the actual real screen width (~350px, measured
     directly from the live site), 6 at 530px. (An earlier investigation
     in this same conversation incorrectly "found" 76 cases at a
     synthetic 300px-with-desktop-font combination that doesn't
     correspond to any real screen or print rendering — that specific
     claim was wrong and retracted; this fix is based on the corrected,
     verified-real numbers instead.) Verified: 0 lone petuchas remain at
     any of 300/350/400/530px after the fix (was 15-16 before, depending
     on width); zero overflow regressions; real visual check on an
     actual lone-petucha case (Genesis 30:34 area) on screen and in a
     rendered print PDF — the previously-stranded word now sits beside
     the petucha as intended.
     **What this is NOT**: the original idea in this TODO item described
     something more elaborate (pulling a word onto ITS OWN dedicated
     line before the petucha, preserving full block-justification on
     every resulting line). What shipped is simpler and was confirmed
     sufficient by the user after reviewing real screenshots: just
     guarantee at least one real word always accompanies the petucha — a
     petucha sharing a short line with one word is fine; a petucha fully
     alone is the only case that needed fixing.
   - **Closed parasha (ס, setuma) gap, petucha-never-alone, and the
     dedicated test are all DONE — see "Decided closed, June 2026" above
     for current status, including the explicit decision to accept the
     remaining setuma edge-of-line cases as permanent rather than chase
     them further, and to keep the gold glyphs in both columns
     permanently (the scroll-glyph-removal idea below is no longer
     planned).**

**Already done, don't redo:** tokenizer extraction, the full line-sync
mechanism for screen rendering — Side-by-Side, Either-Or, resize,
initial-load timing fix (§3), all the Hebrew-text-processing edge cases
(§2), the paseq scroll-removal fix, petucha/setuma (§11 above).

- **Verse count in aliyah headers** (Nov 2026): `aliyahSection()` shows `(N v.)` after the range, N = `verses.length`, i.e. the verses actually rendered, which is exactly the range shown (no reading in the data has more than one segment; the `' | '` split in `parseRange`/`aliyahSection` is defensive only). Book name, verse range, and count+Listen are three `.lbl-extra` (nowrap) pieces, so on phones (≤480px) the header wraps only between them, never inside "24:34-24:41", and never pushes the Hebrew label out (checked at 320/360/390 px with Genesis and Deuteronomy).

- **YouTube bot check / sign-in wall in the embed** (Nov 2026, user report): YouTube sometimes shows "Sign in to confirm you're not a bot" inside the embedded player — typically on VPNs, iCloud Private Relay, shared/university networks, or privacy browsers. The embed is a third-party frame (and youtube-nocookie on purpose), so the viewer's YouTube login on youtube.com doesn't reach it; clicking "Sign in" just opens youtube.com. We can't detect this (cross-origin iframe), so every recording also has an always-visible **"Open on YouTube ↗"** link (`youtube.com/watch?v=…`, current nusach, updated on toggle), and the credit line says to use it if YouTube asks to sign in. Don't switch to youtube.com/embed to "fix" it: it sets cookies and still fails in Safari/Firefox.

- **Arrows walk the weekday readings too** (Nov 2026): `buildChronologicalEntries()` adds one weekday stop per week: `{type:'weekday', days:[mon,thu]}` when neither day is a dated holiday/fast in the embedded data (same text on both days, so one stop, header "Mon 21 / Thu 24 Dec 2026"), otherwise a single-day stop for the free day. `loadWeekdayReading(entry)` fetches both days of a merged stop in parallel from Hebcal `/leyning`; if one of them turns out not to be a weekday reading, the header shows only the day that is. Since the Rosh Chodesh stops (below) take their days before weekday stops are built, this runtime check is only a safety net for anything Hebcal knows that the embedded data doesn't. The arrow handler writes the weekday label into the header before fetching, never `syncDropdown()` (that flashed "Shabbat <next date>" during the fetch). `refDate` ends on the day fetched, so ‹ › continue from there and the Shabbat toggle still goes to `toShabbat(refDate)`. Share links: `d=<first day of the stop>&wd=1`; old links with the Shabbat date open that week's stop. Shabbat Mincha is not a separate stop.
- **Aliyah row is one line** (Nov 2026): the colored jump chips were replaced by a `<select id="aliyahJumpSelect">` ("↓ Jump to aliyah", options "Rishon · Genesis …"), sitting next to the All Aliyot filter and the Regular Maftir checkbox. The filter hides/disables options for aliyot not shown. On phones (≤480px) the row is full width and doesn't wrap.
- **Bima tab and Either-Or** (Nov 2026): the Scroll/Tikkun view widget only exists for Tikkun Korim in Either-Or. The layout handler calls `updateFloatingToggleVisibility()` instead of showing the widget itself, and on the Bima tab the Side-by-Side/Either-Or toggle is dimmed (`.tg-inactive`, tooltip "Only affects the Tikkun Korim tab").
- Test: `tests/validate-nav-header.js` covers all three.

- **Powered by Sefaria + text license** (Nov 2026): Sefaria's developer team asked projects built on their API to show the "Powered by Sefaria" badge (David's email with developers@sefaria.org, Nov 12 2026; they also confirmed no rate limit "for now"). Footer now shows the badge (`img/powered-by-sefaria-dark.png` on light pages, `-light.png` on dark; switches with both the system scheme and the manual Light/Dark toggle, same two dark selectors as everywhere else) and credits the actual edition: the Hebrew Sefaria serves here is *Miqra according to the Masorah*, licensed CC BY-SA (checked via `heVersionTitle`/`heLicense` of `/api/texts`), and BY-SA asks for the work and license to be named, not just the website. Footer is hidden in print, so printed tikkunim carry no credit; that's unchanged. README Sources lists the same; the Help dialog skips the Sources section, so the badge HTML there never reaches `mdToHtml`.

- **Rosh Chodesh stops** (Nov 2026): every Rosh Chodesh is an arrow stop.
  - Data: `refresh_data.py` records each Rosh Chodesh item from `/leyning` and `build_rosh_chodesh()` groups consecutive same-title days into one occurrence, written to `const ROSH_CHODESH = {"<first day>": {days, title, hdate}}` in index.html (one list, identical in Diaspora and Israel). `HOLIDAY_DATA` still holds only the one generic `rosh-chodesh|Rosh Chodesh` reading.
  - `buildChronologicalEntries()` adds `{type:'holiday', key:'rc|<first day>', days, rc}`, dropping Shabbat days (Shabbat Rosh Chodesh = the parasha with its special maftir) and days another dated holiday covers (Rosh Chodesh Tevet = Chanukah). A two-day Rosh Chodesh is one stop, header "Sun 7 / Mon 8 Feb 2027" (`daysLabel()`), name "Rosh Chodesh Adar I", meta line both Hebrew dates.
  - Rosh Chodesh days count as taken when weekday stops are built, so on a Monday/Thursday Rosh Chodesh replaces the weekday reading (Feb 2027: Rosh Chodesh Sun 7 + Mon 8, weekday stop Thu 11 alone; Apr 2027: weekday Mon 5, Rosh Chodesh Nisan Thu 8).
  - `generate()` renders an `rc|…` key with the generic reading; `remapHolidayKeyToLocale()` passes `rc|` keys through unchanged; share links are `?h=rc|<first day>`. Choosing "Rosh Chodesh" in the dropdown opens the next dated stop from today (generic reading only past the embedded window).
  - Tests: `tests/validate-nav-header.js` walks Feb and Apr 2027, checks the reading (Numbers 28), the link and the dropdown.

- **Custom reading** (Nov 2026, David's request: a minyan using its own aliyah division — Sheni 28:13-15, Shlishi 28:16-19, Revi'i 28:20-22 — plus a free-text title such as "Shabbat Reading" or "Bar/Bat Mitzvah"; he asked for it to be a real feature of the online tool, not just a Bima print-out).
  - State: `state.custom = {title, aliyot:[{key, book, sc, sv, ec, ev}]}`. `generate()` checks it FIRST, before `weekdayLeyning`/`holidayKey`/Shabbat, and renders with `isHoliday = true` (ranges taken as they are — no triennial/maftir switching). `p.custom` tells `renderOutput()` to build the meta line from `customSummary()` instead of date/cycle/location.
  - Every control that picks a regular reading sets `state.custom = null`: `navigateReading()`, `loadWeekdayReading()`, the Shabbat button, the dropdown, verse lookup. If you add another way to choose a reading, add that line too, or the custom reading will silently keep rendering. `syncCustomControls()` (called from `generate()`) dims Cycle and Diaspora/Israel and clears both Shabbat/Weekday buttons while custom is on.
  - Dialog `#customReadingDialog`, wired in `initCustomReadingDialog()`. Prefill comes from `state.custom`, else from `state.lastAliyot` (the ranges `generate()` last rendered) and the header name. Validation is `parseCustomRange()` against `TORAH_VERSE_COUNTS`; the internal range string is the Hebcal format (`Genesis 28:13-28:15`) so `fetchVerses`/`parseRange`/audio matching work unchanged.
  - Title suggestions are tap-to-fill chips (`#crSuggest`), not a `<datalist>`: on Chrome for Android a datalist input gets a dropdown arrow but only lists entries matching what's already typed, so with a prefilled title it looked like a dropdown that doesn't open (David's screenshot, Nov 2026). Don't switch back.
  - Keys: `1`–`20` and `maftir` (`ALIYAH_ORDER`). `8`–`20` are labelled Hosafah 1–13 / הוספה א׳–י״ג (David asked for more than eight aliyot). Header colors for them come from `aliyahColor()`, which reuses the palette from Rishon on (8 → Rishon's color) so neighbours differ. **Every place that walks aliyah keys must use `ALIYAH_ORDER`/`ALIYAH_NUMS`, never a literal `['1',…,'7']`** — the literal lists had been silently dropping Hebcal's one real `8` (Israel, Simchat Torah on Shabbat: `8` = Genesis 1:1-2:3) from the live site, in `generate()`, `renderOutput()`, the Bima-only renderer, the aliyah filter, `rangesForOccasion()` (full-year tikkun) and `assignBreaksToAliyot()`. Fixed in the same PR; the custom-reading test checks that reading. 
  - **Chatan Torah / Chatan Bereshit labels** (David, Nov 2026): labels come from `aliyahLabel(key, range)`, not `LABELS[key]` directly. On Simchat Torah (not Erev Simchat Torah) the two honours are named by passage, whatever their number: the aliyah ending at Deuteronomy 34:12 is Chatan Torah / חתן תורה (Diaspora 6 = 33:27-34:12, Israel-on-Shabbat 7 = 34:1-12), the one reading Genesis 1:1-2:3 is Chatan Bereshit / חתן בראשית (Diaspora 7, Israel-on-Shabbat 8). Used by the aliyah header (both tabs), the Jump dropdown and the aliyah filter. Regular Shabbatot, incl. Parashat Bereshit, are unaffected (the rule checks `state.holidayKey`). Matching by passage, not key, is deliberate: the two calendars number these aliyot differently. Triennial mode changes nothing here (holidays always render the holiday reading). **Custom readings** use the passage alone, because there is no date: an aliyah ending at Deut 34:12 is Chatan Torah (only ever read on Simchat Torah); an aliyah starting at Genesis 1:1 is Chatan Bereshit only if the same custom reading also has a Chatan Torah aliyah (otherwise it may be a Bar Mitzvah's own division of Bereshit). `state.holidayKey` can still be set while a custom reading is shown, so the custom branch must not look at it — tested. The custom form shows the same names live: `relabel()` in `initCustomReadingDialog()` rewrites the text of each row's selected aliyah option via the shared `chatanLabel()` on every range/book/slot change and row add/remove (other options keep their slot names, so choosing a slot works as before). On phones (≤480px at dialog-row creation) the book select shows Gen/Ex/Lev/Num/Deut so "Chatan Bereshit" fits at 360px; at 320px the aliyah select shrinks and truncates.
  - Labels "Hosafah 1" / "הוספה א׳" use a non-breaking space so the number never splits off at phone widths. Don't use `white-space:nowrap` on `.lbl-en`/`.lbl-he` instead: "Chatan Bereshit" + "חתן בראשית" don't fit one line at 360px and the Hebrew got clipped; they need to wrap between words.
  - Link: `ct` (title) and `cr` (`2_Genesis.28.13-28.15,…`); `il`/`mode`/`maftir` are left out. `decodeCustom()` drops any invalid part of a hand-edited link and falls back to the normal view if nothing valid is left.
  - **Titles are user input:** `renderOutput()` now escapes the title for every reading (harmless for Hebcal titles), and the header name uses `textContent`. The test types `<b>X</b>` as a title.
  - Header layout side effect: a third button made the dropdown's intrinsic width (its longest option) squeeze the reading's name onto 3–4 lines on desktop ("Sukkot Final Day (Hoshana Raba)"). Above 680px the name now takes its content width (max 22rem) and the dropdown the rest (min 12rem). Phone labels became "🔍 Verse" / "📅 Full year" / "✏️ Custom" so all three fit one row at 360px.
  - Test: `tests/validate-custom-reading.js` (prefill, five kinds of bad input, the real three-aliyah case in both tabs, headers/counts/meta, dimmed toggles, link round trip in a fresh page, hand-edited link, edit flow, leaving via Shabbat/arrow/dropdown, print header, 360px fit). In CI since Nov 21 2026.

- **Congregation-repeat ("blue") audit and fix** (David, Nov 22 2026: "only fast days! check book!").
  - What was wrong on `main`: (1) `injectCongregationMarkers()` only compared chapter:verse and gated on the aliyah's FIRST chapter being 32 or 34 — any book. So Genesis 32:12 and 34:6-9 (Vayishlach, full and triennial), Deuteronomy 32:12 (Ha'azinu), Numbers 32:12 (Matot-Masei) and Deuteronomy 34:6-9 (Israel Simchat Torah) were blue with the "read aloud first by the congregation" note; Ki Tisa and Israel's Pesach Chol HaMoed (Exodus 34:1-10) were partly blue, inconsistently (an aliyah containing 32:12 but starting in ch. 31 wasn't). The split helpers fell back to coloring the WHOLE verse when the word wasn't found, which is why those other books got whole blue verses. (2) The Bima Tikkun wrapped the words in `.cong-verse-bima`, a class with no CSS — the note showed, the words were plain ink — and repeated the verse number at every mid-verse split ("12 12", "7 7", "9 9"). (3) 34:6 was blue from וַיַּעֲבֹר; the congregation starts at ה׳ ה׳ (after וַיִּקְרָא).
  - Now: `isVayechalReading(ranges)` decides per READING (not per aliyah): every aliyah in Exodus 32:11-14 or 34:1-10 and one starting at 32:11. In the data that is exactly the nine fast readings (four minor fasts × Shacharit + Mincha, Tisha B'Av Mincha) — the test scans all 413 readings. It is computed in `renderOutput()` and in the full-year tikkun from the same `aliyotData`, and passed to `aliyahSection(…, congActive)`; `injectCongregationMarkers(verses, book, congActive)` also requires `book === 'Exodus'`. A custom reading that divides Vayechal differently gets blue; a custom Ki Tisa piece doesn't.
  - 34:6 span has `fromWord:'ויקרא', fromAfter:true`. Word-not-found now colors nothing (never the whole verse).
  - Bima: `.cong-verse-bima` shares the `.cong-token` color rules (light, dark, trope-mode tint, print with `print-color-adjust:exact`), and `buildBimaFlow` suppresses a repeated `ch:v` number. Don't call `markCongTokens()` in `buildBimaFlow` to get that: it nulls `verseNum` at splits, and Bima's own loop counts pseudo-verses by `verseNum`, so its `congByIdx` would misalign.
  - Test: `tests/validate-congregation.js` (data scan; exact blue words in both tabs for Shacharit, Mincha and Tisha B'Av Mincha, color, no repeated verse numbers; no blue or note on Vayishlach, Ha'azinu, Matot-Masei, Ki Tisa, Simchat Torah Israel, Pesach Chol HaMoed Israel; custom readings). In CI since Nov 22 2026.

- **Full-Year Tikkun (Bima), in the app** (built 9 Sep 2026, documented Nov 2026): `#yearTikkunDialog`, opened by "📅 Full year". Code starts at `// ── FULL-YEAR TIKKUN (BIMA)` in index.html. One long printable Bima document for a Hebrew year, built entirely client-side with the same `fetchVerses()`/`aliyahSection()` as the single-occasion view, so text, tokenization, trope colors and congregation blue are identical.
  - Years: `availableHebrewYears()` offers only years whose Rosh Hashana I AND the next one are both in `HOLIDAY_DATA` (`findHebrewYearBoundaries()` matches any "Rosh Hashana I" key variant). A trailing half year is never offered.
  - Holidays: `HOLIDAY_FAMILIES` groups entries into checkboxes (`match`, `default`); "Reset to suggested" restores the defaults (weekday Chol HaMoed and Chanukah days 2-6 off). The minor fasts' Mincha is merged into their Shacharit entry (byte-identical text), not a choice; Tisha B'Av stays two entries.
  - Cycle (`#ytMode`) applies to Shabbat readings only; holidays always use the holiday reading. `rangesForOccasion()` returns the aliyah ranges per occasion and must walk `ALIYAH_ORDER` (see the custom-reading entry).
  - Weekday: one extra live `/leyning` lookup per week. With Shabbat on and Full Kriyah, the weekday breaks are drawn inside Rishon as gold diamonds (`.weekday-break`: the first two breaks numbered, the third unnumbered); otherwise weekday readings get their own pages.
  - Bima view only: Tikkun Korim would need the async column-sync pass for every occasion.

### Lessons and practices (Nov 2026)

- **Running `refresh_data.py` by hand:** use `--start/--end` to rebuild the current window without moving it (`python refresh_data.py --start <first date in the data> --end <last>`). Then diff the embedded data before committing: Hebcal changes `torah` summary strings over time (Nov 2026: Chol HaMoed summaries, and an "Ecclesiastes" appended to some Israel Sukkot summaries). Don't let that churn ride along in a feature PR; keep it for the scheduled refresh or its own PR.
- **New arrow stop types** go into `buildChronologicalEntries()` only, as `{date, type, key?, days?}`. Dates a stop occupies belong in its `days`, because the weekday builder treats every `days` entry of a holiday-type stop as taken. `currentEntryIndex()` must be able to find the stop again from `state`, or the arrows fall back to week jumps.
- **Never call `syncDropdown()` before an async fetch.** It writes "Shabbat <date>" into the header and that shows for the length of the request. Write the target's own label (`daysLabel()`) and name first, then fetch.
- **Date-dependent tests:** don't hard-code "the next X from today". Derive the expectation from the embedded data in the page (as the dropdown Rosh Chodesh check does), and pin walks to fixed dates inside the data window.
- **Flash checks:** the nav test records every value of `#dateDisplay` with a MutationObserver during a transition; add the same check for any new stop type.

- **Link to the Verein's website** (Nov 2026): the footer says "A project of Kahal Masorti e.V." linking to https://www.kahal-masorti.de/ (the main site is on .de; Tikkun stays on .org), and the Impressum name links there too. Part of helping the main site rank for its own name.

- **Link previews per reading** (Dec 2026): preview crawlers don't run JavaScript, so `functions/index.js` (Cloudflare Pages Function, `/` only) rewrites the og:/twitter: tags from the query string; logic in `share-card.mjs`, test `tests/validate-share-card.js` (Node only, no browser).
  - It reads `PARASHA_LISTS`, `HOLIDAY_DATA` and `ROSH_CHODESH` out of `index.html` as text: `const X = {`, then one line per locale. Changing that layout breaks the cards (the page itself still loads; the test catches it).
  - A new URL parameter that changes the reading in `syncUrl()`/`init()` needs the same in `shareCard()`.
  - `og:url` must carry the query, or Facebook shows the start page's card. Apps cache cards, so an already shared link can keep the old one for a while.
  - Local check with the function running: `npx wrangler pages dev .` (a plain static server doesn't run it).

- **Shabbat links always carry `mode` and `maftir`** (Dec 2026): both used to be left out at their defaults, and `init()` then kept the recipient's `localStorage` values, so a Triennial link opened in Full Kriyah (other verses) for someone who last used that. On a Shabbat link a missing value now means Triennial / Regular Maftir off. General rule: a URL parameter whose setting is also saved in `localStorage` must never be omitted "because it's the default". Test: `tests/validate-share-links.js` (stubbed network).
- **Card pictures** (Dec 2026): `img/cards/<slug>.png`, `weekday-<slug>.png` for weekday readings; built by `scripts/build-card-images.js` from `scripts/card-names.json` (names from `@hebcal/leyning`, 2026-2059, both locales), which also writes `card-images.mjs`. A reading without a picture gets `og-image.png`. No rebuild needed after a calendar refresh.
  - Weekday readings between the last parasha and Simchat Torah are **Vezot Haberakhah**, not Bereshit; it isn't in `PARASHA_LISTS`, so `weekdayCard()` handles it.
  - `refresh.yml` runs `validate-share-card.js` before committing new data, because the bot's push doesn't trigger `test.yml`.
