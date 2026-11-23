/**
 * What a currency code actually *is*.
 *
 * ratenova lists fiat currencies, digital assets, precious metals and units of
 * account side by side. The rate API hands back a flat code → name map, so the
 * distinctions live here: one place that knows which codes are coins, which are
 * metals, which have a country behind them, and which vector mark to show.
 */

export type UnitKind = 'fiat' | 'crypto' | 'metal' | 'unit'

/** ISO 4217 codes the rate API publishes that no longer, or never did, belong to a single country. */
const UNIT_CODES = new Set(['bov', 'che', 'chw', 'clf', 'cou', 'usn', 'uyi', 'uyw', 'xdr', 'xcg', 'spl'])

const METAL_CODES = new Set(['xau', 'xag', 'xpt', 'xpd'])

/**
 * ISO-4216 alpha-2 country for each fiat code, packed as `code:cc` pairs.
 * Legacy and replacement currencies keep their country so the flag still reads
 * correctly (ATS and EUR both show Austria / the EU).
 */
const FLAG_PAIRS = `aed:ae afn:af all:al amd:am ang:cw aoa:ao ars:ar ats:at aud:au awg:aw azm:az azn:az
bam:ba bbd:bb bdt:bd bef:be bgn:bg bhd:bh bif:bi bmd:bm bnd:bn bob:bo brl:br bsd:bs btn:bt bwp:bw byn:by
byr:by bzd:bz cad:ca cdf:cd chf:ch clp:cl cnh:cn cny:cn cop:co crc:cr cuc:cu cup:cu cve:cv cyp:cy czk:cz
dem:de djf:dj dkk:dk dop:do dzd:dz eek:ee egp:eg ern:er esp:es etb:et eur:eu fim:fi fjd:fj fkp:fk frf:fr
gbp:gb gel:ge ggp:gg ghc:gh ghs:gh gip:gi gmd:gm gnf:gn grd:gr gtq:gt gyd:gy hkd:hk hnl:hn hrk:hr htg:ht
huf:hu idr:id iep:ie ils:il imp:im inr:in iqd:iq irr:ir isk:is itl:it jep:je jmd:jm jod:jo jpy:jp kes:ke
kgs:kg khr:kh kmf:km kpw:kp krw:kr kwd:kw kyd:ky kzt:kz lak:la lbp:lb lkr:lk lrd:lr lsl:ls ltl:lt luf:lu
lvl:lv lyd:ly mad:ma mdl:md mga:mg mgf:mg mkd:mk mmk:mm mnt:mn mop:mo mro:mr mru:mr mtl:mt mur:mu mvr:mv
mwk:mw mxn:mx mxv:mx myr:my mzm:mz mzn:mz nad:na ngn:ng nio:ni nlg:nl nok:no npr:np nzd:nz omr:om pab:pa
pen:pe pgk:pg php:ph pkr:pk pln:pl pte:pt pyg:py qar:qa rol:ro ron:ro rsd:rs rub:ru rwf:rw sar:sa sbd:sb
scr:sc sdd:sd sdg:sd sek:se sgd:sg shp:sh sit:si skk:sk sle:sl sll:sl sos:so srd:sr srg:sr ssp:ss std:st
stn:st svc:sv syp:sy szl:sz thb:th tjs:tj tmm:tm tmt:tm tnd:tn top:to trl:tr try:tr ttd:tt tvd:tv twd:tw
tzs:tz uah:ua ugx:ug usd:us uyu:uy uzs:uz val:va veb:ve ved:ve vef:ve ves:ve vnd:vn vuv:vu wst:ws xaf:cm
xcd:ag xof:sn xpf:pf yer:ye zar:za zmk:zm zmw:zm zwd:zw zwg:zw zwl:zw`

/** Every digital asset with a hand-checked vector mark in `public/marks/coins`. */
const COIN_MARK_CODES = `1inch aave ada agix akt algo amp ape apt ar arb atom avax axs bat bch bnb bsv bsw btc
btg btt cake celo cfx chz comp cro crv cspr dai dash dcr dfi doge dot dydx egld enj eos etc eth eurc fei fil
flow flr frax gala gmx gno grt gt gusd hbar hnt hot ht icp imx kas kava kcs kda klay knc ksm ldo leo link
lrc ltc luna lunc mana mbx mina mkr near neo nexo one op ordi paxg pepe pi pol qnt qtum rpl rune rvn sand
shib snx sol stx sui theta ton trx tusd twt uni usdc usdd usdt vet waves wemix xaut xbt xch xdc xec xem xlm
xmr xrp xtz zec zil`

const FLAG_COUNTRY = new Map(
  FLAG_PAIRS.split(/\s+/)
    .filter(Boolean)
    .map((pair) => pair.split(':') as [string, string]),
)

const COIN_MARKS = new Set(COIN_MARK_CODES.split(/\s+/).filter(Boolean))
const METALS = new Set([...METAL_CODES])
const UNITS = new Set([...UNIT_CODES])

export function unitKind(code: string): UnitKind {
  const key = code.toLowerCase()
  if (METALS.has(key)) return 'metal'
  if (UNITS.has(key)) return 'unit'
  if (FLAG_COUNTRY.has(key)) return 'fiat'
  return 'crypto'
}

/** ISO-3166 alpha-2 country whose flag stands for this code, or null for a borderless unit. */
export function flagCountry(code: string): string | null {
  return FLAG_COUNTRY.get(code.toLowerCase()) ?? null
}

export function hasCoinMark(code: string): boolean {
  return COIN_MARKS.has(code.toLowerCase())
}

export const UNIT_LABEL: Record<UnitKind, string> = {
  fiat: 'Currency',
  crypto: 'Digital asset',
  metal: 'Metal',
  unit: 'Unit of account',
}

/** Short tag used in dense rows: Asset, Metal, Unit. */
export const UNIT_TAG: Record<UnitKind, string | null> = {
  fiat: null,
  crypto: 'Asset',
  metal: 'Metal',
  unit: 'Unit',
}

/** Initials for the monogram fallback when a code has no published mark. */
export function monogramFor(code: string): string {
  return code.slice(0, 3).toUpperCase()
}
