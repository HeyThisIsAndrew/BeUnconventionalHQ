import { defineType, defineField } from 'sanity';

/**
 * FYC Outlet — a studio or streamer displayed in the monochrome outlet
 * filter strip on /fyc/<season>. `coverageCount` is intentionally NOT stored
 * on the document; it is always computed dynamically from matching coverage.
 */
export default defineType({
  name: 'fycOutlet',
  title: 'FYC Outlet',
  type: 'document',
  fields: [
    defineField({
      name: 'name',
      title: 'Outlet Name',
      type: 'string',
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'slug',
      title: 'Slug',
      type: 'slug',
      options: { source: 'name', maxLength: 64 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: 'logo',
      title: 'Monochrome White Logo (SVG)',
      type: 'image',
      options: { accept: '.svg,image/svg+xml' },
      description: 'White monochrome outlet logo SVG, never cropped.',
    }),
    defineField({
      name: 'logoFallbackText',
      title: 'Logo Fallback Text',
      type: 'string',
      description: 'Uppercase text fallback used only if no SVG asset is attached.',
    }),
  ],
  preview: {
    select: { title: 'name', subtitle: 'slug.current', media: 'logo' },
  },
});
