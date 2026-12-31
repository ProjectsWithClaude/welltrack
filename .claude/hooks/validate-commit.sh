#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Pre-commit secret guardrail for Claude Code  (Module 4, Demo 1)
# ---------------------------------------------------------------------------
# Registered as a PreToolUse(Bash) hook. It intercepts `git commit` and blocks
# it when the STAGED diff introduces a hardcoded secret: a Slack webhook/token,
# an AWS/GitHub key, a private-key block, or a long literal assigned to a
# secret-ish variable.
#
# Contract: the hook payload arrives as JSON on stdin. Exit 2 (with a message
# on stderr) blocks the tool call and hands the reason back to Claude. Any other
# command, or a clean diff, exits 0 and the commit proceeds untouched.
#
# Scope: only code/config files are scanned. Markdown and *.example files are
# skipped so instructional placeholders never trip the scanner. macOS BSD grep
# has no -P, so everything here uses ERE (-E) plus -i for case-insensitivity.
# ---------------------------------------------------------------------------
set -uo pipefail

payload="$(cat)"
tool="$(printf '%s' "$payload" | jq -r '.tool_name // empty')"
cmd="$(printf '%s'  "$payload" | jq -r '.tool_input.command // empty')"

# Only police git commits made through the Bash tool.
[ "$tool" = "Bash" ] || exit 0
printf '%s' "$cmd" | grep -Eq 'git[[:space:]]+commit' || exit 0

# Staged additions in code/config files only (+ lines, minus the +++ header).
added="$(git diff --cached -U0 --diff-filter=ACM -- \
          '*.java' '*.ts' '*.tsx' '*.js' '*.jsx' '*.yml' '*.yaml' \
          '*.properties' '*.xml' '*.json' '*.sql' '*.sh' 2>/dev/null \
        | grep -E '^\+' | grep -vE '^\+\+\+' || true)"
[ -n "$added" ] || exit 0

# Lines that look like env-var usage or placeholders are NOT real secrets.
allow='change-me|your[-_]|example|placeholder|dummy|redacted|xxxx|getenv|process\.env|import\.meta\.env|System\.getenv|\$\{|<[A-Za-z0-9_]+>'

names=(
  "Slack webhook URL"
  "Slack token"
  "AWS access key id"
  "GitHub token"
  "Private key block"
  "Hardcoded secret literal"
)
regexes=(
  'hooks\.slack\.com/services/[A-Za-z0-9_/+-]{16,}'
  'xox[baprs]-[A-Za-z0-9-]{10,}'
  'AKIA[0-9A-Z]{16}'
  'gh[pousr]_[A-Za-z0-9]{36,}'
  '-----BEGIN[A-Z ]*PRIVATE KEY-----'
  '(secret|password|passwd|token|api[_-]?key|client[_-]?secret)[":=[:space:]'"'"'`]+[A-Za-z0-9+/_=.-]{16,}'
)

findings=""
for i in "${!regexes[@]}"; do
  hits="$(printf '%s\n' "$added" | grep -Eio "${regexes[$i]}" 2>/dev/null | grep -viE "$allow" || true)"
  [ -n "$hits" ] || continue
  while IFS= read -r h; do
    [ -n "$h" ] || continue
    red="$(printf '%s' "$h" | sed -E 's/(.{8}).*(.{4})/\1…\2/')"
    findings="${findings}  • ${names[$i]}: ${red}"$'\n'
  done <<< "$hits"
done

if [ -n "$findings" ]; then
  {
    echo "BLOCKED by the secret guardrail — the staged diff hardcodes secret(s):"
    printf '%s' "$findings"
    echo "Move the value to an environment variable (the backend already reads"
    echo "secrets via Spring config / System.getenv, e.g. JWT_SECRET), unstage the"
    echo "literal, and commit again."
  } >&2
  exit 2
fi
exit 0
