# Marks

Every mark here is a local file. Nothing is hotlinked, so a rate row renders at
the same speed as its text and keeps rendering offline once cached.

## Layout

| Path | What it holds | Count |
|---|---|---|
| `../flags/{cc}.svg` | Country flag for an ISO-3166 alpha-2 code, 4:3 | 180 |
| `coins/{code}.svg` | Logo for a digital asset, keyed by the API code | 123 |
| `metal/{code}.svg` | Gold, silver, platinum, palladium bullion mark | 4 |
| `unit.svg` | Globe for units of account (XDR, XCG, SPL, CLF, USN and peers) | 1 |

Codes without a published mark get a monogram tile drawn in CSS by
`src/components/CurrencyMark.tsx` (nine long-tail coins at present: BAKE, BUSD,
CVX, FTT, INJ, NFT, OKB, USDP, WOO). New codes the API adds later get the same
treatment, so the picker never shows a broken image.

Which code is which is decided in `src/lib/units.ts`: metals, units of account,
flag countries and the set of codes that have a coin mark.

## Sources

- **Flags** — [flag-icons](https://github.com/lipis/flag-icons), MIT, 4:3 artwork.
  Country flags themselves are public domain. Files were copied for the 180
  countries this project needs, then minified with SVGO.
- **Coins** — [web3icons](https://github.com/0xa3k5/web3icons), MIT (119 marks,
  including TON from the networks set) and
  [cryptocurrency-icons](https://github.com/spothq/cryptocurrency-icons), MIT
  (AMP, BTT). Coin logos are trademarks of their projects and are used here only
  to identify the asset.
- **Monochrome coin marks** — 21 logos are a single white or black glyph with no
  badge of their own. They were given a circular backdrop (ink behind white
  glyphs, paper behind dark ones) so they stay legible in both themes.
- **Metals, unit, monogram** — drawn for RateNova in the same flat, two-tone
  style as the rest of the sheet.

Neither icon package is a dependency at runtime or in `package.json`: the files
were vendored, not imported.
