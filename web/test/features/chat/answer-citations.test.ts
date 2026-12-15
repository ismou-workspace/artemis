import { describe, expect, it } from 'vitest';
import { unwrapCitations } from '../../../src/features/chat/answer-citations';

const JPOST = 'https://www.jpost.com/science/article-1';
const HARVARD = 'https://current.fas.harvard.edu/news/octopus';
const IFL = 'https://www.iflscience.com/octopus';

describe('unwrapCitations', () => {
  it('takes the parentheses wrapping a citation', () => {
    expect(unwrapCitations(`A switch keeps memories ([jpost.com](${JPOST})).`, [JPOST])).toBe(
      `A switch keeps memories [jpost.com](${JPOST}).`,
    );
  });

  it('takes the parentheses and commas around several citations', () => {
    const text = `Each arm thinks ([current.fas.harvard.edu](${HARVARD}), [iflscience.com](${IFL})).`;

    expect(unwrapCitations(text, [HARVARD, IFL])).toBe(
      `Each arm thinks [current.fas.harvard.edu](${HARVARD}) [iflscience.com](${IFL}).`,
    );
  });

  it('keeps the parentheses and commas that are not around a citation', () => {
    const text = `Yes (really), and more, see [the site](https://example.com/page).`;

    expect(unwrapCitations(text, [JPOST])).toBe(text);
  });

  it('touches only the links to the given sources', () => {
    const text = `Read ([jpost.com](${JPOST})) or ([other](https://other.example/x)).`;

    expect(unwrapCitations(text, [JPOST])).toBe(
      `Read [jpost.com](${JPOST}) or ([other](https://other.example/x)).`,
    );
  });

  it('leaves the text alone without sources', () => {
    const text = `A line ([jpost.com](${JPOST})).`;

    expect(unwrapCitations(text, [])).toBe(text);
  });
});
