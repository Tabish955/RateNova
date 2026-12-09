# Fuel source coverage

What we actually read, what we only know about, and what the difference looks like in
numbers. Written after an audit of the live store rather than from memory of the code.

Measured on the production database (`fqobirkccdwczogeamvj`, `fuel_prices`, `is_current`)
on 8 December 2026, before this pass:

| Source | Rows | Countries | Category | What it really is |
| --- | --- | --- | --- | --- |
| `openvan` | 679 | 180 | E | One private aggregator, CC BY 4.0, mixing official bulletins and station medians |
| `oilprices-pk` | 4 | 1 | B | A private project transcribing OGRA notification PDFs, document id kept |
| `autoones-pk` | 2 | 1 | B | A private site republishing the same notices, no document id |

So: **0 of 180 countries had a government or regulator publishing the figure we read**.
Pakistan had the strongest evidence — two independent transcriptions of the regulator's own
notices — and the label "officially verified" was defensible in substance but was being
earned by a transcription, not a feed. Everything else was one aggregator's opinion.

That is the honest starting point, and it is why the categories below exist separately
from the verification status. A price can be the government's number and still arrive
through a copyist.

## The five categories

| | Meaning | Can a country be "verified" on this alone? |
| --- | --- | --- |
| A | A government or regulator publishes the price or the national dataset itself | Yes |
| B | A government publishes the figure; an outside party collects the observations or transcribes the notice | Yes, with the qualifier shown |
| C | An authorised system publishes station-level data | Only with a documented calculation and coverage statement |
| D | An independent source, kept to corroborate an official one | No: it corroborates, it does not establish |
| E | One private aggregator, nothing to check it against | No: labelled single-source |

## Added in this pass

| Country | Source | Category | Endpoint | Fetch | Licence |
| --- | --- | --- | --- | --- | --- |
| Malaysia | data.gov.my (Ministry of Finance) | A | `storage.data.gov.my/commodities/fuelprice.csv` | CSV, weekly, back to March 2017 | CC BY 4.0 |
| New Zealand | Commerce Commission fuel price monitoring | B | newest `Fuel-price-monitoring-Data-to-<date>.xlsx` on `comcom.govt.nz` | XLSX, fortnightly, 31 KB | CC BY 4.0 NZ |

Both are read on every sweep, parsed by `src/lib/fuel/providers/{my-data-gov,nz-comcom}.ts`,
and pinned by `src/test/fuel-official-sources.test.ts` against the real file shapes. The
spreadsheet is read by `src/lib/fuel/xlsx.ts`, a zip-and-XML reader of about 170 lines
written for this, because a general XLSX library would add a dependency and weight to a
function that has a 12 second budget.

Three distinctions the adapters keep, because the files themselves make them:

- **Malaysian diesel is not one price.** The file carries `diesel` (Peninsular Malaysia) and
  `diesel_eastmsia` (Sabah and Sarawak) separately. The Peninsular figure is published, with
  the region in its grade string; the East Malaysian figure is named in the source note. One
  number pretending to be national would be a quiet lie.
- **Malaysian subsidy programmes are not the pump price.** `ron95_budi95`, `ron95_skps`,
  `diesel_skds` and `diesel_budi` are rates for eligible groups. They are not read.
- **New Zealand is an average, not a regulated price.** It is stored as
  `national_average`, its provider is `official: false`, and it can never outrank a
  regulated figure in a conflict. The Commission's own note on the figure says what it is:
  a national mean of crowd-sourced station prices, inclusive of excise, ETS and 15 per cent
  GST, revised retrospectively. It is an official publication of a market average, which is
  exactly the distinction between categories A and B.
- **The Commission's spreadsheet is a long table, not a wide one.** One row per day and
  fuel: `DATE | FUEL_TYPE | REFINED_COSTS | RETAIL_PRICES_AVG`. Only the retail column is
  read; the refined cost on the same row is an input cost and is refused by name. Dates are
  day/month/year, which is read as written rather than guessed.

### Why New Zealand changed source

MBIE's weekly CSV was the first choice and it is no longer readable. Around 20 May 2026
`mbie.govt.nz` put its whole domain behind an Imperva JavaScript challenge: the deployment
gets a 403 and a browser gets a 200, and the data.govt.nz and figure.nz copies sit behind
the same wall. The sweep records that failure rather than hiding it, and `nz-mbie` is now a
blocked row in the registry with the reason. Solving a bot challenge is not something this
project does.

The Commerce Commission is the fuel regulator under the Fuel Industry Act 2020 and
publishes the same national picture fortnightly as a 31 KB spreadsheet with no wall in
front of it. That is the source being read, and it is live: Regular 91 3.217, Premium 95
3.403 and diesel 2.954 NZD per litre for 24 November 2026, taken from the workbook's own
rows and stored with that observation date.

Reading that workbook took four attempts, each one told by the ledger rather than by guess:

