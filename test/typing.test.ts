import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { BlockView } from '@shared/schema';
import { stringIsTypeable, untypeableCharacters } from '../client/src/lib/keyboard';
import {
  accuracy,
  applyKey,
  createBlockState,
  emptyMetrics,
  isTypeable,
  recordKey,
  skipLine,
  wpm,
  type EngineOptions,
} from '../client/src/lib/typing';

const MARK: EngineOptions = { mistakeMode: 'mark', autoIndent: true, ignoreCase: false };
const BLOCK: EngineOptions = { ...MARK, mistakeMode: 'block' };
const FIX: EngineOptions = { ...MARK, mistakeMode: 'fix' };

/** Types keys into a block, `gapMs` apart, and returns where that leaves the block and the score. */
function type(text: string, keys: string[], options = MARK, kind = 'prose', gapMs = 100) {
  let state = createBlockState(text, options);
  let metrics = emptyMetrics();
  let completed = 0;
  for (const key of keys) {
    const outcome = applyKey(state, key, options);
    state = outcome.state;
    metrics = recordKey(metrics, outcome, kind, gapMs);
    if (outcome.completed) completed += 1;
  }
  return { state, metrics, completed, accuracy: accuracy(metrics.scoredChars, metrics.errors) };
}

describe('typing', () => {
  it('finishes a block at its last character', () => {
    const result = type('Hi.', ['H', 'i', '.']);
    assert.equal(result.completed, 1);
    assert.equal(result.state.done, true);
    assert.equal(result.metrics.correctChars, 3);
    assert.equal(result.accuracy, 100);
  });

  it('ignores keys that type nothing', () => {
    const result = type('Hi', ['Shift', 'ArrowLeft', 'F5', 'Tab', 'Backspace']);
    assert.equal(result.state.pos, 0);
    assert.equal(result.metrics.keystrokes, 0);
  });

  it('marks a wrong key, shows it, and moves on', () => {
    const { state, metrics, completed } = type('cat', ['c', 'u', 't'], MARK);
    assert.deepEqual(state.status, ['correct', 'wrong', 'correct']);
    assert.equal(state.typed[1], 'u');
    assert.equal(metrics.errors, 1);
    assert.deepEqual(metrics.errorsByKey, { a: 1 });
    assert.equal(completed, 1);
  });

  it('holds the cursor on a wrong key, and counts one error for a character however often it is missed', () => {
    const held = type('cat', ['c', 'x', 'y', 'z'], BLOCK);
    assert.equal(held.state.pos, 1);
    assert.equal(held.completed, 0);

    const { metrics, accuracy: score } = type('cat', ['c', 'x', 'y', 'z', 'a', 't'], BLOCK);
    assert.equal(metrics.errors, 1);
    assert.equal(metrics.scoredChars, 3);
    assert.equal(score, 66.7);
  });

  it('repairs a wrong key, without credit for it', () => {
    const { state, metrics } = type('cat', ['c', 'x', 't'], FIX);
    assert.deepEqual(state.status, ['correct', 'correct', 'correct']);
    assert.equal(metrics.correctChars, 2);
    assert.equal(metrics.errors, 1);
  });

  it('keeps the error after Backspace, and counts the character once', () => {
    const { state, metrics, accuracy: score } = type('cat', ['c', 'x', 'Backspace', 'a', 't']);
    assert.deepEqual(state.status, ['correct', 'correct', 'correct']);
    assert.equal(metrics.errors, 1);
    assert.equal(metrics.scoredChars, 3);
    assert.equal(score, 66.7);

    // Typing the easy part again does not make up for an error.
    const again = type('cat', ['x', 'a', 'Backspace', 'a', 'Backspace', 'a', 't']);
    assert.equal(again.metrics.scoredChars, 3);
  });

  it('counts indentation once when a line of code is typed again', () => {
    const { metrics } = type('{\n    a\n}', ['{', 'Enter', 'Backspace', 'Enter', 'a', 'Enter', '}'], MARK, 'code');
    assert.equal(metrics.scoredChars, 9);
  });

  it('ignores capitals only when asked to', () => {
    assert.equal(type('Hi', ['h', 'i']).metrics.errors, 1);
    assert.equal(type('Hi', ['h', 'i'], { ...MARK, ignoreCase: true }).metrics.errors, 0);
  });

  it('fills in indentation after Enter, and steps back over it in one go', () => {
    const code = '{\n    a\n}';
    const filled = type(code, ['{', 'Enter'], MARK, 'code');
    assert.equal(filled.state.pos, 6);
    assert.equal(type(code, ['{', 'Enter', 'Backspace'], MARK, 'code').state.pos, 1);

    const byHand = type(code, ['{', 'Enter', 'Tab'], { ...MARK, autoIndent: false }, 'code');
    assert.equal(byHand.state.pos, 6);
  });

  it('skips the rest of a line of code', () => {
    const state = skipLine(createBlockState('ab\n  cd', MARK), MARK);
    assert.equal(state.pos, 5);
    assert.equal(state.status[0], 'skipped');
    const prose = createBlockState('one line', MARK);
    assert.equal(skipLine(prose, MARK), prose);
  });
});

describe('speed and accuracy', () => {
  it('counts five characters as a word', () => {
    assert.equal(wpm(300, 60_000), 60);
    assert.equal(wpm(300, 0), 0);
  });

  it('leaves out breaks, unless the setting is Never', () => {
    const outcome = applyKey(createBlockState('ab', MARK), 'a', MARK);
    assert.equal(recordKey(emptyMetrics(), outcome, 'prose', 200).activeMs, 200);
    assert.equal(recordKey(emptyMetrics(), outcome, 'prose', 60_000).activeMs, 0);
    assert.equal(recordKey(emptyMetrics(), outcome, 'prose', 60_000, 0).activeMs, 60_000);
  });

  it('keeps prose and code apart', () => {
    const { metrics } = type('ab', ['a', 'b'], MARK, 'code');
    assert.equal(metrics.codeChars, 2);
    assert.equal(metrics.codeMs, 200);
    assert.equal(metrics.proseChars, 0);
  });

  it('gives 100% before anything is typed, and never less than 0%', () => {
    assert.equal(accuracy(0, 0), 100);
    assert.equal(accuracy(2, 5), 0);
  });
});

describe('blocks that cannot be typed', () => {
  const block = (kind: string, text: string) => ({ kind, text }) as BlockView;

  it('types prose, headings and code, but not figures or empty text', () => {
    assert.equal(isTypeable(block('prose', 'a'), false), true);
    assert.equal(isTypeable(block('heading', 'a'), false), true);
    assert.equal(isTypeable(block('code', 'a'), false), true);
    assert.equal(isTypeable(block('image', 'a'), false), false);
    assert.equal(isTypeable(block('embed', 'a'), false), false);
    assert.equal(isTypeable(block('prose', '  '), false), false);
    assert.equal(isTypeable(undefined, false), false);
  });

  it('skips code when asked to', () => {
    assert.equal(isTypeable(block('code', 'a'), true), false);
    assert.equal(isTypeable(block('prose', 'a'), true), true);
  });

  it('knows what each keyboard layout can type', () => {
    assert.equal(stringIsTypeable('Hello, {world}\n', 'us'), true);
    assert.equal(stringIsTypeable('Tønder', 'us'), false);
    assert.equal(stringIsTypeable('Tønder', 'us-intl'), true);
    assert.equal(stringIsTypeable('Москва', 'us-intl'), false);
    assert.equal(stringIsTypeable('Москва 😀', 'any'), true);
    assert.deepEqual(untypeableCharacters('é é ü', 'us'), ['é', 'ü']);
  });
});
