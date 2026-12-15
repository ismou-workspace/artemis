import { describe, expect, it } from 'vitest';
import { answerBubbles } from '../../../src/features/chat/answer-bubbles';

describe('answerBubbles', () => {
  it('gives each paragraph its own bubble: a double line break splits them', () => {
    expect(answerBubbles('First line.\n\nSecond paragraph.\n')).toEqual([
      { kind: 'prose', markdown: 'First line.', complete: true },
      { kind: 'prose', markdown: 'Second paragraph.', complete: false },
    ]);
  });

  it('ends no paragraph with a single trailing line break: the text may go on', () => {
    expect(answerBubbles('First line.\n')).toEqual([
      { kind: 'prose', markdown: 'First line.', complete: false },
    ]);
  });

  it('keeps the lines of one paragraph together, a single line break included', () => {
    expect(answerBubbles('One line\nand the next.')).toEqual([
      { kind: 'prose', markdown: 'One line\nand the next.', complete: false },
    ]);
  });

  it('gives each visual its own bubble, between the prose around it', () => {
    const chart = '```chart\n{"type":"line"}\n```';
    expect(answerBubbles(`Here it is.\n\n${chart}\n\nAnd more.`)).toEqual([
      { kind: 'prose', markdown: 'Here it is.', complete: true },
      { kind: 'block', block: 'visual', markdown: chart, complete: true },
      { kind: 'prose', markdown: 'And more.', complete: false },
    ]);
  });

  it('draws pictures and products as cards, with no bubble of their own', () => {
    const images = '```images\n{"queries":["Mont Saint-Michel"]}\n```';
    const products = '```products\n{"products":[]}\n```';
    expect(answerBubbles(`${images}\n\n${products}`)).toEqual([
      { kind: 'block', block: 'card', markdown: images, complete: true },
      { kind: 'block', block: 'card', markdown: products, complete: true },
    ]);
  });

  it('classes a mermaid diagram as a visual and other fences as code', () => {
    const diagram = '```mermaid\nflowchart LR\n  A --> B\n```';
    const code = '```ts\nconst a = 1;\n```';
    expect(answerBubbles(`${diagram}\n${code}`)).toEqual([
      { kind: 'block', block: 'visual', markdown: diagram, complete: true },
      { kind: 'block', block: 'code', markdown: code, complete: true },
    ]);
  });

  it('takes a table as one bubble, up to its last row', () => {
    const table = '| Price | Weight |\n| --- | ---: |\n| 249 € | 250 g |\n| 412 € | 254 g |';
    expect(answerBubbles(`Compare:\n${table}\nThe end.`)).toEqual([
      { kind: 'prose', markdown: 'Compare:', complete: true },
      { kind: 'block', block: 'table', markdown: table, complete: true },
      { kind: 'prose', markdown: 'The end.', complete: false },
    ]);
  });

  it('is not complete while a table is still getting rows', () => {
    const table = '| a | b |\n| --- | --- |\n| 1 | 2 |';
    expect(answerBubbles(table)).toEqual([
      { kind: 'block', block: 'table', markdown: table, complete: false },
    ]);
  });

  it('does not take a line with pipes for a table without a delimiter row', () => {
    expect(answerBubbles('a | b is a pipe, not a table')).toEqual([
      { kind: 'prose', markdown: 'a | b is a pipe, not a table', complete: false },
    ]);
  });

  it('gives a picture of the conversation its own bubble', () => {
    const picture = '![Poster](artemis-file:poster.png)';
    expect(answerBubbles(`Here is the poster.\n${picture}`)).toEqual([
      { kind: 'prose', markdown: 'Here is the poster.', complete: true },
      { kind: 'block', block: 'picture', markdown: picture, complete: true },
    ]);
  });

  it('runs an open fence, while the answer is written, to the end of the text, not complete', () => {
    expect(answerBubbles('Start.\n\n```ts\nconst a = 1;')).toEqual([
      { kind: 'prose', markdown: 'Start.', complete: true },
      { kind: 'block', block: 'code', markdown: '```ts\nconst a = 1;', complete: false },
    ]);
  });

  it('never splits a fenced block at its own blank lines', () => {
    const block = '```ts\nconst a = 1;\n\nconst b = 2;\n```';
    expect(answerBubbles(`Before.\n\n${block}`)).toEqual([
      { kind: 'prose', markdown: 'Before.', complete: true },
      { kind: 'block', block: 'code', markdown: block, complete: true },
    ]);
  });

  it('closes a fence only with a marker at least as long as its own', () => {
    const block = '````md\n```\nnested\n```\n````';
    expect(answerBubbles(block)).toEqual([
      { kind: 'block', block: 'code', markdown: block, complete: true },
    ]);
  });

  it('closes a tilde fence with tildes', () => {
    const block = '~~~\n```\n~~~';
    expect(answerBubbles(`${block}\nAfter.`)).toEqual([
      { kind: 'block', block: 'code', markdown: block, complete: true },
      { kind: 'prose', markdown: 'After.', complete: false },
    ]);
  });

  it('returns nothing for an empty answer', () => {
    expect(answerBubbles('')).toEqual([]);
  });
});
