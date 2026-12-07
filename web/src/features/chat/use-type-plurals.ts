import { entityQueryKeys, fetchEntityTypes } from '@ismou-workspace/app-react';
import { entityTypeMessages } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useMessages } from '../../translations';

/** How long the types are taken as they are: they change with an app's release. */
const TYPES_STALE_TIME_MS = 60 * 60 * 1000;

/**
 * A type's plural, lowercase, in the person's language ("events"): what a step of the answer
 * names. The types are read only when `needed` (an answer that reached entities); until then,
 * and for a type no longer known, "entities".
 */
export function useTypePlurals(needed: boolean): (typeId: string) => string {
  const locale = useLocale();
  const fallback = useMessages().chat.tools.entities;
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
