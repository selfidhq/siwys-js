#!/usr/bin/env node
// mdip-agent CLI. Never prints passphrases or recovery phrases.
import fs from 'node:fs';
import { openAgent, loadConfig, SELF_EXPLORER_API } from '../src/index.js';

const HELP = `mdip-agent - give an AI agent its own did:mdip identity (SELF / Keychain MDIP network)

Usage: mdip-agent <command> [args] [--home DIR] [--gatekeeper URL] [--name ID]

Setup
  init [--profile-name "Name"] [--no-backup]   create wallet + agent DID (idempotent); optionally
                                                self-attest SELF Public Profile, back up, verify restore
  whoami                                        print DID, gatekeeper, explorer visibility
  profile "<public name>"                       self-attest SELF Public Profile (published + revealed)
  backup                                        network (seed bank) + local encrypted file backup
  verify-backups                                non-destructive restore test of both backups
  explorer [did]                                is the DID visible on explorer.selfid.com?

Identity / trust
  resolve <did>                                 resolve any DID
  sign <file.json|->                            sign JSON with this agent's key (prints signed JSON)
  verify <file.json|->                          verify a signed JSON object (prints valid + signer DID;
                                                check the signer is who you expect)
  challenge [--schema DID]... [--issuer DID]... [--callback URL]
                                                create a challenge DID for another party to answer
  respond <challengeDid> [--valid-days N]       answer a challenge -> response DID (valid N days,
                                                default 7, capped at the challenge's validUntil)
  verify-response <responseDid> --challenge <challengeDid>
                                                verify a response to YOUR challenge; --challenge binds it
                                                to the challenge you sent (without it, a response to any
                                                earlier challenge of yours is accepted)
  accept <credentialDid>                        accept a credential issued to this agent
  credentials                                   list held credentials
  credential <did>                              show one held credential (decrypted)

Exit status: 0 ok; 1 error, verify/verify-response failed; 2 a backup did not restore.

Env: MDIP_HOME (default ~/.mdip-agent), MDIP_GATEKEEPER_URL (default http://localhost:4224),
     MDIP_AGENT_NAME (default "agent"), MDIP_REGISTRY (hyperswarm), MDIP_DID_PREFIX (did:mdip)`;

// flags that take a value / that are plain switches; anything else is an error (a typo must not be ignored)
const VALUE_FLAGS = new Set(['home', 'gatekeeper', 'name', 'profile-name', 'schema', 'issuer', 'callback', 'valid-days', 'challenge']);
const SWITCHES = new Set(['help', 'no-backup']);
function parse(argv) {
    const args = [], flags = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '-h') { flags.help = true; continue; }
        if (a === '--') { args.push(...argv.slice(i + 1)); break; }
        if (a.startsWith('--')) {
            const eq = a.indexOf('=');
            const k = eq < 0 ? a.slice(2) : a.slice(2, eq);
            let val;
            if (SWITCHES.has(k)) {
                if (eq >= 0) throw new Error(`--${k} takes no value`);
                val = true;
            } else if (VALUE_FLAGS.has(k)) {
                val = eq >= 0 ? a.slice(eq + 1) : (i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[++i] : undefined);
                if (val === undefined || val === '') throw new Error(`--${k} needs a value (try --help)`);
            } else throw new Error(`unknown option --${k} (try --help)`);
            if (flags[k] === undefined) flags[k] = val; else flags[k] = [].concat(flags[k], val);
        } else args.push(a);
    }
    return { args, flags };
}
// a single-valued flag given twice is ambiguous: refuse rather than pick one
const one = (flags, k) => { const v = flags[k]; if (Array.isArray(v)) throw new Error(`--${k} given more than once`); return v; };

const list = v => v === undefined ? [] : [].concat(v);
const out = v => console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 2));
const readJson = f => JSON.parse(f === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(f, 'utf8'));

