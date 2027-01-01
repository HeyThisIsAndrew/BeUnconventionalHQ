/**
 * `sizes` for the Intel spread's FEATURE image (the large centre story).
 *
 * ONE constant, because three places need it and they had drifted: it was
 * written out in both ArticleThumb and IntelMagazine, and IntelLayout's LCP
 * preload carried an older copy without the big-screen steps. A preload whose
 * `imagesizes` disagrees with the <img>'s `sizes` makes the browser pick two
 * different files on a wide screen, so the preload became a second download
 * (the global QA sweep, rule 1, found it on /intel and every topic page).
 *
 * The page has no cap, so the column is a share of the window: 48vw with the
 * 2.15fr proportions in modules/intel.css, 46vw once they ease at 2560.
 */
export const INTEL_FEATURE_SIZES =
  '(max-width: 1100px) 94vw, (min-width: 2560px) 46vw, 49vw';
