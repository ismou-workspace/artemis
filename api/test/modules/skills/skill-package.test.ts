import { MAX_SKILL_DESCRIPTION_LENGTH } from '@ismou-workspace/artemis-contracts';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { readSkillPackage } from '../../../src/modules/skills/skill-package';

const skillFile = (name = 'notes', description = 'Takes notes. Use for meetings.') =>
  `---\nname: ${name}\ndescription: ${description}\n---\nBody.`;

const zipped = (files: Record<string, string>, name = 'skill.zip') =>
  new File(
    [
      Buffer.from(
        zipSync(
          Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])),
        ),
      ),
    ],
    name,
  );

const refusal = (upload: File) =>
  readSkillPackage(upload).then(
    () => undefined,
    (error: { status: number; message: string }) => error,
  );

describe('the skill uploaded', () => {
  it('is read from its SKILL.md alone, under a folder of its name', async () => {
    const skill = await readSkillPackage(new File([skillFile()], 'SKILL.md'));

    expect(skill).toMatchObject({ name: 'notes', description: 'Takes notes. Use for meetings.' });
    expect(skill.files.map((file) => file.path)).toEqual(['notes/SKILL.md']);
  });

  it('is read from a zip whose only folder holds it, junk of archivers left out', async () => {
    const skill = await readSkillPackage(
      zipped({
        'notes/SKILL.md': skillFile(),
        'notes/reference/guide.md': 'Guide.',
        '__MACOSX/notes/._SKILL.md': 'junk',
        'notes/.DS_Store': 'junk',
      }),
    );

    expect(skill.files.map((file) => file.path).sort()).toEqual([
      'notes/SKILL.md',
      'notes/reference/guide.md',
    ]);
  });

  it('needs front matter, valid YAML, a name of lowercase words, and a plain description', async () => {
    const upload = (text: string) => new File([text], 'SKILL.md');

    expect((await refusal(upload('No front matter.')))?.status).toBe(400);
    expect((await refusal(upload('---\nname: [unclosed\n---\n')))?.message).toContain('YAML');
    expect((await refusal(upload(skillFile('Not Valid'))))?.message).toContain('lowercase');
    expect((await refusal(upload(skillFile('notes', '<b>bold</b>'))))?.message).toContain(
      'XML tags',
    );
    expect(
      (await refusal(upload(skillFile('notes', 'x'.repeat(MAX_SKILL_DESCRIPTION_LENGTH + 1)))))
        ?.status,
    ).toBe(400);
  });

  it('refuses another kind of file, a zip without SKILL.md at its root, and a path leaving its folder', async () => {
    expect((await refusal(new File(['x'], 'skill.txt')))?.message).toContain('.zip');
    expect((await refusal(zipped({ 'a/b/SKILL.md': skillFile() })))?.message).toContain('root');
    expect(
      (await refusal(zipped({ 'SKILL.md': skillFile(), '../escape.md': 'x' })))?.message,
    ).toContain('path a skill can');
  });

  it('refuses a zip unpacking past its limit before unpacking it', async () => {
    const big = zipped({ 'SKILL.md': skillFile(), 'big.txt': 'a'.repeat(31 * 1024 * 1024) });

    expect((await refusal(big))?.status).toBe(413);
  });
});
