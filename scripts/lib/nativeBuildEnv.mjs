// Standard native C/C++ build variables and hardening flags (PLAN.md M129 D,
// OpenSSF Best Practices build_standard_variables / build_preserve_debug /
// build_repeatable / hardening). Uses Node built-ins only so workflow scripts
// stay dependency-free.
import path from 'node:path'
import process from 'node:process'

const DEFAULT_COMPILER = '/usr/bin/cc'
const DEFAULT_PATH = '/usr/bin:/bin'
const ALLOWED_ENV_KEYS = [
  'CC',
  'CXX',
  'CPPFLAGS',
  'CFLAGS',
  'CXXFLAGS',
  'LDFLAGS',
  'SOURCE_DATE_EPOCH',
  'TMPDIR',
  'TEMP',
  'TMP',
  'ASAN_OPTIONS',
  'UBSAN_OPTIONS',
  'LSAN_OPTIONS',
]

/** Split a whitespace-separated compiler/linker flag string without invoking a shell. */
export function splitBuildFlags(raw) {
  if (typeof raw !== 'string') return []
  const trimmed = raw.trim()
  if (trimmed === '') return []
  const tokens = []
  let current = ''
  let quote = ''
  for (const ch of trimmed) {
    if (quote !== '') {
      if (ch === quote) quote = ''
      else current += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      continue
    }
    if (/\s/.test(ch)) {
      if (current !== '') {
        tokens.push(current)
        current = ''
      }
      continue
    }
    current += ch
  }
  if (quote !== '') throw new Error('Unclosed quote in native build flags')
  if (current !== '') tokens.push(current)
  return tokens
}

/** True when any flag asks the compiler to emit debug symbols (`-g`, `-g2`, `-ggdb`, etc.). */
export function hasDebugFlag(flags) {
  return flags.some((flag) => flag === '-g' || (flag.startsWith('-g') && flag !== '-g0'))
}

/** Compiler binary honoring `CC` with a fixed default path when unset or blank. */
export function nativeCompiler(env = process.env, fallback = DEFAULT_COMPILER) {
  const configured = env['CC']?.trim()
  return configured === undefined || configured === '' ? fallback : configured
}

/** Minimal compiler environment forwarding only build/sanitizer variables (never credentials). */
export function nativeCompilerEnv(env = process.env) {
  const pathValue = env['PATH']?.trim()
  const result = {
    PATH: pathValue === undefined || pathValue === '' ? DEFAULT_PATH : pathValue,
  }
  for (const key of ALLOWED_ENV_KEYS) {
    const value = env[key]
    if (typeof value === 'string' && value !== '') result[key] = value
  }
  return result
}

function hasOptimization(flags) {
  return flags.some((flag) => /^-O(?:[123sgz]|fast)$/.test(flag))
}

function hasFlagPrefix(flags, prefix) {
  return flags.some((flag) => flag.startsWith(prefix))
}

/**
Build deterministic, hardened C compiler flags honoring `CPPFLAGS` and `CFLAGS`.
Omits `-s` whenever debug symbols (`-g`) are requested.
*/
export function nativeCompileFlags(options) {
  const env = options.env ?? process.env
  const cwd = path.resolve(options.cwd ?? process.cwd())
  const baseFlags = [...(options.baseFlags ?? [])]
  const userCppFlags = splitBuildFlags(env['CPPFLAGS'])
  const userCFlags = splitBuildFlags(env['CFLAGS'])
  const combined = [...baseFlags, ...userCppFlags, ...userCFlags]
  const extra = [`-ffile-prefix-map=${cwd}=.`]
  if (!hasFlagPrefix(combined, '-fstack-protector') && !combined.includes('-fno-stack-protector')) {
    extra.push('-fstack-protector-strong')
  }
  const hasSanitizer = hasFlagPrefix(combined, '-fsanitize=')
  const hasFortify = combined.some((flag) => flag.includes('_FORTIFY_SOURCE'))
  if (!hasSanitizer && !hasFortify && hasOptimization(combined)) {
    extra.push('-D_FORTIFY_SOURCE=2')
  }
  const shouldStrip = options.stripWhenNoDebug === true && !hasDebugFlag(combined)
  return [...baseFlags, ...(shouldStrip ? ['-s'] : []), ...extra, ...userCppFlags, ...userCFlags]
}

/** Linker flags honoring `LDFLAGS` plus full RELRO on Linux when not using conflicting options. */
export function nativeLinkFlags(options) {
  const env = options.env ?? process.env
  const platform = options.platform ?? process.platform
  const baseLinkFlags = [...(options.baseLinkFlags ?? [])]
  const userLdFlags = splitBuildFlags(env['LDFLAGS'])
  const hardening =
    platform === 'linux' && userLdFlags.every((flag) => !flag.includes('norelro'))
      ? ['-Wl,-z,relro,-z,now']
      : []
  return [...baseLinkFlags, ...hardening, ...userLdFlags]
}
