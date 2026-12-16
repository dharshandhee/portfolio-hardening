// Attacks the content checker that stands between the private dashboard and the public website.
// Needs a copy of the website's code next to this folder:
//   git clone https://github.com/dharshandhee/portfolio ../portfolio
//   node --test tests/importer.test.mjs          (or CHECKER=/path/to/content.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { check } = await import(pathToFileURL(resolve(process.env.CHECKER || '../portfolio/scripts/content.mjs')));
const site = (change = () => {}) => {
  const d = { profile: { first: 'Test' }, about: {}, cv: {}, projects: { items: [] }, papers: { items: [] }, reviews: { games: [], movies: [] }, contact: {}, fun: {} };
  change(d);
  return d;
};
const errors = (change) => check(site(change)).errors.length;
const a = (n) => 'a'.repeat(n);

test('normal content passes', () => {
  assert.equal(errors(), 0);
  assert.equal(errors((d) => { d.contact = { github: 'https://github.com/x?a=1&b=2', email: 'first.last+tag@mail.example.com' }; }), 0);
  assert.equal(errors((d) => { d.about.story = 'I reset password policies and wrote about password hygiene.'; }), 0);
});

for (const url of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'http://example.com', '//example.com',
  'https:example.com', 'https:/example.com', 'https:\\\\example.com', 'https://user:pw@example.com', 'https://:pw@example.com', 'https://trusted.com@example.com', 'https://example.com/\n"x']) {
  test(`link refused: ${JSON.stringify(url)}`, () => assert.ok(errors((d) => { d.contact.github = url; })));
}

for (const email of ['a@example.com?bcc=b@example.com', 'a%0Abcc:b@example.com', '"><script>@example.com', 'a@b', 'javascript:x@example.com']) {
  test(`email refused: ${email}`, () => assert.ok(errors((d) => { d.contact.email = email; })));
}

// Fake keys, put together here so that this file does not contain anything shaped like a real one.
const KEYS = {
  'Anthropic or OpenAI': 'sk-' + 'ant-' + a(30), GitHub: 'gh' + 'p_' + a(36), GitLab: 'glpat' + '-' + a(20), 'Hugging Face': 'hf' + '_' + a(34), npm: 'npm' + '_' + a(36),
  Stripe: 'sk' + '_live_' + a(24), AWS: 'AK' + 'IA' + 'A'.repeat(16), 'Slack webhook': 'hooks.slack' + '.com/services/' + a(10), JWT: 'ey' + 'J' + a(12) + '.ey' + 'J' + a(12) + '.' + a(12), 'private key': '-----BEGIN ' + 'RSA PRIVATE KEY-----',
};
for (const [name, key] of Object.entries(KEYS)) test(`secret refused: ${name}`, () => assert.ok(errors((d) => { d.about.story = `text ${key} text`; })));

test('phone numbers and passwords give a warning', () => {
  assert.ok(check(site((d) => { d.about.story = 'Call +353 1 555 0100 now'; })).warnings.length);
  assert.ok(check(site((d) => { d.about.story = 'password: Example123'; })).warnings.length);
});

test('invisible characters are removed (hidden text, direction tricks)', () => {
  const { data } = check(site((d) => { d.about.story = 'a\u{E0041}\u{E0042}b\u{2060}c\u{FEFF}d\u{202E}e\u{200B}f'; }));
  assert.equal(data.about.story, 'abcdef');
});

test('unknown fields are dropped and prototypes stay clean', () => {
  const { data } = check(JSON.parse('{"__proto__":{"x":1},"profile":{"first":"Test","admin":true,"__proto__":{"y":1}}}'));
  assert.equal(data.profile.admin, undefined);
  assert.equal({}.x, undefined);
  assert.equal({}.y, undefined);
});

test('very long hostile text does not hang the checker', () => {
  const start = performance.now();
  for (const text of ['+1' + ' 1'.repeat(1e5) + 'x', '+1 (.'.repeat(5e4), '0'.repeat(2e5), 'sk-'.repeat(1e5), 'password'.repeat(3e4)]) assert.ok(errors((d) => { d.about.story = text; }));
  assert.ok(performance.now() - start < 2000);
});

test('200,000 random inputs do not crash it', () => {
  const values = [null, undefined, '', 0, -1, '<b>', [], {}, [[]], true, 'https://x.y', { a: { b: 1 } }], pick = () => values[Math.floor(Math.random() * values.length)];
  for (let i = 0; i < 2e5; i++) {
    const d = site();
    for (const key of Object.keys(d)) if (Math.random() < .5) d[key] = Math.random() < .3 ? pick() : Object.fromEntries(['items', 'games', 'movies', 'entries', 'skills', 'first', 'email'].map((k) => [k, Math.random() < .5 ? pick() : [pick(), { title: pick(), rating: pick(), link: pick(), items: pick() }]]));
    check(d);
  }
});
