/**
 * Optical sizing for studio marks on /fyc (2026-12-11).
 *
 * The twelve studio logos range from Disney's 6:1 wordmark to Sony's 0.65:1
 * stacked torch, so one fixed HEIGHT made Disney a long bar and Sony a
 * smudge, and one fixed WIDTH does the reverse. Every mark is instead scaled
 * to roughly the same visual AREA: its height is the slot's base height times
 * sqrt(REFERENCE / aspect), clamped so a very tall or very wide mark stays
 * legible and inside its box. The CSS (`.fyc-meta__mark`) pays the scale
 * back with negative margin, so every mark occupies exactly the base height
 * in the line and is centred on it: one baseline whatever the logo.
 *
 * Aspect ratios are the files' own (SVG viewBox, PNG header).
 * scripts/fyc.test.mjs re-reads every file in public/logos/fyc and fails if
 * this table is missing one or has drifted from it.
 */
export const FYC_LOGO_ASPECT: Record<string, number> = {
  '/logos/fyc/a24.svg': 2.438,
  '/logos/fyc/amazon-mgm.svg': 4.756,
  '/logos/fyc/apple.svg': 2.636,
  '/logos/fyc/disney.svg': 6.162,
  '/logos/fyc/focus-features.svg': 3.656,
  '/logos/fyc/ketchup-entertainment.png': 3.083,
  '/logos/fyc/lionsgate.svg': 7.89,
  '/logos/fyc/mubi.svg': 3.263,
  '/logos/fyc/neon.svg': 3.552,
  '/logos/fyc/netflix.svg': 3.7,
  '/logos/fyc/paramount.svg': 3.281,
  '/logos/fyc/sony.svg': 0.645,
  '/logos/fyc/universal.svg': 1.892,
  '/logos/fyc/warner-bros.svg': 1.089,
};

/** The aspect every other mark is sized against (a typical wordmark). */
export const FYC_LOGO_REFERENCE_ASPECT = 3.2;
export const FYC_LOGO_SCALE = { min: 0.75, max: 1.7 } as const;

/**
 * A floor for a mark whose detail the equal-area rule shrinks past reading.
 * The Walt Disney Studios is a 6:1 script with a small "The" and "Studios":
 * area-matched it came out 12px tall in the selection rows (74x12, the
 * brief, 2026-12-13), where the script reads as a squiggle. It keeps its
 * own artwork; only its size has a floor.
 */
export const FYC_LOGO_MIN_SCALE: Record<string, number> = {
  '/logos/fyc/disney.svg': 1.2,
};

/** The multiplier on the slot's base height for this mark; 1 when unknown. */
export function fycLogoScale(src: string | null | undefined): number {
  const key = src ? src.split('?')[0] : '';
  const aspect = key ? FYC_LOGO_ASPECT[key] : undefined;
  if (!aspect || !Number.isFinite(aspect) || aspect <= 0) return 1;
  const floor = FYC_LOGO_MIN_SCALE[key] ?? 0;
  const raw = Math.max(floor, Math.sqrt(FYC_LOGO_REFERENCE_ASPECT / aspect));
  const clamped = Math.min(FYC_LOGO_SCALE.max, Math.max(FYC_LOGO_SCALE.min, raw));
  return Math.round(clamped * 100) / 100;
}
