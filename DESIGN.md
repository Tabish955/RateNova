# ratenova: design direction

The name, tagline and asset paths live in `src/lib/brand.ts`.

Reading this as: a reference-rate tool for people sending, spending, or receiving money across borders, in a printed foreign-exchange desk style, dial ENERGY 2 / RHYTHM 3 / MOTION 2.

## Why this exists

The market leaders (XE, OANDA, Wise) all sell something next: transfers, cards, accounts. This site sells nothing, so its identity is the reference number itself: dated, sourced, and readable. The design borrows from a printed rate sheet at a bank counter, not from a SaaS landing page.

## Dials

| Dial | Value | Consequence |
|---|---|---|
| ENERGY | 2 | Confident masthead and type, no shouting. One accent, used at the active control and links. |
| RHYTHM | 3 | Hero is asymmetric (prose left, instrument right); the pair section is a wide chart beside a narrow list; the rate sheet is a dense full-width table; the method section is text only. No repeated section template. |
| MOTION | 2 | One curve and three lengths, held as tokens (`--ease`, `--dur-1` to `--dur-3`): 140ms for colour, 200ms for a panel, 260ms for the rail. A chart line that draws once, a 220ms count transition on the result. All disabled under `prefers-reduced-motion`. |

## Identity

The mark is the product's one metaphor: a rate tick rising into a nova. Three
shapes, no more — an ink tile, a paper line with two bends, a four-point mint
star where the line is heading.

- **Tile, not a glyph.** A filled rounded square holds up at 16px (favicon, tab)
  and at 64px (social card) without a second drawing.
- **The star is the only mint in the identity.** On the site the mark is drawn in
  theme tokens: ink tile and paper line in light mode, inverted in dark mode,
  with the spark switching to deep green so it never disappears into a cream tile.
- **Wordmark is the site's own typeface.** "ratenova" in Newsreader 500, tracking
  -0.012em, lowercase. `public/logo.svg` carries it as outlines, so the lockup
  never depends on a font being installed; the masthead sets it as live text for
  crisp rendering and accessible selection.
- **Files:** `mark.svg`, `mark-inverse.svg`, `logo.svg`, `logo-inverse.svg`,
  `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`,
  `icon-512.png`, `og.png`, `site.webmanifest`.

## Marks in data

- Every code carries a mark: flag for a currency, logo for a digital asset,
  bullion bar for a metal, globe for a unit of account, monogram tile when
  nothing is published.
- Marks are sized to the type they sit beside: 18px in dense table rows, 24px in
  the picker, 32px on the converter's currency control. Flags keep 4:3 and a
  hairline ring; coin marks are cropped to a circle; metals and units are not.
- All marks are local SVG. No third-party request, no broken image, no CDN
  dependency in a data row.
- Monochrome coin logos get a backdrop disc so they survive both themes.

## Small mechanics that do the work

- **Steppers on hover.** The amount field grows two 26px arrows only when the row is hovered or focused. They never take space from the figure, and the step scales with the magnitude so a nudge always feels proportional.
- **A command palette, not a search page.** `⌘K` or `/` opens one dialog over any page: codes, names, pairs, destinations. Results are ranked by what was typed, and the footer states the three keys that matter.
- **Since your last visit.** Stored per pair, written once per visit, shown as a signed percentage beside the date. It is personal history the tool already has, not a new data source.
- **A printed slip.** Print styles hide the site and print one slip: mark, pair, amounts, rate, date, caveat. It is the tangible version of the product's claim.
- **The rail, not a floating bar.** The masthead is the page's one fixed piece of furniture: opaque paper, a hairline under it, six pixels of condensation once the page has moved. No blur, no shadow, no transparency, because a printed sheet does not float. On a phone it lets go and scrolls away, since wrapped to two rows it would cost a sixth of the screen. Anchors carry a scroll margin so `#fuel-credits` lands under the rail rather than behind it, and print sets it back to static.
- **A chart you can drive.** The plot takes focus. The pointer scrubs it, the arrow keys walk it a day at a time, Home and End go to the ends, Escape puts the ruler away, and a live region speaks the rate and the date the pointer would have shown. It is the same readout by another hand.

## The readout

- Sits under the chart, left column, inside a hairline panel with a 3px accent
  edge. It reads as a note clipped to the chart, not a card in a grid.
- Type: the news serif at 1.04rem, 64ch measure. It is prose about numbers, so it
  uses the prose face.
- A tag states where the sentence came from: "From the rate file" or "Written by
  the model". The numbers underneath are always computed from the file, never
  from the model.
- The arithmetic version appears immediately; a model answer replaces it when it
  arrives. Nothing is blank, nothing spins in place.

## Palette

Two neutrals and one accent. Green is the banknote/settlement green; red exists only as a status colour for a falling rate, never as decoration.

