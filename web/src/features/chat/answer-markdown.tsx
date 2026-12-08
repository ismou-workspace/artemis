import {
  type ConversationFile,
  FILE_LINK_SCHEME,
  type Source,
} from '@ismou-workspace/artemis-contracts';
import { fileContentUrl } from '@ismou-workspace/artemis-contracts/client';
import { SourceBadge } from '@ismou-workspace/ui';
import { Markdown, type MarkdownLink } from '@ismou-workspace/ui/markdown';
import { useCallback } from 'react';
import { VISUAL_BLOCKS } from '../visuals/visual-blocks';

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
  /** The files the answer made, by name: a link or picture of one shows the file. */
  files: ReadonlyMap<string, ConversationFile>;
  streaming?: boolean;
}

/** What the assistant wrote: Markdown with its visuals, its sources and its files. */
export function AnswerMarkdown({ text, sources, files, streaming = false }: AnswerMarkdownProps) {
  const renderLink = useCallback(
    ({ href }: MarkdownLink) => {
      const source = sources.get(href);
      return source ? (
        <SourceBadge href={source.url} title={source.title ?? undefined} />
      ) : undefined;
    },
    [sources],
  );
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
      {text}
    </Markdown>
  );
}
