#!/usr/bin/env node
// Cryptographic inventory and weak-primitive gate (PLAN.md D264, M129 E).
import process from 'node:process'
import { checkCryptoInventory, CRYPTO_ASSETS } from './lib/cryptoInventory.mjs'

const problems = checkCryptoInventory(process.cwd())
if (problems.length > 0) {
  for (const problem of problems) console.error(`FAIL ${problem}`)
  process.exit(1)
}
console.log(
  `ok   cryptographic inventory verified (${String(CRYPTO_ASSETS.length)} CBOM assets, 0 banned primitives)`,
)
