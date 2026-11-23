# Rate Sheet: design direction

Working title, kept in `src/lib/brand.ts` so it can be renamed in one line.

Reading this as: a reference-rate tool for people sending, spending, or receiving money across borders, in a printed foreign-exchange desk style, dial ENERGY 2 / RHYTHM 3 / MOTION 2.

## Why this exists

The market leaders (XE, OANDA, Wise) all sell something next: transfers, cards, accounts. This site sells nothing, so its identity is the reference number itself: dated, sourced, and readable. The design borrows from a printed rate sheet at a bank counter, not from a SaaS landing page.

## Dials

| Dial | Value | Consequence |
|---|---|---|
| ENERGY | 2 | Confident masthead and type, no shouting. One accent, used at the active control and links. |
| RHYTHM | 3 | Hero is asymmetric (prose left, instrument right); the pair section is a wide chart beside a narrow list; the rate sheet is a dense full-width table; the method section is text only. No repeated section template. |
| MOTION | 2 | 150 to 250ms transitions on state changes, a chart line that draws once, a 220ms count transition on the result. All disabled under `prefers-reduced-motion`. |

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
