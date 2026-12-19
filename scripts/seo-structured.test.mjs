/**
 * SEO-001/004/005/010 (production audit, 2026-12-17): structured data and
 * sitemap dates that the audit found missing. Pure functions are run; the
 * template wiring is read from source, as the other SEO suites do.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { breadcrumbSchema, jsonLd } from '../src/lib/seo-meta.ts';
import { buildEventSchema } from '../src/lib/event-seo.ts';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('breadcrumbSchema: absolute items, positions from 1, nothing for a lone crumb', () => {
  const b = breadcrumbSchema([{ name: 'Home', path: '/' }, { name: 'Events', path: '/events' }, { name: 'SDCC 2026', path: '/events/sdcc-2026' }], 'https://beunconventionalhq.com/');
  assert.equal(b['@type'], 'BreadcrumbList');
  assert.deepEqual(b.itemListElement.map((i) => [i.position, i.item]), [[1, 'https://beunconventionalhq.com/'], [2, 'https://beunconventionalhq.com/events'], [3, 'https://beunconventionalhq.com/events/sdcc-2026']]);
  assert.equal(breadcrumbSchema([{ name: 'Home', path: '/' }], 'https://x.test/'), null);
  assert.equal(breadcrumbSchema([{ name: 'Home', path: '/' }, { name: '', path: '/a' }], 'https://x.test/'), null, 'an unnamed crumb is dropped');
  assert.ok(!jsonLd({ a: '</script>' }).includes('</script>'));
});

test('event schema: in person only when there is a venue; no invented organizer', () => {
  const withVenue = buildEventSchema({ title: 'Con', startDate: '2027-07-01', location: { venue: 'Convention Center', city: 'San Diego' } }, {});
  assert.equal(withVenue.eventAttendanceMode, 'https://schema.org/OfflineEventAttendanceMode');
  assert.equal(withVenue.organizer, undefined);
  const noVenue = buildEventSchema({ title: 'Con', startDate: '2027-07-01' }, {});
  assert.equal(noVenue.eventAttendanceMode, undefined);
});

test('breadcrumbs on every non-article template the audit listed', () => {
  for (const f of ['src/components/EventFeatured.astro', 'src/components/EventAnnouncement.astro', 'src/pages/featured/[slug].astro', 'src/pages/events/[slug]/coverage/[...page].astro', 'src/pages/fyc/archive.astro', 'src/pages/media-kit.astro', 'src/pages/press/kit.astro']) {
    assert.match(read(f), /breadcrumbSchema\(\[/, f);
    assert.match(read(f), /type="application\/ld\+json"/, f);
  }
});

test('the two kits carry the social and robots tags Layout gives other pages', () => {
  for (const f of ['src/pages/media-kit.astro', 'src/pages/press/kit.astro']) {
    const s = read(f);
    for (const tag of ['twitter:title', 'twitter:description', 'twitter:image', 'name="robots" content="max-image-preview:large"', 'application/rss+xml']) assert.ok(s.includes(tag), `${f}: ${tag}`);
  }
});

test('Organization.logo is an ImageObject', () => {
  assert.match(read('src/layouts/Layout.astro'), /logo: \{ '@type': 'ImageObject', url: new URL\(organizationLogoSrc, site\.url\)\.toString\(\) \}/);
});

test('sitemap lastmod: hubs, indexes and the FYC season are dated from data; pages inherit their section', () => {
  const c = read('astro.config.mjs');
  assert.match(c, /ARTICLE_LASTMOD\.set\(`\/featured\/\$\{slug\}`, stamp\)/);
  assert.match(c, /ARTICLE_LASTMOD\.set\('\/featured', newest\(hubDates\)\)/);
  assert.match(c, /ARTICLE_LASTMOD\.set\('\/events', newest\(eventDates\)\)/);
  assert.match(c, /ARTICLE_LASTMOD\.set\(`\/fyc\/\$\{season\.slug\}`, date\)/);
  assert.match(c, /ARTICLE_LASTMOD\.get\(url\.pathname\.replace\(\/\\\/\\d\+\$\/, ''\)\)/);
  assert.doesNotMatch(c.slice(c.indexOf('SEO-005'), c.indexOf('SEO-005') + 3000), /new Date\(\)\.toISOString\(\)/, 'never the build time');
});
