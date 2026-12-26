// Pure fix-round ceiling check (D121, M116, M131): kept in a schema-free leaf
// so lightweight release-loop bundles do not pull playbook Zod schemas.

/** Whether a module's strikes have passed the person's own fix-round number. */
export function isPatchRoundsExceeded(patchRoundsMax: number, strikes: number): boolean {
  return patchRoundsMax !== 0 && strikes > patchRoundsMax
}
