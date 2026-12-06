import type { ImageResult } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { picturesOf } from '../../../src/features/visuals/image-group-block';

/** A picture found on the web, of that size. */
function image(pictureId: string, width: number | null, height: number | null): ImageResult {
  return {
    title: pictureId,
    pageUrl: `https://pages.test/${pictureId}`,
    pictureId,
    thumbnailId: `${pictureId}-small`,
    width,
    height,
  };
}

const idsOf = (images: readonly ImageResult[]) => images.map(({ pictureId }) => pictureId);

describe('the pictures of an image group', () => {
  it("keeps each query's pictures that fit the tiles best, of unknown size last", () => {
    const found = [
      [image('tall', 600, 1200), image('unknown', null, null), image('photo', 1000, 800)],
    ];

    expect(idsOf(picturesOf(found, 2, '5:4'))).toEqual(['photo', 'tall']);
    expect(idsOf(picturesOf(found, 3, '1:1'))).toEqual(['photo', 'tall', 'unknown']);
  });

  it('takes the first of each query in turn, then the second, once each', () => {
    const found = [
      [image('a1', 100, 100), image('a2', 100, 100)],
      [image('b1', 100, 100), image('a1', 100, 100), image('b2', 100, 100)],
    ];

    expect(idsOf(picturesOf(found, 2, '1:1'))).toEqual(['a1', 'b1', 'a2']);
  });
});
