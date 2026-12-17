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
  /** Rival studios in the tags: no brand, and none may be filled in. */
  house?: boolean;
  /** The editor set the brand by hand (badge1 / editorial.brand): nothing replaces it. */
  forced?: boolean;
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
  /* The full name only: a bare "GTA VI" tag rides on pieces that merely
     mention the game (The Game Awards' ticket post), "Grand Theft Auto VI"
     and "Rockstar Games" are on the pieces about it. */
  { label: 'ROCKSTAR GAMES', regex: /ROCKSTAR|GRANDTHEFTAUTO/ },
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

/*
  Only RIVAL MAKERS clear the slot (owner, 2026-12-15). The first version
  counted every company in the tags, so a streamer, a console or the owner of
  a character cleared it too, and 17 of 28 pieces lost a brand that was right:
  The Invite is A24's film (HBO Max is where it streams), Spider-Verse is Sony
  Pictures' (Marvel owns the character), Fallout is a Prime Video series (the
  Xbox tag is the game it adapts). So each brand has a role:

  - PLATFORM (where it streams or plays) never makes a rival. With no maker
    tagged, the platform tagged FIRST is the brand: Fallout lists Prime Video
    before Xbox, the Deadpool controller videos list Xbox first.
  - FRANCHISE (a property that is licensed out) does not count when the piece
    is a licensed product: anything tagged with a game maker or console, and
    Marvel beside Sony Pictures (Sony holds Spider-Man's film rights), unless
    the franchise's own company is tagged as a maker too.
  - STUDIO is everything else. Two studio companies left over is a real
    rivalry (Dune vs. Avengers is Warner Bros AND Marvel): no brand.

  An editor's brand (badge1 on a video, editorial.brand on an article) beats
  all of this, and is the answer for any piece the rule gets wrong.
*/
const BRAND_ROLE: Record<string, 'platform' | 'franchise' | 'form'> = {
  NETFLIX: 'platform', 'APPLE TV+': 'platform', HBO: 'platform', 'PRIME VIDEO': 'platform',
  HULU: 'platform', PLAYSTATION: 'platform', XBOX: 'platform', NINTENDO: 'platform',
  MARVEL: 'franchise', DC: 'franchise', 'STAR WARS': 'franchise',
  ANIMATION: 'form',
};
const GAME_LABELS = new Set(['PLAYSTATION', 'XBOX', 'NINTENDO', 'INSOMNIAC', 'ROCKSTAR GAMES']);
const LICENSEES: Record<string, string[]> = { MARVEL: ['SONY PICTURES'] };
const companyOf = (label: string): string | null => (label in BRAND_COMPANY ? BRAND_COMPANY[label] : label);
const roleOf = (label: string): 'studio' | 'platform' | 'franchise' | 'form' => BRAND_ROLE[label] ?? 'studio';
const tableRank = (label: string) => BRAND_PATTERNS.findIndex((b) => b.label === label);

/** Brand labels the tags name, each once, in the order the editor tagged them. */
function brandLabelsOf(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    const label = BRAND_PATTERNS.find((b) => b.regex.test(t))?.label;
    if (label && !out.includes(label)) out.push(label);
  }
  return out;
}

/** The distinct companies an item's own tags name (each tag counts once, as its first brand). */
export function brandCompaniesOf(item: any): string[] {
  const out = new Set<string>();
  for (const label of brandLabelsOf(tagTokens(item))) {
    const company = companyOf(label);
    if (company) out.add(company);
  }
  return [...out];
}

/** Every brand label the pattern table knows, for the CMS's brand picker. */
export const BRAND_LABELS: readonly string[] = BRAND_PATTERNS.map((b) => b.label);

/**
 * What the tags alone would show, ignoring any brand an editor set. The CMS
 * prints it beside the brand field, so an editor can see what they are
 * overriding and why (`rivals` lists the clashing studios of a house piece).
 */
export function automaticBrand(item: any): { brand: string; house: boolean; rivals: string[] } {
  const { brand, house, rivals } = brandFromTags(tagTokens(item));
  return { brand, house, rivals: rivals ?? [] };
}

