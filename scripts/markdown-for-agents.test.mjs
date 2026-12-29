import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlToMarkdown } from '../markdown-for-agents-worker/src/index.js';

test('htmlToMarkdown converts strong and b tags to bold content, not tag names', () => {
  assert.equal(htmlToMarkdown('<strong>Hello</strong>'), '**Hello**');
  assert.equal(htmlToMarkdown('<b>bold</b>'), '**bold**');
  assert.equal(htmlToMarkdown('<p>Say <strong class="lead">Hello</strong> now.</p>'), 'Say **Hello** now.');
});

test('htmlToMarkdown converts em and i tags to italic content, not tag names', () => {
  assert.equal(htmlToMarkdown('<em>world</em>'), '*world*');
  assert.equal(htmlToMarkdown('<i>ital</i>'), '*ital*');
  assert.equal(htmlToMarkdown('<p>Very <em class="accent">world</em> wide.</p>'), 'Very *world* wide.');
});
