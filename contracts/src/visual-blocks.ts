import { WebUrlSchema } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * The visuals the assistant writes in its answers: fenced blocks of JSON, by language, which the
 * web client draws (a picture strip, product cards, a table of specs, a chart). Its system prompt
 * teaches the same shapes, so both sides read them from here.
 */

/** The fence languages of the visuals; Mermaid diagrams (`mermaid`) are drawn as well. */
export const VISUAL_LANGUAGES = {
  images: 'images',
  products: 'products',
  specs: 'specs',
  chart: 'chart',
  diagram: 'mermaid',
} as const;

/**
 * How answers link a file the assistant shared: `[report.pdf](artemis-file:<id>)`, which the web
 * client turns into the file's address.
 */
export const FILE_LINK_SCHEME = 'artemis-file:';

/** Pictures of something, found on the web: one search per query. */
export const ImageGroupBlockSchema = z.object({
  queries: z.array(z.string().trim().min(1).max(200)).min(1).max(6),
  /** How many pictures each query shows. */
  perQuery: z.number().int().min(1).max(4).default(1),
});

export type ImageGroupBlock = z.output<typeof ImageGroupBlockSchema>;

/** Products to compare or buy, each with its picture found from its page or its name. */
export const ProductGroupBlockSchema = z.object({
  products: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        /** Its page, when known: the picture comes from there. */
        link: WebUrlSchema.optional(),
        /** As it should read ("€249"). */
        price: z.string().max(40).optional(),
        /** Out of 5. */
        rating: z.number().min(0).max(5).optional(),
        description: z.string().max(300).optional(),
      }),
    )
    .min(1)
    .max(8),
});

export type ProductGroupBlock = z.output<typeof ProductGroupBlockSchema>;

/** The properties of one thing, a label then its value on each line. */
export const SpecSheetBlockSchema = z.object({
  title: z.string().trim().min(1).max(200),
  subtitle: z.string().max(200).optional(),
  rows: z
    .array(z.object({ label: z.string().min(1).max(100), value: z.string().max(500) }))
    .min(1)
    .max(40),
});

export type SpecSheetBlock = z.output<typeof SpecSheetBlockSchema>;

/** A figure and how it moved over time. */
export const TrendChartBlockSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    value: z.string().max(40),
    delta: z.string().max(40).optional(),
    trend: z.enum(['up', 'down', 'flat']).optional(),
    upIsGood: z.boolean().optional(),
    points: z.array(z.number().finite()).min(2).max(120),
    labels: z.array(z.string().max(40)).max(120).optional(),
    unit: z.string().max(10).optional(),
    variant: z.enum(['area', 'bars']).optional(),
  })
  .refine((chart) => !chart.labels || chart.labels.length === chart.points.length, {
    message: 'Give one label per point.',
    path: ['labels'],
  });

export type TrendChartBlock = z.output<typeof TrendChartBlockSchema>;
