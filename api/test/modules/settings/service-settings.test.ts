import { randomBytes } from 'node:crypto';
import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  type FeatureSetting,
  type ModelSettings,
  SERVICES,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { createSecretBox, SECRET_KEY_BYTES } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { serviceKeys } from '../../../src/modules/settings/service-key.entity';
import { createArtemisTest } from '../../support/artemis-test-app';

const BRAVE_KEY = 'brave-another-key-4321';

const servicePath = (service: string) => fillPath(ARTEMIS_API_PATHS.service, { service });

/** Artemis as it starts (Melious set from the environment), and an administrator's calls. */
function setup() {
  const test = createArtemisTest();
  const administrator = test.signedIn(undefined, true);
  const services = async () =>
    (await (
      await test.call('GET', ARTEMIS_API_PATHS.services, administrator)
    ).json()) as ServiceSetting[];
  const setting = async (service: string) =>
    (await services()).find((entry) => entry.service === service);
  return { test, administrator, services, setting };
}

describe("Artemis's outside services", () => {
  it('starts with those the environment names, their keys never shown', async () => {
    const { test, administrator, services } = setup();

    const response = await test.call('GET', ARTEMIS_API_PATHS.services, administrator);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const listed = await services();
    expect(listed.map((entry) => entry.service)).toEqual([...SERVICES]);
    expect(listed[0]).toMatchObject({
      service: 'melious',
      limit: 1,
      keys: [{ keyHint: '1234' }],
    });
    expect(listed.slice(1).every((entry) => entry.keys.length === 0)).toBe(true);
    expect(JSON.stringify(listed)).not.toContain('melious-test-key-1234');
  });

  it('tells every account what Artemis can do', async () => {
    const { test, administrator } = setup();
    const capabilities = async () =>
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.capabilities, test.signedIn())
      ).json()) as Capabilities;
    expect(await capabilities()).toEqual({
      assistant: true,
      visuals: false,
      dictation: 'recorded',
      imageGeneration: false,
      sandbox: false,
    });

    await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });
    expect(await capabilities()).toEqual({
      assistant: true,
      visuals: true,
      dictation: 'recorded',
      imageGeneration: false,
      sandbox: false,
    });
  });

  it('is set by an administrator, its key in place of the one it had', async () => {
    const { test, administrator, setting } = setup();

    const saved = await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      service: 'brave',
      limit: 3,
      keys: [{ keyHint: '4321' }],
    });

    await test.call('PUT', servicePath('melious'), administrator, {
      key: '  melious-another-key-5678  ',
    });
    expect(await setting('melious')).toMatchObject({ keys: [{ keyHint: '5678' }] });
  });

  it('keeps the keys sealed in its database; one it can no longer open is left out', async () => {
    const { test, administrator, setting } = setup();
    await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });

    const rows = test.database.select().from(serviceKeys).all();
    expect(rows.map(({ service }) => service).sort()).toEqual(['brave', 'melious']);
    for (const { key } of rows) {
      expect(key).toMatch(/^v1\./);
      expect(key).not.toMatch(/melious-|brave-/);
    }

    const otherKey = createSecretBox(randomBytes(SECRET_KEY_BYTES)).seal(BRAVE_KEY);
    test.database
      .update(serviceKeys)
      .set({ key: otherKey })
      .where(eq(serviceKeys.service, 'brave'))
      .run();
    expect(await setting('brave')).toMatchObject({ keys: [] });
  });

  it('takes three keys for Brave Search, refuses a fourth, and removes one by its id', async () => {
    const { test, administrator, setting } = setup();
    const path = servicePath('brave');
    await test.call('PUT', path, administrator, { key: BRAVE_KEY });
    await test.call('PUT', path, administrator, { key: 'brave-third-key-3333' });
    expect(
      (await test.call('PUT', path, administrator, { key: 'brave-fourth-key-4444' })).status,
    ).toBe(200);
    expect((await setting('brave'))?.keys).toHaveLength(3);

    const full = await test.call('PUT', path, administrator, { key: 'brave-fifth-key-5555' });
    expect(full.status).toBe(409);

    const [, removable] = (await setting('brave'))?.keys ?? [];
    const removed = await test.call(
      'DELETE',
      fillPath(ARTEMIS_API_PATHS.serviceKey, { service: 'brave', keyId: removable?.id ?? '' }),
      administrator,
    );
    expect(removed.status).toBe(200);
    expect((await removed.json()) as ServiceSetting).toMatchObject({ limit: 3 });
    expect((await setting('brave'))?.keys).toHaveLength(2);
    expect(
      (
        await test.call(
          'DELETE',
          fillPath(ARTEMIS_API_PATHS.serviceKey, { service: 'brave', keyId: 'nope' }),
          administrator,
        )
      ).status,
    ).toBe(404);
  });

  it('refuses a key missing or too short, and services Artemis has not', async () => {
    const { test, administrator } = setup();
    const status = async (service: string, body: unknown) =>
      (await test.call('PUT', servicePath(service), administrator, body)).status;

    expect(await status('brave', {})).toBe(400);
    expect(await status('brave', { key: 'short' })).toBe(400);
    expect(await status('unknown', { key: BRAVE_KEY })).toBe(400);
  });

  it('is removed by an administrator: Artemis no longer answers without Melious', async () => {
    const { test, administrator, setting } = setup();

    expect((await test.call('DELETE', servicePath('melious'), administrator)).status).toBe(204);
    expect((await setting('melious'))?.keys).toEqual([]);
    const turn = await test.post(test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(turn.response.status).toBe(503);
  });

  it('lets an administrator choose who does a feature, among those with a key', async () => {
    const { test, administrator } = setup();
    const features = async () =>
      (await (
        await test.call('GET', ARTEMIS_API_PATHS.features, administrator)
      ).json()) as FeatureSetting[];
    const dictation = async () => (await features()).find((entry) => entry.feature === 'dictation');
    const choose = (provider: string) =>
      test.call(
        'PUT',
        fillPath(ARTEMIS_API_PATHS.feature, { feature: 'dictation' }),
        administrator,
        { provider },
      );

    expect(await dictation()).toMatchObject({ providers: ['melious'], selected: 'melious' });
    expect((await choose('openai')).status).toBe(400);

    await test.call('PUT', servicePath('openai'), administrator, { key: 'sk-another-key-1111' });
    expect(await dictation()).toMatchObject({
      providers: ['openai', 'melious'],
      selected: 'openai',
    });
    expect((await choose('melious')).status).toBe(200);
    expect(await dictation()).toMatchObject({ selected: 'melious' });
  });

  it('is for administrators only', async () => {
    const { test } = setup();
    const member = test.signedIn();

    expect((await test.call('GET', ARTEMIS_API_PATHS.services, member)).status).toBe(403);
    expect((await test.call('PUT', servicePath('brave'), member, { key: BRAVE_KEY })).status).toBe(
      403,
    );
    expect((await test.call('DELETE', servicePath('melious'), member)).status).toBe(403);
  });

  it('keeps a regional provider’s inference where an administrator says, at its price', async () => {
    const { test, administrator, setting } = setup();
    const regionPath = fillPath(ARTEMIS_API_PATHS.serviceRegion, { service: 'mistral' });
    const flash = async () => {
      const response = await test.call('GET', ARTEMIS_API_PATHS.models, administrator);
      const { models } = (await response.json()) as ModelSettings;
      return models.find((model) => model.ref === 'mistral:mistral-5-flash');
    };

    expect((await test.call('PUT', regionPath, administrator, { region: 'eu' })).status).toBe(404);
    await test.call('PUT', servicePath('mistral'), administrator, { key: 'mistral-test-key-5678' });
    expect(await setting('mistral')).toMatchObject({ region: null });
    expect((await flash())?.price).toMatchObject({ input: 0.21, output: 0.6 });

    const chosen = await test.call('PUT', regionPath, administrator, { region: 'eu' });
    expect(await chosen.json()).toMatchObject({ region: 'eu' });
    expect((await flash())?.price).toMatchObject({ input: 0.231, output: 0.66 });

    // A new key keeps the region.
    await test.call('PUT', servicePath('mistral'), administrator, { key: 'mistral-new-key-9999' });
    expect(await setting('mistral')).toMatchObject({ region: 'eu' });

    const elsewhere = fillPath(ARTEMIS_API_PATHS.serviceRegion, { service: 'brave' });
    expect((await test.call('PUT', elsewhere, administrator, { region: 'eu' })).status).toBe(400);
  });

  it('offers the model’s own search only while the model chosen has one', async () => {
    const { test, administrator } = setup();
    const searchers = async () => {
      const response = await test.call('GET', ARTEMIS_API_PATHS.features, administrator);
      const features = (await response.json()) as FeatureSetting[];
      return features.find((entry) => entry.feature === 'webSearch')?.providers;
    };
    await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });
    expect(await searchers()).toEqual(['builtin', 'brave']);

    await test.call('PUT', servicePath('mistral'), administrator, { key: 'mistral-test-key-5678' });
    await test.call('PUT', ARTEMIS_API_PATHS.models, administrator, {
      chat: 'mistral:mistral-5-flash',
    });
    expect(await searchers()).toEqual(['brave']);
  });
});
