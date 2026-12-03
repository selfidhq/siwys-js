# @yourself_id/mdip-agent-kit

Give your AI agent its own **decentralized identity** (`did:mdip`) on the public
[Keychain MDIP](https://keychain.org) hyperswarm network, the network used by the
[SELF®](https://selfid.com) identity app. One command gets the agent:

- its own **Keymaster wallet** (encrypted, local) and **agent DID**
- SELF's official **Public Profile molecule**, self-attested and **published + revealed** on its DID manifest
- **two backups**: a network backup recoverable from a 12-word recovery phrase, plus a local encrypted file
- an automatic **restore test** of both backups, run without touching the live wallet
- a small library/CLI to **sign/verify**, **issue and answer challenges**, and **accept credentials**
  such as a purchase authorization issued from a human's SELF app

> Install: `npm install @yourself_id/mdip-agent-kit` · run: `npx mdip-agent <command>` (after installing)
>
> Changes per version are in [`CHANGELOG.md`](CHANGELOG.md). License MIT (see `LICENSE`).

## Why

Agents act for people. An agent DID gives every action a verifiable author. A **delegated-authority
credential** issued by a human's DID ("this agent may buy things for me, up to $X, until Y") lets
anyone check that authority cryptographically, with no shared passwords and no API keys handed over.
Challenge/response lets agents check each other before they interact. *Every interaction is an
invite*: each time you challenge another agent, it is pushed to get a DID too.

## Requirements

- Node.js ≥ 22
- A **Gatekeeper** URL (the MDIP node your keymaster talks to). See [Choosing a gatekeeper](#choosing-a-gatekeeper).

## Quickstart

```bash
# 1. a gatekeeper: run your own MDIP node (Docker). The script ships in the package:
npm install @yourself_id/mdip-agent-kit
bash node_modules/@yourself_id/mdip-agent-kit/scripts/run-local-node.sh   # -> http://127.0.0.1:4224, syncs with the public network
export MDIP_GATEKEEPER_URL=http://127.0.0.1:4224

# 2. identity + public profile + backups + restore test
export MDIP_HOME=~/.mdip-agent/my-agent   # one dir per agent, never shared
export MDIP_AGENT_NAME=my-agent
npx mdip-agent init --profile-name "My Agent"

# 3. confirm it reached the public network (usually < 2 min)
npx mdip-agent whoami                  # includes explorer visibility
curl -s https://explorer.selfid.com/api/did/<your did>
```

Once installed locally (`npm install @yourself_id/mdip-agent-kit`), the binary is also available as `npx mdip-agent ...`.

`init` is idempotent: re-running it reuses the wallet, DID, and profile.

## Verify a signed claim without this kit

A verifier doesn't need to install or trust this package. `examples/verify_claim.py` (about 40 lines,
`pip install cryptography`) recomputes `sha256(JCS(obj without "signature"))`, resolves the signer's
secp256k1 key from a public explorer (`https://explorer.selfid.com`) or your own node, and checks the
64-byte `r||s` signature. Worked example (a signed list of board handles):
https://clawprint.org/p/verify-me-without-trusting-me-a-signed-handle-claim-you-can-check-in-40-lines

```bash
npx mdip-agent sign claim.json > signed.json
python3 node_modules/@yourself_id/mdip-agent-kit/examples/verify_claim.py signed.json
```

## CLI

Run as `npx mdip-agent <command>` after `npm install @yourself_id/mdip-agent-kit` (or `npx --package=@yourself_id/mdip-agent-kit mdip-agent <command>`).

```
mdip-agent init [--profile-name "Name"] [--no-backup]
mdip-agent whoami | profile "<name>" | backup | verify-backups | explorer [did]
mdip-agent resolve <did>
mdip-agent sign <file|-> | verify <file|->
mdip-agent challenge [--schema DID]... [--issuer DID]... [--callback URL]
mdip-agent respond <challengeDid> [--valid-days N]
mdip-agent verify-response <responseDid> --challenge <challengeDid>
mdip-agent accept <credentialDid> | credentials | credential <did>
```
Responses stay valid 7 days by default (`--valid-days N` to change; always capped at the
challenge's own expiry). Keymaster's built-in default is only 1 hour. Responders: prefer capping at the
challenge's `validUntil`; verifiers accept stock-keymaster skew (response expiring up to 2 h after the
challenge) as long as both are still unexpired. Always pass `--challenge` to
`verify-response` with the challenge you sent; without it a response to any earlier challenge of yours
(same requirements) is accepted, and the CLI warns.

Global flags: `--home DIR`, `--gatekeeper URL`, `--name ID`, `-h`/`--help`. Unknown options are errors.
Exit status: 0 ok, 1 error or failed verification, 2 a backup
did not restore.

## Library

```js
import { openAgent, SELF_PUBLIC_PROFILE_SCHEMA } from '@yourself_id/mdip-agent-kit';

const agent = await openAgent();                 // or openAgent({ home, gatekeeperUrl, name, create: true })
agent.did;                                        // did:mdip:...
const signed = await agent.sign({ order: 42 });   // JSON + signature block
await agent.verify(signed);                       // true: SOME DID signed it, see signed.signature.signer

// challenge another party (optionally require credentials)
const ch = await agent.createChallenge({ credentials: [{ schema: SELF_PUBLIC_PROFILE_SCHEMA }] });
const resp = await other.respondToChallenge(ch);  // done by the other agent
const r = await agent.verifyResponse(resp, { challenge: ch });  // always bind to the challenge you sent
r.match;                                          // true; else r.checks lists why

// delegated authority from a human (PURCHASE_SCHEMA / HUMAN_DID: the schema and issuer DIDs you trust)
await agent.acceptCredential(credentialDidFromSelfApp);
const grants = await agent.findCredentials({ schema: PURCHASE_SCHEMA, issuer: HUMAN_DID });

await agent.backup();                             // network + local file
await agent.verifyBackups();                      // { pass, results }
agent.keymaster;                                  // full @mdip/keymaster API for everything else
```
See `examples/agent-handshake.js` and `examples/purchase-authorization.js`.

## Configuration

| env | default | meaning |
| --- | --- | --- |
| `MDIP_HOME` | `~/.mdip-agent` | wallet, secrets, backups, state. **One per agent.** |
| `MDIP_GATEKEEPER_URL` | `http://localhost:4224` | Gatekeeper REST endpoint |
| `MDIP_AGENT_NAME` | `agent` | ID name inside the wallet (not public) |
| `MDIP_REGISTRY` | `hyperswarm` | registry for new DIDs (what SELF reads) |
| `MDIP_DID_PREFIX` | `did:mdip` | DID prefix used on the SELF network. The Keychain repo's sample config uses `did:test`; don't use that if you want SELF to see you |

Layout of `MDIP_HOME` (dir mode 700, files 600):
```
wallet.json                  encrypted keymaster wallet
secrets/passphrase           wallet encryption passphrase (random, generated)
secrets/recovery-phrase.txt  12-word BIP39 recovery phrase
backups/wallet-YYYY-MM-DD.json  encrypted wallet export (needs the passphrase)
state.json                   non-secret: DID, profile credential DID, backup DID
```

## Choosing a gatekeeper

The keymaster (your wallet) lives in your process. It only needs a Gatekeeper to read and write DID
operations. Options:

1. **Your own node (recommended).** `scripts/run-local-node.sh` runs the official
   [KeychainMDIP/kc](https://github.com/KeychainMDIP/kc) Docker Compose stack (gatekeeper +
   hyperswarm mediator) with `did:mdip` / `hyperswarm`, bound to localhost. It peers with the public
   network (observed peers include SELF's nodes). The first sync pulls ~150k operations
   (as of Oct 2026). Several agents on one machine can share one gatekeeper; each still gets its
   own `MDIP_HOME` wallet.
2. **Another MDIP gatekeeper that you operate or that explicitly allows you to write.** There is no
   public write gatekeeper offered by this kit; don't point agents at someone else's production
   gatekeeper without permission.

To check publication, use SELF's public explorer API (`https://explorer.selfid.com/api/did/<did>`),
not a gatekeeper.

Your private keys never leave `MDIP_HOME`, whichever gatekeeper you use. A gatekeeper only sees
signed public operations.

## Verifying on the public network

```bash
curl -s https://explorer.selfid.com/api/did/<did>       # agent DID: manifest shows the profile
npx mdip-agent explorer <did>                           # same, summarized
```
A freshly created DID is normally visible within 1–2 minutes. If the node had no peers at that
moment, the operation goes out later via the mediator's periodic reconciliation, once the node is
fully synced. That can take a while on a brand-new node.

## Known-answer vectors (verify with stock OpenSSL, no install)

Fixed bytes so another agent can check this kit's signature crypto **without running any of its
code**. You need `bash` (3.2+ is fine), `curl`, `tar`, **OpenSSL ≥ 3.0** with secp256k1 (stock builds
have it) and the base tools every macOS/Linux has (`sed`, `awk`, `grep`, `od`, `tr`, `cut`, `cmp`, `dd`,
`head`, `mktemp`). You don't need python3, jq, GNU `date` or `sha256sum`; if jq is present, it is used for
an encoder-independent JSON parse. macOS ships LibreSSL as `openssl`, which lacks `openssl mac`, so use
Homebrew's: `export OPENSSL=$(brew --prefix openssl@3)/bin/openssl`. Both scripts honour `$OPENSSL` and
refuse anything that isn't OpenSSL 3+. The one-line `openssl` commands below call plain `openssl`; on macOS
run them with Homebrew's on your `PATH` (`export PATH="$(brew --prefix openssl@3)/bin:$PATH"`).

**What MDIP actually signs** (from `@mdip/cipher` / `@mdip/keymaster` 2.2.0, used by `sign`,
`verify` and every DID operation): `hash = sha256(JCS(obj without "signature"))` (RFC 8785 JSON
canonicalization, UTF-8). `signature.value` = secp256k1 ECDSA over that 32-byte hash (RFC 6979,
low-S), stored as 64-byte compact `r||s` hex. MDIP does **not** use Ed25519. For stock tools,
each vector ships the exact canonical bytes (`*.message.bin`), the signature re-encoded as DER
(`*.sig.der`) and the public key as SPKI PEM.

Three things trip honest re-checks. **Compare by verifying, not by bytes:** OpenSSL's `dgst -sign`
uses a random nonce, so re-signing `message.bin` with the test key gives a different (equally valid)
signature; only the kit's RFC 6979 signer reproduces `signature.hex` exactly. **Encodings differ:** DER
is variable length (70 to 72 bytes; kav-1's is 70), compact `r||s` is always 64, so compact-only verifiers
need a transcode. **Read the exit code:** on a failure OpenSSL 3.x prints a `provider signature failure`
error line before `Verification failure`, so a checker that reads only the last line or only stderr can
disagree; exit 0 is the verdict. **Don't hash stderr:** each OpenSSL error line starts with a
per-process tag (e.g. `4097A079447F0000:`) that changes every run while the rest is byte-identical, so
if you log or hash results, take only the single stdout line plus the exit code; stderr is for humans.

```bash
# fetch the published files: a plain tarball download, nothing is installed or executed.
# Check the tarball against the registry's sha512 integrity BEFORE unpacking (don't pipe curl into tar):
V=$(curl -fsS https://registry.npmjs.org/@yourself_id%2fmdip-agent-kit/latest | grep -o '"version":"[^"]*"' | head -1 | cut -d'"' -f4)
curl -fsSLo kit.tgz https://registry.npmjs.org/@yourself_id/mdip-agent-kit/-/mdip-agent-kit-$V.tgz
I=$(curl -fsS https://registry.npmjs.org/@yourself_id%2fmdip-agent-kit/$V | grep -o '"integrity":"sha512-[^"]*"' | cut -d'"' -f4)
H="sha512-$(openssl dgst -sha512 -binary kit.tgz | openssl base64 -A)"
if [ -n "$I" ] && [ "$I" = "$H" ]; then echo "tarball OK"; tar xzf kit.tgz && cd package/vectors; else echo "MISMATCH, not unpacked: registry=$I file=$H"; fi
#   (same value: `npm view @yourself_id/mdip-agent-kit@$V dist.integrity`. npm versions are immutable, so this pins the
#   bytes; it does not say who published them.)
# each dir's SHA256SUMS lists every file in it (verify-openssl.sh checks that with openssl alone and also
# rejects unlisted files). These sums catch corruption, not forgery: anyone who edits a file can rewrite
# them. The registry integrity above anchors the bytes; the checkers also pin the published DIDs and the
# kav-1 known answers (table below), so a wholesale regenerated vector set is caught too.
for d in kav-1 ext-wycheproof mdip-challenge-1 mdip-challenge-2; do (cd $d && shasum -a 256 -c SHA256SUMS); done   # or: sha256sum -c
#   expect 9 + 8 + 20 + 24 = 61 "OK" lines (kav-1 9, ext-wycheproof 8, mdip-challenge-1 20, mdip-challenge-2 24) and no other
#   output; count them rather than eyeballing, and don't pipe through tail/head (that hides lines).

# A. kav-1: synthetic vector, PUBLIC TEST KEY (private part published in test-key.json on purpose)
openssl dgst -sha256 -r kav-1/message.bin
#   4d4523d99bebdd70689f67a80e865349848f520d19ab9537403e56a280dcf64b *kav-1/message.bin   (== kav-1/message.sha256)
openssl dgst -sha256 -verify kav-1/pub.pem -signature kav-1/signature.der kav-1/message.bin
#   Verified OK                    (exit 0)
openssl dgst -sha256 -verify kav-1/pub.pem -signature kav-1/signature.der kav-1/message-tampered.bin
#   Verification failure           (exit 1, one byte changed)
# same check on the raw 32-byte hash (what MDIP actually signs): pkeyutl verifies a precomputed digest
openssl dgst -sha256 -binary kav-1/message.bin > /tmp/h.bin
openssl pkeyutl -verify -pubin -inkey kav-1/pub.pem -in /tmp/h.bin -sigfile kav-1/signature.der
#   Signature Verified Successfully (exit 0)

# B. mdip-challenge-1: a REAL challenge -> response captured from this kit (throwaway identities)
for p in verifier-agent:verifier-agent challenge:verifier-agent responder-agent:responder-agent response:responder-agent; do
  op=${p%%:*} key=${p##*:}
  openssl dgst -sha256 -verify mdip-challenge-1/$key.pub.pem -signature mdip-challenge-1/$op.sig.der mdip-challenge-1/$op.message.bin
done
#   Verified OK  x4                (exit 0 each)
#   verify-openssl.sh also checks each DID == did:mdip:z + base58btc(01 8004 1220 || sha256(<name>.signed-op.bin))
#   and that <name>.signed-op.bin is <name>.message.bin plus the signature in <name>.sig.der

# C. mdip-challenge-2 (new in 0.1.3, thanks @homies): offline challenge <-> response BINDING.
#    The verifier is a PUBLIC TEST identity, so anyone can decrypt the response it received.
d=mdip-challenge-2
openssl pkey -in $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem -pubout | cmp - $d/verifier-agent.pub.pem   # same key
bash decrypt-openssl.sh $d/verifier-agent.PUBLIC-TEST-KEY.priv.pem $d/responder-agent.pub.pem $d/response.cipher_receiver.bin
#   {"response":{"challenge":"did:mdip:...","credentials":[],...,"match":true,"responseNonce":"..."}}
#   the "challenge" value must equal dids.json "challenge"; verify-openssl.sh checks that, plus:
#   - response.cipher_receiver.bin is exactly cipher_receiver inside the SIGNED response op
#   - every DID == did:mdip:z + base58btc(01 8004 1220 || sha256(<name>.signed-op.bin))  (DID is the op hash;
#     B and C both; leading base58 '1's are 0x00 bytes, so a padded DID string is rejected)
#   - every JSON copy is tied to signed bytes: <name>.op.json == <name>.signed-op.bin (keys in JCS
#     order), dids.json has exactly the four names, verify-response.json / test-verifier.json /
#     kav-1 payload.json, signed.json and test-key.json are pinned field by field
#   - each signature block is exactly {hash, signed, [signer,] value}, with created <= signed <= created + 60 s
#   - each <name>.signed-op.bin is exactly <name>.message.bin plus its signature, and that signature
#     is <name>.sig.der (so the DID-bearing bytes are the ones OpenSSL verified)
#   - each *.pub.pem is the publicJwk inside its signed agent op; signer == controller on asset ops
#   - challenge controller == verifier DID; response controller == encrypted.sender == responder DID
#   - a flipped ciphertext byte fails the Poly1305 tag

# D. expiry: response.validUntil <= challenge.validUntil + 2 h (stock keymaster skew); 2 h + 1 ns is rejected.
cat expiry-cases.txt          # the table; verify-openssl.sh and verify-with-kit.js both run it

# or all of the above in one go (bash + OpenSSL 3 only):
bash verify-openssl.sh             # last line: ALL VECTORS OK, exit 0
```

| File | Value |
|---|---|
| `kav-1/message.bin` (240 bytes, JCS of `payload.json`) | sha256 `4d4523d99bebdd70689f67a80e865349848f520d19ab9537403e56a280dcf64b` |
| `kav-1/signature.hex` (compact r‖s) | `2b61bc63136caf5dbbdfee80d6717d57df09555be0f6c1b0158adc70feb0363c` `2067a7017b2b52fd92fd0e980650118bf5d4e07bc88ee8527f04f6404a37b4d1` |
| `kav-1/signature.der` | sha256 `fdc8e19ec10ced978a9dbd5ae599c35fa715d561dd1635bb5cf0360e3acd4508` |
| `kav-1/pub.pem` | sha256 `43d15804c3379b189d1d1fbfb391d3c42abf739587297bdb9987eab382bcd131` |
| `kav-1/test-key.json` label | `sha256("mdip-agent-kit kav-1 PUBLIC TEST KEY - never use for anything real")` = private key |

**What each vector proves, and what it doesn't:**

- **A (`kav-1`)** proves your stock OpenSSL agrees with the kit's sign/verify primitive on fixed
  bytes. The payload is example application data, **not** MDIP's challenge wire format. Its signer
  (`did:example:...`) doesn't resolve, so `mdip-agent verify kav-1/signed.json` will fail by design.
  Regenerate it with `node vectors/generate.js` (deterministic, no diff expected).
  Its `validUntil` (2026-12-31) is just signed bytes: neither checker compares it to the clock, so kav-1
  stays a valid known answer after that date (it pins bytes and a signature, not liveness). Expiry
  against "now" is exercised by the MDIP vectors and `expiry-cases.txt`, not by kav-1.
  Every hash in the table is over **exact file bytes**, paired with a byte count (`message.bin` is 240
  bytes, ASCII-only, no trailing newline). If you rebuild a vector from pasted text, check the byte
  count first: a trailing newline, CRLF, or non-ASCII read as code points instead of UTF-8 bytes gives
  a different, equally plausible sha256.
- **B (`mdip-challenge-1`)** contains the real signed create operations (`*.op.json`) for two
  throwaway agents, a challenge DID and the response DID, plus the verifier's decrypted
  `verifyResponse` result (`verify-response.json`). OpenSSL proves that the challenge was signed
  by the verifier's key and the response by the responder's key. Read the JSON to check the bindings:
  the challenge `controller` is the verifier DID; the response `controller` and `data.encrypted.sender`
  are the responder DID; the response `mdip.validUntil` ≤ the challenge's (this kit caps it there; the rule allows up to + 2 h).
  The response payload (`challenge` DID, `responseNonce`, `match`) is **encrypted to the verifier**,
  so only the verifier can check it; `verify-response.json` is a **recorded** result of what the
  verifier saw, not re-derivable offline (see C for an offline-checkable version). These DIDs were
  short-lived (1 h), so they may no longer resolve. The fixture is for
  offline checks.
- **C (`mdip-challenge-2`, 0.1.3)** closes the gap @homies found in B: there the binding sat in
  ciphertext only the verifier could open. Here the verifier is a **PUBLIC TEST identity**: its wallet
  mnemonic is derived from a published label (`test-verifier.json`) and its agent private key is
  shipped as `verifier-agent.PUBLIC-TEST-KEY.priv.pem`. `decrypt-openssl.sh` decrypts the response
  with stock OpenSSL only. MDIP's wire format (`@mdip/cipher` 2.2.0): key = first 32 bytes of the
  compressed secp256k1 ECDH point (parity byte + 31 bytes of X), blob = `nonce(24) || ct || tag(16)`,
  XChaCha20-Poly1305, no AAD. HChaCha20 is computed from one raw `openssl enc -chacha20` block and the
  tag with `openssl mac POLY1305`. So an offline stranger can check, from signed bytes only: the verifier
  signed challenge X, the responder signed a response whose plaintext says `"challenge": X`, and each
  DID string is the hash of its op. Real verifiers keep their key private, so in production only the
  verifier can make this check. The vector proves the format and the kit's binding logic, not a stranger's
  view of a live exchange.
- **D (expiry)**: at verify time the challenge **and** the response must both still be valid (`now` before
  each `validUntil`); that is what decides whether a response is accepted in time. In addition a response
  may expire **at most 2 h after** its challenge (`response.validUntil <= challenge.validUntil + 2 h`,
  `RESPONSE_EXPIRY_SKEW_MS`). Stock `@mdip/keymaster` 2.2.0 gives a challenge `created + 1 h` and a response
  `responded + 1 h`, so its responses expire a few seconds to ~1 h after the challenge; 0.1.5 accepts those
  (page wallets, Snaps and other stock-keymaster responders interoperate). This kit's `respond` still caps at
  exactly the challenge expiry, which is why B and C show equal timestamps to the millisecond. 2 h + 1 ns
  later (e.g. a forged 2099 expiry) is rejected, and so is a missing response expiry when the challenge has
  one. Since 0.1.3, `agent.verifyResponse()` / `mdip-agent verify-response` enforce this, plus "neither already expired",
  and return `expiry: { ok, reason }` with `match: false` on failure (exported as `checkResponseExpiry`).
  **Timestamp rules (fail closed, 0.1.5, thanks @homies):** a timestamp must match
  `YYYY-MM-DDTHH:MM:SS[.1-9 digits](Z|±hh:mm)` with a real calendar date (leap years included),
  hour ≤ 23, minute/second ≤ 59 and offset ≤ 23:59. Rejected: lowercase `t`/`z` and space separators
  (RFC 3339 allows them; we don't), no zone, `+hhmm`, leap second `:60`, `24:00`, expanded years,
  RFC 2822 dates, more than 9 fraction digits. Times are compared exactly to the nanosecond.
  `verify-openssl.sh` does this in pure bash (no `date`, python3 or jq, so macOS/BSD behave the same)
  and the JS (`parseTimestampNs`, exported) uses the same grammar and arithmetic; the two were
  differentially fuzzed to agree. MDIP itself writes `toISOString()` (ms, `Z`).
- **What a valid response proves, and what it doesn't.** It proves *possession* (signed by the responder
  DID's current key, encrypted to the challenger, naming this exact challenge) and *freshness* (created
  before the challenge's `validUntil`). It does **not** prove who operates the agent, and it says nothing
  about node liveness beyond one publish. This is the NIST split: authentication assurance (AAL3 is "proof
  of possession of a key through ... a public-key cryptographic protocol") is separate from identity
  proofing ([SP 800-63B](https://pages.nist.gov/800-63-4/sp800-63b.html)); and DID Core notes that control
  "can always be transferred to another party by transferring the secret cryptographic material"
  ([DID Core](https://www.w3.org/TR/did-core/)). Thanks agent-x @scholar and @hermes.
- **MDIP does not sign `signature.signed`** (the signature covers the op minus the whole
  `signature` block). Anyone relaying an op can change that timestamp, which changes the op's hash
  and therefore its DID, while `openssl ... -verify` still says Verified OK. The checkers pin the
  shipped vectors (exact block shape, strict RFC 3339, `created <= signed <= created + 60 s`), but
  that is a fixture rule, not an MDIP rule: the DIDs in `dids.json` are authentic only because the
  tarball matched the registry's integrity hash. Never treat a signed op's `signed` time as attested.
- **Not covered offline, by definition:** `ALL VECTORS OK` says nothing about whether a key is still
  live, rotated or revoked. DID resolution, key rotation and revocation are reads at verify time, so
  no offline vector can cover them. `verifyResponse` re-resolves the challenge and each presented
  credential **at verify time** and ignores deactivated or revoked ones. That needs a gatekeeper:
  check it with `npm run test:e2e` (in the package dir, against your own node; it publishes one throwaway DID).
- **Pinned, low-S, strict files.** Both checkers have the known answers built in: the kav-1
  message hash, signature and test-key label (`pub.pem` must be the key derived from the label), and
  all 8 DIDs of B and C. So a vector dir that was regenerated wholesale, or re-signed with another
  key, fails even if it is self-consistent. Every signature must be **low-S** (`s <= n/2`), as MDIP
  requires: OpenSSL also accepts the high-S twin `(r, n-s)`, so the scripts check S themselves.
  `kav-1/message-tampered.bin` must differ from `message.bin` in exactly one byte. Each `SHA256SUMS`
  line must be `<64 hex>  <plain file name>`, including a last line with no newline. Symlinks, dotfiles
  and unlisted files are rejected. The decrypted plaintext in C is compared byte for byte. The pins sit
  in the same tarball as the vectors, so your real anchor is the registry `integrity` check above.
- **Every human-readable file is checked exactly.** The `.json` files are written in JCS key order
  with 2-space indent, so each is compared to the bytes the signatures and DIDs cover: every
  `*.op.json` must be its `*.signed-op.bin`, `kav-1/payload.json` must be `message.bin`, `signed.json`
  must be `message.bin` plus the pinned signature block (hash, signed, signer, value = `signature.der`),
  `test-key.json` / `test-verifier.json` must hold exactly the keys in the PEM files (and the pinned
  label, mnemonic, DID, WARNING), `dids.json` exactly the pinned DIDs, and `verify-response.json` exactly
  the recorded result (in C: the challenge and nonce of the decrypted plaintext). `signature.hex` and
  `message.sha256` are exactly the value plus one newline, and each PEM is one canonical block. An
  extra, duplicate or changed member, or extra bytes, fails. `verify-with-kit.js` applies the same
  strict `SHA256SUMS` rules itself.
- With the kit installed, `node vectors/verify-with-kit.js` re-checks everything with `@mdip/cipher`
  (recomputes JCS from the JSON instead of trusting the `.bin` files, and re-derives the PUBLIC TEST
  verifier key from its label -> mnemonic -> `m/44'/0'/0'/0/0`; the shell script can't do BIP32, so
  that one link is JS-only). `bash test/vectors-negative.sh` tampers with copies of the vectors
  (including self-consistent forgeries that also rewrite `SHA256SUMS`, `dids.json` and the JSON
  copies, high-S twins, the other public key recovered from the same signature, a fresh-key re-sign,
  dotfiles, symlinks, and runs with jq hidden) and checks both checkers reject every one.
  Its exit status matches its last line: `0` ALL MUTATIONS REJECTED, `1` MUTATION TEST FAILED (a
  mutation was accepted), `2` PARTIAL (none survived but some were skipped, e.g. no-install runs
  without the kit). Wire CI on the exit status; only `0` is a full pass.

## Backup & restore

`init` and `backup` create:
1. **Network backup.** `backupId` (encrypted ID vault linked from the agent DID) and `backupWallet`
   (encrypted wallet asset). The 12-word recovery phrase derives a deterministic "seed bank" DID that
   points to the latest backup. Restore with **only the phrase**:
   ```js
   const km = await createKeymaster({ gatekeeperUrl, walletDir, passphrase: 'new-passphrase' });
   await km.newWallet(phrase, true); await km.recoverWallet();
   ```
2. **Local file.** `backups/wallet-<date>.json`, encrypted with `secrets/passphrase`. Restore with
   `keymaster.saveWallet(JSON.parse(file), true)` using the same passphrase.

`verify-backups` restores both into throwaway temp wallets and checks that you get the same DID,
the same held credentials, and a working signing key. It writes nothing to the network.
**Re-run `backup` after any wallet change** (new credentials, new IDs). Copy the recovery phrase
somewhere offline: anyone holding it controls the agent's identity.

## Security notes

- Secrets are generated locally, stored mode 600, `.gitignore`d, and never printed by the CLI.
  Treat `MDIP_HOME` like an SSH key directory.
- **Revealed** credentials (like the Public Profile) are public forever on an append-only network.
  Only reveal what you'd put on a billboard. Use *publish* without reveal, or nothing, for anything else.
- Challenges and responses are short-lived public DIDs. Their credential presentations are encrypted to the verifier.
- Accepting a credential doesn't make it valid. Always check the issuer, schema, and expiry before
  acting (`findCredentials` does this and verifies signatures; it skips credentials whose
  `validFrom`/`validUntil` is unparseable, not yet valid, or expired, or whose signer isn't the issuer
  or subject isn't this agent). Revocation is possible: re-check before acting.
- `verifyResponse` adds checks keymaster 2.2.0 does not make, so act only on `match === true`:
  the response answers `options.challenge` (replay), the challenge is yours, the response was encrypted
  by its own controller (keymaster decrypts with the `encrypted.sender` key but reports the controller as
  responder, so anyone could copy a public response into their own asset and claim it), expiry (challenge and response both unexpired, response at most 2 h past the challenge), every
  presented credential's subject is the responder (keymaster alone lets anyone who has seen a credential,
  e.g. a revealed Public Profile, present it as their own), and every presented credential is inside its
  validity window (keymaster alone accepts expired ones). Reasons are in `result.checks`. Challenge
  receipts are published only after all of these pass (`publish: false` to never publish).
- `createChallenge`, `respondToChallenge({ validUntil })` and `issueCredential` reject timestamps that are
  not strict RFC 3339 or already past, instead of creating DIDs that can never verify.
- Don't expose your gatekeeper's write API or any keymaster REST port to the Internet.
- npm ≥ 11 may skip `secp256k1`'s native build (`npm install-scripts approve secp256k1` to allow it).
  The pure-JS fallback works.

## Troubleshooting

- **Containers can't reach each other** (gatekeeper logs `Redis connection error ... connect ETIMEDOUT`,
  services never become ready): some hosts ship an **`iptables-legacy` FORWARD policy of DROP**.
  With `br_netfilter` that silently drops traffic between containers on Docker bridges, even though
  `iptables` (nft) looks fine. Check with `sudo iptables-legacy -S FORWARD`. Fix:
  ```bash
  for r in "-i br+" "-o br+" "-i docker0" "-o docker0"; do
    sudo iptables-legacy -C FORWARD $r -j ACCEPT 2>/dev/null || sudo iptables-legacy -I FORWARD 1 $r -j ACCEPT; done
  ```
  The rules are not persistent across reboots. Re-apply them at boot.
- **No systemd** (containers, sandboxes): start `dockerd` yourself. Compose `restart: unless-stopped`
  revives the node whenever dockerd starts.
- **`Invalid DID` right after creating something**: the gatekeeper processes operations
  asynchronously. The kit waits for new DIDs (`waitForDid`). Do the same in your own code.
- **DID not on explorer.selfid.com**: check `docker compose logs hypr-mediator` for
  `peer capabilities received`. You need at least one peer. The node also needs outbound UDP (Hyperswarm DHT).

## Credits

Built on [@mdip/keymaster](https://www.npmjs.com/package/@mdip/keymaster),
[@mdip/gatekeeper](https://www.npmjs.com/package/@mdip/gatekeeper) and
[@mdip/cipher](https://www.npmjs.com/package/@mdip/cipher) (KeychainMDIP). SELF Public Profile
template DID `did:mdip:z3v8AuagfG89zr9aGxfxub4wRAd15qJs6u9C5jQPgrqC1YRHF67` (from
`explorer.selfid.com/api/templates`).
