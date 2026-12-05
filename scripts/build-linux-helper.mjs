// Build the existing confined native protocol for the current Linux architecture.
// SHA is linked statically; the shipped helper depends only on the system C library.
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import {
  nativeCompileFlags,
  nativeCompiler,
  nativeCompilerEnv,
  nativeLinkFlags,
} from './lib/nativeBuildEnv.mjs'

/**
Build the confined created-path helper for this Linux architecture.
Sources resolve from the repository root; only the output directory
moves, so the vault broker fixtures build the same binary into their
install root.
@param {string} [directory] the native tree receiving the helper.
*/
export function buildLinuxHelper(directory = path.join('native', 'linux', process.arch)) {
  if (process.platform !== 'linux') return
  if (!['x64', 'arm64'].includes(process.arch))
    throw new Error('Unsupported Linux helper architecture')
  mkdirSync(directory, { recursive: true })
  execFileSync(
    nativeCompiler(),
    [
      ...nativeCompileFlags({
        baseFlags: ['-Os', '-Wall', '-Wextra', '-Werror', '-DMUSE_CREATED_STANDALONE'],
        stripWhenNoDebug: true,
      }),
      'native/darwin/MuseSparkCreated.c',
      ...nativeLinkFlags({
        baseLinkFlags: ['-Wl,--gc-sections', '-Wl,-Bstatic', '-lcrypto', '-Wl,-Bdynamic'],
      }),
      '-o',
      path.join(directory, 'muse-created'),
    ],
    { stdio: 'inherit', env: nativeCompilerEnv() },
  )
}
