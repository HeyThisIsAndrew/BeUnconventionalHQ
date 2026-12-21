/**
 * Reusable deterministic 9-tier title association & evidence engine.
 *
 * Pure module (zero Astro or JSON snapshot imports) so both Astro builds and
 * plain Node unit tests can import and verify it directly.
 *
 * Precedence:
 *   1. Explicit editorial exclusion (item.editorial.excludeTitles or override store)
 *   2. Explicit editorial inclusion (item.editorial.titles or override store)
 *   3. Verified existing content-to-title relationships (editorial.verifiedTitles or exact series)
 *   4. Verified FYC film assignments (item.editorial.fycFilm)
 *   5. Explicitly configured title-specific hub relationships (NEVER generic franchise hubs)
 *   6. Exact normalized full title matches in headline
 *   7. Approved specific aliases (headline or curated editorial tags — NEVER raw youtubeTags)
 *   8. Strong contextual evidence from CLEANED descriptions (boilerplate stripped)
 *   9. Ambiguous metadata / weak description mentions surfaced as review suggestions (never auto-included)
 */

export type TitleKind = 'film' | 'tv' | 'game';

export type AssociationEvidenceSource =
  | 'editorial-exclusion'
  | 'editorial-inclusion'
  | 'verified-relationship'
  | 'fyc-assignment'
  | 'title-hub'
  | 'headline-exact'
  | 'alias-headline'
  | 'curated-tag'
  | 'cleaned-description'
  | 'ambiguous-description'
  | 'ambiguous-metadata'
  | 'none';

export type AssociationConfidence = 'override' | 'high' | 'medium' | 'review' | 'none';
export type AssociationOverrideState = 'excluded' | 'included' | 'none';
export type AssociationDecision = 'include' | 'exclude' | 'review' | 'none';

export interface TitleDefinition {
  slug: string;
  title: string;
  kind: TitleKind;
  match?: RegExp;
  aliases?: string[];
  /** Explicitly configured title-specific hub slugs (never generic franchise hubs). */
  titleHubs?: string[];
  /** Optional one-line editorial intro. Leave undefined until written. */
  intro?: string;
}

export interface TitleMatchCandidate {
  id?: string;
  slug?: string;
  youtubeId?: string;
  title?: string;
  description?: string;
  excerpt?: string;
  tags?: string[];
  youtubeTags?: string[];
  hubs?: string[];
  series?: string;
  editorial?: {
    fycFilm?: string;
    titles?: string[];
    excludeTitles?: string[];
    verifiedTitles?: string[];
    excerpt?: string;
  };
}

export interface TitleOverrideEntry {
  id: string;
  reason?: string;
}

export interface RawTitleOverrideConfig {
  titleHubs?: string[];
  include?: Array<string | TitleOverrideEntry>;
  exclude?: Array<string | TitleOverrideEntry>;
}

export interface RawTitleOverrideStore {
  schemaVersion?: number;
  titles?: Record<string, RawTitleOverrideConfig>;
}

export interface NormalizedTitleOverrides {
  titleHubs: ReadonlySet<string>;
  include: ReadonlySet<string>;
  exclude: ReadonlySet<string>;
  reasons: ReadonlyMap<string, string>;
}

export interface AssociationEvidence {
  contentId: string;
  matchedTitle: string;
  matchedTitleLabel: string;
  evidenceSource: AssociationEvidenceSource;
  tier: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;
  matchReason: string;
  confidence: AssociationConfidence;
  overrideState: AssociationOverrideState;
  decision: AssociationDecision;
}

/**
 * Generic franchise, studio, streamer, console, and general convention hubs
 * that must NEVER establish a single-title association on their own.
 */
export const GENERIC_FRANCHISE_HUBS: ReadonlySet<string> = new Set([
  'marvel',
  'marvel-comics',
  'marvel-studios',
  'mcu',
  'dc',
  'dc-comics',
  'dcu',
  'warner-bros',
  'sony',
  'sony-pictures',
  'disney',
  'disney-plus',
  'hbo',
  'hbo-max',
  'max',
  'netflix',
  'universal',
  'paramount',
  'prime-video',
  'apple-tv',
  'a24',
  'playstation',
  'xbox',
  'nintendo',
  'sdcc-2026',
  'wondercon-2026',
  'lacc-2026',
  'tga-2026',
  'the-game-awards-2026',
  'pax-west-2026',
  'd23-2026',
]);

