import type { ProductGroupBlock } from '@ismou-workspace/artemis-contracts';
import { Identity, Tile, TileGrid, TileMedia, TileTarget } from '@ismou-workspace/ui';
import { ShoppingBagIcon } from '@phosphor-icons/react';
import type * as React from 'react';
import { pictureUrl } from '../../api/visuals.api';
import { useMessages } from '../../translations';
import { useProductLookup } from './use-visuals';

type Product = ProductGroupBlock['products'][number];

function ProductTile({ product }: { product: Product }) {
  const t = useMessages().visuals;
  const lookup = useProductLookup(product.name, product.link);
  const link = product.link ?? lookup.data?.link ?? undefined;
  const pictureId = lookup.data?.pictureId;
  const facts = [
    product.price,
    product.rating === undefined ? undefined : t.rating(product.rating),
  ].filter(Boolean);

  const content: React.ReactNode = (
    <>
      <TileMedia src={pictureId ? pictureUrl(pictureId) : undefined}>
        <ShoppingBagIcon className="size-6 text-muted-foreground" />
      </TileMedia>
      <Identity
        size="sm"
        title={product.name}
        description={[...facts, product.description].filter(Boolean).join(' · ') || undefined}
      />
    </>
  );

  return (
    <Tile>
      {link ? (
        <TileTarget asChild>
          <a href={link} target="_blank" rel="noopener noreferrer">
            {content}
          </a>
        </TileTarget>
      ) : (
        <TileTarget asChild>
          <div>{content}</div>
        </TileTarget>
      )}
    </Tile>
  );
}

/** Products to compare or buy, each with its picture, opening its page. */
export function ProductGroupBlockView({ block }: { block: ProductGroupBlock }) {
  return (
    <TileGrid>
      {block.products.map((product) => (
        <ProductTile key={`${product.name}\n${product.link ?? ''}`} product={product} />
      ))}
    </TileGrid>
  );
}
