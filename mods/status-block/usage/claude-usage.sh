#!/bin/sh
# Usage script for the status block: the spend of a Claude account in the month against its limit.
#
#   claude-usage.sh [KEYCHAIN_SERVICE]
#
# KEYCHAIN_SERVICE is the name of the Keychain record that holds the login of Claude Code. Without it the
# script uses $CLAUDE_KEYCHAIN_SERVICE, and without that "Claude Code-credentials". A second account
# is the same script with the name of its record.
#
# The script asks the endpoint that Claude Code uses for its own usage screen. It is not a public API
# and it can change or stop at any time; the block then shows "no data". The OAuth token is the one
# that Claude Code keeps in the login Keychain (macOS); only Claude Code renews it. The token goes to
# curl on its standard input, so it is not in the process list, and it is never printed.
# Needs: macOS (`security`), curl and jq.
#
# Prints one JSON line (the contract of a usage script, see README) and exits 0. On an error it prints
# the reason to stderr and exits 1.
set -u

service="${1:-${CLAUDE_KEYCHAIN_SERVICE:-Claude Code-credentials}}"
url="${CLAUDE_USAGE_URL:-https://api.anthropic.com/api/oauth/usage}"
security_bin="${CLAUDE_USAGE_SECURITY:-/usr/bin/security}"
PATH="${PATH}:/opt/homebrew/bin:/usr/local/bin"

fail() {
    printf '%s\n' "$1" >&2
    exit 1
}

command -v jq >/dev/null 2>&1 || fail "jq not found"
command -v curl >/dev/null 2>&1 || fail "curl not found"

credentials=$("$security_bin" find-generic-password -s "$service" -w 2>/dev/null) \
    || fail "Claude Code credentials not found in the Keychain (record: $service)"
token=$(printf '%s' "$credentials" | jq -r '.claudeAiOauth.accessToken // empty' 2>/dev/null)
[ -n "$token" ] || fail "no access token in the Claude Code credentials"

response=$(
    printf 'header = "Authorization: Bearer %s"\n' "$token" \
        | curl -sS -m 20 -K - -H 'anthropic-beta: oauth-2025-04-20' -w '\n%{http_code}' "$url" 2>/dev/null
) || fail "Claude usage request failed"

status=$(printf '%s\n' "$response" | tail -n 1)
case "$status" in
    200) ;;
    401) fail "Claude token expired: start Claude Code to renew it" ;;
    *) fail "Claude usage request returned HTTP $status" ;;
esac

# The month is the calendar month in UTC.
printf '%s\n' "$response" | sed '$d' | jq -c '
    (now | gmtime) as $t
    | ([$t[0], $t[1], 1, 0, 0, 0, 0, 0] | mktime) as $start
    | (if $t[1] == 11 then [$t[0] + 1, 0, 1, 0, 0, 0, 0, 0] else [$t[0], $t[1] + 1, 1, 0, 0, 0, 0, 0] end | mktime) as $end
    | (.spend // {}) as $spend
    | (.extra_usage // {}) as $extra
    | {
        used: ($spend.used.amount_minor // $extra.used_credits),
        limit: ($spend.limit.amount_minor // $extra.monthly_limit),
        exponent: ($spend.used.exponent // $extra.decimal_places // 2),
        unit: ($spend.used.currency // $extra.currency // "USD"),
        period: { start: ($start | todate), end: ($end | todate) }
      }
    | select(.used != null and .limit != null and .limit > 0)
' | grep . || fail "no spend limit in the answer of the Claude usage service"
