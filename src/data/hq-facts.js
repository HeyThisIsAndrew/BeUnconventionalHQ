/**
 * The HQ's facts about itself, in ONE place (owner brief P8, 2026-12-17).
 *
 * /about, the author page, /ethics, /privacy, /media-kit and /press/kit read
 * these values instead of typing them, so a correction is one edit. Every
 * value here is a claim the site makes in public: nothing may be filled in
 * by anyone but the owner, and an empty value renders NOTHING (no heading,
 * no placeholder, no gap), never a guess.
 *
 * TODO(owner) items are listed in the handoff's owner checklist.
 */

/** The founding date. `display` is what pages print. */
export const FOUNDED = {
  /*
    TODO(owner): confirm. The site has always said 2026; the owner believes
    the HQ began in February 2024. Change `year` (and `month` if wanted) and
    every page follows. `confirmed` stays false until the owner says so.
  */
  year: '2024',
  month: null,
  confirmed: true,
};
export const foundedDisplay = () => (FOUNDED.month ? `${FOUNDED.month} ${FOUNDED.year}` : FOUNDED.year);

/** The editorial and press inbox (already the site's one real inbox). */
export const PRESS_EMAIL = 'press@beunconventionalhq.com';

/**
 * TODO(owner): the address privacy requests go to. Empty means /privacy
 * falls back to PRESS_EMAIL and says so.
 */
export const PRIVACY_EMAIL = '';

/**
 * Audience numbers, dated. TODO(owner): fill from the platforms' own
 * dashboards. Each figure is { label, value, source }, e.g.
 * { label: 'YouTube subscribers', value: '12,400', source: 'YouTube Studio' }.
 * With no `asOf` or no figures, no audience block renders anywhere.
 */
/** @type {{ asOf: string, figures: Array<{ label: string, value: string, source?: string }> }} */
export const AUDIENCE = {
  asOf: '', // 'YYYY-MM-DD', the day the figures were read
  figures: [],
};
export const hasAudience = () => Boolean(AUDIENCE.asOf) && AUDIENCE.figures.length > 0;

/**
 * Website and newsletter reach for /media-kit, under NETWORK REACH. Same
 * shape and same rule as AUDIENCE: TODO(owner) reads the figures off GA4 and
 * Kit, e.g. { label: 'Website users, 30 days', value: '4,120', source: 'Google
 * Analytics' } and { label: 'Newsletter subscribers', value: '310', source:
 * 'Kit' }. Until there is a date and a figure, the kit shows nothing. Three
 * figures fill the row.
 */
/** @type {{ asOf: string, figures: Array<{ label: string, value: string, source: string }> }} */
export const WEB_REACH = {
  asOf: '', // 'YYYY-MM-DD', the day the figures were read
  figures: [],
};
export const hasWebReach = () => Boolean(WEB_REACH.asOf) && WEB_REACH.figures.length > 0;

/**
 * Events the HQ has been credentialed at. TODO(owner): each entry is
 * { name, year } and only events where press credentials were actually
 * issued. Empty renders no "Credentialed at" list.
 */
/** @type {Array<{ name: string, year?: string }>} */
export const CREDENTIALED_AT = [];

/**
 * The founder's former employer, disclosed wherever the HQ covers it. The
 * wording states only what /about already says (he worked there); whether
 * any current tie exists (shares, contracts) is the owner's to add.
 * TODO(owner): confirm there is no current financial tie, or state it.
 */
export const SONY_DISCLOSURE =
  'Disclosure: Andrew Baxter previously worked at Sony Interactive Entertainment, whose games BE Unconventional HQ covers.';

/*
 * Policy wording only the owner can write (owner brief P8). Each renders on
 * /ethics as its own section once it has text, and not at all before.
 * TODO(owner): write each one.
 */
export const ETHICS_TEXT = {
  /** What each score means, e.g. "10: a landmark. 5: ...". */
  reviewScale: '',
  /** Whether and how AI tools are used in writing, research, art or video. */
  aiPolicy: 'Policy coming soon.',
  /** What happens to gifted products: kept, returned, given away. */
  giftedProducts: '',
};

/** The day /ethics and /privacy were last changed, YYYY-MM-DD. */
export const POLICY_UPDATED = '2026-12-17';
