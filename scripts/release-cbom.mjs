#!/usr/bin/env node
// Write the deterministic CycloneDX 1.6 Cryptography Bill of Materials (CBOM).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { buildCbom } from './lib/cryptoInventory.mjs'

const root = process.cwd()
const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const outputPath = path.join(root, 'dist', 'sbom', 'cryptography.cdx.json')
mkdirSync(path.dirname(outputPath), { recursive: true })
const document = buildCbom(root, manifest.version)
writeFileSync(outputPath, `${JSON.stringify(document, null, 2)}\n`)
console.log(`cryptography.cdx.json: ${String(document.components.length)} cryptographic assets`)
