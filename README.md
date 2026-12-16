# Hardening my portfolio website

My portfolio has to survive its own audience: people who work in security. This is how I secured it, how I attacked it, what broke, and what I decided not to fix.

- **Live site:** https://dheeraj.birapuneni.workers.dev
- **Code:** https://github.com/dharshandhee/portfolio
- **Result:** A+ on securityheaders.com and A+ on Mozilla Observatory (16 December 2026)
- **Check it yourself:** 57 automated tests in this repository ([how to run them](#run-the-tests))

## Summary

The site is static: no server code, database, login, form or cookie. That removes most of the usual ways in. What is left is the content that goes into it, the packages that build it, the accounts that publish it, and the code that runs in a visitor's browser.

I tested those and found nine problems. None of them let a visitor run code on the site. The most useful one was in my own safety check: it was meant to stop leaked keys from being published, and it missed seven types of them.

## What I was protecting against

| Threat | Example | Main defence |
|---|---|---|
| Harmful content reaching the page (XSS) | A script hidden in a project description | Framework escaping, then a strict Content-Security-Policy (CSP) |
| Publishing a secret by accident | An API key pasted into a text box | A content check that stops the build |
| A bad or vulnerable package | A compromised dependency | Few packages, exact lock file, signature and vulnerability checks |
| Account takeover | Someone publishing as me | Two-factor login on GitHub and Cloudflare, protected main branch |
| Clickjacking | My site framed inside another page | `frame-ancestors 'none'` and `X-Frame-Options: DENY` |
| Leaking private data | Home address or student details in files and screenshots | Review before publishing, clean Git history |

Out of scope: attacks on GitHub or Cloudflare themselves, and a visitor's already infected device.

## How it is built

```
Private dashboard  ->  content check  ->  build  ->  GitHub  ->  Cloudflare  ->  visitor
                       (can refuse)      (checks again)         (adds security headers)
```

The content check runs twice: when content is imported, and again on every build. A bad file that skips the first check still cannot be published.

### The Content-Security-Policy

```
default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self';
connect-src 'self'; media-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none';
frame-ancestors 'none'; upgrade-insecure-requests
```

Everything is refused unless it is listed, and only the site's own files are listed. There is no `unsafe-inline`, so even if harmful HTML got onto a page, the browser would refuse to run a script inside it.

That had a cost. The site has animations, WebGL graphics, sound and three games, and all of it had to work without inline scripts, inline styles or outside services. Fonts and audio are hosted on the site itself.

## How I tested it

| Test | Result |
|---|---|
| Filled every text field with attack code, then opened both versions of the site | 0 scripts ran, 0 injected elements, 0 unsafe links |
| 200,000 random inputs to the content check | 0 crashes |
| Very long inputs designed to hang its text patterns | All finished within the time limit |
| Each game played by a script with random input | Found 1 freeze (below) |
| Rapid clicking between pages, 25 rounds | 0 errors, 0 full reloads |
| Semgrep and gitleaks | 0 findings |
| `npm audit` and package signatures | 0 known vulnerabilities, all 267 signatures valid |
| Compared the live site with my local build | 64 of 64 files identical |

**I also tested the scanners.** I planted one fake key and three insecure lines of code. gitleaks caught the key. Semgrep caught only one of the three lines, missing an unsafe `innerHTML` and an unsafe message handler. A clean scan is a good sign, not proof, so I searched for those patterns separately.

## What I found and fixed

| # | Problem | Why it matters | Fix |
|---|---|---|---|
| 1 | The content check missed seven types of secret (Hugging Face, Stripe, GitLab and npm keys, login tokens (JWT), Slack webhooks, and text like `password: ...`) | A leaked key on a public site is usable by anyone | Added them; passwords in text give a warning, the rest stop the build |
| 2 | It accepted malformed links such as `https:example.com` and `https://:password@example.com` | Browsers read the first as a page on my own site, and the second hides a password | Links must be a full `https://` address with no login details |
| 3 | Invisible Unicode characters passed through | They can hide text from a human reader that an AI tool still reads, a known prompt injection trick | Removed on import |
| 4 | One damaged saved setting left the page blank, and volume had no upper limit | Data saved in the browser was trusted without checking | Every saved value is checked for type and range |
| 5 | Unknown addresses would have shown the landing page with a "200 OK" | Hides mistakes and confuses scanners | A real 404 page |
| 6 | The page loader could be handed an address like `//other-site.com/page` | It could have requested another site; the CSP would have blocked it | The loader only builds addresses on its own site |
| 7 | The CSP allowed `data:` images that the site never used | Permission nobody needs | Removed |
| 8 | Filling the whole board in Snake froze the browser tab | The game looked for a free square forever | It now ends with a win |
| 9 | Four moderate advisories in a build tool (`svgo` and `css-what`) | Build-time only, no effect on visitors | Moved to patched versions; the suggested fix was to downgrade the framework |

### Before publishing the repositories

Scanners look for keys, not for people. Looking through 73 project screenshots by eye, I found personal details that did not belong in these repositories. I covered them, left three screenshots out, and started each new repository with a fresh history. Commits use GitHub's private email address.

## What the network shows (Wireshark)

On 16 December 2026 I recorded my own visits to the site with `tcpdump` in a Kali Linux virtual machine, using only `dig`, `curl` and Firefox, and read the recording in Wireshark. My own addresses are covered in the pictures, and the recording itself is not published.

| What I saw | What it means |
|---|---|
| Plain `http://` answered `200 OK` with the whole page, readable | No redirect to https. Someone on the network path could read or change that page |
| `https` used TLS 1.3 with `TLS_AES_256_GCM_SHA384` | The content is encrypted |
| The key exchange was `X25519MLKEM768` | A mix of a classic and a post-quantum method, so recorded traffic is harder to decrypt in the future |
| Firefox connected over QUIC | The site is served over HTTP/3 as well |
| DNS advertised HTTP/3 and Encrypted Client Hello (ECH) | A browser that uses ECH can hide the site name |
| With `curl`, the site name was visible in the Client Hello | ECH only helps if the program uses it |

With DNS over HTTPS set to Max Protection, Firefox did use ECH: Cloudflare's test page (`/cdn-cgi/trace`) reported `sni=encrypted`, together with HTTP/3, TLS 1.3 and `X25519MLKEM768`. My own address and location are covered.

![Firefox using Encrypted Client Hello](images/firefox-ech.png)

![Plain HTTP requests and replies](images/wireshark-http-list.png)

![The page readable over plain HTTP](images/wireshark-http-stream.png)

![TLS 1.3 and the key exchange group](images/wireshark-tls13.png)

![DNS answer advertising HTTP/3 and ECH](images/dig-https-covered.png)

## What is not perfect

- **A grade is not a guarantee.** A+ means the headers are right. It says nothing about the code.
- **I tested my own work.** An independent tester would look in places I did not think of.
- **The first visit.** On the free `workers.dev` address, plain `http://` is not redirected to `https://` by the server. Browsers always use https for `.dev` addresses, but other tools might not.
- **No Trusted Types.** This is an extra browser defence against unsafe page writing. The site loads pages in a way that would need rework to support it.
- **My accounts are the weak point.** Anyone who controls my GitHub or Cloudflare account controls the site. Two-factor login reduces that risk but does not remove it.
- **Email address on the page.** It is there so people can contact me, and it will attract spam.

## Run the tests

You need [Node.js](https://nodejs.org) 22 or newer. There is nothing to install.

```sh
git clone https://github.com/dharshandhee/portfolio-hardening
git clone https://github.com/dharshandhee/portfolio
cd portfolio-hardening

node --test tests/live.test.mjs       # 23 checks on the live website
node --test tests/importer.test.mjs   # 34 attacks on the content check
```

`live.test.mjs` only makes normal page requests. To check your own site, set `SITE`. Only test sites you own or have permission to test.

## How AI was used

I built the site and ran this work with Claude (Anthropic) as my coding assistant: it wrote most of the code, the tests and the first draft of this report. I set the goals, made the decisions and reviewed the results. AI-written code is a reason to test more, not less, and several of the problems above were in code the AI had written.

## Useful references

- [Content Security Policy (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
- [OWASP Secure Headers Project](https://owasp.org/www-project-secure-headers/)
- [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory)
