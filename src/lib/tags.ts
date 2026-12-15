/**
 * The two-slot metadata line: WHOSE it is, and WHAT it is.
 *
 *     DC  |  REVIEW
 *     ^brand  ^type
 *
 * ─── WHY THIS RETURNS SLOTS AND NOT A LIST ──────────────────────────────────
 * This used to build `[brand, type, extra]` and end with `.filter(Boolean)`.
 * The filter COLLAPSED the array, so when no brand resolved the editorial type
 * slid into the brand's position and every renderer printed it there.
 *
 * Measured across the 41 items on /feed, 5 rendered a collapsed pair:
 *
 *     []          The Monkey - Movie Review
 *     [REVIEW]    Boy Kills World! Out Of Theater Reaction
 *     []          WonderCon Vlog Day 1: What Happened To WonderCon!?
 *     [REVIEW]    Godzilla x Kong: The New Empire First Impression Out Of...
 *     [ANALYSIS]  The Wrong War: Why the Fight for Physical Media Has...
 *
 * It was not only a layout slip. FeedSpotlightHero styles the FIRST chip with
 * `.hero-meta-tag--type`, a 2px brand-coloured left border, so on those items
 * the brand accent was painted onto the editorial type. And two of them are
 * labelled REVIEW while being a reaction and a first impression: the regex
 * below matched a stray `review` tag, and the label is factually wrong on
 * exactly the creator-era pieces the Feed is meant to stop leading with.
 *
 * `getDisplayTagSlots()` is the API renderers should use. Each slot keeps its
 * meaning whether or not it has a value, so an absent brand renders as nothing
 * and the type still renders as the type.
 *
 * ─── THE CMS IS THE SOURCE OF TRUTH, THE REGEX IS THE LAST RESORT ───────────
 * Precedence per slot is: the editor's explicit value, then the classified
 * field, then pattern matching over raw platform tags. The pattern matching is
 * what produced the wrong labels above, and it is kept only so an item nobody
 * has classified yet still says something. It is the floor, not the answer.
 * Correcting a wrong label is a CMS edit, not another regex.
 */

/**
 * The closed set of editorial formats.
 *
 * ORDERED BY EDITORIAL PRIORITY, highest first. This is the order the Feed
 * uses to decide what leads the publication: substantive criticism and
 * reporting ahead of reactions and vlogs. It is deliberately NOT a date order.
 * A 2025 film review outranks a 2024 vlog because of what it IS, not when it
 * went out, and sorting by age would bury the former with the latter.
 *
 * Deliberately small. Everything the archive holds fits one of these nine,
 * and a taxonomy nobody can hold in their head does not get maintained.
 *
 * Q&A joined on 2026-12-15, the owner's call: the Hexed filmmaker Q&A is a
 * Q&A, not an interview and not a reaction. It ranks beside INTERVIEW.
 */
export const COVERAGE_TYPES = [
  'REVIEW',
  'ANALYSIS',
  'NEWS',
  'EVENT',
  'INTERVIEW',
  'Q&A',
  'REACTION',
  'FIRST IMPRESSION',
  'VLOG',
] as const;

export type CoverageType = (typeof COVERAGE_TYPES)[number];

/** Where a coverage type ranks, lowest number first. Unclassified sorts last. */
export function coverageRank(type: string | undefined | null): number {
  const index = (COVERAGE_TYPES as readonly string[]).indexOf(String(type ?? '').toUpperCase());
  return index === -1 ? COVERAGE_TYPES.length : index;
}

/** A stored `coverageType` matched to the closed set, or '' if it names none. */
/* Spellings an editor types for a type whose label has punctuation. */
const COVERAGE_ALIASES: Record<string, CoverageType> = {
  'Q & A': 'Q&A', 'Q AND A': 'Q&A', 'QA': 'Q&A', 'Q+A': 'Q&A',
};

export function normalizeCoverageType(raw: unknown): CoverageType | '' {
  const value = String(raw ?? '').trim().toUpperCase().replace(/\s+/g, ' ');
  if (!value) return '';
  if (COVERAGE_ALIASES[value]) return COVERAGE_ALIASES[value];
  const hit = (COVERAGE_TYPES as readonly string[]).find((t) => t === value);
  return (hit as CoverageType) ?? '';
}

export interface DisplayTagSlots {
  /** Studio, franchise or platform. '' when nothing identifies one. */
  brand: string;
  /** Editorial format, from COVERAGE_TYPES. '' when unclassified. */
  type: string;
  /** A third label an editor set by hand. Almost always ''. */
  extra: string;
  /** Tags name more than one company: no brand, and none may be filled in. */
  house?: boolean;
}

