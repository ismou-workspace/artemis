import { ARTEMIS_API_PATHS, MAX_SKILLS, type Skill } from '@ismou-workspace/artemis-contracts';
import { fillPath } from '@ismou-workspace/contracts';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createArtemisTest, GRACE, PUBLIC_URL, skillsOf } from '../../support/artemis-test-app';
import { answerOf, metadataOf } from '../../support/ui-messages';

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
  it('are uploaded to Claude as a zip of their folder, named by their SKILL.md', async () => {
    const { test, upload, list } = setup();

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
    const [versions] = [...test.claude.skills.values()];
    expect(versions?.[0]?.files.sort()).toEqual([
      'meeting-notes/SKILL.md',
      'meeting-notes/scripts/format.py',
    ]);
    expect((await list()).map((skill) => skill.name)).toEqual(['meeting-notes']);
  });

  it('take a SKILL.md alone, and a new upload of a name is its new version', async () => {
    const { test, upload, list } = setup();
    await upload(new File([skillFile('haiku-writer', 'Writes haikus.')], 'SKILL.md'));
    const again = await upload(
      zipOf({ 'SKILL.md': skillFile('haiku-writer', 'Writes better haikus.') }),
    );

    expect(again.status).toBe(201);
    const [skill] = await list();
    expect(skill?.description).toBe('Writes better haikus.');
    expect(test.claude.skills.size).toBe(1);
    const [versions] = [...test.claude.skills.values()];
    expect(versions?.map((version) => version.files)).toEqual([
      ['haiku-writer/SKILL.md'],
      ['haiku-writer/SKILL.md'],
    ]);
  });

  it('refuse what is no skill', async () => {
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
    expect(await refused(new File([skillFile('Claude-Helper')], 'SKILL.md'))).toMatchObject({
      status: 400,
      message: expect.stringContaining('lowercase letters'),
    });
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

  it('turned on, load in new conversations, pinned to their version', async () => {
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

    await test.send(ada, { kind: 'message', parentId: null, text: 'Take notes.' });
    const [[notesId, versions] = []] = [...test.claude.skills];
    expect(skillsOf(test.claude.requests[0])).toEqual([
      { type: 'anthropic', skill_id: 'xlsx', version: 'latest' },
      { type: 'anthropic', skill_id: 'pptx', version: 'latest' },
      { type: 'anthropic', skill_id: 'docx', version: 'latest' },
      { type: 'anthropic', skill_id: 'pdf', version: 'latest' },
      { type: 'custom', skill_id: notesId, version: versions?.[0]?.id },
    ]);
    expect(notes.enabled).toBe(true);
  });

  it('removed, leave Claude and the conversations that had them', async () => {
    const { test, ada, upload, list } = setup();
    const skill = (await (
      await upload(new File([skillFile('meeting-notes')], 'SKILL.md'))
    ).json()) as Skill;
    const { started, conversation } = await test.send(ada, {
      kind: 'message',
      parentId: null,
      text: 'Hi',
    });
    const path = fillPath(ARTEMIS_API_PATHS.skill, { skillId: skill.id });

    expect((await test.call('DELETE', path, test.signedIn(GRACE))).status).toBe(404);
    expect((await test.call('DELETE', path, ada)).status).toBe(204);
    expect(await list()).toEqual([]);
    expect(test.claude.skills.size).toBe(0);
    expect(test.claude.deletedSkills).toHaveLength(1);

    await test.send(
      ada,
      { kind: 'message', parentId: conversation.messages.at(-1)?.id ?? null, text: 'Again' },
      started.conversationId,
    );
    expect(
      skillsOf(test.claude.requests.at(-1)).map((loaded) => (loaded as { type: string }).type),
    ).toEqual(['anthropic', 'anthropic', 'anthropic', 'anthropic']);
  });

  it('Claude refuses go, and the conversation goes on without them', async () => {
    const { test, ada } = setup();
    test.claude.refusesSkills = true;
    const { conversation } = await test.send(ada, { kind: 'message', parentId: null, text: 'Hi' });

    expect(metadataOf(answerOf(conversation)).status).toBe('complete');
    expect(skillsOf(test.claude.requests.at(-1))).toEqual([]);
  });
});
