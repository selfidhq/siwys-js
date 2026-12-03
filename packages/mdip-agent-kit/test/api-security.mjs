// Live-gatekeeper security tests for the JS API (reviewer D, 0.1.5). Each case is an attack or misuse
// that keymaster 2.2.0 alone accepts; the kit must reject it. Prints "API SECURITY OK" on success.
// Usage (from e2e.sh): MDIP_GATEKEEPER_URL=... node test/api-security.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openAgent, waitForDid, checkResponseExpiry, checkCredentialValidity, createKeymaster, SELF_PUBLIC_PROFILE_SCHEMA as S } from '../src/index.js';

let failed = 0;
const ok = (cond, label) => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`); if (!cond) failed++; };
const throws = async (fn, re, label) => { try { await fn(); ok(false, `${label} (did not throw)`); } catch (e) { ok(re.test(e.message), `${label}: ${e.message}`); } };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mdip-api-sec-'));
const mk = (n) => openAgent({ home: path.join(root, n), name: `mdip-kit-test-${n}`, create: true });
try {
    const V = await mk('verifier'), R = await mk('responder'), Z = await mk('impostor');
    const owned = async () => (await V.keymaster.fetchIdInfo()).owned?.length ?? 0;

    // 1. replay across challenges: a response to challenge A must not verify as an answer to B
    const A = await V.createChallenge({}), B = await V.createChallenge({});
    const rA = await R.respondToChallenge(A); await waitForDid(V.keymaster, rA);
    ok((await V.verifyResponse(rA, { challenge: A })).match === true, 'response verifies against its own challenge');
    const rp = await V.verifyResponse(rA, { challenge: B });
    ok(rp.match === false && rp.checks.some(c => /not the expected/.test(c)), 'response to A rejected when B expected (replay)');

    // 2. expiry. (a) a forged far-future response (challenge + 1 day): match false AND no receipt published
    const prof = await R.selfAttestPublicProfile('mdip-kit-test responder (throwaway)');
    const C = await V.createChallenge({ credentials: [{ schema: S, issuers: [R.did] }] });
    const cVU = (await V.resolve(C)).mdip.validUntil;
    const late = await R.keymaster.createResponse(C, { validUntil: new Date(Date.parse(cVU) + 86400e3).toISOString() });
    await waitForDid(V.keymaster, late);
    const before = await owned();
    const lr = await V.verifyResponse(late, { challenge: C });
    ok(lr.match === false && lr.checks.some(c => /more than 2 h later/.test(c)) && (await owned()) === before, 'far-future response (challenge + 1 day): match false and no receipt published');
    //    (b) stock keymaster interop: createResponse with NO validUntil gives now + 1 h, i.e. a few seconds AFTER
    //    the challenge's created + 1 h. Both still valid now, so it must match (page wallets / Snaps / Homies)
    await new Promise(r => setTimeout(r, 1500));   // like a real responder: answer a moment after the challenge
    const stock = await R.keymaster.createResponse(C); await waitForDid(V.keymaster, stock);
    const sVU = (await V.resolve(stock)).mdip.validUntil;
    ok(Date.parse(sVU) > Date.parse(cVU), `stock keymaster response expires after its challenge (${sVU} > ${cVU})`);
    const sv = await V.verifyResponse(stock, { challenge: C, publish: false });
    ok(sv.match === true && sv.expiry.ok === true, `stock keymaster response (uncapped, +${(Date.parse(sVU) - Date.parse(cVU)) / 1000} s) accepted while both unexpired`);
    const good = await R.respondToChallenge(C); await waitForDid(V.keymaster, good);
    ok((await V.resolve(good)).mdip.validUntil === cVU, 'kit respond still caps at exactly the challenge validUntil');
    const b2 = await owned();
    ok((await V.verifyResponse(good, { challenge: C })).match === true && (await owned()) === b2 + 1, 'valid response: match true and exactly one receipt published');
    //    (c) true expiry: a stock response to a short challenge must NOT match once the challenge has expired,
    //    even though the response itself (now + 1 h) has not
    const SC = await V.createChallenge({}, { validUntil: new Date(Date.now() + 6000).toISOString() });
    const sr = await R.keymaster.createResponse(SC); await waitForDid(V.keymaster, sr);
    ok((await V.verifyResponse(sr, { challenge: SC, publish: false })).match === true, 'stock response to a short challenge matches before the challenge expires');
    await new Promise(r => setTimeout(r, 7000));
    const b2c = await owned();
    let srv; try { srv = await V.verifyResponse(sr, { challenge: SC }); } catch (e) { srv = { match: false, threw: e.message }; }
    ok(srv.match === false && (srv.threw !== undefined || srv.checks.some(c => /challenge expired/.test(c))) && (await owned()) === b2c, `expired challenge rejected though the stock response is unexpired (${srv.threw ?? srv.checks.join('; ')})`);

    // 3. impersonation: Z presents R's publicly revealed Public Profile as its own
    const vcObj = (await Z.resolve(R.did)).didDocumentData.manifest[prof.credentialDid];
    const vu = new Date(Date.parse(cVU) - 1000).toISOString();
    const vp = await Z.keymaster.encryptMessage(JSON.stringify(vcObj), V.did, { includeHash: true, validUntil: vu });
    const forged = await Z.keymaster.encryptJSON({ response: { challenge: C, credentials: [{ vc: prof.credentialDid, vp }], requested: 1, fulfilled: 1, match: true, responseNonce: 'x' } }, V.did, { validUntil: vu });
    await waitForDid(V.keymaster, forged);
    const fr = await V.verifyResponse(forged, { challenge: C, publish: false });
    ok(fr.match === false && fr.checks.some(c => /not the responder/.test(c)), "impostor presenting someone else's credential rejected");

    // 4. expired credential presented: keymaster matches it, kit must not
    const shortVc = await V.issueCredential(S, R.did, { publicName: 'short-lived' }, { validUntil: new Date(Date.now() + 3000).toISOString() });
    await waitForDid(R.keymaster, shortVc);
    ok(await R.acceptCredential(shortVc), 'short-lived credential accepted');
    ok(!(await R.resolve(shortVc)).mdip.validUntil, 'credential validUntil does not make the credential DID itself ephemeral');
    await new Promise(r => setTimeout(r, 4000));
    ok((await R.findCredentials({ schema: S, issuer: V.did })).length === 0, 'findCredentials drops the expired credential');
    const E = await V.createChallenge({ credentials: [{ schema: S, issuers: [V.did] }] });
    const er = await R.respondToChallenge(E); await waitForDid(V.keymaster, er);
    const ev = await V.verifyResponse(er, { challenge: E, publish: false });
    ok(ev.match === false && ev.checks.some(c => /credential expired/.test(c)), 'presenting an expired credential rejected');

    // 5. challenge not created by this agent (Z's challenge, response hand-encrypted to V)
    const ZC = await Z.createChallenge({});
    const zr = await R.keymaster.encryptJSON({ response: { challenge: ZC, credentials: [], requested: 0, fulfilled: 0, match: true, responseNonce: 'y' } }, V.did, { validUntil: (await Z.resolve(ZC)).mdip.validUntil });
    await waitForDid(V.keymaster, zr);
    const zv = await V.verifyResponse(zr, { publish: false });
    ok(zv.match === false && zv.checks.some(c => /not created by this agent/.test(c)), "response to someone else's challenge rejected");

    // 6. API misuse fails loudly instead of creating unverifiable DIDs
    await throws(() => V.createChallenge({}, { validUntil: 'Tue, 27 Oct 2026 10:00:00 GMT' }), /strict RFC 3339/, 'createChallenge rejects non-RFC 3339 validUntil');
    await throws(() => V.createChallenge({}, { validUntil: '2000-01-01T00:00:00Z' }), /not in the future/, 'createChallenge rejects past validUntil');
    await throws(() => R.respondToChallenge(A, { validUntil: '2099-01-01T00:00:00Z' }), /later than the challenge/, 'respondToChallenge rejects validUntil past the challenge');
    await throws(() => R.respondToChallenge(A, { validUntil: '2099-01-01 00:00:00' }), /strict RFC 3339/, 'respondToChallenge rejects non-RFC 3339 validUntil');
    await throws(() => R.respondToChallenge(A, { validDays: true }), /positive number/, 'validDays:true rejected');
    await throws(() => V.issueCredential(S, R.did, { publicName: 'x' }, { validUntil: 'tomorrow' }), /strict RFC 3339/, 'issueCredential rejects non-RFC 3339 validUntil');
    const noCap = await V.createChallenge({}, { validUntil: '9999-12-31T23:59:59.999Z' });
    ok(/^9999-12-31T23:59:59\.999Z$/.test(await R.responseValidUntil(noCap, 1e9)), 'huge validDays clamps to year 9999 (stays RFC 3339)');

    // 7. pure-function fail-closed edges
    for (const bad of [null, '', true, '1', NaN, Infinity]) ok(!checkResponseExpiry('2099-01-01T00:00:00Z', '2099-01-01T00:00:00Z', bad).ok, `checkResponseExpiry now=${String(bad) || "''"} fails closed`);
    ok(checkResponseExpiry('2099-01-01T00:00:00Z', '2099-01-01T00:00:00Z', new Date()).ok, 'checkResponseExpiry accepts now as Date');
    {   // stock keymaster skew vs true expiry, pure function with a fixed now
        const c = '2026-10-26T16:41:19.930Z', t = Date.parse(c);
        ok(checkResponseExpiry(c, '2026-10-26T16:41:24.112Z', t - 60e3).ok, 'skew: response 4.2 s after challenge, both unexpired -> ok');
        ok(checkResponseExpiry(c, '2026-10-26T17:41:19.930Z', t - 60e3).ok, 'skew: response 1 h after challenge (keymaster default), both unexpired -> ok');
        ok(!checkResponseExpiry(c, '2026-10-26T16:41:24.112Z', t).ok, 'skew: challenge expired exactly now -> rejected');
        ok(!checkResponseExpiry(c, '2026-10-26T17:41:19.930Z', t + 1800e3).ok, 'skew: challenge expired 30 min ago, response still valid -> rejected');
        ok(!checkResponseExpiry(c, '2026-10-26T16:41:19.929Z', t - 1).ok, 'response expired before now -> rejected');
        ok(!checkResponseExpiry(c, '2026-10-26T18:41:19.931Z', t - 60e3).ok && !checkResponseExpiry(c, '2099-01-01T00:00:00Z', t - 60e3).ok, 'far future (2 h + 1 ms, 2099) -> rejected');
        ok(!checkResponseExpiry(c, undefined, t - 60e3).ok, 'missing response validUntil when challenge has one -> rejected');
    }
    ok(!checkCredentialValidity({ validFrom: '2999-01-01T00:00:00Z' }).ok && !checkCredentialValidity({ validUntil: '2000-01-01T00:00:00Z' }).ok && !checkCredentialValidity({ validUntil: '2099-01-01' }).ok && checkCredentialValidity({}).ok, 'checkCredentialValidity window + strictness');

    // 9. copied response (reviewer A): Z republishes R's public response asset under Z's own control. keymaster
    //    decrypts it with R's key (encrypted.sender) yet reports Z as responder: Z "answers" a challenge it never saw
    const cc = await V.createChallenge({});
    const cr = await R.respondToChallenge(cc); await waitForDid(Z.keymaster, cr);
    const crDoc = await Z.resolve(cr);
    const copy = await Z.keymaster.createAsset(crDoc.didDocumentData, { validUntil: crDoc.mdip.validUntil });
    await waitForDid(V.keymaster, copy);
    const b9 = await owned();
    const cv = await V.verifyResponse(copy, { challenge: cc });
    ok(cv.match === false && cv.responder === Z.did && cv.checks.some(c => /copied response/.test(c)) && (await owned()) === b9, 'copied response (controller != encrypting sender) rejected, no receipt published');
    ok((await V.verifyResponse(cr, { challenge: cc, publish: false })).match === true, 'the original response still verifies');

    // 8. a down gatekeeper fails fast instead of hanging forever
    const t0 = Date.now();
    await throws(() => createKeymaster({ gatekeeperUrl: 'http://127.0.0.1:9', walletDir: path.join(root, 'down'), passphrase: 'x', waitSeconds: 3 }), /not ready after 3s/, 'unreachable gatekeeper throws');
    ok(Date.now() - t0 < 20000, 'unreachable gatekeeper fails within bounded time');
} finally {
    fs.rmSync(root, { recursive: true, force: true });
}
if (failed) { console.log(`API SECURITY FAILED (${failed})`); process.exit(1); }
console.log('API SECURITY OK'); process.exit(0);
