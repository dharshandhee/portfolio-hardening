// Checks the live website from the outside. No dependencies:  node --test tests/live.test.mjs
// Another address:  SITE=https://example.com node --test tests/live.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const SITE = process.env.SITE || 'https://dheeraj.birapuneni.workers.dev';
const get = (path) => fetch(SITE + path, { redirect: 'follow' });
const PAGES = ['/', '/home/', '/games/', '/games/pong/', '/games/snake/', '/games/firewall/', '/reviews/'];

const policy = (header) => Object.fromEntries(header.split(';').map((d) => d.trim().split(/\s+/)).filter((d) => d[0]).map(([name, ...v]) => [name, v.join(' ')]));

for (const path of [...PAGES, '/no-such-page']) {
  test(`security headers on ${path}`, async () => {
    const h = (await get(path)).headers;
    const csp = policy(h.get('content-security-policy') || '');
    assert.equal(csp['default-src'], "'none'");
    assert.equal(csp['script-src'], "'self'");
    assert.equal(csp['style-src'], "'self'");
    assert.equal(csp['base-uri'], "'none'");
    assert.equal(csp['form-action'], "'none'");
    assert.equal(csp['frame-ancestors'], "'none'");
    assert.doesNotMatch(h.get('content-security-policy'), /unsafe-|\*|https?:/);
    assert.match(h.get('strict-transport-security') || '', /max-age=(\d{8,})/);
    assert.equal(h.get('x-content-type-options'), 'nosniff');
    assert.equal(h.get('x-frame-options'), 'DENY');
    assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(h.get('permissions-policy') || '', /camera=\(\)/);
    assert.equal(h.get('cross-origin-opener-policy'), 'same-origin');
    assert.equal(h.get('set-cookie'), null, 'the site must not set cookies');
  });
}

for (const path of PAGES) {
  test(`no inline code or third-party files in ${path}`, async () => {
    const res = await get(path), html = await res.text();
    assert.equal(res.status, 200);
    assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/i, 'inline script');
    assert.doesNotMatch(html, /<style|\sstyle=/i, 'inline style');
    assert.doesNotMatch(html, /\son[a-z]+=/i, 'inline event handler');
    for (const [, url] of html.matchAll(/<(?:script|link|img|iframe|audio|video)[^>]*\s(?:src|href)="([^"]+)"/gi)) {
      assert.equal(new URL(url, SITE).origin, new URL(SITE).origin, `third-party file: ${url}`);
    }
  });
}

test('unknown addresses return 404, not the landing page', async () => {
  const res = await get('/no-such-page');
  assert.equal(res.status, 404);
  assert.match(await res.text(), /Page not found/);
});

for (const path of ['/.git/config', '/.env', '/package.json', '/wrangler.jsonc', '/_headers', '/src/data/site.json', '/scripts/content.mjs']) {
  test(`${path} is not public`, async () => assert.equal((await get(path)).status, 404));
}
