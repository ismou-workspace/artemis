import type { SpecSheetBlock } from '@ismou-workspace/artemis-contracts';
import { Caption, DescriptionItem, DescriptionList, Stack, Text } from '@ismou-workspace/ui';

/** The properties of one thing: its name, then a label and its value on each line. */
export function SpecSheetBlockView({ block }: { block: SpecSheetBlock }) {
  return (
    <Stack gap="sm">
      <Stack gap="xs">
        <Text strong>{block.title}</Text>
        {block.subtitle && <Caption>{block.subtitle}</Caption>}
      </Stack>
      <DescriptionList>
        {block.rows.map((row, index) => (
          // Labels may repeat (two "Port" lines): the position tells them apart.
          <DescriptionItem key={index} label={row.label} emphasis={row.emphasis}>
            {row.value}
          </DescriptionItem>
        ))}
      </DescriptionList>
    </Stack>
  );
}