const BRAND_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'MARVEL', regex: /MARVEL|WOLVERINE|AVENGERS|SPIDER|XMEN|MCU|DEADPOOL|VENOM/ },
  /* Anchored: tags are compacted, so a bare DCU substring matched "nerD
     CUlture" and labelled a Hulu review DC. */
  { label: 'DC', regex: /^DC|DCU$|DCEU|BATMAN|SUPERMAN|WONDERWOMAN|JUSTICELEAGUE|JOKER|LANTERNS/ },
  { label: 'NETFLIX', regex: /NETFLIX/ },
  { label: 'APPLE TV+', regex: /APPLE/ },
  { label: 'DISNEY', regex: /DISNEY/ },
  /* A bare "Sony" is the film studio (owner, 2026-12-15): "Sony films are
     Sony Pictures, they can be PlayStation as well if I tag them that way".
     PlayStation is earned by its own tag, never by the parent company. */
  { label: 'SONY PICTURES', regex: /SONYPICTURES|^SONY$/ },
  { label: 'PLAYSTATION', regex: /PLAYSTATION|PS5|PS4/ },
  /* Ahead of WARNER BROS, and never folded into it: Ketchup Entertainment is
     its own distributor. Coyote vs. Acme is tagged both, because its review
     is about Warner writing the film off, and it is Ketchup's film. */
  { label: 'KETCHUP ENTERTAINMENT', regex: /KETCHUPENTERTAINMENT/ },
  { label: 'WARNER BROS', regex: /WARNER|WB/ },
  { label: 'HBO', regex: /HBO|^MAX$|HBOMAX/ },
  { label: 'UNIVERSAL PICTURES', regex: /UNIVERSAL/ },
  { label: '20TH CENTURY', regex: /20TH/ },
  { label: 'ANIMATION', regex: /ANIMATION/ },
  { label: 'PRIME VIDEO', regex: /PRIME|AMAZON|THEBOYS/ },
  { label: 'HULU', regex: /HULU/ },
  { label: 'NINTENDO', regex: /NINTENDO|SWITCH|ZELDA|MARIO/ },
  { label: 'XBOX', regex: /XBOX|HALO|GEARS/ },
  { label: 'STAR WARS', regex: /STARWARS|JEDI/ },
  { label: 'INSOMNIAC', regex: /INSOMNIAC/ },
  { label: 'LIONSGATE', regex: /LIONSGATE/ },
  { label: 'A24', regex: /^A24/ },
  { label: 'PARAMOUNT', regex: /PARAMOUNT/ },
];

/**
 * The house's piece (owner, 2026-12-15). A piece whose tags name brands from
 * more than one company ("Dune: Part Three vs. Avengers: Doomsday" is tagged
 * Warner Bros AND Marvel) is not either studio's, so outside a hub it carries
 * NO brand tag at all: the metadata reads "ANALYSIS", never a studio and
 * never the HQ's own name (redundant on its own site, the owner's call). The
 * slot is empty and `house` is set, so no FYC studio name fills it either.
 * Where a studio MARK would sit (the /feed hero, a small Intel tile) the HQ
 * mark takes its place. Inside a hub the hub's own brand wins (brandContext).
 */

/*
  Brands of ONE company never conflict: a Batman piece tagged Warner Bros, a
  Star Wars piece tagged Disney, a Sony film tagged PlayStation all keep
  their brand. Only brands from different companies do. ANIMATION is a form,
  not a company, so it never counts toward a conflict.
*/
const BRAND_COMPANY: Record<string, string | null> = {
  MARVEL: 'DISNEY', 'STAR WARS': 'DISNEY', DISNEY: 'DISNEY', '20TH CENTURY': 'DISNEY', HULU: 'DISNEY',
  DC: 'WBD', 'WARNER BROS': 'WBD', HBO: 'WBD',
  'SONY PICTURES': 'SONY', PLAYSTATION: 'SONY', INSOMNIAC: 'SONY',
  XBOX: 'MICROSOFT', ANIMATION: null,
};

/** The distinct companies an item's own tags name (each tag counts once, as its first brand). */
export function brandCompaniesOf(item: any): string[] {
  const out = new Set<string>();
  for (const t of tagTokens(item)) {
    const label = BRAND_PATTERNS.find((b) => b.regex.test(t))?.label;
    if (!label) continue;
    const company = label in BRAND_COMPANY ? BRAND_COMPANY[label] : label;
    if (company) out.add(company);
  }
  return [...out];
}

/*
  Pattern fallbacks for the type slot, mapped ONTO the closed set above.

  The old table had thirteen labels of its own — COMMENTARY, TRAILER,
  BREAKDOWN, PODCAST, PREMIERE, ANNOUNCEMENT, DISPATCH, EVENT COVERAGE — which
  is how a metadata system meant to be part of the visual language ended up
  with more formats than the publication has. They fold into the nine:
  a breakdown is ANALYSIS, a premiere is an EVENT, a trailer piece is NEWS
  unless its own tags say otherwise.

  Order matters: the first match wins, so the more specific patterns lead.
*/
const TYPE_PATTERNS: Array<{ label: CoverageType; regex: RegExp }> = [
  { label: 'FIRST IMPRESSION', regex: /FIRSTIMPRESSION|FIRSTLOOK/ },
  /* An exact Q&A tag only. "Hexed Q&A" names the event a clip came from,
     and one of those clips is a spoiler-free reaction. */
  { label: 'Q&A', regex: /^Q&A$|^QANDA$|^Q\+A$/ },
  { label: 'INTERVIEW', regex: /INTERVIEW/ },
  { label: 'REACTION', regex: /REACTION/ },
  { label: 'VLOG', regex: /VLOG/ },
  { label: 'ANALYSIS', regex: /ANALYSIS|DEEPDIVE|BREAKDOWN|COMMENTARY/ },
  { label: 'REVIEW', regex: /REVIEW/ },
  { label: 'EVENT', regex: /PREMIERE|EVENTCOVERAGE|REDCARPET/ },
  { label: 'NEWS', regex: /NEWS|ANNOUNCEMENT|TRAILER|DISPATCH/ },
];

