import { randomBytes } from 'node:crypto';
import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  SERVICES,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { createSecretBox, SECRET_KEY_BYTES } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { serviceCredentials } from '../../../src/modules/settings/service-credential.entity';
import { createArtemisTest } from '../../support/artemis-test-app';

const BRAVE_KEY = 'brave-another-key-4321';

const servicePath = (service: string) => fillPath(ARTEMIS_API_PATHS.service, { service });

/** Artemis as it starts (Claude set from the environment), and an administrator's calls. */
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
    expect(listed[0]).toMatchObject({ service: 'anthropic', configured: true, keyHint: '1234' });
    expect(listed.slice(1).every((entry) => !entry.configured)).toBe(true);
    expect(JSON.stringify(listed)).not.toContain('sk-ant-test-key-1234');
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
      dictation: false,
      imageGeneration: false,
    });

    await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });
    expect(await capabilities()).toEqual({
      assistant: true,
      visuals: true,
      dictation: false,
      imageGeneration: false,
    });
  });

  it('is set by an administrator, its key in place of the one it had', async () => {
    const { test, administrator, setting } = setup();

    const saved = await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({
      service: 'brave',
      configured: true,
      keyHint: '4321',
    });

    await test.call('PUT', servicePath('anthropic'), administrator, {
      key: '  sk-ant-another-key-5678  ',
    });
    expect(await setting('anthropic')).toMatchObject({ configured: true, keyHint: '5678' });
  });

  it('keeps the keys sealed in its database; one it can no longer open counts as unset', async () => {
    const { test, administrator, setting } = setup();
    await test.call('PUT', servicePath('brave'), administrator, { key: BRAVE_KEY });

    const rows = test.database.select().from(serviceCredentials).all();
    expect(rows.map(({ service }) => service).sort()).toEqual(['anthropic', 'brave']);
    for (const { key } of rows) {
      expect(key).toMatch(/^v1\./);
      expect(key).not.toMatch(/sk-ant|brave-/);
    }

    const otherKey = createSecretBox(randomBytes(SECRET_KEY_BYTES)).seal(BRAVE_KEY);
    test.database
      .update(serviceCredentials)
      .set({ key: otherKey })
      .where(eq(serviceCredentials.service, 'brave'))
      .run();
    expect(await setting('brave')).toMatchObject({ configured: false, keyHint: null });
  });

  it('refuses a key missing or too short, and services Artemis has not', async () => {
    const { test, administrator } = setup();
    const status = async (service: string, body: unknown) =>
      (await test.call('PUT', servicePath(service), administrator, body)).status;

    expect(await status('brave', {})).toBe(400);
    expect(await status('brave', { key: 'short' })).toBe(400);
    expect(await status('unknown', { key: BRAVE_KEY })).toBe(400);
  });

  it('is removed by an administrator: Artemis no longer answers without Claude', async () => {
    const { test, administrator, setting } = setup();

    expect((await test.call('DELETE', servicePath('anthropic'), administrator)).status).toBe(204);
    expect((await setting('anthropic'))?.configured).toBe(false);
    const turn = await test.call('POST', ARTEMIS_API_PATHS.conversations, test.signedIn(), {
      kind: 'message',
      parentId: null,
      text: 'Hello',
    });
    expect(turn.status).toBe(503);
  });

  it('is for administrators only', async () => {
    const { test } = setup();
    const member = test.signedIn();

    expect((await test.call('GET', ARTEMIS_API_PATHS.services, member)).status).toBe(403);
    expect((await test.call('PUT', servicePath('brave'), member, { key: BRAVE_KEY })).status).toBe(
      403,
    );
    expect((await test.call('DELETE', servicePath('anthropic'), member)).status).toBe(403);
  });
});
