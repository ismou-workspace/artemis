import {
  APP_PROTOCOL_PATHS,
  type AppManifest,
  AppManifestSchema,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from './support/artemis-test-app';

describe('Artemis', () => {
  it('is listed, reaches every type as the assistant, and provides nothing', async () => {
    const { app } = createArtemisTest();
    const manifest = (await (await app.request(APP_PROTOCOL_PATHS.manifest)).json()) as AppManifest;

    expect(manifest.id).toBe('artemis');
    expect(manifest.name).toBe('Artemis');
    // Listed in the app switcher: only apps that are not leave `listed` false.
    expect(manifest.listed).not.toBe(false);
    expect(manifest.permissions).toEqual(['account:read', '*:read', '*:write', '*:send']);
    expect(manifest.assistant).toEqual({ embed: '/embed' });
    expect(manifest.types).toEqual([]);
    expect(manifest.provides).toEqual({});
    expect(AppManifestSchema.safeParse(manifest).success).toBe(true);
  });

  it('keeps its API to signed-in accounts', async () => {
    const test = createArtemisTest();
    const response = await test.app.request('/api/conversations');
    expect(response.status).toBe(401);
  });
});
