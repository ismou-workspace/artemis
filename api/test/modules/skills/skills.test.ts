import { ARTEMIS_API_PATHS, MAX_SKILLS, type Skill } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE, PUBLIC_URL } from '../../support/artemis-test-app';
import { answerOf } from '../../support/ui-messages';

/** A `SKILL.md` of front matter `name` and `description`. */
const skillFile = (name: string, description = 'Writes meeting notes. Use it after a meeting.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nWrite the notes.\n`;

/** A zip of a skill's folder: `files` by path. */
const zipOf = (files: Record<string, string>, name = 'skill.zip') =>
  new File(
    [
      zipSync(
        Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])),
      ),
    ],
    name,
    {
      type: 'application/zip',
    },
  );

function setup() {
  const test = createArtemisTest();
  const ada = test.signedIn();
  const upload = (file: File, cookie = ada) => {
    const form = new FormData();
    form.set('file', file);
    return test.app.request(ARTEMIS_API_PATHS.skills, {
      method: 'POST',
      headers: { cookie, origin: PUBLIC_URL },
      body: form,
    });
  };
  const list = async (cookie = ada) =>
    (await (await test.call('GET', ARTEMIS_API_PATHS.skills, cookie)).json()) as Skill[];
  return { test, ada, upload, list };
}

describe('skills', () => {
  it('stores the uploaded skill files in Artemis and includes its instructions in new conversations', async () => {
    const { test, ada, upload, list } = setup();
    const response = await upload(
      zipOf({
        'meeting-notes/SKILL.md': skillFile('meeting-notes'),
        'meeting-notes/scripts/format.py': 'print("notes")',
        '__MACOSX/meeting-notes/._SKILL.md': 'junk',
      }),
    );
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({
      name: 'meeting-notes',
      description: 'Writes meeting notes. Use it after a meeting.',
      enabled: true,
    });
    expect((await list()).map((skill) => skill.name)).toEqual(['meeting-notes']);

    await test.send(ada, { kind: 'message', parentId: null, text: 'Take notes.' });
    expect(test.melious.requests[0]?.system).toContain('# meeting-notes');
    expect(test.melious.requests[0]?.system).toContain('Write the notes.');
    expect(JSON.stringify(test.melious.requests[0]?.system)).not.toContain('format.py');
  });

  it('takes a SKILL.md alone and replaces a skill with the same name locally', async () => {
    const { test, upload, list } = setup();
    await upload(new File([skillFile('haiku-writer', 'Writes haikus.')], 'SKILL.md'));
    const again = await upload(
      zipOf({ 'SKILL.md': skillFile('haiku-writer', 'Writes better haikus.') }),
    );

    expect(again.status).toBe(201);
    const [skill] = await list();
    expect(skill?.description).toBe('Writes better haikus.');
    await test.send(test.signedIn(), { kind: 'message', parentId: null, text: 'Write one.' });
    expect(test.melious.requests.at(-1)?.system).toContain('Writes better haikus.');
  });

  it('refuses invalid skill packages', async () => {
    const { upload } = setup();
    const refused = async (file: File) => {
      const response = await upload(file);
      return { status: response.status, message: await response.text() };
    };

    expect(await refused(new File(['x'], 'notes.txt'))).toMatchObject({ status: 400 });
    expect(await refused(zipOf({ 'README.md': 'No skill here.' }))).toMatchObject({
      status: 400,
      message: expect.stringContaining('SKILL.md at the root'),
    });
    expect(await refused(new File(['# No front matter'], 'SKILL.md'))).toMatchObject({
      status: 400,
    });
    expect(await refused(new File([skillFile('Invalid_Name')], 'SKILL.md'))).toMatchObject({
      status: 400,
      message: expect.stringContaining('lowercase letters'),
    });
    const formerProviderName = await upload(
      new File([skillFile('claude-helper')], 'SKILL.md'),
    );
    expect(formerProviderName.status).toBe(201);
    expect(await refused(new File([skillFile('notes', '<b>bold</b>')], 'SKILL.md'))).toMatchObject({
      status: 400,
      message: expect.stringContaining('without XML tags'),
    });
    expect(
      await refused(zipOf({ 'evil/SKILL.md': skillFile('evil'), 'other/x.md': 'x' })),
    ).toMatchObject({ status: 400 });
    expect(await refused(new File(['not a zip'], 'skill.zip'))).toMatchObject({ status: 400 });
  });

  it(`are ${MAX_SKILLS} at most for an account`, async () => {
    const { upload } = setup();
    for (let index = 0; index < MAX_SKILLS; index++) {
      expect((await upload(new File([skillFile(`skill-${index}`)], 'SKILL.md'))).status).toBe(201);
    }
    expect((await upload(new File([skillFile('one-more')], 'SKILL.md'))).status).toBe(400);
  });

  it('respects disabled and unpersonalized skills, and keeps deleted skills out of later requests', async () => {
    const { test, ada, upload } = setup();
    const notes = (await (
      await upload(new File([skillFile('meeting-notes')], 'SKILL.md'))
    ).json()) as Skill;
    const off = (await (
      await upload(new File([skillFile('off-skill')], 'SKILL.md'))
    ).json()) as Skill;
    await test.call('PATCH', fillPath(ARTEMIS_API_PATHS.skill, { skillId: off.id }), ada, {
      enabled: false,
    });

    const first = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Take notes.',
    });
    expect(test.melious.requests[0]?.system).toContain('# meeting-notes');
    expect(test.melious.requests[0]?.system).not.toContain('# off-skill');
    expect(notes.enabled).toBe(true);

    await test.call('DELETE', fillPath(ARTEMIS_API_PATHS.skill, { skillId: notes.id }), ada);
    await test.send(
      ada,
      { kind: 'message', parentId: answerOf(first.conversation).id, text: 'Again' },
      first.started.conversationId,
    );
    expect(test.melious.requests.at(-1)?.system).not.toContain('# meeting-notes');
  });

  it('isolates skills by account', async () => {
    const { test, upload, list } = setup();
    await upload(new File([skillFile('meeting-notes')], 'SKILL.md'));
    expect(await list(test.signedIn(GRACE))).toEqual([]);
  });
});
