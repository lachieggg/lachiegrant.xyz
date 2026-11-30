#!/usr/bin/env bash
# End-to-end tests: builds the real stack (Caddy -> nginx -> app, see
# docker-compose.yml), then checks it the way visitors and bots meet it:
#   1. pages, health checks and security headers, through TLS
#   2. nginx's bot rules: bad user agents get 444, real browsers and link previewers don't
#   3. nginx's exploit-probe rules: scanner paths get 444, harmless look-alikes don't
#   4. rate limiting
#   5. fail2ban's filter against the access log this run produced
#   6. a headless Chrome pass over the real pages (theme menu, phone width, 404)
# Needs Docker. Usage: test/e2e/run.sh  (or `make e2e`). KEEP=1 leaves the stack up.
set -uo pipefail
cd "$(dirname "$0")"
DC=(docker compose -f docker-compose.yml)
NGINX=http://127.0.0.1:18080
EDGE=https://lachiegrant.xyz:18443
RESOLVE=(--resolve lachiegrant.xyz:18443:127.0.0.1)
BROWSER_UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'
FAILED=0
PASSED=0

# Afterwards, put back the JS bundle built from the developer's own .env.
cleanup() { [ "${KEEP:-}" = 1 ] || { "${DC[@]}" down -v --remove-orphans >/dev/null 2>&1; (cd ../.. && npm run build >/dev/null 2>&1); }; }
trap cleanup EXIT

pass() { PASSED=$((PASSED + 1)); printf '  ok    %s\n' "$1"; }
fail() { FAILED=$((FAILED + 1)); printf '  FAIL  %s\n' "$1"; }
# check NAME EXPECTED ACTUAL: EXPECTED is a regex matched against the whole of ACTUAL.
check() { if [[ "$3" =~ ^($2)$ ]]; then pass "$1"; else fail "$1 (expected $2, got $3)"; fi; }

# Status of a request straight to nginx; 444 means nginx dropped the connection.
nginx_code() { # PATH [UA] [extra curl args...]
  local path=$1 ua=${2-$BROWSER_UA}; shift; shift || true
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 -H 'Host: lachiegrant.xyz' -A "$ua" "$@" "$NGINX$path")
  case $? in 0) echo "$code" ;; 52) echo 444 ;; *) echo "curl-error" ;; esac
}
edge() { curl -sk "${RESOLVE[@]}" --max-time 15 -A "$BROWSER_UA" "$@"; }
edge_code() { edge -o /dev/null -w '%{http_code}' "$@"; }

echo "== building and starting the stack"
mkdir -p .work/logs && : > .work/logs/access.log
# The test stack provides only these two includes; any other (an optional
# extra in some copies of the config) is left out.
awk '!/^[[:space:]]*include \/etc\/nginx\// || /include \/etc\/nginx\/(mime\.types|bots\.conf);/' \
  ../../nginx/nginx.conf.template > .work/nginx.conf.template
# The JS bundle is built from app.env, not the developer's .env, so the run sees what a fresh clone (and CI) gets.
(cd ../.. && DOTENV_PATH=test/e2e/app.env npm run build >/dev/null 2>&1) || { echo "npm run build failed" >&2; exit 1; }
"${DC[@]}" up -d --build >/dev/null 2>&1 || { "${DC[@]}" up -d --build; exit 1; }
for _ in $(seq 1 60); do [ "$(edge_code "$EDGE/health")" = 200 ] && break; sleep 2; done
[ "$(edge_code "$EDGE/health")" = 200 ] || { echo "stack never became healthy" >&2; "${DC[@]}" logs --tail 30; exit 1; }

