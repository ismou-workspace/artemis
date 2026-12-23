/** What the tree needs of a message: where it hangs, and when the version shown last went through it. */
interface TreeNode {
  id: string;
  parentId: string | null;
  visitedAt?: Date | null;
}

/** The version shown last of `versions` (oldest first), or else the latest. */
function lastVisited<Node extends TreeNode>(
  versions: readonly Node[] | undefined,
): Node | undefined {
  let chosen: Node | undefined;
  for (const version of versions ?? []) {
    const at = version.visitedAt?.getTime() ?? -1;
    if (!chosen || at >= (chosen.visitedAt?.getTime() ?? -1)) chosen = version;
  }
  return chosen;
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

    /**
     * The messages of the path to `leafId` that have other versions: the only ones `leafFrom`
     * chooses between, so the only ones to mark as shown.
     */
    choicesTo(leafId: string): string[] {
      return this.pathTo(leafId)
        .filter((node) => (children.get(node.parentId)?.length ?? 0) > 1)
        .map((node) => node.id);
    },

    /**
     * Where the conversation goes on from `id`: by the version shown last of each message after
     * it (the latest one, of those never shown), all the way down.
     */
    leafFrom(id: string): Node | undefined {
      let node = byId.get(id);
      let next = node && lastVisited(children.get(node.id));
      while (next) {
        node = next;
        next = lastVisited(children.get(next.id));
      }
      return node;
    },
  };
}
