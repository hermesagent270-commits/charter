// Following a page's top-level redirects for the fetch job. Kept apart from fetch.mjs (which runs
// its job on import) so it can be tested.

/**
 * The context route handler sees each top-level request: it reports a refused host or a
 * redirect for the request's page and aborts it; navigate() then fails or follows the redirect
 * with a new goto.
 *
 * The state is per page. A page whose goto timed out is closed, but its route handler can still
 * wait on a main-frame request (route.fetch has its own timeout). When that request answers late
 * with a redirect, the hop belongs to the closed page: with one state for all pages, the next
 * page's navigate() followed it and returned the earlier page's redirect target under its own URL.
 */
export function topLevelNavigation({ timeout, maxRedirects }) {
  const current = new WeakMap(); // page -> { blocked, redirect } of its goto in progress
  return {
    /** The guard refused a top-level request of `page`. */
    blocked(page, host) {
      const state = current.get(page);
      if (state) state.blocked ??= host;
    },
    /** A top-level request of `page` answered with a redirect to `url`. */
    redirected(page, url) {
      const state = current.get(page);
      if (state) state.redirect = url;
    },
    async navigate(page, start) {
      let url = start;
      for (let hop = 0; hop <= maxRedirects; hop++) {
        const state = {};
        current.set(page, state);
        try {
          await page.goto(url, { waitUntil: 'load', timeout });
        } catch (err) {
          if (!state.blocked && !state.redirect) throw err;
        }
        if (state.blocked) throw new Error(`blocked host: ${state.blocked}`);
        if (!state.redirect) return;
        url = state.redirect;
      }
      throw new Error('too many redirects');
    },
  };
}
