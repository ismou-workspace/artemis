import {
  type ConversationFile,
  FILE_LINK_SCHEME,
  SANDBOX_LINK_SCHEME,
  type Source,
  sandboxLinkPath,
} from '@ismou-workspace/artemis-contracts';
import { faviconUrl, fileContentUrl } from '@ismou-workspace/artemis-contracts/client';
import { AttachmentChip, SourceBadge } from '@ismou-workspace/ui';
import { Markdown, type MarkdownLink } from '@ismou-workspace/ui/markdown';
import { memo, useCallback, useMemo } from 'react';
import { VISUAL_BLOCKS } from '../visuals/visual-blocks';
import { unwrapCitations } from './answer-citations';
import { sameEntries } from './same-entries';

/** The name a link of the answer gives a file it made (`artemis-file:report.pdf`). */
function fileNameOf(url: string): string {
  const name = url.slice(FILE_LINK_SCHEME.length);
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export interface AnswerMarkdownProps {
  text: string;
  /** The pages the answer found, read or cited: a link to one shows as a source. */
  sources: ReadonlyMap<string, Source>;
  /** The files it may link to (`linkedFilesOf`): a link or picture of one shows the file. */
  files: ReadonlyMap<string, ConversationFile>;
  streaming?: boolean;
}

/**
 * What the assistant wrote: Markdown with its visuals, its sources and its files. Drawn again only
 * when its text, its sources or its files changed: a streamed answer rebuilds them for each chunk,
 * and the bubbles already written must not be parsed again for it.
 */
export const AnswerMarkdown = memo(
  function AnswerMarkdown({ text, sources, files, streaming = false }: AnswerMarkdownProps) {
    const renderLink = useCallback(
      ({ href }: MarkdownLink) => {
        // A linked file of the person's computer is a card; a picture of one shows as itself.
        const file = [...files.values()].find((made) => fileContentUrl(made.id) === href);
        if (file) {
          return <AttachmentChip name={file.name} contentType={file.contentType} href={href} />;
        }
        const source = sources.get(href);
        return source ? (
          <SourceBadge
            href={source.url}
            title={source.title ?? undefined}
            iconUrl={faviconUrl(source.url)}
            // Outlined, not filled: it reads on the muted bubble and on the panel's white card alike.
            className="border bg-transparent"
          />
        ) : undefined;
      },
      [sources, files],
    );
    // The citations show as badges alone: the parentheses and commas the model wrote around them go.
    const shown = useMemo(() => unwrapCitations(text, sources.keys()), [text, sources]);
    /*
     * A file the answer made is linked by its name, and becomes the file's address (none while it
     * isn't kept yet). Pictures of other sites are dropped (they would tell those sites who reads
     * the answer): the visuals show the web's pictures instead, through Artemis.
     */
    const transformUrl = useCallback(
      (url: string, key: 'href' | 'src') => {
        if (url.startsWith(FILE_LINK_SCHEME)) {
          const file = files.get(fileNameOf(url));
          return file ? fileContentUrl(file.id) : '';
        }
        if (url.startsWith(SANDBOX_LINK_SCHEME)) {
          const path = sandboxLinkPath(url);
          const file = path === undefined ? undefined : files.get(path);
          return file ? fileContentUrl(file.id) : '';
        }
        return key === 'src' ? '' : url;
      },
      [files],
    );
    return (
      <Markdown
        blocks={VISUAL_BLOCKS}
        renderLink={renderLink}
        transformUrl={transformUrl}
        streaming={streaming}
      >
        {shown}
      </Markdown>
    );
  },
  (before, after) =>
    before.text === after.text &&
    before.streaming === after.streaming &&
    sameEntries(before.sources, after.sources) &&
    sameEntries(before.files, after.files),
);
