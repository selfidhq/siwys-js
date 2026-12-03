#!/usr/bin/env bash
# Install-free check of the known-answer vectors. Needs only bash (3.2+ is fine, so stock macOS works) and
# OpenSSL >= 3.0 with secp256k1 (stock OpenSSL 3 builds have it). No sha256sum, python3, jq or GNU date needed;
# jq, when present, only cross-checks the binding parse. No npm, no network.
# macOS: /usr/bin/openssl is LibreSSL (no `openssl mac`); point OPENSSL at OpenSSL 3, e.g.
#   OPENSSL=$(brew --prefix openssl@3)/bin/openssl bash verify-openssl.sh
# Exit 0 and last line "ALL VECTORS OK" on success; non-zero on any failure.
set -uo pipefail
cd "$(dirname "$0")"
export OPENSSL=${OPENSSL:-openssl}
openssl() { command "$OPENSSL" "$@"; }
fail=0
ok()  { echo "ok   $*"; }
bad() { echo "FAIL $*"; fail=1; }
v() { openssl dgst -sha256 -verify "$1" -signature "$2" "$3" >/dev/null 2>&1; }
sha() { openssl dgst -sha256 -r "$1" | cut -d' ' -f1; }
# sha256 -c replacement (OpenSSL only). Strict: every line is "<64 lowercase hex><space><space or *><plain name>"
# (a last line without its newline is still checked), each name is listed once, every listed file matches,
# and every entry in the dir, dotfiles included, is a regular file (no symlinks/subdirs) that is listed.
sumcheck() { local dir=$1 line h f n=0 rc=0 re='^([0-9a-f]{64}) [ *]([A-Za-z0-9][A-Za-z0-9._-]*)$'
  [ -f "$dir/SHA256SUMS" ] && [ ! -L "$dir/SHA256SUMS" ] || { echo "  $dir/SHA256SUMS missing"; return 1; }
  while IFS= read -r line || [ -n "$line" ]; do n=$((n+1))
    [[ $line =~ $re ]] || { echo "  $dir/SHA256SUMS line $n malformed"; rc=1; continue; }
    h=${BASH_REMATCH[1]} f=${BASH_REMATCH[2]}
    [ "$f" != SHA256SUMS ] && [ -f "$dir/$f" ] && [ ! -L "$dir/$f" ] && [ "$(sha "$dir/$f")" = "$h" ] || { echo "  $dir/$f: checksum mismatch or missing"; rc=1; }; done < "$dir/SHA256SUMS"
  [ -z "$(awk '{sub(/^\*/,"",$2); print $2}' "$dir/SHA256SUMS" | sort | uniq -d)" ] || { echo "  $dir: a file is listed twice"; rc=1; }
  for f in "$dir"/* "$dir"/.[!.]* "$dir"/..?*; do [ -e "$f" ] || [ -L "$f" ] || continue; f=${f##*/}; [ "$f" = SHA256SUMS ] && continue
    [ -f "$dir/$f" ] && [ ! -L "$dir/$f" ] || { echo "  $dir/$f: not a regular file"; rc=1; continue; }
    awk -v f="$f" '{sub(/^\*/,"",$2)} $2==f{x=1} END{exit !x}' "$dir/SHA256SUMS" || { echo "  $dir/$f: not listed in SHA256SUMS"; rc=1; }; done
  [ $n -gt 0 ] && return $rc; }
