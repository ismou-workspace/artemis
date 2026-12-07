import type { Platform } from '@ismou-workspace/app-server';
import {
  ARTEMIS_API_PATHS,
  SearchQuerySchema,
  type SearchResults,
} from '@ismou-workspace/artemis-contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { SearchService } from './search.service';

export interface SearchRoutesOptions {
  searchService: SearchService;
  requirePermissions: Platform['requirePermissions'];
}

/** Search across the signed-in account's conversations and their messages. */
export function createSearchRoutes({ searchService, requirePermissions }: SearchRoutesOptions) {
  return new Hono().get(
    ARTEMIS_API_PATHS.search,
    requirePermissions(),
    validate('query', SearchQuerySchema),
    (context) => {
      const { q, kind } = context.req.valid('query');
      const results = searchService.search(context.get('current').account.id, q, kind);
      return context.json(results satisfies SearchResults);
    },
  );
}
