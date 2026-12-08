import { describe, expect, it } from 'vitest';
import { createMessageTree } from '../../../src/modules/conversations/message-tree';

// hello → answer → thanks; hello edited (hello2) → answer2, written again (answer3).
const NODES = [
  { id: 'hello', parentId: null },
  { id: 'answer', parentId: 'hello' },
  { id: 'thanks', parentId: 'answer' },
  { id: 'hello2', parentId: null },
  { id: 'answer2', parentId: 'hello2' },
  { id: 'answer3', parentId: 'hello2' },
];

const ids = (nodes: { id: string }[]) => nodes.map(({ id }) => id);

describe('the message tree', () => {
  const tree = createMessageTree(NODES);

  it('goes from the first message down to a leaf', () => {
    expect(ids(tree.pathTo('thanks'))).toEqual(['hello', 'answer', 'thanks']);
    expect(ids(tree.pathTo('answer3'))).toEqual(['hello2', 'answer3']);
    expect(tree.pathTo('missing')).toEqual([]);
    expect(tree.pathTo(null)).toEqual([]);
  });

  it('knows the versions of each message, oldest first', () => {
    const versionsOf = (id: string) => {
      const found = tree.find(id);
      if (!found) throw new Error(`No message ${id}.`);
      return tree.versionIdsOf(found);
    };
    expect(versionsOf('hello')).toEqual(['hello', 'hello2']);
    expect(versionsOf('answer3')).toEqual(['answer2', 'answer3']);
    expect(versionsOf('thanks')).toEqual(['thanks']);
  });

  it('goes on from a version by the latest ones, when none was shown', () => {
    expect(tree.leafFrom('hello')?.id).toBe('thanks');
    expect(tree.leafFrom('hello2')?.id).toBe('answer3');
    expect(tree.leafFrom('thanks')?.id).toBe('thanks');
    expect(tree.leafFrom('missing')).toBeUndefined();
  });

  it('goes on from a version by the ones shown last', () => {
    const visited = createMessageTree(
      NODES.map((node) =>
        node.id === 'answer2' ? { ...node, visitedAt: new Date('2026-12-01') } : node,
      ),
    );
    expect(visited.leafFrom('hello2')?.id).toBe('answer2');
    const later = createMessageTree(
      NODES.map((node) =>
        node.id === 'answer2'
          ? { ...node, visitedAt: new Date('2026-12-01') }
          : node.id === 'answer3'
            ? { ...node, visitedAt: new Date('2026-12-02') }
            : node,
      ),
    );
    expect(later.leafFrom('hello2')?.id).toBe('answer3');
  });
});
