import {
  ImageGroupBlockSchema,
  ProductGroupBlockSchema,
  SpecSheetBlockSchema,
  TrendChartBlockSchema,
  VISUAL_LANGUAGES,
} from '@ismou-workspace/artemis-contracts';
import { Skeleton } from '@ismou-workspace/ui';
import { Diagram } from '@ismou-workspace/ui/diagram';
import { HighlightedCode, type MarkdownBlock } from '@ismou-workspace/ui/markdown';
import * as React from 'react';
import type { z } from 'zod';
import { ImageGroupBlockView } from './image-group-block';
import { ProductGroupBlockView } from './product-group-block';
import { SpecSheetBlockView } from './spec-sheet-block';

// The chart library loads with the first chart.
const TrendChart = React.lazy(() =>
  import('@ismou-workspace/ui/charts').then(({ TrendChart }) => ({ default: TrendChart })),
);

const blockSkeleton = <Skeleton className="h-32 w-full rounded-lg" />;

/** The block's JSON, if it has the shape `schema` says. */
function parseBlock<Schema extends z.ZodType>(
  schema: Schema,
  code: string,
): z.output<Schema> | undefined {
  try {
    const parsed = schema.safeParse(JSON.parse(code));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Draws a visual written as JSON: a placeholder while it arrives, the visual once whole, and
 * its source when it has another shape than the visual's.
 */
function jsonBlock<Schema extends z.ZodType>(
  schema: Schema,
  render: (block: z.output<Schema>) => React.ReactNode,
) {
  return ({ code, complete }: MarkdownBlock) => {
    if (!complete) return blockSkeleton;
    const block = parseBlock(schema, code);
    return block === undefined ? <HighlightedCode code={code} language="json" /> : render(block);
  };
}

/** The visuals an answer draws, by the language of their fenced block. */
export const VISUAL_BLOCKS: Readonly<Record<string, (block: MarkdownBlock) => React.ReactNode>> = {
  [VISUAL_LANGUAGES.images]: jsonBlock(ImageGroupBlockSchema, (block) => (
    <ImageGroupBlockView block={block} />
  )),
  [VISUAL_LANGUAGES.products]: jsonBlock(ProductGroupBlockSchema, (block) => (
    <ProductGroupBlockView block={block} />
  )),
  [VISUAL_LANGUAGES.specs]: jsonBlock(SpecSheetBlockSchema, (block) => (
    <SpecSheetBlockView block={block} />
  )),
  [VISUAL_LANGUAGES.chart]: jsonBlock(TrendChartBlockSchema, (block) => (
    <React.Suspense fallback={blockSkeleton}>
      <TrendChart {...block} />
    </React.Suspense>
  )),
  [VISUAL_LANGUAGES.diagram]: ({ code, complete }) => <Diagram source={code} pending={!complete} />,
};