| What production said | What it meant |
| --- | --- |
| `unrecognised sheet layout, first rows:  |  | 197.4 | 258.7` | The parser expected a wide table; the file is a long one |
| `no worksheet carried the price table: xl/worksheets/sheet1.xml` | Only one sheet was found, because parts were matched by the name `sheet<n>.xml` |
| `no worksheet carried the price table: sheet1` | The single sheet did exist; every string in it was empty |
| `ok: true, records: 3` | The shared-string part was prefixed too, and nothing was resolving strings until that prefix came off |

The workbook prefixes every element with `x:`. Stripping the prefix from the worksheet but
not from its shared strings made every date, fuel label and heading an empty cell while the
numbers survived, which looked exactly like a sheet with no table in it.

## The European Union, twenty-seven countries at once

| Country group | Source | Category | Endpoint | Fetch | Licence |
| --- | --- | --- | --- | --- | --- |
| 27 member states | EC Weekly Oil Bulletin (DG Energy) | A | `energy.ec.europa.eu/document/download/264c2d0f…_en` | XLSX, weekly, ~17 KB | Public access, no explicit licence |

This is the largest single jump available and the reason the spreadsheet reader was written
first. One small workbook carries Euro-super 95, automotive gas oil, heating gas oil and LPG
motor fuel for every member state, in EUR per 1000 litres, dated the Monday the prices were
collected and published on the Thursday.

Four things it does deliberately:

- **The weighted averages are not countries.** The file ends with `EUR27_2020` and `Euro
  Area 20` rows. They are dropped, because an EU-wide average presented as somebody's
  national price would be the exact mistake the brief forbids.
- **The date comes from inside the file**, not from the file name or the clock. The
  Commission's link names go stale; the day in the sheet does not.
- **Products are found by their headings, never by column number.** The headings are printed
  in three languages in one cell, and a parser that counted columns would put heating oil in
  the diesel field the first time the sheet was reordered.
- **Heavy fuel oil is not read.** It is priced per tonne, and a tonne of heavy fuel oil is
  not a litre without a density the file does not publish.

Heating gas oil is stored as `kerosene`, with the grade string saying what it is, because
that is the nearest honest key in the catalogue and the label travels with the number.

## Documented but not integrated

| Source | Country | Category | Why not |
| --- | --- | --- | --- |
| OGRA | PK | A | Publishes PDF notices, no machine-readable endpoint. The transcription remains the route. |
| GOV.UK Fuel Finder | GB | C | Station-level feed behind registration and an API key. A national figure would be ours, calculated and labelled as such. |
| US EIA | US | A | To be read through the weekly XLSX downloads rather than the API, so no key and no account are needed. |
| Statistics Canada 18-10-0001-01 | CA | A | JSON POST API; monthly, so it can never be presented as a current pump price. |
| CNE via datos.gob.mx | MX | A | Monthly national averages as downloadable files; CC BY 4.0. |
| ANP weekly survey | BR | A | National averages inside XLSX survey files. |
| DMPR | ZA | A | Zone-based monthly prices; wholesale and retail differ and the zones must travel with the figure. |
| PPAC | IN | A | Published per city, because fuel is priced locally. Delhi is not India, so no national figure is published. |

Every one of these is a real source with a real URL, and none of them is counted as
coverage until the code reads it.

## Coverage after this pass

| Measure | Before | After |
| --- | --- | --- |
| Countries with a category A source read | 0 | 28 (Malaysia and the 27 EU member states) |
| Countries with a category B source read | 1 (Pakistan) | 2 (Pakistan, New Zealand) |
| Countries relying on the aggregator alone | 179 | 151 |
| Sources read on every sweep | 3 | 6 |
| Sources documented in the registry | 3 | 16 |
| Sources blocked, with the reason recorded | 0 | 3 (`eia-us`, `uk-fuel-finder`, `nz-mbie`) |

Verified in production on 9 December 2026: `fuel_source_runs` shows `my-data-gov … ok: true,
records: 3` and `nz-comcom … ok: true, records: 3`; `fuel_prices` holds three current rows
from each; Malaysia shows `regulated` and `official` with an effective date, New Zealand
shows `national_average` with an observation date and is stored as `official: false`.

The registry lives in `public.fuel_sources` and is served at
`/api/v1/fuel-prices/types?registry=1`, rendered at `/sources`. Rows carry the source URL,
the endpoint, the fuels, the price definition, the update frequency, the licence, the last
fetch, the last verified observation and the last error, so an operator can see a broken
source without reading code.

## What this pass deliberately did not do

- It did not relabel 180 countries as official. The aggregator still answers for them and
  is still labelled as an aggregator.
- It did not add an XLSX parser to claim the EU, Brazil or South Africa. A parser is a
  dependency and a maintenance surface; the sources are documented and can be taken one at
  a time.
- It did not invent a national Indian or British average from city or station data.
  Category C requires a documented method and a coverage statement, and neither exists yet.
