// mdip-agent-kit: give an AI agent its own did:mdip identity (Keychain MDIP / SELF network).
// Library entry point. All secrets live in files under MDIP_HOME with mode 600; nothing here
// ever logs a passphrase or recovery phrase.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import Keymaster from '@mdip/keymaster';
import WalletJson from '@mdip/keymaster/wallet/json';
import GatekeeperClient from '@mdip/gatekeeper/client';
import CipherNode from '@mdip/cipher/node';

/** Default lifetime of a challenge response (keymaster defaults to 1 hour). */
export const DEFAULT_RESPONSE_VALID_DAYS = 7;

/** SELF's official "Public Profile" molecule template (schema: { publicName: string }). */
export const SELF_PUBLIC_PROFILE_SCHEMA = 'did:mdip:z3v8AuagfG89zr9aGxfxub4wRAd15qJs6u9C5jQPgrqC1YRHF67';
export const SELF_EXPLORER_API = 'https://explorer.selfid.com/api/did/';
export const DEFAULTS = {
    gatekeeperUrl: 'http://localhost:4224',
    registry: 'hyperswarm',   // the public MDIP P2P registry SELF reads
    didPrefix: 'did:mdip',    // SELF network prefix (Keychain repo default is did:test!)
};

/** Resolve configuration from explicit options, then env, then defaults. */
export function loadConfig(opts = {}) {
    const home = path.resolve(opts.home || process.env.MDIP_HOME || path.join(os.homedir(), '.mdip-agent'));
    return {
        home,
        name: opts.name || process.env.MDIP_AGENT_NAME || 'agent',
        gatekeeperUrl: opts.gatekeeperUrl || process.env.MDIP_GATEKEEPER_URL || DEFAULTS.gatekeeperUrl,
        registry: opts.registry || process.env.MDIP_REGISTRY || DEFAULTS.registry,
        didPrefix: opts.didPrefix || process.env.MDIP_DID_PREFIX || DEFAULTS.didPrefix,
        paths: {
            wallet: path.join(home, 'wallet.json'),
            passphrase: path.join(home, 'secrets', 'passphrase'),
            recoveryPhrase: path.join(home, 'secrets', 'recovery-phrase.txt'),
            backups: path.join(home, 'backups'),
            state: path.join(home, 'state.json'),
        },
    };
}

function ensurePrivateDir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.chmodSync(dir, 0o700);
}

function writeSecret(file, contents) {
    ensurePrivateDir(path.dirname(file));
    fs.writeFileSync(file, contents, { mode: 0o600 });
    fs.chmodSync(file, 0o600);
}

function readState(cfg) {
    try { return JSON.parse(fs.readFileSync(cfg.paths.state, 'utf8')); } catch { return {}; }
}

