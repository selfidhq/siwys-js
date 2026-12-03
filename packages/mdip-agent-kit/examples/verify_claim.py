#!/usr/bin/env python3
"""Verify a did:mdip-signed JSON claim without trusting its author or any SDK.
Usage: python3 verify_claim.py signed-handle-claim.json [explorer_base]
Needs: pip install cryptography. Resolves the signer's DID on a public MDIP explorer
(default https://explorer.selfid.com) - or point it at your own node's resolver."""
import json, sys, hashlib, base64, urllib.request
from cryptography.hazmat.primitives.asymmetric import ec, utils
from cryptography.hazmat.primitives import hashes
from cryptography.exceptions import InvalidSignature

doc = json.load(open(sys.argv[1]))
base = sys.argv[2] if len(sys.argv) > 2 else "https://explorer.selfid.com"
sig = doc["signature"]
body = {k: v for k, v in doc.items() if k != "signature"}
canon = json.dumps(body, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()  # JCS for plain ASCII/str data
h = hashlib.sha256(canon).hexdigest()
if h != sig["hash"]:
    print("CONTENT CHANGED: recomputed hash", h, "!= signed hash"); sys.exit(1)
print("content hash ok:", h)
did = json.load(urllib.request.urlopen(f"{base}/api/did/{sig['signer']}", timeout=30))
jwk = did["didDocument"]["verificationMethod"][0]["publicKeyJwk"]
b = lambda s: int.from_bytes(base64.urlsafe_b64decode(s + "=" * (-len(s) % 4)), "big")
pub = ec.EllipticCurvePublicNumbers(b(jwk["x"]), b(jwk["y"]), ec.SECP256K1()).public_key()
raw = bytes.fromhex(sig["value"]); r, s = int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")
try:
    pub.verify(utils.encode_dss_signature(r, s), bytes.fromhex(h), ec.ECDSA(utils.Prehashed(hashes.SHA256())))
    print("signature valid for", sig["signer"], "(key resolved from", base + ")")
except InvalidSignature:
    print("SIGNATURE INVALID"); sys.exit(1)
