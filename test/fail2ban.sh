#!/usr/bin/env bash
# Unit tests for the fail2ban filter (f2b/filter.d/nginx-bot-ban.conf), in Docker.
# One matched line bans an IP for a day on every port (f2b/jail.d), so:
#   1. legitimate traffic never matches: every status but 444, and lines where
#      "444" turns up somewhere else (path, query, byte count, referer, user agent)
#   2. every 444 nginx logs does match, whatever the method or protocol
#   3. the jail still bans on the first match, and watches the file nginx writes
# nginx escapes '"' in logged fields as \x22, so a visitor can't forge a status.
# Usage: test/fail2ban.sh   (make test-f2b)
set -uo pipefail
cd "$(dirname "$0")/.."
FAILED=0 PASSED=0
pass() { PASSED=$((PASSED + 1)); printf '  ok    %s\n' "$1"; }
fail() { FAILED=$((FAILED + 1)); printf '  FAIL  %s\n' "$1"; }
WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
UA='"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36"'
T='[29/Nov/2026:13:00:46 +0000]'

# One line per case: "description|log line". The log format is nginx's "combined".
cat >"$WORK/legit.cases" <<EOF
a page|203.0.113.10 - - $T "GET / HTTP/1.1" 200 3068 "-" $UA
a blog post|203.0.113.10 - - $T "GET /blog/understanding-money HTTP/2.0" 200 14027 "https://lachiegrant.xyz/blog" $UA
a 404|203.0.113.10 - - $T "GET /no-such-page HTTP/1.1" 404 1520 "-" $UA
rate-limited (429)|203.0.113.10 - - $T "GET /code HTTP/1.1" 429 162 "-" $UA
a redirect|203.0.113.10 - - $T "GET /blog/ HTTP/1.1" 301 0 "-" $UA
not modified|203.0.113.10 - - $T "GET /css/app.css HTTP/1.1" 304 0 "-" $UA
visitor gave up (499)|203.0.113.10 - - $T "GET / HTTP/1.1" 499 0 "-" $UA
upstream down (502)|203.0.113.10 - - $T "GET / HTTP/1.1" 502 157 "-" $UA
a 400 from a garbled request|203.0.113.10 - - $T "\x16\x03\x01\x02\x00\x01\x00\x01\xFC\x03\x03" 400 157 "-" "-"
a HEAD|203.0.113.10 - - $T "HEAD / HTTP/1.1" 200 0 "-" "curl/8.7.1"
a POST|203.0.113.10 - - $T "POST /blog HTTP/1.1" 200 10 "-" $UA
444 in the path|203.0.113.10 - - $T "GET /blog/444-reasons HTTP/1.1" 200 900 "-" $UA
444 as the path|203.0.113.10 - - $T "GET /444 HTTP/1.1" 404 1520 "-" $UA
444 in the query|203.0.113.10 - - $T "GET /?status=444%20 HTTP/1.1" 200 3068 "-" $UA
444 bytes sent|203.0.113.10 - - $T "GET /robots.txt HTTP/1.1" 200 444 "-" $UA
444 in the referer|203.0.113.10 - - $T "GET / HTTP/1.1" 200 3068 "https://example.com/444 x" $UA
a referer that looks like a 444 line|203.0.113.10 - - $T "GET / HTTP/1.1" 200 3068 "GET /x HTTP/1.1\x22 444 0" $UA
a user agent that looks like a 444 line|203.0.113.10 - - $T "GET / HTTP/1.1" 200 3068 "-" "x\x22 \x22GET / HTTP/1.1\x22 444 0"
IPv6 visitor|2001:db8::10 - - $T "GET / HTTP/1.1" 200 3068 "-" $UA
EOF
cat >"$WORK/blocked.cases" <<EOF
a probe|198.51.100.7 - - $T "GET /.env HTTP/1.1" 444 0 "-" $UA
a bad bot|198.51.100.7 - - $T "GET / HTTP/1.1" 444 0 "-" "sqlmap/1.7.2#stable (https://sqlmap.org)"
an empty user agent|198.51.100.7 - - $T "GET /robots.txt HTTP/1.1" 444 0 "-" "-"
the bare IP (default server)|198.51.100.7 - - $T "GET / HTTP/1.1" 444 0 "-" $UA
POST|198.51.100.7 - - $T "POST /xmlrpc.php HTTP/1.1" 444 0 "-" $UA
PROPFIND (a method nginx refuses)|198.51.100.7 - - $T "PROPFIND / HTTP/1.1" 444 0 "-" $UA
CONNECT|198.51.100.7 - - $T "CONNECT example.com:443 HTTP/1.1" 444 0 "-" "-"
HTTP/2|198.51.100.7 - - $T "GET /wp-login.php HTTP/2.0" 444 0 "-" $UA
HTTP/1.0|198.51.100.7 - - $T "GET /.git/config HTTP/1.0" 444 0 "-" "-"
IPv6|2001:db8::7 - - $T "GET /.env HTTP/1.1" 444 0 "-" $UA
EOF

regex() { # FILE -> number of matched lines
  docker run --rm --entrypoint fail2ban-regex -v "$WORK:/t:ro" -v "$PWD/f2b/filter.d:/filters:ro" \
    crazymax/fail2ban:latest "/t/$1" /filters/nginx-bot-ban.conf 2>&1 \
    | grep -oE 'Lines: [0-9]+ lines, [0-9]+ ignored, [0-9]+ matched' | grep -oE '[0-9]+ matched' | grep -oE '[0-9]+'
}
# All cases of a kind go through one container (each case is also checked on its own if any fails).
run() { # CASES EXPECTED-PER-LINE
  cut -d'|' -f2- "$WORK/$1" >"$WORK/all.log"
  local n want got; n=$(wc -l <"$WORK/all.log" | tr -d ' '); want=$(( $2 * n )); got=$(regex all.log)
  if [ "$got" = "$want" ]; then
    while IFS='|' read -r name _; do pass "$name"; done <"$WORK/$1"
    return
  fi
  while IFS='|' read -r name line; do
    printf '%s\n' "$line" >"$WORK/one.log"
    [ "$(regex one.log)" = "$2" ] && pass "$name" || fail "$name: $line"
  done <"$WORK/$1"
}

echo "== 1. legitimate traffic never matches (one match = a day's ban)"
run legit.cases 0
echo "== 2. every 444 matches"
run blocked.cases 1

echo "== 3. the jail"
jail=f2b/jail.d/nginx-bot-ban.conf
grep -qE '^filter *= *nginx-bot-ban$' $jail && pass "uses this filter" || fail "uses this filter"
grep -qE '^logpath *= */var/log/custom_logs/access.log' $jail && pass "watches nginx's access log" || fail "watches nginx's access log"
grep -q 'access_log /var/log/custom_logs/access.log combined;' nginx/nginx.conf.template \
  && pass "nginx writes that log in the combined format these lines use" || fail "nginx writes that log in the combined format"

echo
echo "$PASSED passed, $FAILED failed"
[ "$FAILED" = 0 ]
