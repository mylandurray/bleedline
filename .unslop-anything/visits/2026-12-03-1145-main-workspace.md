Dr. Unslopovich's diagnosis
Verdict: Not ready for keyboard, dark-mode, or narrow-screen users — the drop zone and all segmented toggles vanish from keyboard navigation, and the workspace overflows off-screen below 800 px and at 200% zoom.
Stack: Plain HTML, CSS, and vanilla JS web app (`src/index.html`, `src/bleed.js`, built into single-file `Bleedline.html` with `pdf-lib` and `pdfjs-dist`).
Reviewed: Web app with source — main workspace (empty drop state, loaded 2-page PDF preview, and first-run "What's new" modal); top tasks: drop a PDF/image to add bleed + trim marks, adjust bleed/trim settings, preview and download. Reviewed from running app at 375, 768, 1280, and 1920 px (light & dark) and 200% zoom (640 px), plus source code and detector.
Score: 17/24 Outpatient  Task path 3 · Truth 4 · Native fit 2 · States 3 · Access 1 · Specificity 4
Performance: Not profiled. Static lead: `src/index.html:663,708` runs `Bleedline.addBleed` (PDF assembly) and `hideSeams` canvas pixel loops on the main thread, which may stutter the UI on large multi-page print PDFs.

Critical
- `src/index.html:173,811` The empty-state drop zone (`#drop`) is a clickable `<div>` with no `role`, `tabindex`, or key handler, while `+ Add files` (`#addBtn`) is hidden until a file exists (`src/index.html:107`). Keyboard-only and screen-reader users have no way to add a first file. -> Make `#drop` a `<button type="button">` (or place a real `<button>` inside it) so Tab + Enter/Space opens the file picker.
- `src/index.html:59,136-139,145-148,184-187` `.seg input { display: none; }` removes all three segmented radio groups (`Mirror / Stretch`, `Auto / Custom`, `1 page / 2 pages`) from the accessibility tree and keyboard focus order. Keyboard and screen-reader users cannot switch bleed mode, custom trim, or spread layout. -> Visually hide `.seg input` with `position: absolute; opacity: 0; width: 1px; height: 1px;` instead of `display: none`, and style `.seg label:has(input:focus-visible)`.
- `src/index.html:613-621` File list rows (`.item`) are clickable `<div>`s (`entry.el.onclick = () => select(entry)`) with no keyboard access, so keyboard users with multiple files cannot switch which file is previewed or edit its custom trim. -> Make the filename a `<button type="button">` with `aria-current="true"` on the active file, keeping `Download` and `Remove` as sibling buttons.
- `src/index.html:32-33,72,95,403` Severe horizontal overflow below 800 px and at 200% zoom (measured 475 px overflow at 375 px wide, 82 px at 768 px, and 626 px at 640 px / 200% zoom). `main` uses `grid-template-columns: 1fr` (`minmax(auto, 1fr)`), `.work` lacks `min-width: 0`, `#pvBar` does not wrap, and rendered `<canvas>` elements keep fixed pixel widths that prop the grid open so `ResizeObserver` never shrinks `#pvPages`, pushing `Amount`, `Stretch`, `Custom`, `Weight pt`, `Download`, and `Open full view` off-screen. -> Use `minmax(0, 1fr)` on `main`, add `min-width: 0` on `.work` and `.sidecol`, add `flex-wrap: wrap` on `#pvBar`, and constrain `#pvPages canvas` (`max-width: 100%; height: auto;`) so resizing shrinks the preview cleanly.

Noticeable
- `src/index.html:13-14,64-65` Dark-mode contrast failures: primary buttons (`Download`, `Got it`, `Use`) render `#fff` on `#4c94f0` at 3.09:1 (fails 4.5:1 AA for 14 px text), and `--err` (`#c0392b`) is not overridden in dark mode, falling below 3:1 against `#1e222a` panels. -> Darken dark-mode primary button fill or set `--accent-ink: #0c1420` in dark mode, and lighten `--err` in dark mode (e.g., `#f2746b`).
- `src/index.html:889-896` The "What's new" modal opens automatically on a brand-new user's very first visit (`i < 0 ? NOTES.slice(0, 1)`), interrupting the core drop-a-file task with release notes for a tool they have not used yet. -> When `localStorage` has no `bleedline.newsSeen`, store `NOTES[0].id` silently and only show the modal to returning users after an update.
- `src/index.html:615` The remove button (`<button class="rm" title="Remove">✕</button>`) exposes `"✕"` as its accessible name without naming the file, and removes the file immediately with no undo. -> Add `aria-label="Remove <filename>"` (and consider a brief undo option).
- `src/index.html:8-15,62-63` Missing `color-scheme: light dark` on `:root` (native scrollbars and number spinners stay light in dark mode) and no explicit `:focus-visible` style in the palette. -> Add `color-scheme: light dark;` on `:root` and `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }`.
- `src/index.html:137-147,204` Setting explanations ("Hover over an option for a short explanation") rely solely on native `title` attributes, which are inaccessible on keyboard and touch. -> Pair non-obvious options with brief inline descriptions or focus-accessible hints rather than hover-only tooltips.
- `src/index.html:663,708` (Suspected performance) `Bleedline.addBleed` and `hideSeams` run synchronously on the main thread; large multi-page print PDFs may freeze input while re-processing. -> Move PDF assembly to a Web Worker if profiling shows long tasks.

Minor
- `src/index.html:42-44` Detector hit (`tracked-caps-label`): `<legend>` headings (`BLEED`, `TRIM SIZE`, `TRIM MARKS`) are 11 px tracked uppercase, creating an awkward case jump in `TRIM SIZE · sample-a5-flyer.pdf`. -> Use 12 px sentence-case semibold legends without letter spacing.
- `src/index.html:114` `#news { width: 520px; }` exceeds a 375 px viewport. -> Use `width: min(520px, calc(100vw - 32px));`.
- `src/index.html:19-20` The amber `#notice` banner ("The preview is a guide only…") appears even before any file is loaded. -> Show `#notice` only when `body.has-files` is set.
- `src/index.html:53-54` Number inputs are 14 px, which triggers iOS Safari auto-zoom on focus if used on a phone. -> Use 16 px font-size on inputs at `@media (max-width: 800px)`.

Worth keeping
- Domain-specific print-room identity: opens directly to controls and drop zone with zero marketing hero, fake stats, or template chrome.
- Header size chain (`Artwork 105 × 148 mm → Trim 105 × 148 mm → With bleed 111 × 154 mm`) gives immediate, truthful prepress feedback.
- Honest, actionable print warnings (missing TrimBox, hairline edge gaps, PDF/X preflight reminders) and thorough states (`Processing…`, `Updating…`, `Needs a dpi`, invalid-field red outline).
- Crisp two-page PDF.js spread preview on a neutral `#525659` pasteboard with registration trim marks and *Open full view* for inspecting the exact output PDF.
- Light-mode contrast passes 4.5:1 across all visible text, and native `<dialog>` / `<fieldset>` elements are already in place.

Not checked
- Performance not profiled (main-thread timing on large multi-page PDFs is a static lead only).
- `Bleedline.html` (generated bundle, >1M chars) was not scanned by the detector; `src/index.html` and `src/bleed.js` were scanned instead.
- Multi-file list interaction, missing-DPI prompt (`NEED_DPI`), invalid-input error state, and Help dialog were checked in source code only (not exercised live in the browser).
- Actual screen-reader speech output (VoiceOver / NVDA) and physical mobile touch/zoom behavior were not tested; findings are from accessibility tree and viewport emulation.
