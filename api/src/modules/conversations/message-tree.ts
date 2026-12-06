/** What the tree needs of a message: where it hangs. */
interface TreeNode {
  id: string;
  parentId: string | null;
}

/**
 * The messages of a conversation as a tree: each message follows its parent, and messages
 * following the same one are versions of each other (an edited message, an answer written
 * again), oldest first.
 */
export function createMessageTree<Node extends TreeNode>(nodes: readonly Node[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<string | null, Node[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId);
    if (siblings) siblings.push(node);
    else children.set(node.parentId, [node]);
  }

  return {
    find(id: string): Node | undefined {
      return byId.get(id);
    },

    /** The messages from the first one down to `leafId`; empty when it isn't in the tree. */
    pathTo(leafId: string | null): Node[] {
      const path: Node[] = [];
      for (let node = leafId ? byId.get(leafId) : undefined; node; ) {
        path.push(node);
        node = node.parentId ? byId.get(node.parentId) : undefined;
      }
      return path.reverse();
    },

    /** Every version of the message (its own id among them), oldest first. */
    versionIdsOf(node: Node): string[] {
      return (children.get(node.parentId) ?? [node]).map((version) => version.id);
    },

    /** Where the conversation goes on from `id`: by the latest version, all the way down. */
    latestLeafFrom(id: string): Node | undefined {
      let node = byId.get(id);
      let latest = node && children.get(node.id)?.at(-1);
      while (latest) {
        node = latest;
        latest = children.get(latest.id)?.at(-1);
      }
      return node;
    },
  };
}