async function main() {
    const { args, flags } = parse(process.argv.slice(2));
    const cmd = args.shift();
    if (!cmd || cmd === 'help' || flags.help) return out(HELP);
    const opts = { home: one(flags, 'home'), gatekeeperUrl: one(flags, 'gatekeeper'), name: one(flags, 'name') };
    for (const k of ['profile-name', 'callback', 'valid-days', 'challenge']) one(flags, k);

    if (cmd === 'init') {
        const agent = await openAgent({ ...opts, create: true });
        const cfg = agent.config;
        out(`agent DID: ${agent.did}`);
        out(`wallet: ${cfg.paths.wallet}  (secrets in ${cfg.home}/secrets, mode 600)`);
        if (flags['profile-name']) {
            const p = await agent.selfAttestPublicProfile(String(flags['profile-name']));
            out(`public profile molecule: ${p.credentialDid} (publicName revealed on manifest)`);
        }
        if (!flags['no-backup']) {
            const b = await agent.backup();
            out(`network wallet backup DID: ${b.walletBackupDid}`);
            out(`local encrypted backup: ${b.file}`);
            const v = await agent.verifyBackups();
            out(v.results);
            if (!v.pass) process.exitCode = 2;
        }
        out(`check publication: ${SELF_EXPLORER_API}${agent.did}`);
        return;
    }

    // argument checks first, so a typo fails fast instead of after connecting to the gatekeeper
    const USAGE = { profile: 'profile "<public name>"', resolve: 'resolve <did>', respond: 'respond <challengeDid> [--valid-days N]',
        'verify-response': 'verify-response <responseDid> --challenge <challengeDid>', accept: 'accept <credentialDid>', credential: 'credential <did>' };
    const COMMANDS = ['whoami', 'backup', 'verify-backups', 'explorer', 'sign', 'verify', 'challenge', 'credentials', ...Object.keys(USAGE)];
    if (!COMMANDS.includes(cmd)) throw new Error(`unknown command: ${cmd} (try --help)`);
    if (USAGE[cmd] && !args[0]) throw new Error(`usage: mdip-agent ${USAGE[cmd]}`);
    const vd = flags['valid-days'];
    if (vd !== undefined && !/^(\d+\.?\d*|\.\d+)$/.test(vd)) throw new Error(`--valid-days must be a positive number of days, got ${JSON.stringify(vd)}`);

    const agent = await openAgent(opts);
    switch (cmd) {
        case 'whoami': {
            const s = agent.state;
            return out({ name: agent.config.name, did: agent.did, gatekeeper: agent.config.gatekeeperUrl, registry: agent.config.registry,
                publicProfile: s.publicProfile, walletBackupDid: s.walletBackupDid, explorer: await agent.explorerStatus().catch(e => ({ error: e.message })) });
        }
        case 'profile': return out(await agent.selfAttestPublicProfile(args[0]));
        case 'backup': return out(await agent.backup());
        case 'verify-backups': {
            const v = await agent.verifyBackups(); out(v); if (!v.pass) process.exitCode = 2; return;
        }
        case 'explorer': return out(await agent.explorerStatus(args[0] || agent.did));
        case 'resolve': if (!args[0]) throw new Error('usage: resolve <did>'); return out(await agent.resolve(args[0]));
        case 'sign': return out(await agent.sign(readJson(args[0] || '-')));
        case 'verify': {
            const signed = readJson(args[0] || '-');
            const ok = await agent.verify(signed);
            out(ok ? { valid: true, signer: signed.signature.signer, signed: signed.signature.signed } : { valid: false });
            if (!ok) process.exitCode = 1; return;
        }
        case 'challenge': {
            const issuers = list(flags.issuer);
            const credentials = list(flags.schema).map(schema => issuers.length ? { schema, issuers } : { schema });
            const challenge = {};
            if (credentials.length) challenge.credentials = credentials;
            if (flags.callback) challenge.callback = String(flags.callback);
            return out(await agent.createChallenge(challenge));
        }
        case 'respond': {
            const o = vd !== undefined ? { validDays: Number(vd) } : {};
            return out(await agent.respondToChallenge(args[0], o));
        }
        case 'verify-response': {
            if (!args[0]) throw new Error('usage: verify-response <responseDid> --challenge <challengeDid>');
            if (flags.challenge === true || Array.isArray(flags.challenge)) throw new Error('--challenge takes exactly one challenge DID');
            const r = await agent.verifyResponse(args[0], flags.challenge !== undefined ? { challenge: String(flags.challenge) } : {});
            if (flags.challenge === undefined) console.error('warning: no --challenge given; this accepts a response to ANY challenge you created (replayable)');
            out(r); if (!r.match) process.exitCode = 1; return;
        }
        case 'accept': { if (!args[0]) throw new Error('usage: accept <credentialDid>'); const ok = await agent.acceptCredential(args[0]); out({ accepted: ok, credential: args[0] }); if (!ok) process.exitCode = 1; return; }
        case 'credentials': return out(await agent.listCredentials());
        case 'credential': if (!args[0]) throw new Error('usage: credential <did>'); return out(await agent.getCredential(args[0]));
        default: throw new Error(`unknown command: ${cmd} (try --help)`);
    }
}

main().then(() => process.exit(process.exitCode || 0)).catch(e => { console.error('error:', e?.message || e?.error || e); process.exit(1); });
