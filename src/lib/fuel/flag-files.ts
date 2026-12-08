/**
 * Which flags this build actually ships.
 *
 * Generated from `public/flags` rather than written by hand: a country list typed
 * out by a person drifts from the directory the moment a file is added or removed,
 * and the drift shows up as a broken image on a page that had a flag yesterday.
 *
 * The fuel pages deal in ISO 3166-1 alpha-2 country codes, which are two letters,
 * not the three-letter currency codes the converter uses. Both resolve to the same
 * SVGs, but only a code in this set gets a file: everything else keeps the monogram
 * tile, so a country nobody has drawn a flag for still renders.
 */
const FILES =
  "ae af ag al am ao ar at au aw az ba bb bd be bg bh bi bm bn bo br bs bt bw by bz ca cd ch cl cm cn co cr cu cv cw cy cz de dj dk do dz ee eg er es et eu fi fj fk fr gb ge gg gh gi gm gn gr gt gy hk hn hr ht hu id ie il im in iq ir is it je jm jo jp ke kg kh km kp kr kw ky kz la lb lk lr ls lt lu lv ly ma md mg mk mm mn mo mr mt mu mv mw mx my mz na ng ni nl no np nz om pa pe pf pg ph pk pl pt py qa ro rs ru rw sa sb sc sd se sg sh si sk sl sn so sr ss st sv sy sz th tj tm tn to tr tt tv tw tz ua ug us uy uz va ve vn vu ws ye za zm zw"

const SHIPPED = new Set(FILES.split(" "))

/** The flag file for an ISO country code, or null when this build has none. */
export function flagFileFor(code: string): string | null {
  const key = String(code ?? "").trim().toLowerCase()
  if (!/^[a-z]{2}$/.test(key)) return null
  return SHIPPED.has(key) ? key : null
}

/** For the tests: how many flags the build ships. */
export const FLAG_COUNT = SHIPPED.size
