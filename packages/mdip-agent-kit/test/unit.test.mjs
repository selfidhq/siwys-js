import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
    loadConfig,
    parseTimestampNs,
    checkCredentialValidity,
    checkResponseExpiry,
    openAgent,
    DEFAULTS,
} from '../src/index.js';

const pkgDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cliBin = path.join(pkgDir, 'bin', 'mdip-agent.js');

test('loadConfig resolves explicit options, environment variables, and defaults', () => {
    const tmpHome = path.join(os.tmpdir(), 'mdip-unit-cfg');
    const cfg = loadConfig({ home: tmpHome, name: 'bot', gatekeeperUrl: 'http://127.0.0.1:4224' });
    assert.equal(cfg.home, path.resolve(tmpHome));
    assert.equal(cfg.name, 'bot');
    assert.equal(cfg.gatekeeperUrl, 'http://127.0.0.1:4224');
    assert.equal(cfg.registry, DEFAULTS.registry);
    assert.equal(cfg.didPrefix, DEFAULTS.didPrefix);
    assert.equal(cfg.paths.wallet, path.join(path.resolve(tmpHome), 'wallet.json'));
    assert.equal(cfg.paths.passphrase, path.join(path.resolve(tmpHome), 'secrets', 'passphrase'));
});

test('parseTimestampNs enforces strict RFC 3339 grammar and calendar rules', () => {
    assert.equal(parseTimestampNs('1970-01-01T00:00:00Z'), 0n);
    assert.equal(parseTimestampNs('1970-01-01T01:00:00+01:00'), 0n);
    assert.equal(parseTimestampNs('2024-02-29T12:00:00.123456789Z') !== null, true);
    assert.equal(parseTimestampNs('2025-02-29T12:00:00Z'), null);
    assert.equal(parseTimestampNs('2026-01-01 00:00:00Z'), null);
    assert.equal(parseTimestampNs('2026-01-01t00:00:00z'), null);
    assert.equal(parseTimestampNs('2026-01-01T23:59:60Z'), null);
    assert.equal(parseTimestampNs('2026-01-01T00:00:00'), null);
});

test('checkCredentialValidity and checkResponseExpiry fail closed on invalid inputs', () => {
    const now = Date.parse('2026-06-01T00:00:00Z');
    assert.equal(checkCredentialValidity({}, now).ok, true);
    assert.equal(checkCredentialValidity({ validFrom: '2026-05-01T00:00:00Z', validUntil: '2026-07-01T00:00:00Z' }, now).ok, true);
    assert.equal(checkCredentialValidity({ validUntil: '2026-05-01T00:00:00Z' }, now).ok, false);
    assert.equal(checkCredentialValidity({ validFrom: '2026-07-01T00:00:00Z' }, now).ok, false);
    assert.equal(checkCredentialValidity({ validUntil: 'not-a-date' }, now).ok, false);
    assert.equal(checkCredentialValidity({}, NaN).ok, false);

    const chUntil = '2026-06-01T01:00:00Z';
    assert.equal(checkResponseExpiry(chUntil, '2026-06-01T02:00:00Z', now).ok, true);
    assert.equal(checkResponseExpiry(chUntil, '2026-06-01T03:00:01Z', now).ok, false);
    assert.equal(checkResponseExpiry(chUntil, undefined, now).ok, false);
    assert.equal(checkResponseExpiry(chUntil, chUntil, null).ok, false);
});

test('openAgent refuses missing wallet without create:true before network access', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mdip-unit-empty-'));
    try {
        await assert.rejects(
            () => openAgent({ home: tmp, gatekeeperUrl: 'http://127.0.0.1:9' }),
            /No wallet at .* Run "mdip-agent init" first/
        );
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
});

test('CLI prints help and rejects malformed flags/arguments before connecting to gatekeeper', () => {
    const helpOut = execFileSync(process.execPath, [cliBin, '--help'], { encoding: 'utf8' });
    assert.match(helpOut, /Usage: mdip-agent <command>/);

    for (const badArgs of [
        ['--unknown-flag'],
        ['whoami', '--home', '/tmp/a', '--home', '/tmp/b'],
        ['respond', 'did:mdip:test', '--valid-days', '0'],
        ['respond', 'did:mdip:test', '--valid-days'],
        ['verify-response'],
        ['not-a-command'],
    ]) {
        assert.throws(
            () => execFileSync(process.execPath, [cliBin, ...badArgs], {
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'pipe'],
                env: { ...process.env, MDIP_GATEKEEPER_URL: 'http://127.0.0.1:9' },
            }),
            /Command failed/
        );
    }
});