echo "== 1. pages, health checks and headers (through TLS)"
# Each fetch is one request (status + body together), a second apart, so the
# app's own rate limit (30/min, burst 10) never interferes.
fetch() { # URL [curl args...] -> sets BODY and CODE
  local out; out=$(edge -w '\n%{http_code}' "$@"); CODE=${out##*$'\n'}; BODY=${out%$'\n'*}; sleep 1
}
fetch "$EDGE/" -D .work/headers.txt; check "/ renders" 200 "$CODE"
headers=$(cat .work/headers.txt)
fetch "$EDGE/code"; check "/code renders" 200 "$CODE"
[[ $BODY == *github.com/* && $BODY == *gitlab.com/* ]] && pass "/code links to GitHub and GitLab" || fail "/code links to GitHub and GitLab"
fetch "$EDGE/no-such-page"; check "unknown page is a 404" 404 "$CODE"
[[ $BODY == *"does not exist"* ]] && pass "the 404 page is the themed one" || fail "the 404 page is the themed one"
fetch "$EDGE/health"; check "/health is up" 200 "$CODE"
[[ $(printf '%s' "$BODY" | tr -d '\n') == '{"status":"ok"}' ]] && pass "/health says ok and nothing else" || fail "/health says ok and nothing else (got: ${BODY:0:80})"
fetch "$EDGE/health/details"; check "/health/details needs a login" 401 "$CODE"
fetch "$EDGE/health/details" -u e2e:e2e-only-password; check "/health/details works with the login" 200 "$CODE"
[[ $BODY == *uptime_seconds* ]] && pass "/health/details reports metrics" || fail "/health/details reports metrics"
fetch "$EDGE/health/ping"; check "/health/ping is public" 200 "$CODE"
fetch "$EDGE/resume"; check "/resume serves RESUME_PATH" 200 "$CODE"
if [ -f ../../src/templates/blog/blog.html ]; then want=200 note=present; else want=404 note=absent; fi
fetch "$EDGE/blog"; check "/blog is $want (posts $note)" $want "$CODE"
check "static: robots.txt"              200 "$(edge_code "$EDGE/robots.txt")"
check "static: CSS"                     200 "$(edge_code "$EDGE/css/app.css")"
for h in Strict-Transport-Security Content-Security-Policy X-Content-Type-Options X-Frame-Options Referrer-Policy Permissions-Policy; do
  grep -qi "^$h:" <<<"$headers" && pass "header $h on pages" || fail "header $h on pages"
done
grep -qi '^content-security-policy:' <<<"$(edge -D - -o /dev/null "$EDGE/css/app.css")" \
  && pass "security headers kept on static files" || fail "security headers kept on static files"
grep -qiE '^server: nginx/[0-9]' <<<"$headers" && fail "nginx hides its version" || pass "nginx hides its version"
curl -s -o /dev/null --max-time 10 -H 'Host: evil.example' -A "$BROWSER_UA" "$NGINX/robots.txt"
check "unknown Host is dropped (curl exit 52 = empty reply)" 52 "$?"
check "PROPFIND is dropped"             444 "$(nginx_code /robots.txt "$BROWSER_UA" -X PROPFIND)"

echo "== 2. bot rules (user agents)"
# Pages count against the rate limit, so these use /robots.txt, which doesn't.
while IFS='|' read -r name ua; do
  [ -n "$name" ] && check "blocked: $name" 444 "$(nginx_code /robots.txt "$ua")"
done <<'EOF'
empty user agent|
sqlmap|sqlmap/1.7.2#stable (https://sqlmap.org)
Nikto|Mozilla/5.00 (Nikto/2.1.6) (Evasions:None) (Test:Port Check)
Nuclei|Mozilla/5.0 (compatible; Nuclei - Open-source project (github.com/projectdiscovery/nuclei))
zgrab|Mozilla/5.0 zgrab/0.x
masscan|masscan/1.3 (https://github.com/robertdavidgraham/masscan)
python-requests|python-requests/2.31.0
Go-http-client|Go-http-client/1.1
AhrefsBot|Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)
MJ12bot|Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)
SemrushBot|Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)
GPTBot (training)|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)
ClaudeBot (training)|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)
Bytespider|Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)
EOF
while IFS='|' read -r name ua; do
  [ -n "$name" ] && check "allowed: $name" 200 "$(nginx_code /robots.txt "$ua")"
done <<'EOF'
Chrome (Mac)|Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36
Safari (iPhone)|Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1
Firefox (Linux)|Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0
Samsung Internet|Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36
WeChat|Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.47(0x18002f2c) NetType/WIFI Language/zh_CN
QQ Browser|Mozilla/5.0 (Linux; U; Android 13; zh-cn; V2203A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/109.0 MQQBrowser/14.5 Mobile Safari/537.36
Discord link preview|Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)
Slack link preview|Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)
UptimeRobot|Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)
WhatsApp|WhatsApp/2.23.20.0
Telegram|TelegramBot (like TwitterBot)
LinkedIn|LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)
Facebook preview|facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)
iMessage preview|Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0
Googlebot|Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)
Bingbot|Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)
Applebot|Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)
Mastodon preview|http.rb/5.1.1 (Mastodon/4.3.0; +https://mastodon.social/) Bot
Bluesky preview|Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)
curl|curl/8.7.1
Claude (fetching for a person)|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)
Claude (fetching for a person, claudebot@ contact)|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +claudebot@anthropic.com)
Claude search|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +claudebot@anthropic.com)
ChatGPT (fetching for a person)|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot
ChatGPT search|Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot
EOF
# robots.txt: Claude and ChatGPT may read the site; everything else is asked not to.
robots=$(curl -s --max-time 10 -H 'Host: lachiegrant.xyz' -A "$BROWSER_UA" "$NGINX/robots.txt")
for a in Claude-User Claude-SearchBot ChatGPT-User OAI-SearchBot; do
  grep -qx "User-agent: $a" <<<"$robots" && pass "robots.txt lets $a in" || fail "robots.txt lets $a in"
done
grep -qx 'Allow: /' <<<"$robots" && pass "robots.txt has their Allow: /" || fail "robots.txt has their Allow: /"

echo "== 3. exploit-probe rules (paths)"
for path in /.env /.env.bak /.git/config /.git/HEAD /wp-admin/ /wp-login.php /xmlrpc.php /index.php \
            /phpmyadmin/ /pma/ /cgi-bin/test /backup.sql /db.sqlite /site.tar.gz /config.json \
            /package.json /docker-compose.yml /Dockerfile /.aws/credentials /actuator/health \
            /server-status /vendor/autoload.php /node_modules/x /.htpasswd /test.aspx /x.jsp /key.pem; do
  check "blocked: $path" 444 "$(nginx_code "$path")"
done
# Look-alikes that once got legitimate visitors banned: anything but 444 is fine
# (they reach the app, so 404, or 429 once the rate limit kicks in).
for path in /.well-known/security.txt /images/pmarca.jpg /.github /horizons /config.jsx \
            /sitemap.xml /mysql-tips /environment /vendors-list; do
  check "allowed: $path" '[1-4][0-9][0-9]' "$(nginx_code "$path" | sed 's/^444$/444-blocked/')"
done

echo "== 3b. nothing the site serves or links to is blocked"
# A 444 bans the visitor for a day (fail2ban), so a file or page whose name a probe
# rule happens to match (a config.js, a blog post called /mysql-tips) would ban
# everyone who opens it. Checked: every file deploy ships from public/ (git ls-files,
# as deploy-lachiegrant.sh does) plus the built JS, every route the app registers,
# every blog post, and every link and asset on the rendered pages. The probe rules
# run before rate limiting, so a 429 here still means "not blocked".
routes=$(cd ../.. && grep -hoE 'HandleFunc\("[^"]+"' src/*.go | sed -E 's/HandleFunc\("//; s/"$//')
posts=$(cd ../.. && ls src/templates/blog/*.html 2>/dev/null | xargs -n1 basename 2>/dev/null | grep -v '^blog\.html$' | sed -E 's|^|/blog/|; s|\.html$||')
files=$(cd ../.. && { git ls-files public; ls public/js/generated/*.js; } 2>/dev/null | sed 's|^public||')
links=$(for page in $routes $posts; do
  [[ $page == /health* ]] && continue
  curl -s --max-time 10 -H 'Host: lachiegrant.xyz' -A "$BROWSER_UA" "$NGINX$page" \
    | grep -oE '(href|src)="[^"]*"' | sed -E 's/^[a-z]+="//; s/"$//; s/[?#].*//'
  sleep 2 # stay under the page rate limit, or the next page is a 429 with no links
done | grep -E '^/[^/]' | sort -u)
blocked=0 count=0
for path in $(printf '%s\n' $routes $posts $files $links | sort -u); do
  count=$((count + 1))
  [ "$(nginx_code "$path")" = 444 ] && { blocked=$((blocked + 1)); fail "blocked, so its visitors get banned: $path"; }
done
[ "$blocked" = 0 ] && pass "none of the $count paths the site serves or links to get 444"
nlinks=$(wc -w <<<"$links" | tr -d ' ')
[ "$nlinks" -ge 5 ] && pass "found the pages' own links ($nlinks)" \
  || fail "found the pages' own links (only $nlinks; were the pages rate-limited?)"
sleep 20 # let the rate limit refill before section 4

echo "== 4. rate limiting"
codes=$(for _ in $(seq 1 25); do nginx_code /code; echo; done)
grep -q 429 <<<"$codes" && pass "a burst of page loads gets 429s" || fail "a burst of page loads gets 429s"

echo "== 5. fail2ban filter against this run's access log"
blocked=$(grep -c '" 444 ' .work/logs/access.log)
out=$(docker run --rm --entrypoint fail2ban-regex \
  -v "$PWD/.work/logs:/logs:ro" -v "$PWD/../../f2b/filter.d:/filters:ro" \
  crazymax/fail2ban:latest /logs/access.log /filters/nginx-bot-ban.conf 2>&1)
matched=$(grep -oE 'Lines: [0-9]+ lines, [0-9]+ ignored, [0-9]+ matched' <<<"$out" | grep -oE '[0-9]+ matched' | grep -oE '[0-9]+')
check "fail2ban matches every 444 in the log ($blocked)" "$blocked" "${matched:-none}"
[ "${blocked:-0}" -gt 0 ] && pass "the run produced 444s to match" || fail "the run produced 444s to match"

echo "== 6. headless Chrome"
if [ "${SKIP_BROWSER:-}" = 1 ]; then
  echo "  (skipped: SKIP_BROWSER=1)"
else
  sleep 25 # let the rate limit refill after section 4
  out=$(docker run --rm --network lachiegrant-e2e_e2e --init \
    -v "$PWD/browser.js:/home/pptruser/browser.js:ro" \
    ghcr.io/puppeteer/puppeteer:23.11.1 node browser.js 2>&1)
  while IFS= read -r line; do
    case $line in "ok "*) pass "${line#ok }" ;; "FAIL "*) fail "${line#FAIL }" ;; *) [ -n "$line" ] && echo "  $line" ;; esac
  done <<<"$out"
  grep -q '^ok ' <<<"$out" || fail "browser checks ran"
fi

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" = 0 ]
