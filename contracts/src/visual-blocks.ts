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
 * How answers link a file the assistant made, by its name: `[report.pdf](artemis-file:report.pdf)`
 * (or `![chart](artemis-file:chart.png)` to show a picture), which the web client turns into the
 * address of the answer's file of that name.
 */
export const FILE_LINK_SCHEME = 'artemis-file:';

/**
 * How the assistant shows a file of the account's sandbox in its answer: a link or a picture to
 * `sandbox:/home/user/report.pdf`. A copy of the file is kept with the conversation.
 */
export const SANDBOX_LINK_SCHEME = 'sandbox:';

/** The shapes of a picture strip's tiles: square (faces, things), photo, wide (places, scenes). */
export const IMAGE_ASPECT_RATIOS = ['1:1', '5:4', '16:9'] as const;

export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number];

/** Pictures of one subject, found on the web: one search per query, shown in one strip. */
export const ImageGroupBlockSchema = z.object({
  queries: z.array(z.string().trim().min(1).max(200)).min(1).max(8),
  /** How many pictures each query shows. */
  perQuery: z.number().int().min(1).max(8).default(1),
  aspectRatio: z.enum(IMAGE_ASPECT_RATIOS).default('1:1'),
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
    .array(
      z.object({
        label: z.string().min(1).max(100),
        value: z.string().max(500),
        /** One of the facts that matter most: highlighted. */
        emphasis: z.boolean().optional(),
      }),
    )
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