| Token | Light | Dark | Reason |
|---|---|---|---|
| paper | `#F4F0E6` | `#12110D` | Warm newsprint reads as printed reference material, not a blank app canvas. |
| surface | `#FBF8F0` | `#1A1913` | Half a step lighter so the converter reads as a sheet laid on the page. |
| ink | `#16130D` | `#F1EBDD` | Near-black warm ink, 14:1 on paper. |
| ink-soft | `#5B5446` | `#B4AC99` | Secondary text at 6.6:1, still AA at 14px. |
| rule | `#D9D2C0` | `#2E2C24` | Hairlines only, the ruling of a ledger. |
| accent | `#0C5C46` | `#79C4A6` | Deep bank green for action and emphasis; 9.8:1 with paper text. |
| up / down | `#1B6B4F` / `#A33B2A` | `#79C4A6` / `#E08A72` | Direction of a rate change, functional only. |

## Typography

- **Newsreader** for the wordmark, headings, and the converted figure. Reason: a news serif with optical sizes; the numbers look typeset rather than computed, which fits a rate sheet. It carries the identity, so it appears only where it matters.
- **Libre Franklin** for interface text, labels, and tables. Reason: Franklin Gothic is the American newspaper and financial-table face; tall x-height and true tabular figures keep rate columns aligned.
- No monospace anywhere. Monospace would say "terminal", and this product is a printed sheet, not a console.
- Labels are small caps at 0.72rem with 0.06em tracking, used only for column and field labels, never as decorative eyebrows.

## Composition

- **Masthead + rate strip**: wordmark, three real destinations, a theme control, then a strip of dated reference rates. The strip is the identity motif: a ruled band of pairs that repeats at the top of every page.
- **Hero**: prose and the converter sit side by side on desktop, prose first. The converter is the single focal point: bordered sheet, ruled fields, square corners.
- **Pair section**: chart at roughly 3:2 against a narrow compare list, so the page is never a grid of equal cards.
- **Rate sheet**: a dense table with real columns. Tables are content, not cards.
- **Method**: plain text, two columns, no icons, no cards. Sources and limits stated in full sentences.
- **No** bento grid, no feature cards, no testimonials, no stats bar, no pricing columns, no FAQ, no gradient, no glass, no shadows, no stock illustration.

## Components

- Radius system: documents and panels are square; only small controls get 2px. Nothing is a pill.
- The currency picker is a native `<dialog>`: search, grouped list, arrow key navigation, Escape to close.
- Data views carry three states: loading (ruled skeleton with reserved height), empty (a note inside a dashed rule), error (note plus a retry control).
- Direction is shown with a caret and a signed percentage, never colour alone.
- Focus: 2px accent outline offset 2px on every control, plus a 2px accent underline on the amount field when focused.
- Type finishing: headings balance their lines and ask the serif for its optical size; prose uses `pretty` so the last line is not left with one word. Figures are tabular wherever they are compared.
- Contrast: `prefers-contrast: more` firms the same palette one notch instead of maintaining a second theme.

## Voice

- Short declarative sentences. The system states what the number is and what it is not.
- Never claim "live", "real time", or "best rate". The source publishes once a day.
- No em dashes, no exclamation marks, no marketing adjectives.

## Decisions log

| Decision | Reason |
|---|---|
| Paper background instead of white | Reads as reference material, and keeps the page from looking like every SaaS canvas. |
| Serif for figures, sans for labels | The figure is the content; the interface recedes. |
| Hairline rules instead of cards | Tables and ruled bands express the data without inventing containers. |
| Green accent only | One accent at the action and the active tab; it stays meaningful. |
| Dated rate line under the converter | The date is the honest part of a reference rate, so it sits next to the result. |
| Chart beside a compare list | Two different questions (trend, alternatives) get two different shapes, not two cards. |
| Theme control is text, not an icon | A two-state label is unambiguous to screen readers and needs no icon set. |
| Square tile mark, not a letterform | A letterform needs a second drawing at small sizes; a tile with a tick and a star holds at 16px. |
| Flags as local SVG, not a flag CSS font | 180 files instead of 271 stylesheets, no icon-font text fallback, and only the visible rows request anything. |
| Monogram fallback instead of a generic coin | A generic coin would claim an asset has a published logo. Initials are honest and stay legible. |
| Readout shows arithmetic before prose | The page is useful the moment the chart resolves, whether or not a model is configured. |
| Default amount is 1, not 100 | A reference tool starts at one unit of the thing; the stepper and the keypad take it from there. |
| Chart line smoothed, fill gradient | A daily series is a shape, not a staircase; the gradient carries the eye to the latest value without inventing data. |
| Daily-move strip under the chart | The window's change hides its volatility; the strip shows both in one glance. |
| Source name kept out of the interface | The claim is the date and the method, not the vendor. The maintainer record stays in the README. |
