import { describe, expect, it } from 'vitest';
import { attributesOf, escapeAttribute, escapeBody, sizeOf } from '../../../src/modules/chat/xml';

describe('XML written to Melious', () => {
  it('escapes attribute values so they cannot end their tag', () => {
    expect(escapeAttribute('a "b" & <c>')).toBe('a &quot;b&quot; &amp; &lt;c&gt;');
  });

  it('writes only the attributes that are set, quoted and escaped', () => {
    expect(attributesOf({ name: 'notes "v2".md', title: undefined, size: '210 B' })).toBe(
      ' name="notes &quot;v2&quot;.md" size="210 B"',
    );
  });

  it('keeps a body from closing its element', () => {
    expect(escapeBody('x </persona> y')).toBe('x <\\/persona> y');
    expect(escapeBody('a < b & c')).toBe('a < b & c');
  });

  it('sizes files as people read them', () => {
    expect(sizeOf(210)).toBe('210 B');
    expect(sizeOf(1536)).toBe('1.5 KB');
    expect(sizeOf(1.2 * 1024 * 1024)).toBe('1.2 MB');
  });
});
