import { entityQueryKeys, fetchEntityTypes } from '@ismou-workspace/app-client';
import { entityTypeMessages, type Locale } from '@ismou-workspace/contracts';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { TOOL_STEP_MESSAGES } from './tool-step-messages.ts';

/** How long the types are taken as they are: they change with an app's release. */
const TYPES_STALE_TIME_MS = 60 * 60 * 1000;

/**
 * A type's plural, lowercase, in `locale` ("events"): what a step of the answer names. The
 * types are read only when `needed` (an answer that reached entities); until then, and for a
 * type no longer known, "entities".
 */
export function useTypePlurals(needed: boolean, locale: Locale): (typeId: string) => string {
  const fallback = TOOL_STEP_MESSAGES[locale].entities;
  const { data } = useQuery({
    queryKey: entityQueryKeys.types,
    queryFn: ({ signal }) => fetchEntityTypes(signal),
    staleTime: TYPES_STALE_TIME_MS,
    enabled: needed,
  });
  return useCallback(
    (typeId: string) => {
      const type = data?.types.find((candidate) => candidate.id === typeId);
      return type ? entityTypeMessages(type, locale).plural.toLocaleLowerCase(locale) : fallback;
    },
    [data, locale, fallback],
  );
}
