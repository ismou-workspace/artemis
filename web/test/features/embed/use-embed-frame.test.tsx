import { assistantMessage } from '@ismou-workspace/contracts';
import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useEmbedFrame } from '../../../src/features/embed/use-embed-frame';

/** What the embed draws, its height as the browser would measure it. */
function Drawn({ height }: { height: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEmbedFrame(ref);
  return (
    <div
      ref={(element) => {
        ref.current = element;
        if (element) element.getBoundingClientRect = () => ({ height }) as DOMRect;
      }}
    />
  );
}

/** The ResizeObserver's callbacks, to say the drawing changed. */
const observed: (() => void)[] = [];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  observed.length = 0;
});

describe('the embed in its frame', () => {
  it('says ready and its height, then each new height', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          observed.push(callback);
        }
        observe() {}
        disconnect() {}
      },
    );

    render(<Drawn height={63.4} />);

    expect(parent.postMessage.mock.calls).toEqual([
      [assistantMessage({ type: 'ready' }), '*'],
      [assistantMessage({ type: 'size', height: 64 }), '*'],
    ]);
    // The same height is not said again.
    for (const callback of observed) callback();
    expect(parent.postMessage).toHaveBeenCalledTimes(2);
  });

  it('says nothing outside a frame', () => {
    const post = vi.spyOn(window, 'postMessage');

    render(<Drawn height={64} />);

    expect(post).not.toHaveBeenCalled();
  });
});
