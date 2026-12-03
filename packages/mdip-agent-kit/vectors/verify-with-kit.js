#!/usr/bin/env node
// Second, independent-code check of the vectors using @mdip/cipher (what @mdip/keymaster and the
// gatekeeper use): recomputes JCS bytes from the JSON files, compares to the committed .bin files,
// and verifies each signature. Also checks the MDIP binding fields of the challenge fixture.
// Usage: node vectors/verify-with-kit.js   (after npm install; no network)
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import CipherNode from '@mdip/cipher/node';
import { createRequire } from 'node:module';
import { checkResponseExpiry, parseTimestampNs } from '../src/index.js';
// bip39 is @mdip/cipher's own dependency: resolve it from there (works with hoisted and non-hoisted installs)
const bip39 = createRequire(import.meta.resolve('@mdip/cipher/node'))('bip39');

const dir = path.dirname(fileURLToPath(import.meta.url));
const c = new CipherNode();
const rd = f => fs.readFileSync(path.join(dir, f), 'utf8');
const js = f => JSON.parse(rd(f));
let fail = 0;
const check = (cond, msg) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${msg}`); if (!cond) fail = 1; };
// did:mdip:z + base58btc(CIDv1, codec json 0x0200, sha2-256: 01 8004 1220 || sha256(bytes))
const didFromOp = (bytes) => {
    const buf = Buffer.concat([Buffer.from('0180041220', 'hex'), crypto.createHash('sha256').update(bytes).digest()]);
    const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
    let n = BigInt('0x' + buf.toString('hex')), s = '';
    while (n > 0n) { s = A[Number(n % 58n)] + s; n /= 58n; }
    return 'did:mdip:z' + s;
};
const unsigned = o => { const x = JSON.parse(JSON.stringify(o)); delete x.signature; return x; };
// PINNED known answers (same constants as verify-openssl.sh and the README): a vector dir regenerated
// wholesale would otherwise be self-consistent. Each DID is the hash of its signed op.
const PIN = {
    kav1Label: 'mdip-agent-kit kav-1 PUBLIC TEST KEY - never use for anything real',
    kav1MsgSha256: '4d4523d99bebdd70689f67a80e865349848f520d19ab9537403e56a280dcf64b',
    kav1Signer: 'did:example:kav-1-signer', kav1Signed: '2026-10-26T00:00:00.000Z',
    kav1TamperedSha256: '17bb3f553bd7a600ad5585015f59c770278b599921eb52b9bfd51e16aa4de476',
    ch1Nonce: 'ui6M_7_U7KqOgZVTTk4k0uxGnr6mz5J9G40vOle7JyQQ',   // recorded by the verifier; not re-derivable (private key)
    ch2Label: 'mdip-agent-kit mdip-challenge-2 PUBLIC TEST VERIFIER - never use for anything real',
    kav1Sig: '2b61bc63136caf5dbbdfee80d6717d57df09555be0f6c1b0158adc70feb0363c2067a7017b2b52fd92fd0e980650118bf5d4e07bc88ee8527f04f6404a37b4d1',
    'mdip-challenge-1': {
        'verifier-agent': 'did:mdip:z3v8AuafKYqAKRVQVArS7VX399DWXp6AqUofefLxE84Ksi5FKjx',
        'responder-agent': 'did:mdip:z3v8AuaTpa2sv416LhYnLLghNPBiqiByPhgPCMyJDvh3nEWX1AQ',
        challenge: 'did:mdip:z3v8AuabdK9jyaLmHoWNumjBkU7wTZSUZJTBepL9QQZEqXMxCgq',
        response: 'did:mdip:z3v8AuaXWLRpxX5228cexKgnxhnME9pAf8QtQqG9ZJccEe6VRMz',
    },
    'mdip-challenge-2': {
        'verifier-agent': 'did:mdip:z3v8AuabH5z2RyBFCP8KzhS98jSL8Y62JPfis8EJiBo6io6QoRA',
        'responder-agent': 'did:mdip:z3v8AuafFPtizoWoRCuV71sNVen1MUCrFuvfFNjhrYmasfnEFy6',
        challenge: 'did:mdip:z3v8AuaUJbQT6UJRU58Bv8wWKZWCijUQwgej1cNjgoExXZLpeAM',
        response: 'did:mdip:z3v8AuafK9H3bXz1apseJCAyp24v2Joh1kYAzdDVBCwzjfaAwAY',
    },
};
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
const bin = f => fs.readFileSync(path.join(dir, f));
// strict DER ECDSA-Sig-Value -> compact r||s hex; null unless it re-encodes to the exact same bytes
const derToCompact = der => {
    const int = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.subarray(i); if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]); return Buffer.concat([Buffer.from([0x02, b.length]), b]); };
    try {
        if (der[0] !== 0x30 || der[1] !== der.length - 2 || der[2] !== 0x02) return null;
        const rl = der[3], r = der.subarray(4, 4 + rl); if (der[4 + rl] !== 0x02) return null;
        const sl = der[5 + rl], sv = der.subarray(6 + rl, 6 + rl + sl);
        const hex = b => { const h = Buffer.from(b).toString('hex').replace(/^(00)+/, ''); return h.length > 64 ? null : h.padStart(64, '0'); };
        const rh = hex(r), sh = hex(sv); if (!rh || !sh) return null;
        const body = Buffer.concat([int(Buffer.from(rh, 'hex')), int(Buffer.from(sh, 'hex'))]);
        return Buffer.concat([Buffer.from([0x30, body.length]), body]).equals(der) ? rh + sh : null;
    } catch { return null; }
};
// low-S: MDIP (@noble/secp256k1) rejects s > n/2; OpenSSL accepts both (r,s) and (r,n-s)
const lowS = compact => /^[0-9a-f]{128}$/.test(compact) && BigInt('0x' + compact.slice(64)) <= 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;
// MDIP signature block: exactly hash, signed, [signer,] value; strict hex and a strict RFC 3339 `signed`
const sigShape = (sig, withSigner) => !!sig && JSON.stringify(Object.keys(sig).sort()) === JSON.stringify(withSigner ? ['hash', 'signed', 'signer', 'value'] : ['hash', 'signed', 'value'])
    && /^[0-9a-f]{64}$/.test(sig.hash) && /^[0-9a-f]{128}$/.test(sig.value) && parseTimestampNs(sig.signed) !== null
    && (!withSigner || typeof sig.signer === 'string');
// fixture invariant: created <= signature.signed <= created + 60 s (MDIP does not sign signature.signed; see README)
const signedOk = o => { const a = parseTimestampNs(o.created), b = parseTimestampNs(o.signature?.signed); return a !== null && b !== null && b >= a && b - a <= 60000000000n; };
const sameKeys = (o, keys) => JSON.stringify(Object.keys(o).sort()) === JSON.stringify(keys);
const DIDNAMES = ['challenge', 'responder-agent', 'response', 'verifier-agent'];
// verify-response.json: what verifyResponse() returned; every field pinned (exact key order and values)
const vrExact = (v, d, nonce, extra) => JSON.stringify(v) === JSON.stringify({ challenge: d.challenge, credentials: [], ...extra, fulfilled: 0, match: true, requested: 0, responder: d['responder-agent'], responseNonce: nonce, vps: [] });
const pemJwk = f => crypto.createPublicKey(rd(f)).export({ format: 'jwk' });

// kav-1
const signed = js('kav-1/signed.json');
const key = js('kav-1/test-key.json').publicJwk;
check(c.canonicalizeJSON(unsigned(signed)) === rd('kav-1/message.bin'), 'kav-1 message.bin == JCS(signed.json minus signature)');
check(c.hashJSON(unsigned(signed)) === signed.signature.hash, 'kav-1 signature.hash == sha256(JCS)');
check(c.verifySig(signed.signature.hash, signed.signature.value, key), 'kav-1 verifySig');
check(rd('kav-1/signature.hex').trim() === signed.signature.value, 'kav-1 signature.hex == signature.value');
check(derToCompact(bin('kav-1/signature.der')) === signed.signature.value && lowS(signed.signature.value), 'kav-1 signature.der (strict DER) == signature.value, low-S');
{
    const pj = pemJwk('kav-1/pub.pem'), tk = js('kav-1/test-key.json');
    const d = crypto.createHash('sha256').update(PIN.kav1Label, 'utf8').digest();
    const derived = crypto.createPrivateKey({ key: { kty: 'EC', crv: 'secp256k1', d: d.toString('base64url'), x: key.x, y: key.y }, format: 'jwk' });
    const dpub = crypto.createPublicKey(derived).export({ format: 'jwk' });
    check(tk.label === PIN.kav1Label && tk.privateKeyHex === d.toString('hex') && tk.privateJwk.d === d.toString('base64url')
        && dpub.x === key.x && dpub.y === key.y && pj.x === key.x && pj.y === key.y,
        'kav-1 PINNED: test key == sha256(published label); pub.pem == test-key.json publicJwk');
    check(sha256(bin('kav-1/message.bin')) === PIN.kav1MsgSha256 && rd('kav-1/message.sha256').trim() === PIN.kav1MsgSha256 && signed.signature.value === PIN.kav1Sig,
        'kav-1 PINNED: message sha256 and signature match the published known answers');
    check(c.canonicalizeJSON(js('kav-1/payload.json')) === rd('kav-1/message.bin'), 'kav-1 message.bin == JCS(payload.json)');
    check(sigShape(signed.signature, true) && signed.signature.signer === 'did:example:kav-1-signer', 'kav-1 signed.json signature block shape');
    const g = c.generateJwk(new Uint8Array(d)), same = (a, b) => sameKeys(a, Object.keys(b).sort()) && Object.keys(a).every(f => a[f] === b[f]);
    check(sameKeys(tk, ['WARNING', 'label', 'privateJwk', 'privateKeyHex', 'publicJwk']) && same(g.privateJwk, tk.privateJwk) && same(g.publicJwk, tk.publicJwk) && same(tk.publicJwk, key),
        'kav-1 test-key.json is exactly that key (private + public JWK, no extra fields)');
    const m = bin('kav-1/message.bin'), t = bin('kav-1/message-tampered.bin');
    check(m.length === t.length && [...m].filter((b, i) => b !== t[i]).length === 1
        && !crypto.verify('sha256', t, { key: crypto.createPublicKey(rd('kav-1/pub.pem')), dsaEncoding: 'der' }, bin('kav-1/signature.der')),
        'kav-1 message-tampered.bin: exactly one byte changed, signature rejects it');
}

// mdip-challenge-1
const dids = js('mdip-challenge-1/dids.json');
const op = k => js(`mdip-challenge-1/${k}.op.json`);
const keys = { [dids['verifier-agent']]: op('verifier-agent').publicJwk, [dids['responder-agent']]: op('responder-agent').publicJwk };
for (const k of ['verifier-agent', 'challenge', 'responder-agent', 'response']) {
    const o = op(k);
    check(c.canonicalizeJSON(unsigned(o)) === rd(`mdip-challenge-1/${k}.message.bin`), `${k} message.bin == JCS(op minus signature)`);
    check(c.hashJSON(unsigned(o)) === o.signature.hash, `${k} signature.hash`);
    // agent create ops are self-signed with their own publicJwk (no signer DID yet); assets by their controller
    const signer = o.mdip.type === 'agent' ? (k === 'verifier-agent' ? dids['verifier-agent'] : dids['responder-agent']) : o.controller;
    check(c.verifySig(o.signature.hash, o.signature.value, o.mdip.type === 'agent' ? o.publicJwk : keys[signer]), `${k} signed by ${signer === dids['verifier-agent'] ? 'verifier' : 'responder'} key`);
    check(derToCompact(bin(`mdip-challenge-1/${k}.sig.der`)) === o.signature.value && lowS(o.signature.value), `${k} sig.der (strict DER) == signature.value, low-S`);
    check(c.canonicalizeJSON(o) === rd(`mdip-challenge-1/${k}.signed-op.bin`), `${k} signed-op.bin == JCS(op)`);
    check(dids[k] === PIN['mdip-challenge-1'][k] && dids[k] === didFromOp(c.canonicalizeJSON(o)), `${k} DID == CID(sha256(JCS(signed op))) == PINNED`);
    check(sigShape(o.signature, o.mdip.type !== 'agent') && (o.mdip.type === 'agent' || o.signature.signer === o.controller), `${k} signature block shape, signer == controller`);
    check(signedOk(o), `${k} created <= signature.signed <= created + 60 s`);
}
for (const k of ['verifier-agent', 'responder-agent']) {
    const jwk = pemJwk(`mdip-challenge-1/${k}.pub.pem`);
    check(jwk.x === op(k).publicJwk.x && jwk.y === op(k).publicJwk.y, `${k}.pub.pem == publicJwk in its op`);
}
check(sameKeys(dids, DIDNAMES), 'mdip-challenge-1 dids.json has exactly the four names');
const ch = op('challenge'), re = op('response'), vr = js('mdip-challenge-1/verify-response.json');
check(ch.controller === dids['verifier-agent'], 'challenge controller == verifier DID (binds verifier)');
check(re.controller === dids['responder-agent'] && re.data.encrypted.sender === re.controller, 'response controller == encrypted.sender == responder DID');
check(checkResponseExpiry(ch.mdip.validUntil, re.mdip.validUntil).ok, 'response validUntil <= challenge validUntil + 2 h (expiry)');
// verify-response.json is what the verifier recorded; the payload is encrypted to a private key, so this is
// NOT an offline proof of the binding (mdip-challenge-2 is). It only checks the recorded result is consistent.
check(typeof vr.responseNonce === 'string' && /^[A-Za-z0-9_-]+$/.test(vr.responseNonce) && vrExact(vr, dids, vr.responseNonce, {}), 'recorded verify-response.json is consistent and exact (challenge, responder, match=true, responseNonce; not re-derivable offline)');

// mdip-challenge-2: PUBLIC TEST verifier key -> decrypt the response and check the binding offline
{
    const d = 'mdip-challenge-2';
    const dids2 = js(`${d}/dids.json`), o2 = k => js(`${d}/${k}.op.json`), tv = js(`${d}/test-verifier.json`);
    const ch2 = o2('challenge'), re2 = o2('response'), resp = o2('responder-agent'), ver = o2('verifier-agent');
    check(JSON.stringify(tv.publicJwk) === JSON.stringify(ver.publicJwk) && tv.did === dids2['verifier-agent'], `${d} test-verifier.json key == verifier-agent op key`);
    {
        const pk = crypto.createPrivateKey(rd(`${d}/verifier-agent.PUBLIC-TEST-KEY.priv.pem`)).export({ format: 'jwk' });
        check(pk.d === tv.privateJwk.d && pk.x === ver.publicJwk.x && pk.y === ver.publicJwk.y && tv.privateJwk.x === pk.x && tv.privateJwk.y === pk.y,
            `${d} PUBLIC-TEST-KEY.priv.pem == test-verifier.json privateJwk == verifier-agent op key`);
        // the published label -> mnemonic -> HD key -> the verifier's key (anyone can re-derive the PUBLIC TEST wallet)
        const m = bip39.entropyToMnemonic(crypto.createHash('sha256').update(tv.label, 'utf8').digest().subarray(0, 16));
        const kp = c.generateJwk(c.generateHDKey(tv.mnemonic).derive(tv.derivationPath).privateKey);
        check(m === tv.mnemonic && tv.derivationPath === "m/44'/0'/0'/0/0" && ['x', 'y', 'd'].every(f => kp.privateJwk[f] === tv.privateJwk[f] && pk[f] === tv.privateJwk[f])
            && sameKeys(tv, ['WARNING', 'derivationPath', 'did', 'label', 'mnemonic', 'mnemonicEntropy', 'privateJwk', 'publicJwk']) && tv.mnemonicEntropy === 'first 16 bytes of sha256(label)',
            `${d} test-verifier.json: label -> mnemonic -> m/44'/0'/0'/0/0 == verifier key == .priv.pem`);
    }
    check(sameKeys(dids2, DIDNAMES), `${d} dids.json has exactly the four names`);
    for (const k of ['verifier-agent', 'challenge', 'responder-agent', 'response']) {
        const o = o2(k);
        check(c.canonicalizeJSON(unsigned(o)) === rd(`${d}/${k}.message.bin`) && c.canonicalizeJSON(o) === rd(`${d}/${k}.signed-op.bin`), `${d} ${k} JCS bytes`);
        check(c.hashJSON(unsigned(o)) === o.signature.hash, `${d} ${k} signature.hash == sha256(JCS(op minus signature))`);
        const expectSigner = k === 'challenge' ? dids2['verifier-agent'] : k === 'response' ? dids2['responder-agent'] : undefined;
        check(o.signature.signer === expectSigner && (expectSigner === undefined || o.controller === expectSigner), `${d} ${k} signer == controller (${expectSigner ? 'asset' : 'self-signed agent'})`);
        check(c.verifySig(o.signature.hash, o.signature.value, o.mdip.type === 'agent' ? o.publicJwk : (expectSigner === dids2['verifier-agent'] ? ver : resp).publicJwk), `${d} ${k} signature`);
        check(dids2[k] === PIN[d][k] && dids2[k] === didFromOp(c.canonicalizeJSON(o)), `${d} ${k} DID == CID(sha256(JCS(signed op))) == PINNED`);
        check(derToCompact(bin(`${d}/${k}.sig.der`)) === o.signature.value && lowS(o.signature.value), `${d} ${k} sig.der (strict DER) == signature.value, low-S`);
        check(sigShape(o.signature, !!expectSigner), `${d} ${k} signature block shape`);
        check(signedOk(o), `${d} ${k} created <= signature.signed <= created + 60 s`);
    }
    for (const k of ['verifier-agent', 'responder-agent']) {
        const jwk = crypto.createPublicKey(rd(`${d}/${k}.pub.pem`)).export({ format: 'jwk' });
        check(jwk.x === o2(k).publicJwk.x && jwk.y === o2(k).publicJwk.y, `${d} ${k}.pub.pem == publicJwk in its op`);
    }
    check(fs.readFileSync(path.join(dir, `${d}/response.cipher_receiver.bin`)).toString('base64url') === re2.data.encrypted.cipher_receiver, `${d} response.cipher_receiver.bin == signed op's cipher_receiver`);
    const pt = c.decryptMessage(resp.publicJwk, tv.privateJwk, re2.data.encrypted.cipher_receiver);
    check(pt === rd(`${d}/response.plaintext.json`), `${d} @mdip/cipher decrypt == response.plaintext.json`);
    // exact shape keymaster writes: one "challenge" key, so no JSON parser can read a different binding
    const PTRE = /^\{"response":\{"challenge":"did:mdip:z[1-9A-HJ-NP-Za-km-z]+","credentials":\[\],"requested":0,"fulfilled":0,"match":true,"responseNonce":"[A-Za-z0-9_-]+"\}\}$/;
    check(PTRE.test(pt) && JSON.parse(pt).response.challenge === dids2.challenge, `${d} BINDING: response.challenge == challenge DID (exact plaintext shape, one challenge key)`);
    check(ch2.controller === dids2['verifier-agent'] && re2.controller === dids2['responder-agent'] && re2.data.encrypted.sender === re2.controller, `${d} controllers, encrypted.sender`);
    const vr2 = js(`${d}/verify-response.json`);
    check(vrExact(vr2, dids2, JSON.parse(pt).response.responseNonce, { expiry: { ok: true } }), `${d} verify-response.json agrees with the decrypted response (exact)`);
    check(checkResponseExpiry(ch2.mdip.validUntil, re2.mdip.validUntil).ok, `${d} expiry (response <= challenge + 2 h)`);
}
// Every byte of every vector dir: strict SHA256SUMS (same rules as verify-openssl.sh's sumcheck), the .json
// files in the exact layout the generators write (JCS key order, 2-space indent, one trailing newline), each
// PEM a single canonical block, and every human-readable file equal to what the signed/derived bytes say.
{
    const sortKeys = v => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v;
    for (const d of ['kav-1', 'mdip-challenge-1', 'mdip-challenge-2']) {
        const lines = rd(`${d}/SHA256SUMS`).split('\n'), last = lines.pop();
        const listed = new Map(), entries = fs.readdirSync(path.join(dir, d)).filter(f => f !== 'SHA256SUMS');
        let okSums = last === '' && lines.length > 0;
        for (const l of lines) {
            const m = /^([0-9a-f]{64}) [ *]([A-Za-z0-9][A-Za-z0-9._-]*)$/.exec(l);
            if (!m || m[2] === 'SHA256SUMS' || listed.has(m[2])) { okSums = false; continue; }
            listed.set(m[2], m[1]);
        }
        for (const f of entries) {
            const st = fs.lstatSync(path.join(dir, d, f));
            if (!st.isFile() || listed.get(f) !== sha256(bin(`${d}/${f}`))) okSums = false;
        }
        check(okSums && listed.size === entries.length, `${d} SHA256SUMS strict: every entry (dotfiles too) a listed, matching regular file, nothing extra`);
        for (const f of entries.filter(f => f.endsWith('.json') && f !== 'response.plaintext.json')) {   // plaintext: exact decrypted bytes, checked below
            check(rd(`${d}/${f}`) === JSON.stringify(sortKeys(js(`${d}/${f}`)), null, 2) + '\n', `${d} ${f} in generator layout (JCS key order, 2-space indent)`);
        }
        for (const f of entries.filter(f => f.endsWith('.pem'))) {
            const priv = f.endsWith('.priv.pem'), k = priv ? crypto.createPrivateKey(rd(`${d}/${f}`)) : crypto.createPublicKey(rd(`${d}/${f}`));
            check(k.export(priv ? { type: 'pkcs8', format: 'pem' } : { type: 'spki', format: 'pem' }) === rd(`${d}/${f}`), `${d} ${f} is one canonical PEM block`);
        }
    }
    const sgn = js('kav-1/signed.json'), tk = js('kav-1/test-key.json');
    check(JSON.stringify(sgn) === JSON.stringify(sortKeys({ ...js('kav-1/payload.json'), signature: { hash: PIN.kav1MsgSha256, signed: PIN.kav1Signed, signer: PIN.kav1Signer, value: PIN.kav1Sig } })),
        'kav-1 signed.json == payload.json + PINNED signature {hash, signed, signer, value}, nothing else');
    check(tk.WARNING === 'PUBLIC TEST KEY - private part is published on purpose; never use it' && JSON.stringify(Object.keys(tk)) === '["WARNING","label","privateJwk","privateKeyHex","publicJwk"]'
        && JSON.stringify(tk.publicJwk) === JSON.stringify({ crv: 'secp256k1', kty: 'EC', x: tk.publicJwk.x, y: tk.publicJwk.y })
        && JSON.stringify(tk.privateJwk) === JSON.stringify({ crv: 'secp256k1', d: tk.privateJwk.d, kty: 'EC', x: tk.publicJwk.x, y: tk.publicJwk.y }), 'kav-1 test-key.json has exactly the expected members (WARNING pinned)');
    check(rd('kav-1/message.sha256') === PIN.kav1MsgSha256 + '\n' && rd('kav-1/signature.hex') === PIN.kav1Sig + '\n' && sha256(bin('kav-1/message-tampered.bin')) === PIN.kav1TamperedSha256,
        'kav-1 message.sha256 / signature.hex exact bytes; message-tampered.bin PINNED');
    for (const d of ['mdip-challenge-1', 'mdip-challenge-2']) {
        check(JSON.stringify(js(`${d}/dids.json`)) === JSON.stringify(sortKeys(PIN[d])), `${d} dids.json == the 4 pinned DIDs, nothing else`);
    }
    const vr1 = { challenge: PIN['mdip-challenge-1'].challenge, credentials: [], fulfilled: 0, match: true, requested: 0, responder: PIN['mdip-challenge-1']['responder-agent'], responseNonce: PIN.ch1Nonce, vps: [] };
    check(JSON.stringify(js('mdip-challenge-1/verify-response.json')) === JSON.stringify(vr1), 'mdip-challenge-1 verify-response.json == recorded result exactly (pinned nonce)');
    const d = 'mdip-challenge-2', pt = rd(`${d}/response.plaintext.json`), nonce = JSON.parse(pt).response?.responseNonce;
    check(typeof nonce === 'string' && /^[A-Za-z0-9_-]+$/.test(nonce)
        && pt === JSON.stringify({ response: { challenge: PIN[d].challenge, credentials: [], requested: 0, fulfilled: 0, match: true, responseNonce: nonce } }),
        `${d} plaintext is exactly {response:{challenge, credentials:[], requested 0, fulfilled 0, match true, responseNonce}} (no extra or duplicate member)`);
    const vr2 = { challenge: PIN[d].challenge, credentials: [], expiry: { ok: true }, fulfilled: 0, match: true, requested: 0, responder: PIN[d]['responder-agent'], responseNonce: nonce, vps: [] };
    check(JSON.stringify(js(`${d}/verify-response.json`)) === JSON.stringify(vr2), `${d} verify-response.json == decrypted response + responder, exactly`);
    // the PUBLIC TEST verifier wallet: label -> bip39 entropy -> mnemonic -> HD key at derivationPath -> the verifier DID's key
    const tv = js(`${d}/test-verifier.json`);
    const mn = bip39.entropyToMnemonic(crypto.createHash('sha256').update(PIN.ch2Label, 'utf8').digest().subarray(0, 16));
    const kp = c.generateJwk(c.generateHDKey(mn).derive("m/44'/0'/0'/0/0").privateKey);
    const ver = js(`${d}/verifier-agent.op.json`).publicJwk;
    check(tv.WARNING === 'PUBLIC TEST VERIFIER - wallet mnemonic and private key are published on purpose; never use them' && tv.label === PIN.ch2Label && tv.mnemonicEntropy === 'first 16 bytes of sha256(label)' && tv.mnemonic === mn && tv.derivationPath === "m/44'/0'/0'/0/0"
        && tv.did === PIN[d]['verifier-agent'] && JSON.stringify(tv.privateJwk) === JSON.stringify(sortKeys(kp.privateJwk)) && JSON.stringify(tv.publicJwk) === JSON.stringify(sortKeys(kp.publicJwk))
        && kp.publicJwk.x === ver.x && kp.publicJwk.y === ver.y
        && JSON.stringify(Object.keys(tv)) === '["WARNING","derivationPath","did","label","mnemonic","mnemonicEntropy","privateJwk","publicJwk"]',
        `${d} test-verifier.json: bip39(sha256(label)[0:16]) == mnemonic -> ${tv.derivationPath} key == privateJwk == verifier-agent op key`);
}
// expiry cases (same table verify-openssl.sh uses; columns separated by "|")
let rows = 0;
for (const line of rd('expiry-cases.txt').split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const [cv, rv, want, note] = line.split('|').map(x => x.trim());
    const got = checkResponseExpiry(cv === '-' ? undefined : cv, rv === '-' ? undefined : rv).ok ? 'accept' : 'reject';
    check(got === want, `expiry case: ${note} -> ${got}`); rows++;
}
check(rows > 0, `expiry table: all ${rows} rows run`);
// "neither already expired" (the `now` argument, epoch ms); not in the table because it depends on the clock
{
    const C = '2026-10-26T17:52:16.038Z', R = '2026-10-26T17:52:16.000Z', t = Date.parse(R);
    check(checkResponseExpiry(C, R, t - 1).ok, 'now: both still valid 1 ms before the response expires -> accept');
    check(!checkResponseExpiry(C, R, t).ok, 'now: response expiring exactly now -> reject');
    check(!checkResponseExpiry(C, C, Date.parse(C) + 1).ok, 'now: challenge already expired -> reject');
    // stock keymaster skew: response expires 4.2 s AFTER the challenge (both defaults are +1 h)
    const S = '2026-10-26T17:52:20.238Z';
    check(checkResponseExpiry(C, S, Date.parse(C) - 1).ok, 'now: stock keymaster response 4.2 s past the challenge, both still valid -> accept');
    check(!checkResponseExpiry(C, S, Date.parse(C)).ok, 'now: stock keymaster response outlives its challenge, challenge expired -> reject');
    check(!checkResponseExpiry(C, S, Date.parse(C) + 1000).ok, 'now: inside the response\'s extra seconds but after the challenge expired -> reject');
    check(!checkResponseExpiry(C, '2099-01-01T00:00:00Z', Date.parse(C) - 1).ok, 'now: far-future response (2099) -> reject even though both unexpired');
    check(!checkResponseExpiry(C, R, NaN).ok && !checkResponseExpiry(C, R, 'soon').ok, 'now: non-numeric now -> reject (fail closed)');
}
console.log(fail ? 'VECTORS FAILED' : 'ALL VECTORS OK');
process.exit(fail);
