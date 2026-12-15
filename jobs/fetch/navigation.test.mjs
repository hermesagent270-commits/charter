import { test } from 'node:test';
import assert from 'node:assert/strict';
import { topLevelNavigation } from './navigation.mjs';

// A fake page: goto(url) runs `onGoto(url)`, which may report what the route handler saw.
function fakePage(onGoto) {
  const visited = [];
  return {
    visited,
    async goto(url) {
      visited.push(url);
      await onGoto(url);
    },
  };
}

test('a late redirect of a page that timed out is not followed by the next page', async () => {
  const nav = topLevelNavigation({ timeout: 30_000, maxRedirects: 10 });
  // Page one's goto times out while its route handler still waits on a main-frame request.
  const one = fakePage(async () => {
    throw new Error('page.goto: Timeout 30000ms exceeded.');
  });
  await assert.rejects(nav.navigate(one, 'https://one.example/'), /Timeout/);
  // Page two loads; while it does, page one's request answers 302 and the handler reports it.
  const two = fakePage(async () => {
    nav.redirected(one, 'https://one.example/target');
  });
  await nav.navigate(two, 'https://two.example/');
  assert.deepEqual(two.visited, ['https://two.example/']);
});

test('a late refused host of a page that timed out does not fail the next page', async () => {
  const nav = topLevelNavigation({ timeout: 30_000, maxRedirects: 10 });
  const one = fakePage(async () => {
    throw new Error('page.goto: Timeout 30000ms exceeded.');
  });
  await assert.rejects(nav.navigate(one, 'https://one.example/'), /Timeout/);
  const two = fakePage(async () => {
    nav.blocked(one, '10.0.0.1');
  });
  await nav.navigate(two, 'https://two.example/');
  assert.deepEqual(two.visited, ['https://two.example/']);
});

test("a page's own redirect is followed, and its own refused host fails it", async () => {
  const nav = topLevelNavigation({ timeout: 30_000, maxRedirects: 10 });
  const page = fakePage(async (url) => {
    if (url === 'https://a.example/') {
      nav.redirected(page, 'https://b.example/');
      throw new Error('net::ERR_ABORTED');
    }
  });
  await nav.navigate(page, 'https://a.example/');
  assert.deepEqual(page.visited, ['https://a.example/', 'https://b.example/']);

  const refused = fakePage(async () => {
    nav.blocked(refused, '10.0.0.1');
    throw new Error('net::ERR_BLOCKED_BY_CLIENT');
  });
  await assert.rejects(nav.navigate(refused, 'https://c.example/'), /blocked host: 10\.0\.0\.1/);
});

test('a redirect loop stops after maxRedirects hops', async () => {
  const nav = topLevelNavigation({ timeout: 30_000, maxRedirects: 2 });
  const page = fakePage(async (url) => {
    nav.redirected(page, `${url}x`);
    throw new Error('net::ERR_ABORTED');
  });
  await assert.rejects(nav.navigate(page, 'https://a.example/'), /too many redirects/);
  assert.equal(page.visited.length, 3);
});
