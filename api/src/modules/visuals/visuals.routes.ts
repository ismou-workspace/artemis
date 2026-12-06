import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  type ImageResult,
  ImageSearchQuerySchema,
  type ProductLookup,
  ProductLookupQuerySchema,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import { z } from 'zod';
import type { VisualsService } from './visuals.service';

const PictureParamsSchema = z.object({ pictureId: z.string() });

/** How long browsers keep a picture: the same address always serves the same one. */
const PICTURE_MAX_AGE_SECONDS = 24 * 60 * 60;

export interface VisualsRoutesOptions {
  visualsService: VisualsService;
  requirePermissions: Platform['requirePermissions'];
}

/** The pictures and products answers show, found on the web and served by Artemis. */
export function createVisualsRoutes({ visualsService, requirePermissions }: VisualsRoutesOptions) {
  return new Hono()
    .get(
      ARTEMIS_API_PATHS.imageSearch,
      requirePermissions(),
      validate('query', ImageSearchQuerySchema),
      async (context) => {
        const { query, count } = context.req.valid('query');
        const images = await visualsService.images(query, count);
        return context.json(images satisfies ImageResult[]);
      },
    )
    .get(
      ARTEMIS_API_PATHS.productLookup,
      requirePermissions(),
      validate('query', ProductLookupQuerySchema),
      async (context) => {
        const { name, link } = context.req.valid('query');
        const product = await visualsService.product(name, link);
        return context.json(product satisfies ProductLookup);
      },
    )
    .get(
      ARTEMIS_API_PATHS.picture,
      requirePermissions(),
      validate('param', PictureParamsSchema),
      async (context) => {
        const picture = await visualsService.picture(context.req.valid('param').pictureId);
        return context.body(new Uint8Array(picture.body), 200, {
          'Content-Type': picture.contentType,
          'Cache-Control': `private, max-age=${PICTURE_MAX_AGE_SECONDS}`,
          'Content-Security-Policy': "default-src 'none'; sandbox",
        });
      },
    );
}