function writeState(cfg, patch) {
    const next = { ...readState(cfg), ...patch, updatedAt: new Date().toISOString() };
    fs.writeFileSync(cfg.paths.state, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
    return next;
}

/** Poll until a DID resolves (fresh operations are processed asynchronously by the gatekeeper). */
export async function waitForDid(keymaster, did, { timeoutMs = 60000, intervalMs = 1000 } = {}) {
    const end = Date.now() + timeoutMs;
    for (;;) {
        try { const doc = await keymaster.resolveDID(did); if (doc?.didDocument?.id) return doc; } catch { /* not yet */ }
        if (Date.now() > end) throw new Error(`DID ${did} not resolvable after ${timeoutMs} ms`);
        await new Promise(r => setTimeout(r, intervalMs));
    }
}

/** Build a Keymaster bound to a wallet directory and passphrase. Low-level; prefer openAgent(). */
export async function createKeymaster({ gatekeeperUrl, walletDir, passphrase, registry = DEFAULTS.registry, didPrefix = DEFAULTS.didPrefix, wait = true, waitSeconds = 60 }) {
    const gatekeeper = new GatekeeperClient();
    // Bounded wait (the client's own default retries forever, so a down gatekeeper would hang the agent).
    const intervalSeconds = 3, maxRetries = Math.max(1, Math.ceil(Number(waitSeconds) / intervalSeconds) || 1);
    await gatekeeper.connect({ url: gatekeeperUrl, waitUntilReady: wait, intervalSeconds, maxRetries, chatty: false });
    if (wait && !(await gatekeeper.isReady())) {
        throw new Error(`Gatekeeper at ${gatekeeperUrl} not ready after ${waitSeconds}s (is it running? see scripts/run-local-node.sh)`);
    }
    ensurePrivateDir(walletDir);
    const wallet = new WalletJson('wallet.json', walletDir);
    return new Keymaster({ gatekeeper, wallet, cipher: new CipherNode(), defaultRegistry: registry, didPrefix, passphrase });
}

/**
 * Strict RFC 3339 timestamp -> exact epoch nanoseconds (BigInt), or null if not accepted (fail closed).
 * Accepted: YYYY-MM-DDTHH:MM:SS[.1-9 digits](Z|+hh:mm|-hh:mm), uppercase T and Z, a real calendar date,
 * hour 00-23, minute/second 00-59, offset hours 00-23. Rejected: lowercase t/z, a space separator,
 * no zone, +hhmm without colon, leap second :60, 24:00, Feb 30, expanded years, RFC 2822 dates, etc.
 * Same grammar and arithmetic as tns() in vectors/verify-openssl.sh, so both give identical verdicts.
 */
export function parseTimestampNs(t) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?(Z|([+-])(\d{2}):(\d{2}))$/.exec(typeof t === 'string' ? t : '');
    if (!m) return null;
    const [Y, M, D, h, mi, s] = m.slice(1, 7).map(Number);
    const dim = [31, (Y % 4 === 0 && Y % 100 !== 0) || Y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (M < 1 || M > 12 || D < 1 || D > dim[M - 1] || h > 23 || mi > 59 || s > 59) return null;
    let off = 0;
    if (m[8] !== 'Z') {
        const oh = Number(m[10]), om = Number(m[11]);
        if (oh > 23 || om > 59) return null;
        off = (m[9] === '-' ? -1 : 1) * (oh * 3600 + om * 60);
    }
    // days since 1970-01-01 (proleptic Gregorian, H. Hinnant's days_from_civil); not Date.UTC, which maps years 0-99 to 19xx
    const y = M <= 2 ? Y - 1 : Y, era = Math.floor(y / 400), yoe = y - era * 400;
    const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + Math.floor((153 * (M + (M > 2 ? -3 : 9)) + 2) / 5) + D - 1;
    const sec = BigInt(era * 146097 + doe - 719468) * 86400n + BigInt(h * 3600 + mi * 60 + s - off);
    return sec * 1000000000n + BigInt((m[7] || '').padEnd(9, '0'));
}

// epoch-ms `now` -> ns BigInt, or null if not a finite number / Date (fail closed: null, '', true would coerce to 0/1)
function nowToNs(now) {
    const ms = now instanceof Date ? now.getTime() : (typeof now === 'number' || typeof now === 'bigint') ? Number(now) : NaN;
    return Number.isFinite(ms) ? BigInt(Math.floor(ms)) * 1000000n : null;
}

/** Latest instant toISOString() still writes as a 4-digit year (later years become +0YYYYY, which RFC 3339 rejects). */
const MAX_ISO_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

/**
 * Validity window check for a credential (VC or presented VP) at `now` (epoch ms, default Date.now()).
 * validFrom/validUntil are optional but, when present, must be strict RFC 3339 (fail closed).
 * @returns {{ok: boolean, reason?: string}}
 */
export function checkCredentialValidity(vc, now = Date.now()) {
    const n = nowToNs(now);
    if (n === null) return { ok: false, reason: 'now is not a finite epoch-ms number (fail closed)' };
    const present = (t) => t !== undefined && t !== null && t !== '';
    if (present(vc?.validUntil)) {
        const u = parseTimestampNs(vc.validUntil);
        if (u === null) return { ok: false, reason: `credential validUntil ${JSON.stringify(vc.validUntil)} is not a strict RFC 3339 timestamp (fail closed)` };
        if (u <= n) return { ok: false, reason: `credential expired at ${vc.validUntil}` };
    }
    if (present(vc?.validFrom)) {
        const f = parseTimestampNs(vc.validFrom);
        if (f === null) return { ok: false, reason: `credential validFrom ${JSON.stringify(vc.validFrom)} is not a strict RFC 3339 timestamp (fail closed)` };
        if (f > n) return { ok: false, reason: `credential not valid until ${vc.validFrom}` };
    }
    return { ok: true };
}

/**
 * How much later than its challenge a response may expire. Stock @mdip/keymaster (2.2.0) gives a challenge
 * validUntil = createdAt + 1 h and a response validUntil = respondedAt + 1 h by default, so an uncapped
 * stock response normally expires a few seconds to (at most) 1 h after the challenge it answers. keymaster adds
 * that hour with local-time setHours(+1), which is 2 real hours across a DST fall-back, so the bound is 2 h.
 * Page wallets, Snaps and other stock-keymaster responders therefore interoperate; this kit's own respond
 * still caps at exactly the challenge's validUntil.
 */
export const RESPONSE_EXPIRY_SKEW_MS = 2 * 60 * 60 * 1000;
const RESPONSE_EXPIRY_SKEW_NS = BigInt(RESPONSE_EXPIRY_SKEW_MS) * 1000000n;

/**
 * Expiry rule for challenge responses (intended semantics, fixtures in vectors/expiry-cases.txt):
 *   - with `now` (epoch ms number or Date), the challenge AND the response must both still be valid at `now`
 *     (validUntil strictly in the future); this is what decides whether a response is accepted in time.
 *     Any other `now` (null, '', a string, NaN) fails closed;
 *   - a response may expire after its challenge by at most RESPONSE_EXPIRY_SKEW_MS (2 h):
 *     response.validUntil <= challenge.validUntil + 2 h. This accepts stock keymaster responses (validUntil
 *     ~ a few seconds to 1 h after the challenge's) and rejects far-future ones (e.g. 2099, next year);
 *   - if the challenge has a validUntil the response must have one too.
 * Responders should still cap at the challenge's validUntil (this kit's respond does). Timestamps must pass
 * parseTimestampNs (strict RFC 3339, compared exactly to the nanosecond; anything else is rejected).
 * @returns {{ok: boolean, reason?: string}}
 */
export function checkResponseExpiry(challengeValidUntil, responseValidUntil, now) {
    const present = (t) => t !== undefined && t !== null && t !== '';
    const c = present(challengeValidUntil) ? parseTimestampNs(challengeValidUntil) : undefined;
    const r = present(responseValidUntil) ? parseTimestampNs(responseValidUntil) : undefined;
    if (c === null) return { ok: false, reason: `challenge validUntil ${JSON.stringify(challengeValidUntil)} is not a strict RFC 3339 timestamp with Z or +hh:mm (fail closed)` };
    if (r === null) return { ok: false, reason: `response validUntil ${JSON.stringify(responseValidUntil)} is not a strict RFC 3339 timestamp with Z or +hh:mm (fail closed)` };
    if (c !== undefined && r === undefined) return { ok: false, reason: 'response has no validUntil but challenge does' };
    if (c !== undefined && r > c + RESPONSE_EXPIRY_SKEW_NS) return { ok: false, reason: `response validUntil ${responseValidUntil} is more than 2 h later than challenge validUntil ${challengeValidUntil}` };
    if (now !== undefined) {
        const n = nowToNs(now);
        if (n === null) return { ok: false, reason: 'now is not a finite epoch-ms number or Date (fail closed)' };
        if (c !== undefined && c <= n) return { ok: false, reason: `challenge expired at ${challengeValidUntil}` };
        if (r !== undefined && r <= n) return { ok: false, reason: `response expired at ${responseValidUntil}` };
    }
    return { ok: true };
}

/**
 * Open (or create, with create:true) this agent's identity.
 * Returns an Agent with helpers for signing, challenges, credentials and backups.
 */
export async function openAgent(opts = {}) {
    const cfg = loadConfig(opts);
    ensurePrivateDir(cfg.home);
    const exists = fs.existsSync(cfg.paths.wallet);
    if (!exists && !opts.create) {
        throw new Error(`No wallet at ${cfg.paths.wallet}. Run "mdip-agent init" first (or pass create:true).`);
    }
    if (!fs.existsSync(cfg.paths.passphrase)) {
        if (exists) throw new Error(`Wallet exists but passphrase file ${cfg.paths.passphrase} is missing.`);
        writeSecret(cfg.paths.passphrase, crypto.randomBytes(32).toString('base64url'));
    }
    const passphrase = fs.readFileSync(cfg.paths.passphrase, 'utf8').trim();
    const keymaster = await createKeymaster({ gatekeeperUrl: cfg.gatekeeperUrl, walletDir: cfg.home, passphrase, registry: cfg.registry, didPrefix: cfg.didPrefix, ...(opts.waitSeconds !== undefined ? { waitSeconds: opts.waitSeconds } : {}) });

    if (!exists) {
        await keymaster.newWallet(opts.mnemonic || undefined, false);
        fs.chmodSync(cfg.paths.wallet, 0o600);
    }
    // Save the recovery phrase before any network step, so a gatekeeper error or timeout below
    // can never leave a wallet whose phrase was not written down.
    if (!fs.existsSync(cfg.paths.recoveryPhrase)) {
        writeSecret(cfg.paths.recoveryPhrase, (await keymaster.decryptMnemonic()).trim() + '\n');
    }
    let ids = await keymaster.listIds();
    if (!ids.includes(cfg.name)) {
        if (!opts.create) throw new Error(`Identity "${cfg.name}" not in wallet (have: ${ids.join(', ') || 'none'})`);
        await keymaster.createId(cfg.name, { registry: cfg.registry });
        ids = await keymaster.listIds();
    }
    // A fresh DID can take a moment before the gatekeeper resolves it; wait so follow-up
    // operations (issuing, publishing) don't fail with "Invalid DID".
    await waitForDid(keymaster, (await keymaster.fetchIdInfo(cfg.name)).did);
    await keymaster.setCurrentId(cfg.name);
    const did = (await keymaster.fetchIdInfo(cfg.name)).did;
    writeState(cfg, { name: cfg.name, did, gatekeeperUrl: cfg.gatekeeperUrl, registry: cfg.registry });
    return new Agent(cfg, keymaster, did);
}

export class Agent {
    constructor(cfg, keymaster, did) {
        this.config = cfg;
        /** Underlying @mdip/keymaster instance for anything not wrapped here. */
        this.keymaster = keymaster;
        this.did = did;
    }

    get state() { return readState(this.config); }

    resolve(did = this.did) { return this.keymaster.resolveDID(did); }

    // ---- signing -------------------------------------------------------------------------
    /** Sign any JSON object with this agent's DID key (adds a `signature` block). */
    sign(obj) { return this.keymaster.addSignature(obj); }
    /**
     * Verify a signed JSON object; resolves the signer DID on the network. Returns a boolean only:
     * `true` means SOME DID signed it, namely `signed.signature.signer`. Check that it is the DID you expect.
     */
    verify(signed) { return this.keymaster.verifySignature(signed); }

    // ---- challenges ("every interaction is an invite") ------------------------------------
    /**
     * Create a challenge DID another agent/human must answer. Optionally require credentials:
     *   createChallenge({ credentials: [{ schema: SCHEMA_DID, issuers: [ISSUER_DID] }], callback })
     * options.validUntil (default: 1 hour from now) must be a strict RFC 3339 timestamp in the future;
     * anything else is rejected here, because no response to it could ever pass verifyResponse.
     */
    createChallenge(challenge = {}, options = {}) {
        if (options.validUntil !== undefined) {
            const ns = parseTimestampNs(options.validUntil);
            if (ns === null) throw new Error(`validUntil ${JSON.stringify(options.validUntil)} is not a strict RFC 3339 timestamp (e.g. 2026-01-01T00:00:00Z)`);
            if (ns <= BigInt(Date.now()) * 1000000n) throw new Error(`validUntil ${options.validUntil} is not in the future`);
        }
        return this.keymaster.createChallenge(challenge, { ...options });
    }
    /**
     * Answer someone else's challenge DID; returns a response DID to send back.
     * The response stays resolvable for `validDays` (default 7; keymaster's own default is 1 hour),
     * capped at the challenge's own validUntil if it has one. Pass `validUntil` to set it exactly; it must
     * be strict RFC 3339, in the future and not later than the challenge's validUntil (else this throws,
     * since the verifier would reject the response anyway).
     * Note: the response is created even if you hold none of the requested credentials (the verifier then
     * gets match:false); check findCredentials() first if that matters.
     */
    async respondToChallenge(challengeDid, options = {}) {
        const { validDays = DEFAULT_RESPONSE_VALID_DAYS, ...rest } = options;
        rest.validUntil = rest.validUntil
            ? await this.#checkResponseValidUntil(challengeDid, rest.validUntil)
            : await this.responseValidUntil(challengeDid, validDays);
        return this.keymaster.createResponse(challengeDid, rest);
    }
    /** The challenge's validUntil as exact ns (BigInt), or undefined if it has none. Throws if unparseable or past. */
    async #challengeValidUntilNs(challengeDid) {
        const doc = await this.keymaster.resolveDID(challengeDid);
        const vu = doc?.mdip?.validUntil;
        if (vu === undefined || vu === null || vu === '') return undefined;
        const ns = parseTimestampNs(vu);
        if (ns === null) throw new Error(`challenge validUntil ${JSON.stringify(vu)} is not a strict RFC 3339 timestamp; a response could never verify`);
        if (ns <= BigInt(Date.now()) * 1000000n) throw new Error(`challenge expired at ${vu}`);
        return ns;
    }
    async #checkResponseValidUntil(challengeDid, validUntil) {
        const ns = parseTimestampNs(validUntil);
        if (ns === null) throw new Error(`validUntil ${JSON.stringify(validUntil)} is not a strict RFC 3339 timestamp (e.g. 2026-01-01T00:00:00Z)`);
        if (ns <= BigInt(Date.now()) * 1000000n) throw new Error(`validUntil ${validUntil} is not in the future`);
        const cap = await this.#challengeValidUntilNs(challengeDid);
        if (cap !== undefined && ns > cap) throw new Error(`validUntil ${validUntil} is later than the challenge's validUntil; the verifier would reject it`);
        return validUntil;
    }
    /** Compute a response expiry: now + validDays, capped at the challenge's validUntil (and at year 9999). */
    async responseValidUntil(challengeDid, validDays = DEFAULT_RESPONSE_VALID_DAYS) {
        const days = Number(validDays);
        if (typeof validDays === 'boolean' || !Number.isFinite(days) || days <= 0) throw new Error('validDays must be a positive number');
        let until = Math.min(Date.now() + days * 24 * 60 * 60 * 1000, MAX_ISO_MS);
        const cap = await this.#challengeValidUntilNs(challengeDid);
        if (cap !== undefined) until = Math.min(until, Number(cap / 1000000n));   // floor to ms: never later than the challenge
        return new Date(until).toISOString();
    }
    /**
     * Verify a response DID to a challenge you created. Result has .match, .responder, .challenge, .vps,
     * plus .checks (why match is false). match is true only if ALL of these hold:
     *   - keymaster's own checks (decrypts to us, every requested credential presented, signatures, hashes);
     *   - the challenge was created by this agent (its controller is our DID);
     *   - options.challenge, if given, equals the response's challenge. Pass it: without it a response to
     *     ANY earlier challenge of yours (with the same requirements) is accepted, i.e. replayable;
     *   - the response was encrypted by its own controller, the reported responder (otherwise anyone could copy
     *     a public response into an asset they control and claim it, e.g. front-running the real responder);
     *   - expiry (checkResponseExpiry): challenge and response both still valid now; the response expires at
     *     most 2 h after the challenge (stock keymaster responses expire up to ~1 h after it; far-future rejected);
     *   - every presented credential's subject is the responder (otherwise anyone who has seen a credential,
     *     e.g. a Public Profile published with reveal:true, could present it as their own);
     *   - every presented credential is inside its validFrom/validUntil window (checkCredentialValidity).
     * Challenge receipts are published (keymaster's default, publish:true) only after all checks pass.
     */
    async verifyResponse(responseDid, options = {}) {
        const { challenge: expectedChallenge, publish = true, ...rest } = options;
        const result = await this.keymaster.verifyResponse(responseDid, { ...rest, publish: false });
        const now = Date.now();
        const [respDoc, chDoc] = await Promise.all([this.keymaster.resolveDID(responseDid), this.keymaster.resolveDID(result.challenge)]);
        const checks = [];
        if (!result.match) checks.push('not every requested credential was validly presented');
        if (chDoc?.didDocument?.controller !== this.did) checks.push(`challenge ${result.challenge} was not created by this agent`);
        if (expectedChallenge !== undefined && result.challenge !== expectedChallenge) checks.push(`response answers challenge ${result.challenge}, not the expected ${expectedChallenge}`);
        // keymaster decrypts with encrypted.sender's key but reports the asset's controller as responder, so anyone
        // can copy a public response into an asset they control and "answer" a challenge they never decrypted
        const sender = respDoc?.didDocumentData?.encrypted?.sender;
        if (sender !== result.responder) checks.push(`response was encrypted by ${sender}, not by its controller ${result.responder} (a copied response)`);
        const expiry = checkResponseExpiry(chDoc?.mdip?.validUntil, respDoc?.mdip?.validUntil, now);
        if (!expiry.ok) checks.push(expiry.reason);
        for (const vp of result.vps || []) {
            if (vp?.credentialSubject?.id !== result.responder) checks.push(`presented credential is about ${vp?.credentialSubject?.id}, not the responder ${result.responder}`);
            const v = checkCredentialValidity(vp, now);
            if (!v.ok) checks.push(v.reason);
        }
        result.expiry = expiry;
        result.checks = checks;
        result.match = checks.length === 0;
        if (result.match && publish) await this.keymaster.publishChallengeReceipts(responseDid, { verification: result });
        return result;
    }

    // ---- credentials -----------------------------------------------------------------------
    /** Accept a credential issued to this agent (e.g. a purchase authorization from a SELF app). */
    acceptCredential(credentialDid) { return this.keymaster.acceptCredential(credentialDid); }
    listCredentials() { return this.keymaster.listCredentials(); }
    getCredential(credentialDid) { return this.keymaster.getCredential(credentialDid); }
    /** Publish a held credential to the DID manifest; reveal:true exposes its content publicly. */
    publishCredential(credentialDid, { reveal = false } = {}) { return this.keymaster.publishCredential(credentialDid, { reveal }); }

    /**
     * Find held credentials (decrypted) by schema and/or issuer - e.g. check that a human's
     * DID authorized this agent to purchase: findCredentials({ schema: PURCHASE_SCHEMA, issuer: HUMAN_DID }).
     * Only returns credentials that are about this agent, signed by their stated issuer, not revoked, and
     * inside their validFrom/validUntil window (a timestamp that is not strict RFC 3339 drops it: fail closed).
     */
    async findCredentials({ schema, issuer } = {}) {
        const found = [];
        const now = Date.now();
        for (const did of await this.listCredentials()) {
            const vc = await this.getCredential(did).catch(() => null);
            if (!vc) continue;   // revoked, unresolvable or not a credential
            if (schema && !vc.type?.includes(schema)) continue;
            if (issuer && vc.issuer !== issuer) continue;
            if (vc.credentialSubject?.id !== this.did) continue;
            // fail closed: an unparseable validUntil/validFrom drops the credential instead of keeping it
            if (!checkCredentialValidity(vc, now).ok) continue;
            // signer must BE the issuer (plain verifySignature accepts any signer)
            if (!(await this.keymaster.verifyCredentialSignature(vc).catch(() => false))) continue;
            found.push({ did, ...vc });
        }
        return found;
    }

    /**
     * Issue a credential from this agent to `subjectDid` using a schema DID. Returns credential DID.
     * options.validFrom / options.validUntil set the credential's own validity window; they do NOT make the
     * credential DID itself ephemeral (so a holder still sees "expired", not "not found"). Other options
     * (e.g. registry) go to the credential DID.
     */
    async issueCredential(schemaDid, subjectDid, credential, options = {}) {
        const { validFrom, validUntil, ...didOptions } = options;
        for (const [k, t] of [['validFrom', validFrom], ['validUntil', validUntil]]) {
            if (t !== undefined && parseTimestampNs(t) === null) throw new Error(`${k} ${JSON.stringify(t)} is not a strict RFC 3339 timestamp (e.g. 2026-01-01T00:00:00Z)`);
        }
        const bound = await this.keymaster.bindCredential(schemaDid, subjectDid, { credential, validFrom, validUntil });
        return this.keymaster.issueCredential(bound, { registry: this.config.registry, ...didOptions });
    }

    /**
     * Self-attest SELF's Public Profile molecule with ONLY { publicName }, accept it,
     * and publish it to the manifest with content revealed. Idempotent per name.
     */
    async selfAttestPublicProfile(publicName) {
        // Reuse an existing self-issued Public Profile with the same name if we already hold one.
        let credentialDid;
        for (const did of await this.listCredentials()) {
            const vc = await this.getCredential(did).catch(() => null);
            if (vc?.type?.includes(SELF_PUBLIC_PROFILE_SCHEMA) && vc.issuer === this.did && vc.credential?.publicName === publicName) { credentialDid = did; break; }
        }
        if (!credentialDid) {
            credentialDid = await this.issueCredential(SELF_PUBLIC_PROFILE_SCHEMA, this.did, { publicName });
            await waitForDid(this.keymaster, credentialDid);
            await this.acceptCredential(credentialDid);
        }
        await this.publishCredential(credentialDid, { reveal: true });
        const publicProfile = { publicName, credentialDid, schema: SELF_PUBLIC_PROFILE_SCHEMA };
        writeState(this.config, { publicProfile });
        return publicProfile;
    }

    // ---- backups ---------------------------------------------------------------------------
    /**
     * Two backups: (1) network - encrypted ID vault (first time) + encrypted wallet asset on the
     * registry, linked from the mnemonic-derived seed bank DID; (2) local encrypted wallet file.
     * Re-run after any wallet change (new credentials etc.).
     */
    async backup() {
        const doc = await this.resolve();
        if (!doc.didDocumentData?.vault) await this.keymaster.backupId(this.config.name);
        const walletBackupDid = await this.keymaster.backupWallet(this.config.registry);
        ensurePrivateDir(this.config.paths.backups);
        const file = path.join(this.config.paths.backups, `wallet-${new Date().toLocaleDateString('sv')}.json`);
        writeSecret(file, JSON.stringify(await this.keymaster.exportEncryptedWallet(), null, 2));
        writeState(this.config, { walletBackupDid, lastLocalBackup: file });
        return { walletBackupDid, file };
    }

    /**
     * Non-destructive restore test: restores (a) recovery phrase + network backup and
     * (b) newest local backup file into throwaway temp wallets; checks the same DID, held
     * credentials and a working signing key. Writes nothing to the network.
     */
    async verifyBackups() {
        const cfg = this.config;
        const expectCreds = await this.listCredentials();
        const results = [];
        const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'mdip-verify-'));
        const check = async (label, km) => {
            let ok = false, detail = {};
            try {
                await km.setCurrentId(cfg.name);
                const did = (await km.fetchIdInfo(cfg.name)).did;
                const creds = await km.listCredentials();
                const signed = await km.addSignature({ verify: label, at: Date.now() });
                const sigOk = await km.verifySignature(signed);
                const missing = expectCreds.filter(c => !creds.includes(c));
                ok = did === this.did && missing.length === 0 && sigOk;
                detail = { sameDid: did === this.did, credentials: creds.length, missingCredentials: missing.length, signatureVerifies: sigOk };
            } catch (e) { detail = { error: String(e?.message || e) }; }
            results.push({ test: label, pass: ok, ...detail });
        };
        try {
            const km1 = await createKeymaster({ gatekeeperUrl: cfg.gatekeeperUrl, walletDir: path.join(tmpRoot, 'net'), passphrase: crypto.randomBytes(24).toString('base64url'), registry: cfg.registry, didPrefix: cfg.didPrefix });
            await km1.newWallet(fs.readFileSync(cfg.paths.recoveryPhrase, 'utf8').trim(), true);
            await km1.recoverWallet();
            await check('recovery-phrase+network-backup', km1);

            const files = fs.existsSync(cfg.paths.backups) ? fs.readdirSync(cfg.paths.backups).filter(f => f.endsWith('.json')).sort() : [];
            if (files.length) {
                const passphrase = fs.readFileSync(cfg.paths.passphrase, 'utf8').trim();
                const km2 = await createKeymaster({ gatekeeperUrl: cfg.gatekeeperUrl, walletDir: path.join(tmpRoot, 'file'), passphrase, registry: cfg.registry, didPrefix: cfg.didPrefix });
                const saved = await km2.saveWallet(JSON.parse(fs.readFileSync(path.join(cfg.paths.backups, files.at(-1)), 'utf8')), true);
                if (saved) await check(`local-file:${files.at(-1)}`, km2);
                else results.push({ test: 'local-file', pass: false, error: 'saveWallet failed' });
            } else results.push({ test: 'local-file', pass: false, error: 'no local backup found' });
        } finally {
            fs.rmSync(tmpRoot, { recursive: true, force: true });
        }
        return { pass: results.every(r => r.pass), results };
    }

    /** Check whether this DID (or another) is visible on SELF's public explorer. */
    async explorerStatus(did = this.did) {
        const res = await fetch(SELF_EXPLORER_API + encodeURIComponent(did), { signal: AbortSignal.timeout(15000) });
        if (res.status === 404) return { visible: false };
        if (!res.ok) throw new Error(`explorer returned HTTP ${res.status}`);
        const body = await res.json().catch(() => null);
        if (!body || typeof body !== 'object' || body.didDocument?.id !== did) return { visible: false };
        return { visible: true, version: body.didDocumentMetadata?.version, confirmed: body.didDocumentMetadata?.confirmed, manifest: Object.keys(body.didDocumentData?.manifest || {}) };
    }
}
