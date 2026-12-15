import { Mascot } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';

export interface ArtemisMascotProps {
  size: number;
  thinking?: boolean;
}

/** Artemis, the platform's assistant: its mascot, always in the platform's pink. */
export function ArtemisMascot({ size, thinking = false }: ArtemisMascotProps) {
  const t = useMessages();
  return <Mascot size={size} color="var(--pink)" thinking={thinking} label={t.layout.appName} />;
}
