import { readFileSync } from 'node:fs';

/**
 * The persona Artemis has until its account writes its own (`MEMORY_PERSONA_PATH`): the text of
 * `persona.md`, read once. The build copies that file next to the bundle.
 */
export const DEFAULT_PERSONA = readFileSync(
  new URL('./persona.md', import.meta.url),
  'utf8',
).trim();