const COMMERCIAL_PROMO_RE =
  /\b(?:aviation\s+(?:american\s+)?gin|mint\s+mobile|jack[\s-]in[\s-]the[\s-]box|grab a drink with|popcorn bucket|limited edition collectible)\b/i;

const MULTI_PROJECT_ROUNDUP_RE =
  /\b(?:three major|all dropping across|early release\s*\(|global streaming\s*\(|in theaters:)\b/i;

const INCIDENTAL_BEFORE_RE =
  /(?:like|after seeing|supposed to go see|right after watching|at my|coming up for|coverage coming up for|re-release screening|from|such as|including|between|missed out on|if you're seeing|catch the full|just saw the|watching|catching|(?:drama|style)\s+in)\s+(?:the\s+)?$/i;

const INCIDENTAL_AFTER_RE = /^\s*(?:re-release|and\s+supergirl|and\s+the\s+suicide\s+squad)\b/i;

export function candidateContentId(item: TitleMatchCandidate): string {
  if (item.id && String(item.id).trim()) return String(item.id).trim();
  if (item.slug && String(item.slug).trim()) return `article:${String(item.slug).trim()}`;
  if (item.youtubeId && String(item.youtubeId).trim()) return `video:${String(item.youtubeId).trim()}`;
  return 'unknown';
}

export function normalizePhrase(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsExactNormalizedPhrase(haystackRaw: string, phraseRaw: string): boolean {
  const haystack = normalizePhrase(haystackRaw);
  const phrase = normalizePhrase(phraseRaw);
  if (!haystack || !phrase) return false;
  const re = new RegExp(`(?:^|\\s)${escapeRegExp(phrase)}(?:$|\\s)`, 'i');
  return re.test(haystack);
}

/**
 * Strip YouTube boilerplate before any description-based matching:
 * - Divider onward (`━━━━━━━━━━━━`: network links, disclaimers, gear, Mint Mobile, inKind)
 * - `Production Notes` and `The BE Unconventional HQ Setup:` blocks (prevents pasted GL Corps notes leaking)
 * - `Chapters:` and timestamp lines (`0:00 ...`)
 * - Hashtag-only lines, mention-only lines, URL-only lines, `Source:` lines
 * - Promo CTAs (`Full video on the channel`, `Subscribe...`, `Watch the official...`)
 * - Inline `#hashtags` inside prose
 */
export function cleanDescription(raw?: string): string {
  if (!raw) return '';
  let text = String(raw).split(/━━━━━━━━━━━━/)[0];
  text = text.replace(/\r\n/g, '\n');

  const kept: string[] = [];
  let inBoilerplateSection = false;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    if (
      /^(?:production notes|the be unconventional hq setup|chapters|camera gear|editing tools|favorite services|disclaimer)\b:?/i.test(
        line,
      )
    ) {
      inBoilerplateSection = true;
      continue;
    }

    if (
      /^(?:source:|full video on the channel|watch the official|subscribe\b|follow for\b|hit subscribe\b|hit that like\b|check out the full\b|be unconventional hq site:|personal account:|shot on iphone)/i.test(
        line,
      )
    ) {
      continue;
    }

    if (inBoilerplateSection) {
      if (
        /^(?:@|#|\d+:\d+|🎙|📷|💡|⚬|mic:|camera:|studio lighting:|to match the tone|we've tuned the environment|let me know|subscribe|watch|catch|head over)/i.test(
          line,
        )
      ) {
        continue;
      }
      inBoilerplateSection = false;
    }

    if (/^(?:#[\p{L}\p{N}_]+\s*)+$/u.test(line)) continue;
    if (/^(?:@[\w.]+\s*)+$/.test(line)) continue;
    if (/^https?:\/\/\S+$/i.test(line)) continue;
    if (/^\d+:\d+\s/.test(line)) continue;
    if (/^[⚬🎙📷💡]\s/.test(line)) continue;

    const withoutHashtags = line.replace(/#[\p{L}\p{N}_]+/gu, '').replace(/\s+/g, ' ').trim();
    if (withoutHashtags) kept.push(withoutHashtags);
  }

  return kept.join(' ').trim();
}

export function normalizeOverrideStore(
  raw: RawTitleOverrideStore | null | undefined,
): Record<string, NormalizedTitleOverrides> {
  const out: Record<string, NormalizedTitleOverrides> = {};
  const titles = raw?.titles ?? {};

  for (const [slug, cfg] of Object.entries(titles)) {
    const include = new Set<string>();
    const exclude = new Set<string>();
    const reasons = new Map<string, string>();
    const titleHubs = new Set<string>();

    for (const h of cfg?.titleHubs ?? []) {
      const hub = String(h ?? '').trim();
      if (hub && !GENERIC_FRANCHISE_HUBS.has(hub)) titleHubs.add(hub);
    }
    for (const entry of cfg?.include ?? []) {
      const id = typeof entry === 'string' ? entry.trim() : String(entry?.id ?? '').trim();
      if (!id) continue;
      include.add(id);
      if (typeof entry === 'object' && entry?.reason) reasons.set(id, entry.reason);
    }
    for (const entry of cfg?.exclude ?? []) {
      const id = typeof entry === 'string' ? entry.trim() : String(entry?.id ?? '').trim();
      if (!id) continue;
      exclude.add(id);
      if (typeof entry === 'object' && entry?.reason) reasons.set(id, entry.reason);
    }

    out[slug] = { titleHubs, include, exclude, reasons };
  }

  return out;
}

function getEffectiveTitleHubs(
  def: TitleDefinition,
  override?: NormalizedTitleOverrides,
): string[] {
  const merged = new Set<string>();
  for (const h of def.titleHubs ?? []) {
    if (h && !GENERIC_FRANCHISE_HUBS.has(h)) merged.add(h);
  }
  if (override) {
    for (const h of override.titleHubs) {
      if (h && !GENERIC_FRANCHISE_HUBS.has(h)) merged.add(h);
    }
  }
  return Array.from(merged);
}

function headlineMatchesDefinition(def: TitleDefinition, title?: string): boolean {
  if (!title) return false;
  if (def.match && def.match.test(title)) return true;
  return containsExactNormalizedPhrase(title, def.title);
}

function evaluateDescriptionEvidence(
  def: TitleDefinition,
  item: TitleMatchCandidate,
): { status: 'strong' | 'ambiguous' | 'none'; reason: string } {
  if (!def.match || !item.description) return { status: 'none', reason: '' };
  const cleaned = cleanDescription(item.description);
  if (!cleaned) return { status: 'none', reason: '' };

  const globalRe = new RegExp(
    def.match.source,
    def.match.flags.includes('g') ? def.match.flags : `${def.match.flags}g`,
  );
  const matches = Array.from(cleaned.matchAll(globalRe));
  if (matches.length === 0) return { status: 'none', reason: '' };

  if (COMMERCIAL_PROMO_RE.test(cleaned)) {
    return {
      status: 'ambiguous',
      reason: `Cleaned description mentions "${def.title}" inside commercial/promotional copy; flagged for review only.`,
    };
  }

  if (MULTI_PROJECT_ROUNDUP_RE.test(cleaned)) {
    return {
      status: 'ambiguous',
      reason: `Cleaned description mentions "${def.title}" inside a multi-project roundup; flagged for review only.`,
    };
  }

  const openingLead = cleaned.slice(0, 180);
  const isNonIncidentalAt = (m: RegExpMatchArray): boolean => {
    const idx = m.index ?? 0;
    const before = cleaned.slice(Math.max(0, idx - 48), idx);
    const after = cleaned.slice(idx + m[0].length, idx + m[0].length + 40);
    if (INCIDENTAL_BEFORE_RE.test(before)) return false;
    if (INCIDENTAL_AFTER_RE.test(after)) return false;
    if (/\b(?:rivals?\s+matt\s+reeves)\b/i.test(cleaned.slice(Math.max(0, idx - 40), idx + m[0].length + 40))) {
      return false;
    }
    return true;
  };

  const nonIncidentalMatches = matches.filter(isNonIncidentalAt);
  if (nonIncidentalMatches.length >= 2) {
    return {
      status: 'strong',
      reason: `Cleaned description references "${def.title}" ${nonIncidentalMatches.length} times outside incidental contexts.`,
    };
  }

  const firstHit = matches[0];
  const inOpeningLead = (firstHit.index ?? Infinity) < openingLead.length;
  if (inOpeningLead && isNonIncidentalAt(firstHit)) {
    return {
      status: 'strong',
      reason: `Cleaned description opening lead directly discusses "${def.title}".`,
    };
  }

  return {
    status: 'ambiguous',
    reason: `Cleaned description mentions "${def.title}" incidentally or past the opening lead; flagged for review.`,
  };
}

function makeEvidence(
  contentId: string,
  def: TitleDefinition,
  tier: AssociationEvidence['tier'],
  evidenceSource: AssociationEvidenceSource,
  decision: AssociationDecision,
  confidence: AssociationConfidence,
  overrideState: AssociationOverrideState,
  matchReason: string,
): AssociationEvidence {
  return {
    contentId,
    matchedTitle: def.slug,
    matchedTitleLabel: def.title,
    evidenceSource,
    tier,
    matchReason,
    confidence,
    overrideState,
    decision,
  };
}

/**
 * Evaluate a single candidate item against one title definition using the
 * strict 9-tier deterministic precedence and return an explainable record.
 */
export function evaluateTitleAssociation(
  def: TitleDefinition,
  item: TitleMatchCandidate,
  catalog: readonly TitleDefinition[],
  overridesBySlug: Record<string, NormalizedTitleOverrides> = {},
): AssociationEvidence {
  const contentId = candidateContentId(item);
  const override = overridesBySlug[def.slug];

  // Tier 1: Explicit editorial exclusion
  if (item.editorial?.excludeTitles?.includes(def.slug)) {
    return makeEvidence(
      contentId,
      def,
      1,
      'editorial-exclusion',
      'exclude',
      'override',
      'excluded',
      `Excluded by item.editorial.excludeTitles for "${def.slug}".`,
    );
  }
  if (override?.exclude.has(contentId)) {
    const customReason = override.reasons.get(contentId);
    return makeEvidence(
      contentId,
      def,
      1,
      'editorial-exclusion',
      'exclude',
      'override',
      'excluded',
      customReason || `Excluded by persistent override in title-overrides.json for "${def.slug}".`,
    );
  }

  // Tier 2: Explicit editorial inclusion
  if (item.editorial?.titles?.includes(def.slug)) {
    return makeEvidence(
      contentId,
      def,
      2,
      'editorial-inclusion',
      'include',
      'override',
      'included',
      `Included by item.editorial.titles for "${def.slug}".`,
    );
  }
  if (override?.include.has(contentId)) {
    const customReason = override.reasons.get(contentId);
    return makeEvidence(
      contentId,
      def,
      2,
      'editorial-inclusion',
      'include',
      'override',
      'included',
      customReason || `Included by persistent override in title-overrides.json for "${def.slug}".`,
    );
  }

  // Tier 3: Verified existing content-to-title relationships
  if (item.editorial?.verifiedTitles?.includes(def.slug)) {
    return makeEvidence(
      contentId,
      def,
      3,
      'verified-relationship',
      'include',
      'high',
      'none',
      `Verified relationship in item.editorial.verifiedTitles for "${def.slug}".`,
    );
  }
  if (item.series && containsExactNormalizedPhrase(item.series, def.title) && normalizePhrase(item.series) === normalizePhrase(def.title)) {
    return makeEvidence(
      contentId,
      def,
      3,
      'verified-relationship',
      'include',
      'high',
      'none',
      `Exact verified series match ("${item.series}").`,
    );
  }

  // Tier 4: Verified FYC film assignment
  if (item.editorial?.fycFilm && item.editorial.fycFilm === def.slug) {
    return makeEvidence(
      contentId,
      def,
      4,
      'fyc-assignment',
      'include',
      'high',
      'none',
      `Assigned via item.editorial.fycFilm="${def.slug}".`,
    );
  }

  // Tier 5: Explicitly configured title-specific hub relationships (never generic franchise hubs)
  const titleHubs = getEffectiveTitleHubs(def, override);
  if (titleHubs.length > 0 && Array.isArray(item.hubs)) {
    const matchedHub = item.hubs.find((h) => titleHubs.includes(h));
    if (matchedHub) {
      return makeEvidence(
        contentId,
        def,
        5,
        'title-hub',
        'include',
        'high',
        'none',
        `Tagged with title-specific hub "${matchedHub}".`,
      );
    }
  }

  // Tier 6: Exact normalized full title match in headline
  if (item.title && containsExactNormalizedPhrase(item.title, def.title)) {
    return makeEvidence(
      contentId,
      def,
      6,
      'headline-exact',
      'include',
      'high',
      'none',
      `Headline contains exact normalized full title "${def.title}".`,
    );
  }

  // Tier 7a: Approved specific alias (or title pattern) in headline
  if (item.title) {
    const aliases = (def.aliases ?? []).map((a) => String(a).trim()).filter(Boolean);
    const matchedAlias = aliases.find((alias) => containsExactNormalizedPhrase(item.title!, alias));
    if (matchedAlias) {
      return makeEvidence(
        contentId,
        def,
        7,
        'alias-headline',
        'include',
        'high',
        'none',
        `Headline matches approved alias "${matchedAlias}".`,
      );
    }
    if (def.match && def.match.test(item.title)) {
      return makeEvidence(
        contentId,
        def,
        7,
        'alias-headline',
        'include',
        'high',
        'none',
        `Headline matches configured title pattern ${def.match.toString()}.`,
      );
    }
  }

  const titleMatchesOther = Boolean(
    item.title && catalog.some((other) => other.slug !== def.slug && headlineMatchesDefinition(other, item.title)),
  );

  // Tier 7b: Curated editorial tags ONLY (never raw YouTube tags, never when headline names another catalog title)
  if (!titleMatchesOther) {
    const editorialTags = (item.tags ?? []).map((t) => normalizePhrase(t)).filter(Boolean);
    if (editorialTags.length > 0) {
      const normalizedAliases = new Set([
        normalizePhrase(def.title),
        ...(def.aliases ?? []).map((a) => normalizePhrase(a)),
      ]);
      const hitTag = editorialTags.find((tag) => normalizedAliases.has(tag));
      if (hitTag) {
        return makeEvidence(
          contentId,
          def,
          7,
          'curated-tag',
          'include',
          'high',
          'none',
          `Matched curated editorial tag "${hitTag}".`,
        );
      }
    }
  }

  // Tier 8: Strong contextual evidence from CLEANED descriptions (never when headline names another catalog title)
  const descEval = evaluateDescriptionEvidence(def, item);
  if (!titleMatchesOther && descEval.status === 'strong') {
    return makeEvidence(
      contentId,
      def,
      8,
      'cleaned-description',
      'include',
      'medium',
      'none',
      descEval.reason,
    );
  }

  // Tier 9: Ambiguous description mention or ambiguous raw metadata surfaced as review suggestion ONLY
  if (!titleMatchesOther && descEval.status === 'ambiguous') {
    return makeEvidence(
      contentId,
      def,
      9,
      'ambiguous-description',
      'review',
      'review',
      'none',
      descEval.reason,
    );
  }

  if (!titleMatchesOther && Array.isArray(item.youtubeTags) && item.youtubeTags.length > 0) {
    const normalizedAliases = new Set([
      normalizePhrase(def.title),
      ...(def.aliases ?? []).map((a) => normalizePhrase(a)),
    ]);
    const hitYtTag = item.youtubeTags
      .map((t) => normalizePhrase(t))
      .find((tag) => tag && normalizedAliases.has(tag));
    if (hitYtTag) {
      return makeEvidence(
        contentId,
        def,
        9,
        'ambiguous-metadata',
        'review',
        'review',
        'none',
        `Raw YouTube tag "${hitYtTag}" suggests a possible match; never auto-included.`,
      );
    }
  }

  return makeEvidence(
    contentId,
    def,
    0,
    'none',
    'none',
    'none',
    'none',
    'No deterministic association signal matched.',
  );
}

/**
 * Evaluate a single item against ALL catalog titles (supports multi-title assignment).
 * Returns all non-'none' evidence records sorted by tier ascending.
 */
export function evaluateItemAssociations(
  item: TitleMatchCandidate,
  catalog: readonly TitleDefinition[],
  overridesBySlug: Record<string, NormalizedTitleOverrides> = {},
): AssociationEvidence[] {
  const results: AssociationEvidence[] = [];
  for (const def of catalog) {
    const ev = evaluateTitleAssociation(def, item, catalog, overridesBySlug);
    if (ev.decision !== 'none') results.push(ev);
  }
  return results.sort((a, b) => a.tier - b.tier || a.matchedTitle.localeCompare(b.matchedTitle));
}

/**
 * Build an editorial review queue of ambiguous items that were NOT auto-included.
 */
export function buildReviewQueue(
  items: readonly TitleMatchCandidate[],
  catalog: readonly TitleDefinition[],
  overridesBySlug: Record<string, NormalizedTitleOverrides> = {},
): AssociationEvidence[] {
  const queue: AssociationEvidence[] = [];
  for (const item of items) {
    for (const def of catalog) {
      const ev = evaluateTitleAssociation(def, item, catalog, overridesBySlug);
      if (ev.decision === 'review') queue.push(ev);
    }
  }
  return queue.sort((a, b) => a.matchedTitle.localeCompare(b.matchedTitle) || a.contentId.localeCompare(b.contentId));
}