/** Raw platform tags, punctuation closed up, uppercased, de-duplicated. */
function tagTokens(item: any): string[] {
  const raw: string[] = [];
  if (Array.isArray(item?.youtubeTags)) raw.push(...item.youtubeTags);
  if (Array.isArray(item?.tags)) raw.push(...item.tags);
  const cleaned = raw.map((t) =>
    typeof t === 'string' ? t.replace(/[#@\s]/g, '').toUpperCase() : '',
  );
  return [...new Set(cleaned.filter(Boolean))];
}

/**
 * The metadata pair for an item, each value in its own slot.
 *
 * An empty slot stays empty. Nothing is promoted into a position it did not
 * earn, which is the whole point of this function existing.
 */
export function getDisplayTagSlots(item: any): DisplayTagSlots {
  if (!item) return { brand: '', type: '', extra: '' };

  const tokens = tagTokens(item);

  /* BRAND: the editor's word, then the pattern table. */
  let brand = String(item.badge1 ?? '').trim();
  const house = !brand && brandCompaniesOf(item).length > 1;
  if (!brand && !house) {
    brand = BRAND_PATTERNS.find((b) => tokens.some((t) => b.regex.test(t)))?.label ?? '';
  }

  /*
    TYPE: the editor's word, then the classified field, then the pattern table,
    then the item's own category as a floor.

    `coverageType` sits ABOVE the patterns deliberately. It is the field that
    makes "Boy Kills World! Out Of Theater Reaction" stop calling itself a
    REVIEW, and it does that by an editor saying so once rather than by another
    pattern trying to outguess the last one.
  */
  let type = String(item.badge2 ?? '').trim();
  /*
    The editor's format word for the item (`fycFormat`, set in the CMS). It
    was read only by the FYC hub. Where it is one of the coverage types it
    now wins on every surface (stabilisation audit, 2026-12-15), Q&A
    included since the owner added it. A word outside the closed set stays
    FYC's own vocabulary and never reaches a card.
  */
  if (!type) type = normalizeCoverageType(item.fycFormat ?? item.editorial?.fycFormat);
  if (!type) type = normalizeCoverageType(item.coverageType);
  if (!type) {
    type = TYPE_PATTERNS.find((p) => tokens.some((t) => p.regex.test(t)))?.label ?? '';
  }
  if (!type && String(item.contentType ?? '').trim()) {
    const ct = String(item.contentType).toUpperCase();
    type = TYPE_PATTERNS.find((p) => p.regex.test(ct))?.label ?? '';
  }
  /*
    An Events-category item with no format of its own is EVENT coverage.

    This used to set the BRAND slot to "EVENT", which is the same slot
    confusion this file exists to fix: a convention is not a studio. It is a
    floor rather than an override so an event piece that declares itself an
    INTERVIEW or a REVIEW keeps that.
  */
  if (!type && String(item.category ?? '').toUpperCase() === 'EVENTS') type = 'EVENT';

  return { brand, type, extra: String(item.badge3 ?? '').trim(), ...(house ? { house: true } : {}) };
}

/**
 * A hub's name as a card's BRAND label, in the same vocabulary the pattern
 * table prints: "Warner Bros." becomes WARNER BROS, "Marvel" MARVEL. A name
 * the table does not know is printed as it is, uppercased ("DISNEY+").
 *
 * For context branding (owner, 2026-12-15): a card shown inside a hub carries
 * that hub's brand, so Dune: Part Three vs. Avengers: Doomsday reads MARVEL on
 * the Marvel hub and WARNER BROS. PICTURES on the FYC hub, from one record.
 */
export function brandLabelForName(name: unknown): string {
  const raw = String(name ?? '').trim();
  if (!raw) return '';
  const compact = (v: string) => v.replace(/[#@\s.]/g, '').toUpperCase();
  const key = compact(raw);
  return BRAND_PATTERNS.find((b) => compact(b.label) === key)?.label ?? raw.toUpperCase();
}

/**
 * The slots as a plain list of the labels that are present.
 *
 * For callers that render a joined string and have no per-slot styling, and
 * for `entity-resolver`, which only tests set membership. **Do not use this
 * where the position carries meaning** — that is what collapsed the slots in
 * the first place. Use `getDisplayTagSlots()` there.
 */
export function getDisplayTags(item: any): string[] {
  const { brand, type, extra } = getDisplayTagSlots(item);
  return [brand, type, extra].filter(Boolean);
}
