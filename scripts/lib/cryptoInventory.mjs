// Deterministic CycloneDX 1.6 CBOM builder and cryptographic inventory gate
// (PLAN.md D264, M129 E). Uses Node built-ins only.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** Verified cryptographic assets owned by or directly referenced in this repository. */
export const CRYPTO_ASSETS = [
  {
    ref: 'crypto:vault-aes-256-gcm',
    name: 'AES-256-GCM',
    location: 'src/core/vault/crypto.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'ae',
      parameterSetIdentifier: '256',
      mode: 'gcm',
      cryptoFunctions: ['encrypt', 'decrypt', 'tag'],
      classicalSecurityLevel: 256,
      nistQuantumSecurityLevel: 1,
    },
    cnsaStatus: 'M',
  },
  {
    ref: 'crypto:vault-hkdf-hmac-sha256',
    name: 'HKDF-SHA256 / HMAC-SHA256',
    location: 'src/core/vault/crypto.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'kdf',
      parameterSetIdentifier: '256',
      cryptoFunctions: ['keyderive', 'tag'],
      classicalSecurityLevel: 256,
    },
    cnsaStatus: 'P',
  },
  {
    ref: 'crypto:vault-passphrase-kdf',
    name: 'Argon2id / scrypt (N=131072, r=8, p=1)',
    location: 'src/core/vault/kdf.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'pbe',
      parameterSetIdentifier: '131072',
      cryptoFunctions: ['keyderive'],
      classicalSecurityLevel: 256,
    },
    cnsaStatus: 'M',
  },
  {
    ref: 'crypto:node-password-scrypt',
    name: 'scrypt (N=131072, r=8, p=1)',
    location: 'src/runtime/node/auth/passwords.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'pbe',
      parameterSetIdentifier: '131072',
      cryptoFunctions: ['keyderive', 'verify'],
      classicalSecurityLevel: 256,
    },
    cnsaStatus: 'M',
  },
  {
    ref: 'crypto:node-challenge-key',
    name: 'CSPRNG 256-bit independent challenge key',
    location: 'src/runtime/node/tls/certificate.ts',
    assetType: 'related-crypto-material',
    relatedCryptoMaterialProperties: {
      type: 'secret-key',
      size: 256,
    },
    cnsaStatus: 'M',
  },
  {
    ref: 'crypto:tls13-hybrid-kex',
    name: 'TLS 1.3 (X25519MLKEM768 preferred when runtime supports)',
    location: 'src/core/tlsGroups.ts',
    assetType: 'protocol',
    protocolProperties: {
      type: 'tls',
      version: '1.3',
    },
    cnsaStatus: 'Q-hybrid-ready',
  },
  {
    ref: 'crypto:device-mtls',
    name: 'Paired-device mTLS 1.3 (SHA-256 cert pin)',
    location: 'src/host/devices/deviceTransport.ts',
    assetType: 'protocol',
    protocolProperties: {
      type: 'tls',
      version: '1.3',
    },
    cnsaStatus: 'Q',
  },
  {
    ref: 'crypto:node-https-listener',
    name: 'Node HTTPS TLS 1.3 listener',
    location: 'src/runtime/node/listener.ts',
    assetType: 'protocol',
    protocolProperties: {
      type: 'tls',
      version: '1.3',
    },
    cnsaStatus: 'Q',
  },
  {
    ref: 'crypto:ssh-agent-keys',
    name: 'SSH agent keys (Ed25519, ECDSA P-256, RSA >= 2048 rsa-sha2-256/512)',
    location: 'src/core/vault/ssh/keys.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'signature',
      cryptoFunctions: ['sign', 'verify', 'keygen'],
      classicalSecurityLevel: 128,
    },
    cnsaStatus: 'Q',
  },
  {
    ref: 'crypto:chatgpt-jwks-rs256',
    name: 'RS256 OIDC ID-token verification (RSA >= 2048)',
    location: 'src/core/providers/subscriptions/chatgpt.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'signature',
      parameterSetIdentifier: '2048',
      cryptoFunctions: ['verify'],
      classicalSecurityLevel: 112,
    },
    cnsaStatus: 'X',
  },
  {
    ref: 'crypto:grok-id-token-es256',
    name: 'ES256 OIDC ID-token verification',
    location: 'src/core/providers/subscriptions/grok.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'signature',
      parameterSetIdentifier: 'P-256',
      cryptoFunctions: ['verify'],
      classicalSecurityLevel: 128,
    },
    cnsaStatus: 'X',
  },
  {
    ref: 'crypto:windows-tpm-rsa-oaep',
    name: 'RSA-2048 OAEP-SHA256 (TPM 2.0)',
    location: 'native/windows/MuseSparkVaultCng.cs',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'pke',
      parameterSetIdentifier: '2048',
      padding: 'oaep',
      cryptoFunctions: ['encapsulate', 'decapsulate'],
      classicalSecurityLevel: 112,
    },
    cnsaStatus: 'Q/X',
  },
  {
    ref: 'crypto:darwin-se-ecdh-p256',
    name: 'Secure Enclave P-256 ECDH + HKDF-SHA256 + AES-256-GCM',
    location: 'native/darwin/VaultKey.swift',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'key-agree',
      curve: 'secp256r1',
      cryptoFunctions: ['keyderive', 'encrypt', 'decrypt'],
      classicalSecurityLevel: 128,
    },
    cnsaStatus: 'Q',
  },
  {
    ref: 'crypto:helper-integrity-sha256',
    name: 'SHA-256 artifact and helper integrity pins',
    location: 'src/host/backend/helperIntegrity.ts',
    assetType: 'algorithm',
    algorithmProperties: {
      primitive: 'hash',
      parameterSetIdentifier: '256',
      cryptoFunctions: ['digest'],
      classicalSecurityLevel: 128,
    },
    cnsaStatus: 'P',
  },
]

