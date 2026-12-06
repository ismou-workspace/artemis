import {
  ARTEMIS_API_PATHS,
  type Capabilities,
  SERVICES,
  type ServiceSetting,
} from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { createArtemisTest } from '../../support/artemis-test-app';

const EXA_KEY = 'exa-another-key-4321';
const HINDSIGHT_URL = 'https://memory.example.com/hindsight';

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
      memory: false,
      sandbox: false,
      webSearch: false,
      visuals: false,
    });

    await test.call('PUT', servicePath('exa'), administrator, { key: EXA_KEY });
    expect((await capabilities()).webSearch).toBe(true);
  });

  it('is set by an administrator, keeping the saved key when none is given', async () => {
    const { test, administrator, setting } = setup();

    const saved = await test.call('PUT', servicePath('exa'), administrator, { key: EXA_KEY });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toMatchObject({ service: 'exa', configured: true, keyHint: '4321' });

    const hindsight = await test.call('PUT', servicePath('hindsight'), administrator, {
      url: `${HINDSIGHT_URL}/`,
    });
    expect(hindsight.status).toBe(200);
    expect(await setting('hindsight')).toMatchObject({ url: HINDSIGHT_URL, keyHint: null });
    await test.call('PUT', servicePath('hindsight'), administrator, { key: 'hindsight-key-0000' });
    expect(await setting('hindsight')).toMatchObject({ url: HINDSIGHT_URL, keyHint: '0000' });
  });

  it('reaches E2B in its cloud, or self-hosted at addresses of its own', async () => {
    const { test, administrator, setting } = setup();
    const put = (body: unknown) => test.call('PUT', servicePath('e2b'), administrator, body);

    expect((await put({ key: 'e2b_test-key-7777' })).status).toBe(200);
    expect(await setting('e2b')).toMatchObject({ url: null, sandboxUrl: null, keyHint: '7777' });

    await put({ url: 'http://e2b.internal:3000/', sandboxUrl: 'http://e2b.internal:3002' });
    expect(await setting('e2b')).toMatchObject({
      url: 'http://e2b.internal:3000',
      sandboxUrl: 'http://e2b.internal:3002',
      keyHint: '7777',
    });

    // Left out, the addresses stay; `null` goes back to E2B's cloud.
    await put({ key: 'e2b_test-key-8888' });
    expect((await setting('e2b'))?.url).toBe('http://e2b.internal:3000');
    await put({ url: null, sandboxUrl: null });
    expect(await setting('e2b')).toMatchObject({ url: null, sandboxUrl: null, keyHint: '8888' });
    expect((await put({ sandboxUrl: 'http://e2b.internal:3002' })).status).toBe(400);
  });

  it('sets TypeSafe, which picks the level of Auto answers', async () => {
    const { test, administrator, setting } = setup();

    const saved = await test.call('PUT', servicePath('typesafe'), administrator, {
      key: 'typesafe-key-2468',
    });
    expect(saved.status).toBe(200);
    expect(await setting('typesafe')).toMatchObject({ configured: true, keyHint: '2468' });
  });

  it('refuses what a service has no use for, or lacks', async () => {
    const { test, administrator } = setup();
    const status = async (service: string, body: unknown) =>
      (await test.call('PUT', servicePath(service), administrator, body)).status;

    expect(await status('e2b', {})).toBe(400);
    expect(await status('hindsight', { key: 'hindsight-key-0000' })).toBe(400);
    expect(await status('exa', { url: 'https://exa.example.com', key: EXA_KEY })).toBe(400);
    expect(await status('exa', { key: 'short' })).toBe(400);
    expect(await status('hindsight', { url: HINDSIGHT_URL, sandboxUrl: HINDSIGHT_URL })).toBe(400);
    expect(await status('typesafe', { url: 'https://typesafe.example.com', key: EXA_KEY })).toBe(
      400,
    );
    expect(await status('unknown', { key: EXA_KEY })).toBe(400);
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
    expect((await test.call('PUT', servicePath('exa'), member, { key: EXA_KEY })).status).toBe(403);
    expect((await test.call('DELETE', servicePath('anthropic'), member)).status).toBe(403);
  });
});
