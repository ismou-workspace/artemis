import { useEffect, useRef, useState } from 'react';

/** How long a label stays once shown: faster steps do not flicker, the slower ones show whole. */
export const LABEL_DWELL_MS = 800;

export interface DwellLabel {
  /** The label to show: the last one, kept while it fades out. */
  label: string;
  /** Whether it is shown or fading out. */
  visible: boolean;
}

/**
 * A status label that does not flicker: a new one waits until the one shown has stayed
 * `LABEL_DWELL_MS` (only the latest of those that came meanwhile shows), and once there is none
 * the last stays, fading out (`visible` false), so the line keeps its text as it goes.
 */
export function useDwellLabel(wanted: string | undefined): DwellLabel {
  const [shown, setShown] = useState(wanted ?? '');
  const since = useRef(Date.now());

  useEffect(() => {
    if (wanted === undefined || wanted === shown) return;
    const wait = Math.max(0, since.current + LABEL_DWELL_MS - Date.now());
    const timer = setTimeout(() => {
      since.current = Date.now();
      setShown(wanted);
    }, wait);
    return () => clearTimeout(timer);
  }, [wanted, shown]);

  return { label: shown || (wanted ?? ''), visible: wanted !== undefined };
}
