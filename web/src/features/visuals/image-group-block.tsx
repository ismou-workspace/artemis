import {
  type ImageAspectRatio,
  type ImageGroupBlock,
  type ImageResult,
  MAX_IMAGE_RESULTS,
} from '@ismou-workspace/artemis-contracts';
import { PictureStrip, PictureStripSkeleton } from '@ismou-workspace/ui';
import { pictureUrl } from '../../api/visuals.api';
import { useMessages } from '../../translations';
import { useImageSearches } from './use-visuals';

/** Each shape of tiles, as a width over a height. */
const RATIOS: Record<ImageAspectRatio, number> = { '1:1': 1, '5:4': 5 / 4, '16:9': 16 / 9 };

/** How far a picture's shape is from the tiles': one of unknown size comes last. */
function misfit({ width, height }: ImageResult, ratio: number): number {
  return width && height ? Math.abs(Math.log(width / height / ratio)) : Number.POSITIVE_INFINITY;
}

/**
 * The pictures a group shows: for each query, the `perQuery` found that best fit the tiles' shape
 * (in the order found when they fit as well); then the first of each query in turn, the second of
 * each, and so on. A picture two queries found shows once.
 */
export function picturesOf(
  found: readonly (readonly ImageResult[])[],
  perQuery: number,
  aspectRatio: ImageAspectRatio,
): ImageResult[] {
  const ratio = RATIOS[aspectRatio];
  const chosen = found.map((images) =>
    [...images].sort((a, b) => misfit(a, ratio) - misfit(b, ratio)).slice(0, perQuery),
  );
  const pictures = new Map<string, ImageResult>();
  for (let rank = 0; rank < perQuery; rank++) {
    for (const images of chosen) {
      const image = images[rank];
      if (image && !pictures.has(image.pictureId)) pictures.set(image.pictureId, image);
    }
  }
  return [...pictures.values()];
}

/** Pictures of one subject, found on the web, in one row: each opens in the viewer. */
export function ImageGroupBlockView({ block }: { block: ImageGroupBlock }) {
  const t = useMessages().visuals;
  // A search gives its most pictures at once: the group picks those that fit its tiles.
  const searches = useImageSearches(block.queries, MAX_IMAGE_RESULTS);
  const label = block.queries.join(', ');

  if (searches.some((search) => search.isPending)) {
    return (
      <PictureStripSkeleton
        count={block.queries.length * block.perQuery}
        shape={block.aspectRatio}
        label={t.loadingImages}
      />
    );
  }
  const images = picturesOf(
    searches.map((search) => search.data ?? []),
    block.perQuery,
    block.aspectRatio,
  );
  // Pictures are a garnish of the answer: none found, none shown.
  if (images.length === 0) return null;
  return (
    <PictureStrip
      label={label}
      shape={block.aspectRatio}
      pictures={images.map((image) => ({
        id: image.pictureId,
        src: pictureUrl(image.pictureId),
        thumbnailSrc: pictureUrl(image.thumbnailId),
        title: image.title,
        pageUrl: image.pageUrl,
      }))}
    />
  );
}
