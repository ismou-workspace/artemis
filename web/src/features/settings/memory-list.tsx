import type { Memory } from '@ismou-workspace/artemis-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Button,
  Caption,
  EmptyState,
  ErrorAlert,
  Inline,
  RowAction,
  RowCell,
  RowColumns,
  RowList,
  RowListItem,
  RowListSkeleton,
  SearchBox,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { BrainIcon, TrashIcon } from '@phosphor-icons/react';
import { useDeferredValue, useState } from 'react';
import { useMessages } from '../../translations';
import { useForgetMemory, useMemories } from './use-memories';

/** When a memory was said or happened, in the language spoken; as Hindsight wrote it otherwise. */
function useMemoryDate() {
  const locale = useLocale();
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' });
  return (date: string) => {
    const parsed = new Date(date);
    return Number.isNaN(parsed.getTime()) ? date : format.format(parsed);
  };
}

function MemoryRow({ memory }: { memory: Memory }) {
  const t = useMessages().settings.memory;
  const formatDate = useMemoryDate();
  const forget = useForgetMemory();
  return (
    <RowListItem>
      <RowColumns>
        <RowCell>
          <Stack gap="xs">
            <Text>{memory.text}</Text>
            {memory.date && <Caption>{formatDate(memory.date)}</Caption>}
          </Stack>
        </RowCell>
      </RowColumns>
      <RowAction>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t.forget}
          title={t.forget}
          loading={forget.isPending}
          onClick={() => forget.mutate(memory.id)}
        >
          <TrashIcon />
        </Button>
      </RowAction>
    </RowListItem>
  );
}

/** What Artemis remembers about the account: searched, and forgotten one by one. */
export function MemoryList() {
  const t = useMessages().settings.memory;
  const [search, setSearch] = useState('');
  const q = useDeferredValue(search.trim());
  const memories = useMemories(q);
  const shown = memories.data?.pages.flatMap((page) => page.memories) ?? [];

  return (
    <Stack gap="md">
      <SearchBox value={search} onValueChange={setSearch} placeholder={t.search} label={t.search} />
      {memories.isError && <ErrorAlert title={t.loadFailed} error={memories.error} />}
      {memories.isPending && <RowListSkeleton label={t.loading} rows={3} />}
      {memories.isSuccess && shown.length === 0 && (
        <EmptyState
          variant="plain"
          icon={<BrainIcon />}
          title={q ? t.noMatch : t.empty}
          description={q ? undefined : t.emptyDescription}
        />
      )}
      {shown.length > 0 && (
        <RowList aria-label={t.title}>
          {shown.map((memory) => (
            <MemoryRow key={memory.id} memory={memory} />
          ))}
        </RowList>
      )}
      {memories.hasNextPage && (
        <Inline justify="center">
          <Button
            variant="outline"
            loading={memories.isFetchingNextPage}
            onClick={() => memories.fetchNextPage()}
          >
            {t.showMore}
          </Button>
        </Inline>
      )}
    </Stack>
  );
}
