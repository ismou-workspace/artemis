import type { ContentBlockParam } from '@anthropic-ai/sdk/resources/messages';

/** A block as text: a picture or a PDF is only named, with its size. */
function textOfBlock(block: ContentBlockParam): string {
  if (block.type === 'text') return block.text;
  if ((block.type === 'image' || block.type === 'document') && block.source.type === 'base64') {
    const bytes = Math.floor((block.source.data.length * 3) / 4);
    return `<${block.type} media_type="${block.source.media_type}" bytes="${bytes}"/>`;
  }
  return JSON.stringify(block, null, 2);
}

/** A message's blocks as one text, a blank line between two. */
export function rawTextOf(blocks: readonly ContentBlockParam[]): string {
  return blocks.map(textOfBlock).join('\n\n');
}