b64u() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
hex2b64u() { printf "$(printf %s "$1" | sed 's/../\\x&/g')" | b64u; }
# DER ECDSA signature -> 64-byte compact r||s hex (what MDIP stores in signature.value)
der2rs() { openssl asn1parse -inform DER -in "$1" 2>/dev/null | sed -n 's/.*INTEGER *://p' | while read -r i; do printf %064s "$i" | tr ' A-F' '0a-f'; done | tr -d '\n'; }
# lows SIG.DER: exactly two 32-byte integers and s <= n/2 (low-S). MDIP (@noble/secp256k1) rejects high-S
# signatures, but OpenSSL accepts both (r,s) and (r,n-s), so without this a malleated .sig.der would verify.
lows() { local rs s i a b H=7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0; rs=$(der2rs "$1")
  [[ $rs =~ ^[0-9a-f]{128}$ ]] || return 1; s=${rs:64}
  for ((i=0;i<64;i+=8)); do a=$((16#${s:i:8})) b=$((16#${H:i:8})); ((a<b)) && return 0; ((a>b)) && return 1; done; return 0; }
# SPKI PEM (uncompressed secp256k1) -> "x y" as base64url, to compare with a publicJwk
pemxy() { local h; h=$(openssl pkey -pubin -in "$1" -outform DER 2>/dev/null | od -An -v -tx1 | tr -d ' \n'); h=${h: -128}
  printf '%s %s' "$(hex2b64u "${h:0:64}")" "$(hex2b64u "${h:64:64}")"; }
# 32-byte private scalar hex -> SPKI PEM (via a SEC1 ECPrivateKey DER with the secp256k1 OID)
priv2pub() { printf "$(printf %s "302e0201010420${1}a00706052b8104000a" | sed 's/../\\x&/g')" | openssl ec -inform DER -pubout 2>/dev/null; }
# PEM private key -> 32-byte scalar hex
privhex() { openssl ec -in "$1" -outform DER 2>/dev/null | openssl asn1parse -inform DER 2>/dev/null | sed -n 's/.*OCTET STRING *\[HEX DUMP\]://p' | head -1 | tr 'A-F' 'a-f'; }
# jget KEY FILE: first string value of KEY (single-line JCS input)
jget() { sed -n "s/.*\"$1\":\"\\([^\"]*\\)\".*/\\1/p" "$2" | head -1; }
# pretty JSON copy (keys in JCS order, 2-space indent) -> the single-line JCS bytes it must equal
norm() { sed 's/^ *//; s/^\("[^"]*"\): /\1:/' "$1" | tr -d '\n'; }

# tns: strict RFC 3339 timestamp -> "epoch_seconds nanoseconds", pure bash (no python3, no GNU date; same on
# Linux, macOS bash 3.2 and BSD). Same grammar and arithmetic as parseTimestampNs() in src/index.js, so the shell
# and JS checks give identical verdicts. Accepted: YYYY-MM-DDTHH:MM:SS[.1-9 digits](Z|+hh:mm|-hh:mm) with a real
# calendar date, hour 00-23, min/sec 00-59. Everything else is rejected (fail closed): lowercase t/z, a space,
# no zone, +hhmm, leap second :60, 24:00, Feb 30, more than 9 fraction digits, ...
tns() {
  local re='^([0-9]{4})-([0-9]{2})-([0-9]{2})T([0-9]{2}):([0-9]{2}):([0-9]{2})(\.([0-9]{1,9}))?(Z|([+-])([0-9]{2}):([0-9]{2}))$'
  [[ $1 =~ $re ]] || return 1
  local Y=$((10#${BASH_REMATCH[1]})) M=$((10#${BASH_REMATCH[2]})) D=$((10#${BASH_REMATCH[3]})) \
        h=$((10#${BASH_REMATCH[4]})) mi=$((10#${BASH_REMATCH[5]})) s=$((10#${BASH_REMATCH[6]})) \
        f=${BASH_REMATCH[8]}000000000 z=${BASH_REMATCH[9]} sg=${BASH_REMATCH[10]} oh=${BASH_REMATCH[11]:-0} om=${BASH_REMATCH[12]:-0}
  oh=$((10#$oh)); om=$((10#$om))
  local dim=(31 28 31 30 31 30 31 31 30 31 30 31)
  (( (Y%4==0 && Y%100!=0) || Y%400==0 )) && dim[1]=29
  (( M>=1 && M<=12 )) || return 1   # separate test: bash 3.2 evaluates dim[M-1] even when && short-circuits
  (( D>=1 && D<=dim[M-1] && h<=23 && mi<=59 && s<=59 && oh<=23 && om<=59 )) || return 1
  local off=0; [ "$z" = Z ] || { [ "$sg" = - ] && off=$(( -(oh*3600 + om*60) )) || off=$(( oh*3600 + om*60 )); }
  local y=$((M<=2 ? Y-1 : Y)); local era=$(( (y>=0 ? y : y-399) / 400 )); local yoe=$((y - era*400))
  local doe=$(( yoe*365 + yoe/4 - yoe/100 + (153*(M + (M>2 ? -3 : 9)) + 2)/5 + D - 1 ))
  echo "$(( (era*146097 + doe - 719468)*86400 + h*3600 + mi*60 + s - off )) $((10#${f:0:9}))"
}
# signed_ok CREATED SIGNED: fixture invariant created <= signature.signed <= created + 60 s. MDIP does not sign
# signature.signed (a relayer can change it and get a new DID); this pins the shipped vectors to their real signing time.
signed_ok() { local a b; a=$(tns "$1") && b=$(tns "$2") || return 1
  local d=$(( (${b% *} - ${a% *})*1000000000 + ${b#* } - ${a#* } )); (( d >= 0 && d <= 60000000000 )); }
# expiry_ok CHALLENGE RESPONSE: response <= challenge + 2 h? (RESPONSE_EXPIRY_SKEW_MS: stock keymaster responses
# expire up to ~1 h after their challenge; both strict; compared exactly, seconds then nanoseconds)
expiry_ok() {
  [ "$1" = - ] && { [ "$2" = - ] || tns "$2" >/dev/null; return; }   # no challenge cap: response must still be well-formed
  [ "$2" = - ] && return 1
  local c r; c=$(tns "$1") && r=$(tns "$2") || return 1
  local cs=$(( ${c% *} + 7200 )) cn=${c#* } rs=${r% *} rn=${r#* }
  (( rs < cs || (rs == cs && rn <= cn) ))
}

# PINNED known answers. Every check below also ties the files to each other, but a vector dir that was
# regenerated wholesale (new keys, re-signed ops, recomputed DIDs and SHA256SUMS) would be self-consistent.
# These constants (also in verify-with-kit.js and the README) pin the published bytes: each DID is the
# hash of its signed op, and each op is checked against message.bin, sig.der and pub.pem below.
KAV1_LABEL='mdip-agent-kit kav-1 PUBLIC TEST KEY - never use for anything real'
KAV1_MSG_SHA256=4d4523d99bebdd70689f67a80e865349848f520d19ab9537403e56a280dcf64b
KAV1_SIG=2b61bc63136caf5dbbdfee80d6717d57df09555be0f6c1b0158adc70feb0363c2067a7017b2b52fd92fd0e980650118bf5d4e07bc88ee8527f04f6404a37b4d1
KAV1_SIGNER=did:example:kav-1-signer KAV1_SIGNED=2026-10-26T00:00:00.000Z
KAV1_TAMPERED_SHA256=17bb3f553bd7a600ad5585015f59c770278b599921eb52b9bfd51e16aa4de476
CH1_NONCE=ui6M_7_U7KqOgZVTTk4k0uxGnr6mz5J9G40vOle7JyQQ   # recorded by the verifier; not re-derivable (private key)
CH2_LABEL='mdip-agent-kit mdip-challenge-2 PUBLIC TEST VERIFIER - never use for anything real'
CH2_MNEMONIC='two sugar fold avoid decrease tape quiz enter suspect spring friend ensure'   # bip39 derivation: verify-with-kit.js
pinned_did() { case $1/$2 in
  mdip-challenge-1/verifier-agent)  echo did:mdip:z3v8AuafKYqAKRVQVArS7VX399DWXp6AqUofefLxE84Ksi5FKjx;;
  mdip-challenge-1/responder-agent) echo did:mdip:z3v8AuaTpa2sv416LhYnLLghNPBiqiByPhgPCMyJDvh3nEWX1AQ;;
  mdip-challenge-1/challenge)       echo did:mdip:z3v8AuabdK9jyaLmHoWNumjBkU7wTZSUZJTBepL9QQZEqXMxCgq;;
  mdip-challenge-1/response)        echo did:mdip:z3v8AuaXWLRpxX5228cexKgnxhnME9pAf8QtQqG9ZJccEe6VRMz;;
  mdip-challenge-2/verifier-agent)  echo did:mdip:z3v8AuabH5z2RyBFCP8KzhS98jSL8Y62JPfis8EJiBo6io6QoRA;;
  mdip-challenge-2/responder-agent) echo did:mdip:z3v8AuafFPtizoWoRCuV71sNVen1MUCrFuvfFNjhrYmasfnEFy6;;
  mdip-challenge-2/challenge)       echo did:mdip:z3v8AuaUJbQT6UJRU58Bv8wWKZWCijUQwgej1cNjgoExXZLpeAM;;
  mdip-challenge-2/response)        echo did:mdip:z3v8AuafK9H3bXz1apseJCAyp24v2Joh1kYAzdDVBCwzjfaAwAY;;
  *) return 1;; esac; }

echo "== preflight"
ver=$(openssl version 2>/dev/null)
case "$ver" in OpenSSL\ [3-9]*) ok "$ver";; *) echo "FAIL need OpenSSL >= 3.0 (have: ${ver:-none}); macOS: OPENSSL=\$(brew --prefix openssl@3)/bin/openssl bash $0"; echo "VECTORS FAILED"; exit 1;; esac
openssl ecparam -name secp256k1 >/dev/null 2>&1 && ok "secp256k1 available" || { echo "FAIL this OpenSSL has no secp256k1"; echo "VECTORS FAILED"; exit 1; }

B58='[1-9A-HJ-NP-Za-km-z]'
TSRE='[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})'
# sigblock FILE: the one signature block of a JCS signed op/document, printed on stdout. Its exact shape is
# enforced (no extra or duplicate keys): {"hash":64hex,"signed":RFC3339,["signer":DID,]"value":128hex}
sigblock() { local j s; j=$(cat "$1"); s=$(printf %s "$j" | sed -n 's/.*"signature":\({[^{}]*}\).*/\1/p')
  [ "$(printf %s "$j" | grep -o '"signature":' | wc -l | tr -d ' ')" = 1 ] || return 1
  printf %s "$s" | grep -Eq "^\{\"hash\":\"[0-9a-f]{64}\",\"signed\":\"$TSRE\",(\"signer\":\"did:[a-z]+:[A-Za-z0-9._:-]+\",)?\"value\":\"[0-9a-f]{128}\"\}\$" || return 1
  tns "$(printf %s "$s" | jget signed /dev/stdin)" >/dev/null || return 1
  printf %s "$s"; }

echo "== kav-1: synthetic secp256k1 / sha256(JCS) vector (public test key)"
sumcheck kav-1 && ok "kav-1 SHA256SUMS (complete)" || bad "kav-1 SHA256SUMS"
[ "$(sha kav-1/message.bin)" = "$(cat kav-1/message.sha256)" ] && ok "sha256(message.bin) == message.sha256" || bad "message hash"
v kav-1/pub.pem kav-1/signature.der kav-1/message.bin && ok "signature verifies" || bad "signature"
[ "$(der2rs kav-1/signature.der)" = "$(tr -d '\n' < kav-1/signature.hex)" ] && ok "signature.der == signature.hex (compact r||s)" || bad "signature.der vs signature.hex"
v kav-1/pub.pem kav-1/signature.der kav-1/message-tampered.bin && bad "tampered message verified (must not)" || ok "tampered message rejected"
[ "$(cmp -l kav-1/message.bin kav-1/message-tampered.bin 2>/dev/null | wc -l | tr -d ' ')" = 1 ] && ok "message-tampered.bin differs from message.bin in exactly one byte" || bad "message-tampered.bin is not a one-byte change"
lows kav-1/signature.der && ok "signature is low-S (as MDIP requires)" || bad "signature is high-S or malformed"
[ "$(sha kav-1/message.bin)" = $KAV1_MSG_SHA256 ] && [ "$(der2rs kav-1/signature.der)" = $KAV1_SIG ] && ok "PINNED: message sha256 and signature r||s match the published known answers" || bad "kav-1 known answers changed"
[ "$(norm kav-1/payload.json)" = "$(cat kav-1/message.bin)" ] && ok "payload.json == JCS message.bin" || bad "payload.json is not message.bin"
ks=$(sigblock <(norm kav-1/signed.json)) && [ "$(norm kav-1/signed.json | sed 's/"signature":{[^{}]*},//')" = "$(cat kav-1/message.bin)" ] \
  && [ "$(printf %s "$ks" | jget hash /dev/stdin)" = "$(cat kav-1/message.sha256)" ] && [ "$(printf %s "$ks" | jget value /dev/stdin)" = "$(cat kav-1/signature.hex)" ] \
  && [ "$(printf %s "$ks" | jget signer /dev/stdin)" = did:example:kav-1-signer ] \
  && ok "signed.json == payload + its signature block (hash, value, signer)" || bad "signed.json"
kl=$(jget label <(norm kav-1/test-key.json)); kd=$(printf %s "$kl" | openssl dgst -sha256 -r | cut -d' ' -f1); kxy=$(pemxy kav-1/pub.pem)
[ "$kl" = "$KAV1_LABEL" ] && [ "$(priv2pub "$kd")" = "$(cat kav-1/pub.pem)" ] \
  && [ "$(norm kav-1/test-key.json | sed 's/^{"WARNING":"[^"]*",/{/')" = "{\"label\":\"$kl\",\"privateJwk\":{\"crv\":\"secp256k1\",\"d\":\"$(hex2b64u "$kd")\",\"kty\":\"EC\",\"x\":\"${kxy% *}\",\"y\":\"${kxy#* }\"},\"privateKeyHex\":\"$kd\",\"publicJwk\":{\"crv\":\"secp256k1\",\"kty\":\"EC\",\"x\":\"${kxy% *}\",\"y\":\"${kxy#* }\"}}" ] \
  && ok "PINNED: test-key.json label; private key == sha256(label), its public key == pub.pem" || bad "test-key.json"

# op_checks DIR NAME KEYNAME: NAME.message.bin is signed by KEYNAME.pub.pem; NAME.signed-op.bin is exactly
# message.bin plus one strictly-shaped signature block whose hash/value/signer match; NAME.op.json is the same op.
did() { sed -n "s/.*\"$2\":\"\\(did:mdip:z[^\"]*\\)\".*/\\1/p" <(norm "$1/dids.json") | head -1; }
op_checks() { local d=$1 op=$2 key=$3 so=$1/$2.signed-op.bin sig
  v "$d/$key.pub.pem" "$d/$op.sig.der" "$d/$op.message.bin" && ok "$op op signed by $key key" || bad "$op op signature"
  lows "$d/$op.sig.der" && ok "$op signature is low-S" || bad "$op signature is high-S or malformed"
  [ -f "$so" ] || { bad "$op.signed-op.bin missing"; return; }
  sig=$(sigblock "$so") && ok "$op signature block well-formed (exact keys, strict timestamp)" || bad "$op signature block malformed"
  sed 's/,"signature":{[^{}]*}//' "$so" | cmp -s - "$d/$op.message.bin" \
    && ok "$op signed-op.bin == message.bin + signature block" || bad "$op signed-op.bin is not message.bin + signature"
  signed_ok "$(grep -o '"created":"[^"]*"' "$so" | head -1 | cut -d'"' -f4)" "$(printf %s "$sig" | jget signed /dev/stdin)" \
    && ok "$op created <= signature.signed <= created + 60 s" || bad "$op signature.signed outside its signing window"
  [ "$(norm "$d/$op.op.json")" = "$(cat "$so")" ] && ok "$op.op.json == signed-op.bin" || bad "$op.op.json differs from signed-op.bin"
  [ "$(printf %s "$sig" | jget hash /dev/stdin)" = "$(sha "$d/$op.message.bin")" ] && ok "$op signature.hash == sha256(message.bin)" || bad "$op signature.hash"
  [ "$(printf %s "$sig" | jget value /dev/stdin)" = "$(der2rs "$d/$op.sig.der")" ] && ok "$op signature.value == sig.der" || bad "$op signature.value vs sig.der"
  case $key in "$op") [ -z "$(printf %s "$sig" | jget signer /dev/stdin)" ] && ok "$op self-signed (no signer: agent create)" || bad "$op unexpected signer";;
    *) [ "$(printf %s "$sig" | jget signer /dev/stdin)" = "$(did "$d" "$key")" ] && [ "$(jget controller "$d/$op.message.bin")" = "$(did "$d" "$key")" ] \
         && ok "$op signature.signer == controller == $key DID" || bad "$op signer/controller";; esac
}
# agent create ops carry their own publicJwk: tie each shipped .pub.pem to the key inside the signed op
key_checks() { local d=$1 k; for k in verifier-agent responder-agent; do
  [ "$(pemxy "$d/$k.pub.pem")" = "$(jget x "$d/$k.message.bin") $(jget y "$d/$k.message.bin")" ] \
    && ok "$k.pub.pem == publicJwk in the signed $k op" || bad "$k.pub.pem is not the key in its op"; done; }
# b58hex: base58btc -> hex. Each leading '1' is a 0x00 byte (so "z1..." can't alias "z...").
b58hex() { local A=123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz s=$1 b=() i j c x z=; local -i carry   # ${b[@]+...}: bash <4.4 treats an empty array as unset under set -u
  while [ "${s:0:1}" = 1 ]; do z+=00; s=${s:1}; done
  for ((i=0;i<${#s};i++)); do x=${A%%"${s:i:1}"*}; [ ${#x} -lt 58 ] || return 1; carry=${#x}
    for ((j=${#b[@]}-1;j>=0;j--)); do carry+=$((b[j]*58)); b[j]=$((carry&255)); carry=$((carry>>8)); done
    while ((carry)); do b=($((carry&255)) ${b[@]+"${b[@]}"}); carry=$((carry>>8)); done; done
  printf %s "$z"; for c in ${b[@]+"${b[@]}"}; do printf %02x "$c"; done; }
# dids.json: exactly the four names, once each, each a did:mdip:z<base58btc>; and each DID IS the hash of its
# signed create op: did:mdip:z<base58btc(01 8004 1220 || sha256(JCS(signed op)))>
did_checks() { local d=$1 k sfx
  norm "$d/dids.json" | grep -Eq "^\{\"challenge\":\"did:mdip:z$B58+\",\"responder-agent\":\"did:mdip:z$B58+\",\"response\":\"did:mdip:z$B58+\",\"verifier-agent\":\"did:mdip:z$B58+\"\}\$" \
    && ok "$d dids.json: exactly challenge, responder-agent, response, verifier-agent" || bad "$d dids.json malformed"
  for k in verifier-agent challenge responder-agent response; do
    [ "$(did $d $k)" = "$(pinned_did $d $k)" ] && ok "PINNED: $k DID == $(pinned_did $d $k)" || bad "$k DID in dids.json is not the published one"
    sfx=$(did $d $k); sfx=${sfx#did:mdip:z}
    [ -n "$sfx" ] && [ "$(b58hex "$sfx")" = "0180041220$(sha $d/$k.signed-op.bin)" ] \
      && ok "$k DID == CID(sha256(signed-op.bin))" || bad "$k DID does not match its op"
  done; }
# verify-response.json: what the verifier's verifyResponse() returned; every field pinned (NONCE from the caller)
vr_check() { local d=$1 nonce=$2 extra=$3
  [ "$(norm $d/verify-response.json)" = "{\"challenge\":\"$(did $d challenge)\",\"credentials\":[],$extra\"fulfilled\":0,\"match\":true,\"requested\":0,\"responder\":\"$(did $d responder-agent)\",\"responseNonce\":\"$nonce\",\"vps\":[]}" ] \
    && ok "$d verify-response.json == challenge/responder DIDs, match=true, nonce" || bad "$d verify-response.json"; }

echo "== ext-wycheproof: externally sourced secp256k1/sha256 vectors (expected results authored by Wycheproof, not this kit)"
# Copied byte-for-byte from C2SP/wycheproof testvectors_v1/ecdsa_secp256k1_sha256_test.json, test group 1
# (file sha256 in ext-wycheproof/source.json). Re-derive them yourself from that upstream file; nothing here is ours.
WP_PUB=04b838ff44e5bc177bf21189d0766082fc9d843226887fc9760371100b7ee20a6ff0c9d75bfba7b31a6bca1974496eeb56de357071955d83c4b1badaa0b21832e9
sumcheck ext-wycheproof && ok "ext-wycheproof SHA256SUMS (complete)" || bad "ext-wycheproof SHA256SUMS"
[ "$(openssl pkey -pubin -in ext-wycheproof/pub.pem -outform DER 2>/dev/null | od -An -v -tx1 | tr -d ' \n' | tail -c 130)" = $WP_PUB ] && ok "PINNED: Wycheproof group 1 public key" || bad "ext-wycheproof pub.pem is not the Wycheproof group 1 key"
[ "$(od -An -v -tx1 ext-wycheproof/tc7.msg | tr -d ' \n')" = 313233343030 ] && ok "PINNED: Wycheproof message bytes \"123400\"" || bad "ext-wycheproof message changed"
v ext-wycheproof/pub.pem ext-wycheproof/tc7.sig.der ext-wycheproof/tc7.msg && ok "Wycheproof tcId 7 (valid) verifies" || bad "Wycheproof tcId 7 (valid) rejected"
v ext-wycheproof/pub.pem ext-wycheproof/tc103.sig.der ext-wycheproof/tc103.msg && bad "Wycheproof tcId 103 (last byte of r modified) verified (must not)" || ok "Wycheproof tcId 103 (last byte of r modified) rejected"
v ext-wycheproof/pub.pem ext-wycheproof/tc145.sig.der ext-wycheproof/tc145.msg && bad "Wycheproof tcId 145 (last byte of s modified) verified (must not)" || ok "Wycheproof tcId 145 (last byte of s modified) rejected"

echo "== mdip-challenge-1: real MDIP create operations (challenge -> response)"
d=mdip-challenge-1
sumcheck $d && ok "$d SHA256SUMS (complete)" || bad "$d SHA256SUMS"
key_checks $d
for k in verifier-agent:verifier-agent challenge:verifier-agent responder-agent:responder-agent response:responder-agent; do
  op_checks $d "${k%%:*}" "${k##*:}"
done
did_checks $d
v $d/verifier-agent.pub.pem $d/response.sig.der $d/response.message.bin \
  && bad "response verified under verifier key (must not)" || ok "response NOT valid under verifier key"
[ "$(jget controller $d/challenge.message.bin)" = "$(did $d verifier-agent)" ] && ok "challenge controller == verifier DID" || bad "challenge controller"
[ "$(jget controller $d/response.message.bin)" = "$(did $d responder-agent)" ] && [ "$(jget sender $d/response.message.bin)" = "$(did $d responder-agent)" ] \
  && ok "response controller == encrypted.sender == responder DID" || bad "response controller/sender"
# the nonce sits in ciphertext only the (private) verifier can open: shape-checked here, not provable offline
n1=$(jget responseNonce <(norm $d/verify-response.json)); printf %s "$n1" | grep -Eq '^[A-Za-z0-9_-]+$' || n1=
vr_check $d "$n1" ""

echo "  (note: mdip-challenge-1's response payload is encrypted to a private verifier key, so which challenge it"
echo "   answers is NOT checked offline here; verify-response.json is only what the verifier recorded. See mdip-challenge-2.)"

echo "== mdip-challenge-2: offline challenge <-> response binding (PUBLIC TEST verifier key; thanks @homies)"
d=mdip-challenge-2
sumcheck $d && ok "$d SHA256SUMS (complete)" || bad "$d SHA256SUMS"
key_checks $d
for k in verifier-agent:verifier-agent challenge:verifier-agent responder-agent:responder-agent response:responder-agent; do
  op_checks $d "${k%%:*}" "${k##*:}"
done
# 1. each DID string IS the hash of its signed create op
did_checks $d
# 2. the private test key really is the verifier agent's key, and test-verifier.json carries that same key + DID
vxy=$(pemxy $d/verifier-agent.pub.pem); vd=$(privhex $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem)
[ "$(openssl pkey -in $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem -pubout 2>/dev/null)" = "$(cat $d/verifier-agent.pub.pem)" ] && [ ${#vd} = 64 ] \
  && ok "published private test key matches verifier-agent.pub.pem" || bad "test key mismatch"
norm $d/test-verifier.json | grep -Eq "^\{\"WARNING\":\"[^\"]*\",\"derivationPath\":\"m/44'/0'/0'/0/0\",\"did\":\"$(did $d verifier-agent)\",\"label\":\"[^\"]+\",\"mnemonic\":\"[a-z]+( [a-z]+){11}\",\"mnemonicEntropy\":\"first 16 bytes of sha256\\(label\\)\",\"privateJwk\":\{\"crv\":\"secp256k1\",\"d\":\"$(hex2b64u "$vd")\",\"kty\":\"EC\",\"x\":\"${vxy% *}\",\"y\":\"${vxy#* }\"\},\"publicJwk\":\{\"crv\":\"secp256k1\",\"kty\":\"EC\",\"x\":\"${vxy% *}\",\"y\":\"${vxy#* }\"\}\}\$" \
  && ok "test-verifier.json: verifier DID, private key == the .pem, public key == verifier op (mnemonic: verify-with-kit.js)" || bad "test-verifier.json"
# 3. controllers: challenge by verifier, response by responder (fields read from the signed bytes)
[ "$(jget controller $d/challenge.message.bin)" = "$(did $d verifier-agent)" ] && ok "challenge controller == verifier DID" || bad "challenge controller"
[ "$(jget controller $d/response.message.bin)" = "$(did $d responder-agent)" ] && [ "$(jget sender $d/response.message.bin)" = "$(did $d responder-agent)" ] \
  && ok "response controller == encrypted.sender == responder DID" || bad "response controller/sender"
# 4. decrypt the signed response ciphertext with the PUBLIC TEST verifier key (ECDH + XChaCha20-Poly1305)
[ "$(jget cipher_receiver $d/response.message.bin)" = "$(b64u < $d/response.cipher_receiver.bin)" ] \
  && ok "response.cipher_receiver.bin == cipher_receiver in the signed response op" || bad "ciphertext not from signed op"
tmpp=$(mktemp "${TMPDIR:-/tmp}/mdip-pt.XXXXXX")
bash decrypt-openssl.sh $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem $d/responder-agent.pub.pem $d/response.cipher_receiver.bin > "$tmpp" \
  && ok "response decrypts, Poly1305 tag OK" || bad "response decrypt"
[ -s "$tmpp" ] && cmp -s "$tmpp" $d/response.plaintext.json && ok "decrypted bytes == response.plaintext.json (byte-exact)" || bad "plaintext mismatch"
pt=$(cat "$tmpp"); rm -f "$tmpp"
# 5. THE BINDING: the signed+encrypted response names this challenge DID. The plaintext must have exactly the
# shape keymaster writes (one "challenge" key, no duplicates), so jq and the sed fallback can't disagree.
PTRE="^\{\"response\":\{\"challenge\":\"(did:mdip:z$B58+)\",\"credentials\":\[\],\"requested\":0,\"fulfilled\":0,\"match\":true,\"responseNonce\":\"([A-Za-z0-9_-]+)\"\}\}\$"
printf %s "$pt" | grep -Eq "$PTRE" && ok "plaintext has the exact response shape (one challenge key, match=true, responseNonce)" || bad "plaintext shape"
bound=$(printf %s "$pt" | sed -nE "s/$PTRE/\\1/p"); n2=$(printf %s "$pt" | sed -nE "s/$PTRE/\\2/p")
if command -v jq >/dev/null; then [ "$(printf %s "$pt" | jq -r '.response.challenge // empty' 2>/dev/null)" = "$bound" ] \
  && ok "jq parse agrees" || bad "jq and sed disagree on response.challenge"; else echo "  (no jq: the strict shape check above is the parse)"; fi
[ -n "$bound" ] && [ "$bound" = "$(did $d challenge)" ] \
  && ok "BINDING: decrypted response.challenge == challenge DID" || bad "BINDING: response does not answer this challenge"
vr_check $d "$n2" '"expiry":{"ok":true},'
# negative: one flipped ciphertext byte must fail the tag
tmpc=$(mktemp "${TMPDIR:-/tmp}/mdip-vec.XXXXXX"); cp $d/response.cipher_receiver.bin "$tmpc"; printf '\377' | dd of="$tmpc" bs=1 seek=30 conv=notrunc 2>/dev/null
bash decrypt-openssl.sh $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem $d/responder-agent.pub.pem "$tmpc" >/dev/null 2>&1 \
  && bad "tampered ciphertext decrypted (must not)" || ok "tampered ciphertext rejected (tag)"; rm -f "$tmpc"

echo "== human-readable JSON == the signed / derived bytes (exact; the .json files are JCS key order, 2-space indent)"
# same FILE JCS: norm(FILE) is exactly JCS (norm is exact only for the generator layout: sorted keys, one member
# per line, no newline inside a string; any other layout, an extra or duplicate key, or any changed value makes
# the bytes differ) and the file ends in exactly one newline. Byte-exact, with or without jq.
same() { [ "$(norm "$1")" = "$2" ] && [ "$(tail -c1 "$1" | od -An -c | tr -d ' ')" = '\n' ] && [ "$(tail -c2 "$1" | od -An -c | tr -d ' ')" != '\n\n' ]; }
pemok() { [ "$(openssl pkey ${2:-} -in "$1" 2>/dev/null)" = "$(cat "$1")" ]; }   # exactly one canonical PEM block, nothing else
# kav-1
same kav-1/payload.json "$(cat kav-1/message.bin)" && ok "kav-1 payload.json == message.bin" || bad "kav-1 payload.json is not message.bin"
ksig="{\"hash\":\"$(sha kav-1/message.bin)\",\"signed\":\"$KAV1_SIGNED\",\"signer\":\"$KAV1_SIGNER\",\"value\":\"$(der2rs kav-1/signature.der)\"}"
same kav-1/signed.json "$(sed "s/,\"validUntil\":/,\"signature\":$ksig,\"validUntil\":/" kav-1/message.bin)" \
  && ok "kav-1 signed.json == message.bin + signature {hash, signed $KAV1_SIGNED, signer $KAV1_SIGNER, value == signature.der}" || bad "kav-1 signed.json"
kxy=$(pemxy kav-1/pub.pem); kx=${kxy% *} ky=${kxy#* }; kdu=$(printf "$(printf %s "$kd" | sed 's/../\\x&/g')" | b64u)
same kav-1/test-key.json "{\"WARNING\":\"PUBLIC TEST KEY - private part is published on purpose; never use it\",\"label\":\"$KAV1_LABEL\",\"privateJwk\":{\"crv\":\"secp256k1\",\"d\":\"$kdu\",\"kty\":\"EC\",\"x\":\"$kx\",\"y\":\"$ky\"},\"privateKeyHex\":\"$kd\",\"publicJwk\":{\"crv\":\"secp256k1\",\"kty\":\"EC\",\"x\":\"$kx\",\"y\":\"$ky\"}}" \
  && ok "kav-1 test-key.json == sha256(label) private key + pub.pem public key" || bad "kav-1 test-key.json"
[ "$(cat kav-1/message.sha256)" = "$(sha kav-1/message.bin)" ] && [ "$(wc -c < kav-1/message.sha256 | tr -d ' ')" = 65 ] && ok "kav-1 message.sha256 is exactly the hash + newline" || bad "kav-1 message.sha256 bytes"
[ "$(cat kav-1/signature.hex)" = "$(der2rs kav-1/signature.der)" ] && [ "$(wc -c < kav-1/signature.hex | tr -d ' ')" = 129 ] && ok "kav-1 signature.hex is exactly r||s + newline" || bad "kav-1 signature.hex bytes"
[ "$(sha kav-1/message-tampered.bin)" = $KAV1_TAMPERED_SHA256 ] && ok "PINNED: message-tampered.bin" || bad "kav-1 message-tampered.bin changed"
pemok kav-1/pub.pem -pubin && ok "kav-1 pub.pem is one canonical PEM block" || bad "kav-1 pub.pem has extra or non-canonical content"
# mdip-challenge-1 / -2: every op.json IS its signed op (DID-pinned above); dids.json, verify-response.json exact
for dd in mdip-challenge-1 mdip-challenge-2; do
  for k in verifier-agent challenge responder-agent response; do
    same $dd/$k.op.json "$(cat $dd/$k.signed-op.bin)" && ok "$dd $k.op.json == signed-op.bin" || bad "$dd $k.op.json is not its signed op"; done
  for k in verifier-agent responder-agent; do pemok $dd/$k.pub.pem -pubin && ok "$dd $k.pub.pem is one canonical PEM block" || bad "$dd $k.pub.pem has extra or non-canonical content"; done
  same $dd/dids.json "{\"challenge\":\"$(pinned_did $dd challenge)\",\"responder-agent\":\"$(pinned_did $dd responder-agent)\",\"response\":\"$(pinned_did $dd response)\",\"verifier-agent\":\"$(pinned_did $dd verifier-agent)\"}" \
    && ok "$dd dids.json == the 4 pinned DIDs, nothing else" || bad "$dd dids.json"
done
vr() { printf '{"challenge":"%s","credentials":[],%s"fulfilled":0,"match":true,"requested":0,"responder":"%s","responseNonce":"%s","vps":[]}' "$1" "$2" "$3" "$4"; }
same mdip-challenge-1/verify-response.json "$(vr "$(pinned_did mdip-challenge-1 challenge)" '' "$(pinned_did mdip-challenge-1 responder-agent)" $CH1_NONCE)" \
  && ok "mdip-challenge-1 verify-response.json == recorded result (match true, pinned challenge/responder/nonce)" || bad "mdip-challenge-1 verify-response.json"
d=mdip-challenge-2
# the decrypted plaintext, exactly: no extra member, no duplicate key, match true, this challenge
n2=$(sed -n 's/^{"response":{"challenge":"did:mdip:z[1-9A-HJ-NP-Za-km-z]*","credentials":\[\],"requested":0,"fulfilled":0,"match":true,"responseNonce":"\([A-Za-z0-9_-]\{1,\}\)"}}$/\1/p' $d/response.plaintext.json)
[ -n "$n2" ] && [ "$(cat $d/response.plaintext.json)" = "{\"response\":{\"challenge\":\"$(pinned_did $d challenge)\",\"credentials\":[],\"requested\":0,\"fulfilled\":0,\"match\":true,\"responseNonce\":\"$n2\"}}" ] \
  && [ "$(wc -l < $d/response.plaintext.json | tr -d ' ')" = 0 ] \
  && ok "$d plaintext is exactly {response:{challenge: pinned challenge DID, credentials:[], requested 0, fulfilled 0, match true, responseNonce}}" || bad "$d plaintext structure"
same $d/verify-response.json "$(vr "$(pinned_did $d challenge)" '"expiry":{"ok":true},' "$(pinned_did $d responder-agent)" "$n2")" \
  && ok "$d verify-response.json == decrypted response (challenge, nonce) + responder, match true, expiry ok" || bad "$d verify-response.json"
pd=$(openssl ec -in $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem -outform DER 2>/dev/null | od -An -v -tx1 | tr -d ' \n')
[ "${pd:0:14}" = 30740201010420 ] && pd=${pd:14:64} || pd=
vxy=$(pemxy $d/verifier-agent.pub.pem); vx=${vxy% *} vy=${vxy#* }; pdu=$(printf "$(printf %s "$pd" | sed 's/../\\x&/g')" | b64u)
[ -n "$pd" ] && pemok $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem && ok "$d PUBLIC-TEST-KEY.priv.pem is one canonical PEM block" || bad "$d priv.pem has extra or non-canonical content"
same $d/test-verifier.json "{\"WARNING\":\"PUBLIC TEST VERIFIER - wallet mnemonic and private key are published on purpose; never use them\",\"derivationPath\":\"m/44'/0'/0'/0/0\",\"did\":\"$(pinned_did $d verifier-agent)\",\"label\":\"$CH2_LABEL\",\"mnemonic\":\"$CH2_MNEMONIC\",\"mnemonicEntropy\":\"first 16 bytes of sha256(label)\",\"privateJwk\":{\"crv\":\"secp256k1\",\"d\":\"$pdu\",\"kty\":\"EC\",\"x\":\"$vx\",\"y\":\"$vy\"},\"publicJwk\":{\"crv\":\"secp256k1\",\"kty\":\"EC\",\"x\":\"$vx\",\"y\":\"$vy\"}}" \
  && ok "$d test-verifier.json == priv.pem / pub.pem key, pinned DID, label, mnemonic (bip39 derivation: verify-with-kit.js)" || bad "$d test-verifier.json"

echo "== expiry: response.validUntil <= challenge.validUntil + 2 h (stock keymaster skew allowed, 1 ns more rejected)"
for dd in mdip-challenge-1 mdip-challenge-2; do
  c=$(jget validUntil $dd/challenge.message.bin); r=$(jget validUntil $dd/response.message.bin)
  expiry_ok "$c" "$r" && ok "$dd response $r <= challenge $c + 2 h$([ "$r" = "$c" ] && echo ' (equal: capped by this kit)')" || bad "$dd expiry"
done
trim() { local x=$1; x=${x#"${x%%[! ]*}"}; printf %s "${x%"${x##*[! ]}"}"; }
rows=0
while IFS='|' read -r c r want note; do
  case "$c" in ''|\#*) continue;; esac
  c=$(trim "$c"); r=$(trim "$r"); want=$(trim "$want"); note=$(trim "$note"); rows=$((rows+1))
  expiry_ok "$c" "$r" && got=accept || got=reject
  [ "$got" = "$want" ] && ok "expiry case: $note -> $got" || bad "expiry case: $note -> $got (want $want)"
done < expiry-cases.txt
[ $rows -gt 0 ] && [ $rows = "$(grep -Ecv '^#|^ *$' expiry-cases.txt)" ] && ok "expiry table: all $rows rows run" || bad "expiry table: only $rows rows parsed"

[ $fail = 0 ] && echo "ALL VECTORS OK" || { echo "VECTORS FAILED"; exit 1; }
