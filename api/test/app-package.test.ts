import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { AppPackageSchema } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { artemisManifest } from '../src/artemis.manifest';

const require = createRequire(import.meta.url);

/** The app's folder: its package file (each release names its runtime and bundle there). */
const APP_FOLDER = resolve(import.meta.dirname, '../..');

describe('the package file', () => {
  // The core it is built for, always; its format, runtime and bundle once released.
  const source = AppPackageSchema.partial({ format: true, runtime: true, bundle: true }).parse(
    JSON.parse(readFileSync(resolve(APP_FOLDER, 'ismou-app.json'), 'utf8')),
  );

  it('describes this app, and ships its icon', () => {
    expect(source.id).toBe(artemisManifest.id);
    expect(source.description).toBe(artemisManifest.description);
    expect(readFileSync(resolve(APP_FOLDER, source.icon ?? ''), 'utf8')).toContain('<svg');
  });

  // The marketplace shows the repository's icon, the app switcher the one the app serves: the
  // design system's mark, which sdk-refresh copies again when a release redraws it.
  it('ships the mark the design system draws for it', () => {
    const mark = require.resolve('@ismou-workspace/ui/favicons/artemis.svg');
    expect(readFileSync(resolve(APP_FOLDER, source.icon ?? ''), 'utf8')).toBe(
      readFileSync(mark, 'utf8'),
    );
  });
});