const BANNED_PATTERNS = [
  { name: 'MD5 hash', pattern: /\bcreateHash\s*\(\s*['"`]md5['"`]/i },
  { name: 'MD5 HMAC', pattern: /\bcreateHmac\s*\(\s*['"`]md5['"`]/i },
  { name: 'DES/3DES/RC4 cipher', pattern: /\bcreateCipheriv\s*\(\s*['"`](?:des|3des|rc4)/i },
  { name: 'AES-ECB cipher', pattern: /\bcreateCipheriv\s*\(\s*['"`]aes-\d+-ecb['"`]/i },
  { name: 'TLS rejectUnauthorized: false', pattern: /\brejectUnauthorized\s*:\s*false\b/ },
  { name: 'NODE_TLS_REJECT_UNAUTHORIZED', pattern: /\bNODE_TLS_REJECT_UNAUTHORIZED\b/ },
  {
    name: 'TLS version below 1.2',
    pattern: /\bminVersion\s*:\s*['"`](?:TLSv1(?:\.0|\.1)?|SSLv[23])['"`]/,
  },
  {
    name: 'Deprecated RSA-MD5 signing',
    pattern: /createSign\s*\(\s*['"`]RSA-MD5['"`]/i,
  },
]

const ALLOWED_SHA1_FILES = new Set([
  'src/core/checkpoints/gitListings.ts',
  'src/core/vault/ssh/knownHosts.ts',
  'src/core/vault/web/totp.ts',
  'src/runtime/node/auth/totp.ts',
  'src/runtime/node/listenerSocket.ts',
])

const SHA1_PATTERN = /\bcreate(?:Hash|Hmac)\s*\(\s*['"`]sha-?1['"`]/i

function contentUuid(text) {
  const bytes = createHash('sha256').update(text).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x80
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Build the deterministic CycloneDX 1.6 CBOM object for `version` rooted at `root`. */
export function buildCbom(root, version) {
  for (const asset of CRYPTO_ASSETS) {
    if (!existsSync(path.join(root, ...asset.location.split('/')))) {
      throw new Error(`CBOM asset location missing: ${asset.location} (${asset.ref})`)
    }
  }
  const rootRef = `pkg:npm/muse-spark-code@${version}`
  const components = CRYPTO_ASSETS.map((asset) => ({
    type: 'cryptographic-asset',
    'bom-ref': asset.ref,
    name: asset.name,
    evidence: {
      occurrences: [{ location: asset.location }],
    },
    cryptoProperties: {
      assetType: asset.assetType,
      ...(asset.algorithmProperties !== undefined && {
        algorithmProperties: asset.algorithmProperties,
      }),
      ...(asset.protocolProperties !== undefined && {
        protocolProperties: asset.protocolProperties,
      }),
      ...(asset.relatedCryptoMaterialProperties !== undefined && {
        relatedCryptoMaterialProperties: asset.relatedCryptoMaterialProperties,
      }),
    },
    properties: [{ name: 'muse:cnsa2-status', value: asset.cnsaStatus }],
  })).toSorted((left, right) => left['bom-ref'].localeCompare(right['bom-ref'], 'en'))
  const metadata = {
    component: {
      type: 'application',
      name: 'muse-spark-code',
      version,
      purl: rootRef,
      'bom-ref': rootRef,
    },
  }
  const dependencies = [
    {
      ref: rootRef,
      dependsOn: components.map((component) => component['bom-ref']),
    },
  ]
  const body = {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    metadata,
    components,
    dependencies,
  }
  return {
    ...body,
    serialNumber: contentUuid(JSON.stringify(body)),
  }
}

function walkSourceFiles(root, relative, out) {
  const full = path.join(root, relative)
  const entries = readdirSync(full, { withFileTypes: true })
  for (const entry of entries) {
    const child = `${relative}/${entry.name}`
    if (entry.isDirectory()) {
      walkSourceFiles(root, child, out)
    } else if (/\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/.test(entry.name)) {
      out.push(child)
    }
  }
}

/** Validate `docs/security/cryptography.md`, `CRYPTO_ASSETS`, and `src/**`. */
export function checkCryptoInventory(root) {
  const problems = []
  const docPath = path.join(root, 'docs', 'security', 'cryptography.md')
  if (!existsSync(docPath)) {
    problems.push('Missing docs/security/cryptography.md')
    return problems
  }
  const docText = readFileSync(docPath, 'utf8')
  for (const asset of CRYPTO_ASSETS) {
    const assetPath = path.join(root, ...asset.location.split('/'))
    if (!existsSync(assetPath)) {
      problems.push(`CBOM location does not exist: ${asset.location} (${asset.ref})`)
    }
    if (!docText.includes(asset.location)) {
      problems.push(
        `CBOM location missing from docs/security/cryptography.md: ${asset.location} (${asset.ref})`,
      )
    }
  }
  const files = []
  walkSourceFiles(root, 'src', files)
  const sortedFiles = files.toSorted((left, right) => left.localeCompare(right, 'en'))
  for (const file of sortedFiles) {
    const content = readFileSync(path.join(root, ...file.split('/')), 'utf8')
    for (const rule of BANNED_PATTERNS) {
      if (rule.pattern.test(content)) {
        problems.push(`${file}: forbidden cryptographic pattern (${rule.name})`)
      }
    }
    if (SHA1_PATTERN.test(content) && !ALLOWED_SHA1_FILES.has(file)) {
      problems.push(
        `${file}: undocumented SHA-1 usage (only protocol-mandated sites in ALLOWED_SHA1_FILES are allowed)`,
      )
    }
  }
  return problems
}
