# lachiegrant.xyz

The source of my personal website: a small Go web server that renders HTML
templates, with nginx in front for static files, rate limiting and bot blocking.

## How it fits together

| Part | What it does |
|---|---|
| `src/*.go` | The Go app (port 9000): renders the pages from `src/templates/` and serves the résumé PDF. |
| `src/js/` | Front-end JavaScript, bundled by webpack into `public/js/generated/`. |
| `public/` | Static files (CSS, images, the bundle), served by nginx directly. |
| `nginx/` | nginx config: proxies to the app, caches static files, rate-limits, and drops scanners and bad bots. |
| `f2b/` | fail2ban rules that ban IPs nginx has caught probing for exploits. |
| `pkg/` | Small helpers (`.env` loading, file reading). |

`docker compose` runs three containers: `app` (Go), `webserver` (nginx) and
`fail2ban`.

nginx serves plain HTTP on port 80. In production, put something in front of it
that terminates TLS, such as Caddy or Cloudflare, and have it pass the visitor's
address in `CF-Connecting-IP` (that's what the rate limiting and bans key on).

## Running it

You need Docker, Node.js (for the webpack build) and Go (for the tests).

```sh
cp .env.example .env   # then edit it (see below)
make up                # install npm packages, build the JS, build and start the containers
```

The site is then at http://localhost.

| Command | What it does |
|---|---|
| `make up` | Build the front end and start everything in the background. |
| `make down` | Stop everything. |
| `make reload` | Rebuild the front end and the Go binary, and restart just the app. |
| `make reset` | Rebuild and restart all of it. |
| `make logs` | Follow the logs of every container. |
| `make bans` | Show the IPs fail2ban has currently banned. |
| `make help` | List every command. |

The app works out its cache-busting asset names (`app.<hash>.css` and so on)
when it starts, so restart it after any CSS or JS change; `make reload` does.

## Configuration

Everything is set in `.env`; `.env.example` lists every setting with comments.
The main ones:

| Setting | What it does |
|---|---|
| `ALLOWED_HOSTS` | Hostnames nginx answers for. Anything else gets the connection dropped. |
| `RESUME_PATH` | The résumé PDF served at `/resume`, relative to `public/`. |
| `PICTURES` | Comma-separated images in `public/images/`; the home page shows one at random. |
| `ENABLE_BLOG`, `ENABLE_BOOKMARKS` | `1` turns those pages on; anything else is a 404. The blog also needs posts (see below). |
| `ENABLE_HOME_IMAGE` | `0` hides the home page picture. |
| `GITHUB_ACCOUNT`, `GITLAB_ACCOUNT` | Where the buttons on `/code` point (`<HOST>_URL=none` hides one). |
| `DEFAULT_THEME` | The colour theme a first-time visitor sees. Unset, it follows the visitor's clock and the calendar. |
| `HOSTED_FROM` | The footer's "hosted from" line: `vps`, `homelab` or `none`. |
| `HEALTH_USER`, `HEALTH_PASS` | Basic-auth login for `/health/details`. Without both, that route doesn't exist. |

Most settings take effect after `docker compose restart app`; no rebuild needed.

### Blog posts are not part of this repo

The blog's templates live in `src/templates/blog/` (an index, `blog.html`, plus one `<post-name>.html`
per post, each using the `header.html`, `footer.html` and `scripts.html` templates). That folder is
gitignored in the public repo: the posts are © Lachlan Grant, all rights reserved, and are not covered
by the licence. **Don't commit anything in `src/templates/blog/`.** Without it the site works as normal
and `/blog` is a 404.

## Health checks

- `/health` returns `{"status":"ok"}` and nothing else, for uptime monitors.
- `/health/details` (basic auth) shows uptime, memory, load, disk space,
  request latency and render time.
- `/health/ping` is a self-refreshing page of the server's latency to 1.1.1.1.

## Tests

```sh
make test       # Go tests, JS tests, and an nginx config check (needs the containers running)
make test-go    # Go only: unit tests plus handler tests against the real templates
make test-js    # JS only (Jest, in a simulated browser)
make test-cov   # Go coverage report in the browser
make test-f2b   # the fail2ban filter, in Docker (seconds)
make e2e        # the end-to-end suite, in Docker (a few minutes)
```

One request nginx answers with 444 gets that IP banned for a day (fail2ban), so
the tests check both sides: what should be dropped is, and nothing legitimate is.
`make test-f2b` (`test/fail2ban.sh`) feeds the filter real-looking log lines:
ordinary traffic must never match, including every status but 444 and lines with
"444" in the path, query, byte count, referer or a forged user agent. Every 444,
whatever the method, must match.

`make e2e` (`test/e2e/run.sh`) builds the real stack (Caddy with a throwaway TLS
certificate, then nginx, then the app) on a private Docker network and checks it
the way visitors and bots meet it:

- pages, health checks and security headers, through TLS
- nginx's bot rules: scanners and blocked crawlers get dropped (444), while real
  browsers and link previews (Slack, Discord, WhatsApp, iMessage...) don't
- nginx's exploit-probe rules: `/.env`, `/wp-admin/` and friends get dropped, while
  harmless look-alikes (`/.well-known/security.txt`, `/.github`) don't
- nothing the site serves or links to gets dropped: every file in `public/`, every
  route and blog post, and every link and asset on the rendered pages (a page
  that matched a probe rule would ban everyone who opened it)
- rate limiting
- the fail2ban filter, against the access log that run produced
- a headless Chrome pass: the theme menu, phone width, the 404 page, no errors

`KEEP=1` leaves the stack running afterwards; `SKIP_BROWSER=1` skips Chrome.

The JS bundle is built from `test/e2e/app.env`, not your `.env`, so the run sees
what a fresh clone gets.

CI runs on every push: GitHub Actions runs everything (`.github/workflows/test.yml`);
GitLab runs the Go and JS tests (`.gitlab-ci.yml`).

## Recommended setup

- **A Linux VPS running Docker.** Each site gets its own containers (app, nginx,
  fail2ban), all on one Docker network shared with the front door.
- **Caddy as the front door.** One Caddy container owns ports 80 and 443, gets
  and renews Let's Encrypt certificates automatically, and routes each hostname
  to that site's nginx. Have it set `CF-Connecting-IP` itself, and only trust a
  client-supplied one from Cloudflare's address ranges, so nobody can fake their
  IP to dodge rate limits or get someone else banned.
- **Cloudflare for DNS.** DNS-only (grey cloud) where Caddy handles TLS, proxied
  (orange cloud) where Cloudflare's edge is wanted. Add CAA records to limit which
  certificate authorities may issue for the domain.
- **Cloudflare Tunnel for machines at home.** A machine on a home connection can
  serve through an outbound tunnel, with no ports opened on the router.
- **Tailscale for admin access.** Make SSH reachable only over the tailnet, close
  port 22 to the internet, and turn on Tailnet Lock so a new device can only join
  once a trusted device has signed it.
- **Locked-down SSH regardless.** A non-default port, key-only, root login off,
  a single allowed user, and fail2ban on SSH.
- **A firewall that only opens what's served.** fail2ban bans IPs that probe for
  exploits, across every container port.
- **Receive-only email on the domain.** Point the MX at a mail host you control
  and send nothing as the domain, so SPF can be `-all` and DMARC `p=reject`:
  nobody can send mail pretending to be you. For a mailbox at home, keep the VPS
  as a relay in front of it that queues mail while home is offline.
- **A separate private repo for what's deployed**, with the public repo holding
  only the shareable parts.

## Licence

The code is public domain ([The Unlicense](LICENSE)). The blog posts are not included and not licensed.
