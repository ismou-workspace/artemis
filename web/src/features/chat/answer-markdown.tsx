import { FILE_LINK_SCHEME, type Source } from '@ismou-workspace/artemis-contracts';
import { SourceBadge } from '@ismou-workspace/ui';
import { Markdown, type MarkdownLink } from '@ismou-workspace/ui/markdown';
import { useCallback } from 'react';
import { fileContentUrl } from '../../api/files.api';
import { VISUAL_BLOCKS } from '../visuals/visual-blocks';

/**
 * The address of a link or picture of an answer: a file the assistant shared becomes the
 * file's; pictures of other sites are dropped (they would tell those sites who reads the
 * answer), the visuals show the web's pictures instead, through Artemis.
 */
function answerUrl(url: string, key: 'href' | 'src'): string {
  if (url.startsWith(FILE_LINK_SCHEME)) return fileContentUrl(url.slice(FILE_LINK_SCHEME.length));
  return key === 'src' ? '' : url;
}

export interface AnswerMarkdownProps {
  text: string;
  /** The pages the answer's tools found or read: a link to one shows as a source. */
  sources: ReadonlyMap<string, Source>;
  streaming?: boolean;
}

/** What the assistant wrote: Markdown with its visuals, its sources and its files. */
export function AnswerMarkdown({ text, sources, streaming = false }: AnswerMarkdownProps) {
  const renderLink = useCallback(
    ({ href }: MarkdownLink) => {
      const source = sources.get(href);
      return source ? (
        <SourceBadge href={source.url} title={source.title ?? undefined} />
      ) : undefined;
    },
    [sources],
  );
  return (
    <Markdown
      blocks={VISUAL_BLOCKS}
      renderLink={renderLink}
      transformUrl={answerUrl}
      streaming={streaming}
    >
      {text}
    </Markdown>
  );
}
