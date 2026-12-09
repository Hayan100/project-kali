import { expect, test } from 'vitest';
import { cleanBlock, cleanInline } from './sanitize.ts';

test('strips scripts, styles, links and event handlers', () => {
  expect(
    cleanBlock(
      '<p style="font-size:15pt" onclick="x()">Hi <a href="file:///C:/x.jpg">link</a><script>alert(1)</script><img src=x onerror=alert(1)></p>',
    ),
  ).toBe('<p>Hi link</p>');
});

test('keeps tables with spans', () => {
  expect(cleanBlock('<table><tr><td colspan="2" style="x">Lab</td></tr></table>')).toBe(
    '<table><tr><td colspan="2">Lab</td></tr></table>',
  );
});

test('inline fields drop block tags', () => {
  expect(cleanInline('<p><b>RCA</b> occlusion</p>')).toBe('<b>RCA</b> occlusion');
});

test('keeps an inline figure placeholder in its table cell', () => {
  expect(
    cleanBlock(
      '<table><tr><td>A</td><td><img data-fig="question-1" src="https://example.com/x" width="320" onerror="x()"></td></tr></table>',
    ),
  ).toBe('<table><tr><td>A</td><td><img data-fig="question-1" width="320" /></td></tr></table>');
});

test('keeps the phrase that opens an exhibit, without other span attributes', () => {
  expect(cleanBlock('<p>The <span data-exhibit="2" style="color:red" onclick="x()">action potential</span></p>')).toBe(
    '<p>The <span data-exhibit="2">action potential</span></p>',
  );
});
