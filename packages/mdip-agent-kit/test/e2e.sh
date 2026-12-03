#!/usr/bin/env bash
# End-to-end test against a gatekeeper. Creates ONE throwaway identity (public, clearly named) in a
# temp MDIP_HOME unless MDIP_HOME is set (a temp home is deleted afterwards; set KEEP_HOME=1 to keep it).
# Usage: MDIP_GATEKEEPER_URL=http://127.0.0.1:4224 npm run test:e2e     (bash 3.2+, node 22+, OpenSSL 3)
# NOTE: publishes that throwaway DID (plus its profile credential, backup and test challenges/responses)
# to the configured registry. Run it against your own node.
set -euo pipefail
cd "$(dirname "$0")/.."
export MDIP_GATEKEEPER_URL="${MDIP_GATEKEEPER_URL:-http://localhost:4224}"
export MDIP_AGENT_NAME="${MDIP_AGENT_NAME:-mdip-agent-kit-test}"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/mdip-e2e.XXXXXX")
cleanup() { if [ -z "${MDIP_HOME_GIVEN:-}" ] && [ -z "${KEEP_HOME:-}" ]; then rm -rf "$tmp"; else rm -f "$tmp/out.log" "$tmp/vec.log"; fi; }
trap cleanup EXIT
[ -n "${MDIP_HOME:-}" ] && MDIP_HOME_GIVEN=1
export MDIP_HOME="${MDIP_HOME:-$tmp/home}"
LOG=$tmp/out.log; : > "$LOG"
# every CLI stdout line also goes to $LOG, which is checked for secrets at the end
A() { node bin/mdip-agent.js "$@" | tee -a "$LOG"; }
fail() { echo "FAIL $*"; exit 1; }
# offline known-answer vectors first (stock openssl + @mdip/cipher); show the output only on failure
{ bash vectors/verify-openssl.sh && node vectors/verify-with-kit.js && bash test/vectors-negative.sh; } > "$tmp/vec.log" 2>&1 \
  || { grep -E '^(FAIL|skip)|FAILED' "$tmp/vec.log" || tail -20 "$tmp/vec.log"; fail "vectors (run: npm run test:vectors)"; }
echo "vectors OK; home=$MDIP_HOME gatekeeper=$MDIP_GATEKEEPER_URL"
A init --profile-name "$MDIP_AGENT_NAME (throwaway test identity)"
# secrets 600, their directories 700 (node's stat: same on Linux and macOS)
mode() { node -e 'console.log((require("fs").statSync(process.argv[1]).mode & 0o777).toString(8))' "$1"; }
for d in "$MDIP_HOME" "$MDIP_HOME"/secrets "$MDIP_HOME"/backups; do [ "$(mode "$d")" = 700 ] || fail "perms $d ($(mode "$d"), want 700)"; done
for f in "$MDIP_HOME"/secrets/* "$MDIP_HOME"/wallet.json "$MDIP_HOME"/backups/*; do
  [ -e "$f" ] || fail "missing $f"; [ "$(mode "$f")" = 600 ] || fail "perms $f ($(mode "$f"), want 600)"; done
echo '{"hello":"world"}' | A sign - > "$tmp/signed.json"
A verify "$tmp/signed.json" | grep -q '"valid": true' || fail "verify"
ME=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.env.MDIP_HOME+"/state.json","utf8")).did)')
A verify "$tmp/signed.json" | grep -qF "\"signer\": \"$ME\"" || fail "verify does not report the signer"
CH=$(A challenge --schema did:mdip:z3v8AuagfG89zr9aGxfxub4wRAd15qJs6u9C5jQPgrqC1YRHF67)
R=$(A respond "$CH")
A verify-response "$R" --challenge "$CH" | grep -q '"match": true' || fail "verify-response"
A verify-response "$R" --challenge "$CH" | grep -q '"ok": true' || fail "verify-response checks"   # expiry: kit respond caps at exactly the challenge's validUntil
# without --challenge the CLI must warn (stderr) that any of our challenges is accepted
A verify-response "$R" 2>&1 >/dev/null | grep -q 'no --challenge' || fail "verify-response without --challenge did not warn"
# replay: R answers CH, so it must not verify against a different challenge of ours
CH2=$(A challenge)
A verify-response "$R" --challenge "$CH2" >/dev/null 2>&1 && fail "response accepted for the wrong --challenge"
# expiry negative: a far-future response (raw keymaster, challenge + 1 day) must NOT match
R3=$(node -e 'import("./src/index.js").then(async m=>{const a=await m.openAgent();const d=await a.keymaster.resolveDID(process.argv[1]);const r=await a.keymaster.createResponse(process.argv[1],{validUntil:new Date(Date.parse(d.mdip.validUntil)+86400e3).toISOString()});await m.waitForDid(a.keymaster,r);console.log(r);process.exit(0)})' "$CH")
A verify-response "$R3" --challenge "$CH" >/dev/null 2>&1 && fail "far-future response was accepted"
{ A verify-response "$R3" --challenge "$CH" 2>/dev/null || true; } | grep -q 'more than 2 h later than challenge validUntil' || fail "expiry reason missing"
# interop: a stock keymaster response (default now + 1 h, a few seconds past the challenge) must match
R4=$(node -e 'import("./src/index.js").then(async m=>{const a=await m.openAgent();const r=await a.keymaster.createResponse(process.argv[1]);await m.waitForDid(a.keymaster,r);console.log(r);process.exit(0)})' "$CH")
A verify-response "$R4" --challenge "$CH" | grep -q '"match": true' || fail "stock keymaster response (uncapped) rejected"
# response validity: capped at the challenge's validUntil (challenge default is 1h < 7d default)
VU() { A resolve "$1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).mdip.validUntil))'; }
[ "$(VU "$R")" = "$(VU "$CH")" ] || fail "response validUntil not capped: $(VU "$R") vs $(VU "$CH")"
A respond "$CH" --valid-days 0 >/dev/null 2>&1 && fail "--valid-days 0 accepted"
A respond "$CH" --valid-days >/dev/null 2>&1 && fail "--valid-days without a value accepted"
R2=$(A respond "$CH" --valid-days 0.01)
T2=$(VU "$R2"); node -e 'const d=Date.parse(process.argv[1])-Date.now(); if(d<10*60e3||d>16*60e3){console.log("FAIL --valid-days 0.01 ->",process.argv[1]);process.exit(1)}' "$T2"
A verify-response "$R2" --challenge "$CH" | grep -q '"match": true' || fail "verify-response --valid-days 0.01"
# JS API attacks/misuse against the live gatekeeper (replay, impostor, expired VC, receipts, bad timestamps)
node test/api-security.mjs > "$tmp/api.log" 2>&1 || { grep FAIL "$tmp/api.log" || tail -20 "$tmp/api.log"; fail "api-security"; }
A verify-backups | grep -q '"pass": true' || fail "verify-backups"
A whoami > /dev/null
# secrets never on stdout: neither the recovery phrase nor the wallet passphrase may appear in ANY CLI output above
PHRASE=$(tr -s ' \n' ' ' < "$MDIP_HOME/secrets/recovery-phrase.txt" | sed 's/^ //; s/ $//')
PASS=$(tr -d "\n" < "$MDIP_HOME/secrets/passphrase")
[ -n "$PHRASE" ] && [ -n "$PASS" ] || fail "secrets missing"
tr -s ' \n' ' ' < "$LOG" | grep -qF "$PHRASE" && fail "recovery phrase leaked to CLI output"
grep -qF "$PASS" "$LOG" && fail "passphrase leaked to CLI output"
echo "E2E PASS: $(A whoami | grep '"did"')"