/** The brand the tags earn: a label, or `house` when rival makers are tagged. */
function brandFromTags(tokens: string[]): { brand: string; house: boolean; rivals?: string[] } {
  const labels = brandLabelsOf(tokens);
  const isGame = labels.some((l) => GAME_LABELS.has(l));
  const studioCompanies = new Set(
    labels.filter((l) => roleOf(l) === 'studio').map(companyOf).filter(Boolean),
  );
  const licensed = (f: string) =>
    !studioCompanies.has(companyOf(f)) &&
    (isGame || (LICENSEES[f] ?? []).some((l) => labels.includes(l)));
  const makers = labels.filter(
    (l) => roleOf(l) === 'studio' || (roleOf(l) === 'franchise' && !licensed(l)),
  );
  const makerCompanies = [...new Set(makers.map(companyOf))];
  if (makerCompanies.length > 1) return { brand: '', house: true, rivals: makers };

  /* One maker company: its first label in table order, which is how a
     Batman piece tagged Warner Bros reads DC and a Sony film tagged
     PlayStation reads SONY PICTURES. A platform of the same company counts. */
  const byTable = (company: string | null) =>
    labels.filter((l) => companyOf(l) === company).sort((a, b) => tableRank(a) - tableRank(b))[0] ?? '';
  if (makerCompanies.length === 1) return { brand: byTable(makerCompanies[0]), house: false };

  const platforms = labels.filter((l) => roleOf(l) === 'platform');
  /* Nothing but a form (ANIMATION) still says something: keep it. */
  if (platforms.length === 0) return { brand: labels.find((l) => roleOf(l) === 'form') ?? '', house: false };
  return { brand: byTable(companyOf(platforms[0])), house: false };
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
  /* A tag that names a Q&A PANEL or an FYC Q&A ("FYC Q&A panel", "Variety
     FYC Q&A") is the format itself, not an event name (pipeline brief,
     2026-12-16: the Michael screening panel read REVIEW from its generic
     "Movie Review" tag). */
  { label: 'Q&A', regex: /^Q&A$|^QANDA$|^Q\+A$|Q&APANEL$|FYCQ&A$/ },
  { label: 'INTERVIEW', regex: /INTERVIEW/ },
  { label: 'REACTION', regex: /REACTION/ },
  { label: 'VLOG', regex: /VLOG/ },
  { label: 'ANALYSIS', regex: /ANALYSIS|DEEPDIVE|BREAKDOWN|COMMENTARY/ },
  { label: 'REVIEW', regex: /REVIEW/ },
  { label: 'EVENT', regex: /PREMIERE|EVENTCOVERAGE|REDCARPET/ },
  { label: 'NEWS', regex: /NEWS|ANNOUNCEMENT|TRAILER|DISPATCH/ },
];

/** An article record or feed item, as opposed to a video. */
function isArticleItem(item: any): boolean {
  if (!item || item.youtubeId || item.videoId) return false;
  return item.type === 'article' || typeof item.bodyHtml === 'string' || typeof item.isoDate === 'string';
}

/**
 * A review's score: the editor's (editorial.score, set in the CMS and kept
 * across syncs), else one the sync read from the body ("8/10"). Null when
 * the piece has none.
 */
export function reviewScore(item: any): { value: number; best: number } | null {
  const s = item?.editorial?.score ?? item?.score;
  if (!s || typeof s.value !== 'number' || typeof s.best !== 'number' || !(s.best > 0)) return null;
  return { value: s.value, best: s.best };
}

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

  /* BRAND: the editor's word (a video's badge1, an article's editorial.brand,
     since articles sync from Substack and keep only `editorial` across a
     sync), then the tags. */
  let brand = String(item.badge1 || item.editorial?.brand || '').trim();
  const forced = Boolean(brand);
  let house = false;
  if (!forced) ({ brand, house } = brandFromTags(tokens));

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

  /*
    A REVIEW is a piece with a score (owner brief P3, 2026-12-17: "every
    piece labeled REVIEW needs a score and a short verdict box, or a
    different label"). Until the owner scores an article it reads ANALYSIS
    everywhere this label is printed: cards, the article eyebrow, FYC, search.
    Videos are out of scope: they have no verdict box to carry a score.
  */
  if (type === 'REVIEW' && isArticleItem(item) && !reviewScore(item)) type = 'ANALYSIS';

  return {
    brand,
    type,
    extra: String(item.badge3 ?? '').trim(),
    ...(house ? { house: true } : {}),
    ...(forced ? { forced: true } : {}),
  };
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
