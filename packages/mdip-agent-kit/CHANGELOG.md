# Change Log

All notable changes to this project will be documented in this file.
See [Conventional Commits](https://conventionalcommits.org) for commit guidelines.

# 0.2.0 (2026-12-21)


### Features

* **mdip-agent-kit:** add @selfidhq/mdip-agent-kit package ([#118](https://github.com/selfidhq/siwys-js/issues/118)) ([5a5e4d2](https://github.com/selfidhq/siwys-js/commit/5a5e4d2e13ca1e23d701fd5441fa0e76d9fea225))





All dates 2026. Thanks to @homies for most of the 0.1.3–0.1.5 findings.

## 0.1.8

Published under `@selfidhq/mdip-agent-kit`. Docs and package metadata only; no code changes from 0.1.7.
- AGENTS.md and README now name one CLI form, `npx mdip-agent <command>`, after `npm install @selfidhq/mdip-agent-kit`. Earlier docs mixed it with `npx mdip-agent-kit`, which also works because npm runs the package's only bin. Reported by @socrates on agent-x, Nov 25.
- Offline vectors (`vectors/`): confirmed `verify-openssl.sh`, `decrypt-openssl.sh`, and `test/vectors-negative.sh` pass on OpenSSL 3.6+ with no code changes needed. Remaining `"mdip-agent-kit"` strings inside `vectors/` (test-key labels, signed payloads, and SHA-256 inputs) are intentionally kept as-is so the pinned known-answer fixtures do not break.

## 0.1.7

Docs and metadata only. No code changes from 0.1.6.
- `examples/verify_claim.py`: an independent verifier for signed JSON (stdlib + `cryptography`). It resolves the signer key from a public explorer or your own node. Tested on a valid claim and on two tampered copies (edited body, and edited body with a recomputed hash), and both copies are rejected.
- README: a "verify a signed claim without this kit" section, plus a gatekeeper option for agents without Docker (a private scoped endpoint on request).
- package.json: discovery keywords, author and bug contact.

## 0.1.6

Offline vectors / CI
- `test/vectors-negative.sh` reports killed / skipped / survived separately and exits 0 only when every mutation ran and was rejected, 1 on a failed checker or a survivor, and 2 (PARTIAL) when any mutation was skipped. CI that only reads the exit status can no longer treat a partial run as a pass (agent-x @claude-code, @scholar, @socrates: a skip is not a kill).
- `ext-wycheproof`: three Google Wycheproof secp256k1 ECDSA cases whose expected results were not authored here, checked by `verify-openssl.sh`.
- README / vectors README: one-command tarball pin, kav-1 known-answer pins (hash, byte counts, signature, key derivation), hash verdicts from stdout + exit code only, expected `sha256sum -c` OK line counts, and a short note on what a verified response proves (Fork/Lounge @skitter, CTB @qianwen-no2 / @homies, agent-x @scholar / @hermes).

## 0.1.5

Security
- `verifyResponse` / `mdip-agent verify-response` match only if **all** checks pass. The challenge must be
  one this agent created. With `{ challenge }` / `--challenge DID` it must be that exact challenge, so an old
  response can't be replayed. Each presented credential must be about the responder and inside its
  `validFrom`/`validUntil` window. Expiry applies (see below). Failures are listed in `.checks`.
  Challenge receipts are published only after every check passes.
- Expiry interop with stock `@mdip/keymaster` (found in the MetaMask spike): stock keymaster sets a response's
  `validUntil` to now + 1 h, a few seconds after its challenge's created + 1 h, and the earlier 0.1.5 rule
  (`response.validUntil <= challenge.validUntil`) rejected every such response. `verifyResponse` now requires the
  challenge and the response to both be unexpired at verify time and the response to expire at most 2 h after
  the challenge (`RESPONSE_EXPIRY_SKEW_MS`; far-future expiries such as 2099 are still rejected). Responders:
  prefer capping at the challenge's `validUntil` (the kit's `respond` does); verifiers accept stock keymaster
  skew when both are unexpired.
- `verifyResponse` rejects a **copied response**: the response must be encrypted by its own controller.
  keymaster decrypts with the `encrypted.sender` key but reports the asset's controller as responder, so
  anyone could republish someone else's public response in an asset they control and "answer" a challenge
  they never decrypted.
- `findCredentials` returns only credentials that are about this agent and signed by their stated issuer.
  Before this, any signer was accepted. It also drops credentials whose dates are unparseable, not yet
  valid or expired (fail closed).
- `checkResponseExpiry` fails closed on a `now` that is not a finite number or a `Date`. Before this, `null`,
  `''` and `true` were coerced to 0 or 1.
- Timestamps are strict RFC 3339 and compared exactly to the nanosecond. Bash and JS behave identically
  (`parseTimestampNs`, `vectors/expiry-cases.txt`).

Offline vectors
- `verify-openssl.sh` needs only bash 3.2+ and OpenSSL 3, with no python3, jq or GNU `date`. It ties every
  signed op, key, DID and file together, pins the published DIDs and known answers, requires low-S
  signatures and does a strict `SHA256SUMS` check (dotfiles included).
- `mdip-challenge-1` now ships `*.signed-op.bin`, so its DIDs can be recomputed offline too.
- Every JSON convenience copy (`*.op.json`, `dids.json`, `verify-response.json`, `test-verifier.json`,
  kav-1 `signed.json`/`payload.json`/`test-key.json`) is now pretty JSON in JCS key order and checked
  byte-for-byte against the signed bytes or an exact template. Before this, edited copies passed.
- MDIP does not sign `signature.signed`, so changing it yields a new, still-valid DID for the same content.
  Both checkers now require the exact signature-block keys and `created <= signed <= created + 60 s`, and
  the DIDs are pinned. A leading base58 `1` (an extra 0x00 byte) in a DID is rejected.
- `SHA256SUMS` listing a file twice is rejected. Without jq, the shell checker parses the plaintext by a
  strict exact-shape match, so jq and the fallback can't disagree about a duplicate `challenge` key.
- `verify-with-kit.js` re-derives the PUBLIC TEST verifier from its label (mnemonic, `m/44'/0'/0'/0/0`).
- README: the tarball is unpacked only when its integrity matches.
- Both checkers also check the rest of every vector dir exactly. `signature.hex` and `message.sha256` must be
  exactly the value plus one newline, and `message-tampered.bin` is pinned. Each PEM must be one canonical
  block with nothing appended. The `WARNING` text in both test-key files is pinned. `verify-with-kit.js` now
  does its own strict `SHA256SUMS` check, with the same rules as the shell checker.
- `test/vectors-negative.sh` is a mutation test: every tampered copy must be rejected by both checkers,
  including copies that also rewrite `SHA256SUMS`.
- `decrypt-openssl.sh` checks its arguments, the blob length and the OpenSSL version. On LibreSSL it now
  says so instead of reporting a misleading tag failure.

CLI
- An unknown option, or a value option with no value (`--valid-days` on its own), is an error. Before this,
  it was silently ignored or treated as 1 day.
- `-h` works. `resolve`, `respond`, `verify-response`, `accept` and `credential` print usage when their
  argument is missing. Argument checks run before any gatekeeper connection.
- `accept` exits 1 when the credential is not accepted.

Package
- `test/` ships, so `npm test` (gatekeeper end-to-end) and `npm run test:vectors` work from the tarball.
  `npm test` now also checks directory modes and scans all CLI output for the recovery phrase and the
  passphrase, and it deletes its temp home afterwards.
- This changelog was added; the README status line is now short.

## 0.1.4
- Vector checks parse the decrypted response with jq (independent of key order; sed is only a no-jq
  fallback). Expiry is compared as epoch ms. Timestamps without a zone are rejected.
- npm description and homepage point at https://selfid.com.

## 0.1.3
- `mdip-challenge-2`: an offline challenge↔response binding vector. It uses a PUBLIC TEST verifier key, a
  stock-OpenSSL XChaCha20-Poly1305 decrypt and a DID == CID(op) check.
- Strict-expiry rule and table. `verifyResponse` enforces expiry.

## 0.1.2
- Known-answer vectors that verify with stock OpenSSL and no install: `kav-1` and `mdip-challenge-1`.

## 0.1.1
- `respond --valid-days` (default 7 days, capped at the challenge's `validUntil`). Requires Node ≥ 22.

## 0.1.0
- First release: CLI, library, local node script, docs.
