import type { ImageGroupBlock } from '@ismou-workspace/artemis-contracts';
import {
  Identity,
  Tile,
  TileGrid,
  TileGridSkeleton,
  TileMedia,
  TileTarget,
} from '@ismou-workspace/ui';
import { ImageIcon } from '@phosphor-icons/react';
import { pictureUrl } from '../../api/visuals.api';
import { useMessages } from '../../translations';
import { useImageSearches } from './use-visuals';

/** Pictures of something, found on the web, each opening its page. */
export function ImageGroupBlockView({ block }: { block: ImageGroupBlock }) {
  const t = useMessages().visuals;
  const searches = useImageSearches(block.queries, block.perQuery);

  if (searches.some((search) => search.isPending)) {
    return (
      <TileGridSkeleton label={t.loadingImages} tiles={block.queries.length * block.perQuery} />
    );
  }
  // Pictures are a garnish of the answer: none found, none shown.
  const found = searches.flatMap((search) => search.data ?? []);
  // Two queries may find the same picture: it shows once.
  const images = [...new Map(found.map((image) => [image.pictureId, image])).values()];
  if (images.length === 0) return null;
  return (
    <TileGrid>
      {images.map((image) => (
        <Tile key={image.pictureId}>
          <TileTarget asChild>
            <a href={image.pageUrl} target="_blank" rel="noopener noreferrer">
              <TileMedia src={pictureUrl(image.thumbnailId)} fit="center">
                <ImageIcon className="size-6 text-muted-foreground" />
              </TileMedia>
              <Identity size="sm" title={image.title} />
            </a>
          </TileTarget>
        </Tile>
      ))}
    </TileGrid>
  );
}
