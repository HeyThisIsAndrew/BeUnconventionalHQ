import { defineType, defineField } from 'sanity';

/**
 * FYC Season — time-boxed seasonal hub configuration (e.g. FYC Oscars 2026).
 * Only published coverage items referencing this season appear; private FYC
 * screening dates, venues, and RSVPs are never stored or displayed.
 */
export default defineType({
  name: 'fycSeason',
  title: 'FYC Season',
  type: 'document',
  fields: [
    defineField({
      name: 'title',
      title: 'Season Title',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'title', maxLength: 64 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'awardName',
      title: 'Award Name',
      type: 'string',
      description: 'e.g. 99th Academy Awards',
    }),
    defineField({
      name: 'nominationsDate',
      title: 'Nominations Date',
      type: 'date',
      options: { dateFormat: 'YYYY-MM-DD' },
    }),
    defineField({
      name: 'ceremonyDate',
      title: 'Ceremony Date',
      type: 'date',
      options: { dateFormat: 'YYYY-MM-DD' },
    }),
    defineField({
      name: 'startDate',
      title: 'Season Window Start Date',
      type: 'date',
      options: { dateFormat: 'YYYY-MM-DD' },
    }),
    defineField({
      name: 'endDate',
      title: 'Season Window End Date',
      type: 'date',
      options: { dateFormat: 'YYYY-MM-DD' },
    }),
    defineField({
      name: 'isActive',
      title: 'Active Season',
      type: 'boolean',
      initialValue: false,
    }),
    defineField({
      name: 'heroMark',
      title: 'Hero Mark Token',
      type: 'string',
      initialValue: 'FYC/26',
    }),
    defineField({
      name: 'credentialBadge',
      title: 'Credential Badge Label',
      type: 'string',
      initialValue: 'OSCARS 2026',
    }),
    defineField({
      name: 'heroDeck',
      title: 'Hero Deck',
      type: 'text',
      rows: 2,
    }),
    defineField({
      name: 'eventPage',
      title: 'Public Ceremony Event Page',
      type: 'reference',
      to: [{ type: 'event' }],
      description: 'Public ceremony event page linked by the Season Ledger CTA.',
    }),
    defineField({
      name: 'outlets',
      title: 'Studio & Streamer Outlets',
      type: 'array',
      of: [{ type: 'reference', to: [{ type: 'fycOutlet' }] }],
    }),
  ],
  preview: {
    select: { title: 'title', subtitle: 'awardName', active: 'isActive' },
    prepare({ title, subtitle, active }: any) {
      return {
        title: title || 'Untitled FYC Season',
        subtitle: `${active ? 'ACTIVE · ' : ''}${subtitle || ''}`,
      };
    },
  },
});
