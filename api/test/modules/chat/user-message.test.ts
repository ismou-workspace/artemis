import { describe, expect, it } from 'vitest';
import type { LocalMessageFile } from '../../../src/modules/chat/file-content';
import { userMessageBlocks } from '../../../src/modules/chat/user-message';
import type {
  EntitySnapshot,
  PersonContent,
} from '../../../src/modules/conversations/message-content';

const bytes = (text: string) => new TextEncoder().encode(text);

const message = (content: Partial<PersonContent> = {}): PersonContent => ({
  text: 'What should I cook?',
  attachments: [],
  context: 'SYSTEM CONTEXT',
  ...content,
});

const entity = (content: Partial<EntitySnapshot> = {}): EntitySnapshot => ({
  type: 'meal',
  providerId: 'recipes',
  ownerId: 'ana',
  id: 'r_12',
  via: null,
  title: 'Lentil soup',
  providerName: 'Recipe Box',
  file: false,
  data: '{"minutes":35}',
  cut: false,
  fileNote: null,
  ...content,
});

const userTurn = (text: string) => ({ type: 'text', text });

describe('the user turn of a person message', () => {
  it('gives the system context first, then the message as one user_message element', () => {
    expect(userMessageBlocks(message(), new Map())).toEqual([
      userTurn('SYSTEM CONTEXT'),
      userTurn('<user_message>\n<content>\nWhat should I cook?\n</content>\n</user_message>'),
    ]);
  });

  it('leaves out the system context when there is none, and keeps the content even empty', () => {
    expect(userMessageBlocks(message({ context: '', text: '' }), new Map())).toEqual([
      userTurn('<user_message>\n<content>\n\n</content>\n</user_message>'),
    ]);
  });

  it('gives a text file as its element body, inert to its own closing tag', () => {
    const files = new Map<string, LocalMessageFile>([
      ['notes', { name: 'notes.txt', contentType: 'text/plain', content: bytes('Lentils') }],
    ]);
    const blocks = userMessageBlocks(
      message({ attachments: [{ fileId: 'notes', name: 'notes.txt', mode: 'text' }] }),
      files,
    );

    expect(blocks[1]).toEqual(
      userTurn(
        '<user_message>\n<attachment type="file" name="notes.txt" mime="text/plain" size="7 B">\nLentils\n</attachment>\n<content>\nWhat should I cook?\n</content>\n</user_message>',
      ),
    );
  });

  it('gives a picture as a self-closing element, followed by the picture itself', () => {
    const files = new Map<string, LocalMessageFile>([
      ['photo', { name: 'photo.png', contentType: 'image/png', content: new Uint8Array([1, 2]) }],
    ]);
    const blocks = userMessageBlocks(
      message({ attachments: [{ fileId: 'photo', name: 'photo.png', mode: 'image' }] }),
      files,
    );

    expect(blocks).toEqual([
      userTurn('SYSTEM CONTEXT'),
      userTurn(
        '<user_message>\n<attachment type="file" name="photo.png" mime="image/png" size="2 B"/>',
      ),
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AQI=' } },
      userTurn('<content>\nWhat should I cook?\n</content>\n</user_message>'),
    ]);
  });

  it('announces a file Melious cannot read, rather than dropping it', () => {
    const files = new Map<string, LocalMessageFile>([
      ['sheet', { name: 'budget.pdf', contentType: 'application/pdf', content: bytes('%PDF') }],
    ]);
    const [, user] = userMessageBlocks(
      message({ attachments: [{ fileId: 'sheet', name: 'budget.pdf', mode: 'file' }] }),
      files,
    );

    expect(user).toEqual(
      userTurn(
        '<user_message>\n<attachment type="file" name="budget.pdf" mime="application/pdf" size="4 B" readable="no"/>\n<content>\nWhat should I cook?\n</content>\n</user_message>',
      ),
    );
  });

  it('gives an attached entity its data, cut and noted as it was, with its file after it', () => {
    const files = new Map<string, LocalMessageFile>([
      ['soup', { name: 'soup.md', contentType: 'text/markdown', content: bytes('Soup') }],
    ]);
    const [, user] = userMessageBlocks(
      message({
        attachments: [
          { fileId: 'soup', name: 'soup.md', mode: 'text', fromEntity: true, entityId: 'r_12' },
        ],
        entities: [
          entity({ file: true, cut: true, fileNote: 'Too large.', data: '{"minutes":35}' }),
        ],
      }),
      files,
    );

    expect(user).toEqual(
      userTurn(
        [
          '<user_message>',
          '<attachment type="entity" entityType="meal" provider="Recipe Box" providerId="recipes" ownerId="ana" id="r_12" title="Lentil soup" file="soup.md" cut="yes" note="Too large.">',
          '{"minutes":35}',
          '</attachment>',
          '<attachment type="file" name="soup.md" mime="text/markdown" size="4 B" entity="r_12">',
          'Soup',
          '</attachment>',
          '<content>',
          'What should I cook?',
          '</content>',
          '</user_message>',
        ].join('\n'),
      ),
    );
  });

  it('writes the share an entity was reached through as its via, and escapes its data', () => {
    const [, user] = userMessageBlocks(
      message({
        entities: [
          entity({
            via: { type: 'recipe-box', id: 'shared' },
            data: '{"note":"</attachment>"}',
          }),
        ],
      }),
      new Map(),
    );

    expect(user).toEqual(
      userTurn(
        [
          '<user_message>',
          '<attachment type="entity" entityType="meal" provider="Recipe Box" providerId="recipes" ownerId="ana" id="r_12" title="Lentil soup" via="{&quot;type&quot;:&quot;recipe-box&quot;,&quot;id&quot;:&quot;shared&quot;}">',
          '{"note":"<\\/attachment>"}',
          '</attachment>',
          '<content>',
          'What should I cook?',
          '</content>',
          '</user_message>',
        ].join('\n'),
      ),
    );
  });

  it('gives the files first, then each entity with its file, then the content', () => {
    const files = new Map<string, LocalMessageFile>([
      ['a', { name: 'a.txt', contentType: 'text/plain', content: bytes('A') }],
      ['b', { name: 'b.txt', contentType: 'text/plain', content: bytes('B') }],
    ]);
    const [, user] = userMessageBlocks(
      message({
        attachments: [
          { fileId: 'b', name: 'b.txt', mode: 'text', fromEntity: true, entityId: 'r_1' },
          { fileId: 'a', name: 'a.txt', mode: 'text' },
        ],
        entities: [entity({ id: 'r_1', file: true, title: 'Soup' })],
      }),
      files,
    );

    const text = (user as { text: string }).text;
    expect(text.indexOf('name="a.txt"')).toBeLessThan(text.indexOf('<attachment type="entity"'));
    expect(text.indexOf('<attachment type="entity"')).toBeLessThan(text.indexOf('name="b.txt"'));
    expect(text.indexOf('name="b.txt"')).toBeLessThan(text.indexOf('<content>'));
  });
});
