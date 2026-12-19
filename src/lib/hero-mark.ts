/**
 * Which mark a hero shows for an item, and what it is called.
 *
 * ONE cascade for the server render and the client swap. They used to be
 * written out twice, and the client copy (FeedSpotlightHero's card swap,
 * which also serves /feed?play=<id>) skipped the FYC studio step: Michael
 * loaded through ?play showed the HQ house mark while its button read
 * EXPLORE UNIVERSAL PICTURES, because Universal's hub document carries no
 * logo and the FYC lineup's Universal mark was never handed to the client.
 *
 * Order: an editor's override, then the FYC studio the hub decided, then the
 * item's hub, then the house. The label always names the mark that won, so a
 * screen reader is never told one company while the eye sees another.
 * Plain data in, plain data out: no store imports, testable under node.
 */
export const HOUSE_LABEL = 'BE Unconventional HQ';

export interface HeroMarkInput {
  /** customHeroLogo, already resolved to a URL. */
  overrideSrc?: string | null;
  overrideLabel?: string | null;
  /** The FYC studio's own mark, only when the hub decided the studio AND it
      wins over the item's tags (fycStudioWins). */
  fycSrc?: string | null;
  fycLabel?: string | null;
  /** The item's hub (resolveEntity). Ignored for a house piece. */
  hubSrc?: string | null;
  hubLabel?: string | null;
  /** tags.ts `house`: a piece naming rival studios carries no hub mark. */
  house?: boolean;
}

export interface HeroMark {
  /** Empty when the house mark should show (the caller owns that asset). */
  src: string;
  label: string;
  isHouse: boolean;
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());

export function pickHeroMark(input: HeroMarkInput): HeroMark {
  const hubLabel = (input.hubLabel || '').trim();
  if (input.overrideSrc) {
    return { src: input.overrideSrc, label: input.overrideLabel || hubLabel || HOUSE_LABEL, isHouse: false };
  }
  if (input.fycSrc) {
    const label = (input.fycLabel || '').trim();
    /* fyc.json labels are written in capitals for the chips ("UNIVERSAL
       PICTURES"); alt text reads them as a name. */
    return { src: input.fycSrc, label: label ? (label === label.toUpperCase() ? titleCase(label) : label) : HOUSE_LABEL, isHouse: false };
  }
  if (!input.house && input.hubSrc) {
    return { src: input.hubSrc, label: hubLabel || HOUSE_LABEL, isHouse: false };
  }
  return { src: '', label: HOUSE_LABEL, isHouse: true };
}
