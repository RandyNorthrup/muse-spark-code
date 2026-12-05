# Security policy

The unshipped paired-device integration uses owner-only pairing/journal stores
and execution-host secrets, bilateral fingerprint confirmation and exact peer
certificate pins. The production Devices tab and its lazy service loader are
registered, but no listener or execution adapter is: lane K's owner binding
arrives first, and every K-owned action refuses explicitly until it does.
An authenticated peer is still untrusted input; receiver-local grants, policy,
per-action approval and paid consent remain mandatory. Revocation closes the
current transport and blocks future authority; an offline peer cannot be made
to forget previously received context. The operating system and logged-in
account are trusted: same-user processes, administrators and a compromised
editor can inspect in-memory keys or act through local authorities. Native
Windows protection and physical-action qualification remain open. See
[M100 certification](docs/certification/m100.md) and PLAN D80/D215/§9.

Muse Spark Code (Unofficial) runs a coding agent inside VS Code: it reads
and edits files in your workspace, runs shell commands with your approval,
and sends your prompts to Meta. Security problems in that surface are taken
seriously and fixed first.

## Reporting a vulnerability

Please do not open a public issue for a vulnerability.

- Use GitHub's private vulnerability reporting on this repository:
  **Security → Report a vulnerability** at
  https://github.com/RandyNorthrup/muse-spark-code/security/advisories/new.
- Include the extension version (`Muse Spark: Diagnostics` in the Command
  Palette writes the versions and the configuration facts to the log; it
  contains no credentials), the steps to reproduce, and what an attacker
  gains.

You will receive an acknowledgment within **7 days**. Our vulnerability
response process is:

1. **Triage (within 7 days):** confirm reproduction, scope, affected versions,
   and assign a CVSS severity score inside the private GitHub Security Advisory.
2. **Private fix:** develop and test the patch privately in the advisory's
   temporary fork, with a regression test that fails on the vulnerable code.
3. **CVE assignment:** request a CVE identifier through GitHub Security
   Advisories when the impact warrants one.
4. **Coordinated release:** publish a patch release across GitHub Releases,
   Visual Studio Marketplace, Open VSX, and npm, publish the advisory with
   reporter credit (unless you prefer to remain anonymous), and note the fix
   in `CHANGELOG.md`.
5. **Disclosure target:** **90 days** from initial report to public disclosure
   (shorter once a patch is released or if active exploitation is observed).

Treat **cryptographic weaknesses** — weak randomness, nonce reuse, non-constant-time
secret comparisons, algorithm downgrade paths, insufficient key length, or
deprecated primitives — as security vulnerabilities and report them through
this same private channel. See [docs/security/cryptography.md](docs/security/cryptography.md)
for our full cryptographic inventory and post-quantum readiness statement, and
[docs/assurance-case.md](docs/assurance-case.md) for our threat model, trust
boundaries, and security review record.

## Verifying a download

Every release publishes cryptographic digests and provenance attestations:

- **GitHub Releases checksums:**
  ```sh
  sha256sum -c SHA256SUMS --ignore-missing
  ```
- **GitHub Sigstore keyless build provenance** (signed by `.github/workflows/release.yml` on `refs/tags/vX.Y.Z`):
  ```sh
  gh attestation verify <downloaded-file> --repo RandyNorthrup/muse-spark-code
  ```
- **npm package (`muse-spark-code-acp`) signatures and SLSA v1 provenance:**
  ```sh
  npm audit signatures
  ```
- **Visual Studio Marketplace:** VS Code verifies the Marketplace signature automatically on install.

Version tags (`v*`) are currently unsigned; package integrity relies on the checksums, Sigstore attestations, npm provenance, and Marketplace signatures above (see [docs/RELEASING.md](docs/RELEASING.md)).

## Supported versions

Only the latest release receives fixes: the extension on the Visual Studio
Marketplace, Open VSX and GitHub Releases, and the ACP agent on GitHub
Releases and npm.

## What the extension protects, and how

- **Windows path aliases.** Every rule holds on any drive letter: Windows, the
  profile, the workspace and the extension's storage may each be on a
  different one.
  - _Refused spellings_ (file admission, the worker/ACP fence and the
    checkpoint-storage guard, with "This path uses a Windows spelling the
    extension doesn't accept; use the normal path."): `\\.\`, `\??\`,
    `\\?\UNC\`, `\\?\GLOBALROOT`, `\\?\Volume{…}` and their forward-slash
    forms; drive-relative `X:name`; alternate streams (any `:` after the
    drive); a segment ending in a dot or space; and a reserved device name
    (CON, PRN, AUX, NUL, CONIN$, CONOUT$, COM1–9, LPT1–9 and the superscript
    digits), bare or followed only by dots or spaces. A device name with a
    real extension (`con.d`, `aux.js`, `nul.txt`) is an ordinary name on
    Windows 11 and is judged by identity; pull-request checkouts still refuse
    those names. Muse Code's own `\\?\X:\` spelling names the same local file
    and is judged by its segments like `X:\`.
  - _UNC_: file requests need a UNC workspace and proven native ancestry.
  - _Protected writes_: a Muse Code write approval with a refused spelling,
    a protected name (any case), or a resolved long name that is protected
    (an 8.3 name such as `CLAUDE~1`, a junction, link or `subst` letter
    reaching `.claude`, `.git`, `.github\workflows`…) asks manually and offers
    only a once-only grant. An 8.3-shaped name that nothing resolves counts
    as protected.
  - _Checkpoint storage and held pull-request folders_ compare native
    identity (volume serial plus non-zero file ID): a path is inside exactly
    when it or an existing ancestor has the folder's identity, after the
    nearest existing ancestor is resolved, so a junction or link above a
    workspace or storage root (a relocated Documents or AppData) is ordinary.
    A target on another volume (another serial, WSL's device 0) is outside;
    `\\localhost\C$` and `\\localhost\Users` workspaces are outside when the
    walk ends at a root above the storage. Writes are refused, with "The
    extension cannot verify that this path is outside checkpoint storage",
    when identity cannot be read, a same-volume share is rooted elsewhere, or
    the volume has no usable file IDs below its root. Proven storage keeps
    "This path is in the extension checkpoint storage". A missing
    held-worktrees folder is judged by its nearest existing ancestor.
  - See [the native certifications](docs/certification/sec-win-path-aliases2.md)
    ([round 1](docs/certification/sec-win-path-aliases.md)).

- **Muse Judge (M98 phase 1).** The same model can only add caution at an
  existing reviewer/card fence; it cannot allow, override a rule or enter an
  ALLOW parser. Off loads no Judge source or admission bundle. Replaced
  actions, models, turns and sessions invalidate the latch and abort its
  lifetime. Redaction precedes remote content and prefix reuse. Muse Code
  uses fresh hidden Plan sessions, no MCP servers and empty temporary
  folders removed afterward; standing native allow rules and unreadable
  settings disable it. Its tool-item guard reacts to notification and does
  not prove that no native command ran. Unknown allow sources or execution
  before notification remain the D77/M90 residual. The subscription source
  never asks a Model API price or receives its key. The metered path requires
  live consent/account/binding checks after every wait and a durable daily
  reservation; absent D78 disables production dispatch before consent.
  Unknown receipts retain liability. No local listener, separate provider,
  guessed wire field, calibration label from approvals or new ledger is
  introduced. See [Judge](docs/judge.md) and its
  [certification record](docs/certification/m98.md).

- **Fast-judge approval paths (M125 lanes F1 and F2).** Present but inert:
  no session supplies a helper path, so the hold's bundle never loads; no
  platform is certified (`JUDGE_FAST_B1_READY_PLATFORMS` is empty); and no
  confinement helper ships with the product. Every approval runs today's
  reviewer unchanged. The B1 inspect boundary itself is proven outside the
  product: on Linux the helper confines each open with Landlock per-file
  read grants plus a seccomp filter, and on macOS with a generated Seatbelt
  profile, and on both `stat` is reported from the walked operands without
  starting a program (D217). The B2 check core (command grammar, definition
  closure, owner baseline over git, frozen snapshot, the capture-verified
  system-call allow-list) is built and tested, but its contained run path
  does not exist yet: nothing executes a check in confinement. Proofs:
  [F1a](docs/certification/m125-f1a.md),
  [F1b](docs/certification/m125-f1.md),
  [F2](docs/certification/m125-f2.md),
  [macOS parity](docs/certification/paritymac.md) and
  [RLF-M125](docs/certification/rlf-m125.md).

- **Accounts and local profiles (M108).** Account credentials use separate
  origin-bound slots in SecretStorage or the runtime's OS credential store;
  metadata contains no credential. Removal fences pending reads and queued
  writes in the shared process. Stored-origin cleanup remains possible after
  an endpoint change; dispatch at a new origin requires an explicit rebind.
  Every read registers the credential with the shared redactor. Labels and
  credentials stay off usage/device frames; confirmations stay machine-local.
  Independent windows/processes still need M109's broker fences before
  installed pooling is enabled. Developer profiles require isolated state,
  credential slots and processes; their unbound runtime resource operations
  refuse, retaining the ownership ledger instead of claiming cleanup.
  Vendor policy, replay identity, first-charge consent and shared budgets
  apply unchanged. The [M108 record](docs/certification/m108.md) names the
  capture and installed-owner prerequisites.

- **Credentials.** A pasted Model API key lives only in VS Code's
  SecretStorage, is sent only to `api.meta.ai`, and is never passed to a
  child process, written to settings or logs, or shown in the panel. The
  extension reads the Muse Code CLI's own credential file but keeps only its
  structure, never a token from it: the schema version, which providers it names
  (only `meta` speaks for the sign-in), each one's storage lane (the macOS
  Keychain), and whether `meta` has an `api_key` or `access_token` entry
  (the parse keeps the fact, never the value). When that is not enough, it
  asks the CLI (`account/read`) and discards the account label and avatar
  address the answer carries. It never reads the Keychain's secret.
  In-panel sign-in, that question and sign-out (`account/logout`) run in a
  temporary `muse serve` that owns no conversation and is closed on
  success, cancel, timeout, error or when the window closes, after which
  no sign-in starts; a sign-in whose host exits fails at once unless the
  credential file changed first, by a write no `account/read` answer
  called signed out. The only page sign-in opens must be on
  `https://auth.meta.com`. The log channel redacts key-shaped strings, in
  Meta's current `LLM_…` form and the older `LLM|<id>|<secret>` one; it
  cannot catch a path or an e-mail address, so free text Muse Code writes
  (sign-in endings, MSP error messages, `muse serve` and `muse skills`
  stderr/stdout, including failed skill activation) is logged in fixed
  words, by its kind/code or by its length. MSP RPC notices retain redacted detail while their logs use the
  kind/code summary. Both backends redact diagnostic event reasons before
  event subscribers receive them; the panel boundary applies the shared
  redactor to diagnostic events and notices before webview snapshots.
  Failed MCP picker details and voice error/close notices use this redactor
  too. Other external error text (git, MCP/helper processes, Model API
  failures) redacts known credential shapes. Ordinary conversation/tool
  content remains intact; credential shapes outside the known patterns
  remain unrecognised.
- **Capacity estimator provisioning (M117).** The provider adapter pins the
  connected provider's HTTPS origin and the exact paths of its five
  operations (`sizes`, `images`, `create`, `status`, `delete`) before every
  brokered call; redirects and billing, payment, sign-up and account paths
  are refused. Provider credentials stay with the vault broker and never
  reach a tool, check or log. Every spend needs its own confirmation inside
  one explicit run budget, and rented setups stay advice-only until the
  provider binding lands.
- **Workspace trust.** In VS Code's Restricted Mode the agent loads no
  workspace rules, skills, custom agents or memory, runs no shell commands, and the
  extension runs no `git` (a repository's `.git/config` can name programs
  git runs, such as `core.fsmonitor`). With `museSpark.modelApiHooks` on,
  hook commands (yours, your administrator's and the project's) run only in
  a trusted workspace. The settings that choose what runs and what is
  billed (`museBinaryPath`, `environmentVariables`, `backend`,
  `shellSandbox`, `sandboxNetwork`, `initialPermissionMode`,
  `allowDangerouslySkipPermissions`, `modelApiHooks`, `modelApiRepoMap`,
  `modelApiObservationPacking`, `modelApiPromptCacheRetention`,
  `turnCheckpoints`, the verify loop's `checkCommands`,
  `formatOnEdit` and `diagnosticsAfterEdits`, `bundledSkills`,
  `modelApiSessionBudgetUsd`, the permission settings `modelApiCommandRules`,
  `modelApiPermissionProfiles` and `modelApiPermissionProfile`,
  `museCodeAutoReviewer`, and the seven paid `modelApi*` features) are machine-scoped in every workspace, trusted or
  not: a repository's
  `.vscode/settings.json` cannot point the extension at its own executable. In a remote window a dev container
  definition can write machine settings, so there Bypass permissions is
  never the starting mode and needs an explicit confirmation.
- **Git and pull requests (M71).** Commit and push go through VS Code's
  built-in Git extension, never in Restricted Mode. A push always asks,
  naming the remote (credentials in its address masked), the branch and the
  commit count, and never forces: the extension passes the Git extension no
  force mode, refuses a branch behind its upstream, and refuses a branch,
  upstream or remote whose name git would read as an option or a force
  (`+`, `-`, `:`, whitespace). Pull requests go to `api.github.com` only,
  with a token read per call from the window's GitHub sign-in; every GitHub
  reply is validated against a captured shape. Credential-shaped strings in
  a commit message or pull request are masked and returned to the form
  before anything is sent.
- **GitHub sign-in (M123, D104).** Three sources, first available wins:
  the editor's own GitHub session; Muse Spark's device-flow sign-in with
  the project's public OAuth App (no client secret exists; scope `repo`
  only; only `https://github.com/login/device` is ever shown or opened,
  and a user code that is not plain letters, digits and hyphens is
  refused, so a reply cannot put terminal or markup text on screen; the
  token pair is kept only in the editor's secret storage or the OS
  credential store, registered with the redactor, and a sign-out barrier
  keeps any token issued before a sign-out from being served after it);
  and the user's `gh` login, only when `museSpark.github.useGhLogin` is on
  in user or machine settings (a repository's value is ignored), read with
  fixed arguments through the governed launcher, with none of our
  credential variables, for one call. A 401 drops the refused token. No
  token reaches a child process, a model, a log or the panel; the panel
  shows the source and the account's login only.
- **Without VS Code's Git extension (M123).** Commit, push and pull
  requests run the user's own `git` (an absolute PATH entry) with fixed
  argument lists that a check refuses in any other shape; a base branch git
  would read as an option or a range is refused before any git starts. One
  pipeline per mutation (plan, confirmation, the repository's lock across
  windows, a final revalidation of everything confirmed, then the spawn),
  never a force-push; only the confirmed push and a base fetch get the
  user's Git credential routes.
- **Someone else's pull request.** "Open a pull request in a conversation"
  checks a pull request by another author out under the extension's own
  storage. A window whose folder is anywhere under that storage is held,
  decided by location and not by VS Code's trust (which may already cover
  the folder through a trusted parent, or be switched off): the
  conversation stays in Plan mode, runs no `!` command, and the project's
  rules, skills, hooks and MCP servers stay off (Muse Code without
  `--trust-workspace`, the Model API backend without them), until the user
  confirms trust for that worktree in the extension's card. Other
  extensions follow VS Code's own trust, which the card says.
- **Programs the extension starts.** git, PowerShell, bash and the Muse
  Code CLI are found by absolute path only: an empty or relative `PATH`
  entry (which means the working directory, the workspace) is never
  searched, and `museBinaryPath` must be absolute.
- **The native Windows job helper.** On Windows the resource governor, the
  team workers' file commands and launches, the playbook's contained job and
  the legacy shell stop run one compiled helper
  (`native/windows/MuseSparkJob.cs`) as a program of its own. It is started
  by its absolute path, in its own folder, with `PATH` given empty, so
  neither Windows' program lookup nor its DLL search reaches the workspace
  (the current folder) or a folder on the parent's `PATH`; the payload still
  gets the working folder it is meant to have, as an argument. The helper
  starts only fully qualified programs (a bare name or a relative path is
  refused before anything starts) and restricts its own DLL loads to its
  folder and `%windows%\system32`
  (`SetDefaultDllDirectories(LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32)`;
  `DefaultDllImportSearchPaths(System32)` on every platform invoke). A
  program or DLL planted under a trusted name, first on the parent's `PATH`
  and in the workspace, is never run or loaded.
- **Turn checkpoints.** They live in a git repository of the extension's
  own in a canonical-root namespace under extension global storage, never
  in the workspace's `.git` (no object,
  ref or index change, so a push cannot carry one). That git runs with the
  host's `GIT_*` variables removed, no system or global configuration, hooks
  pointed at an empty folder, fsmonitor off, and every conversion attribute
  unset, so no clean or smudge filter a repository names ever runs; its
  folder is 0700 on macOS and Linux. No checkpoint is taken when the
  storage and the workspace hold one another, compared as written and as
  resolved through links and junctions, and the tools never write inside
  the storage, so a model cannot plant a hook or filter there. Each window owns its write journal
  (with its staged copies) and presence; nothing of the workspace is
  captured; records use Git compare-and-swap
  refs, and a file restore/Redo claims one shared CAS ref before changes.
  Cleanup preserves a live window's resources and recent unreferenced
  objects, so another window can finish its ref writes. A stopped restore
  completes its Redo metadata before removing presence and releasing its
  reservation. Panel submissions and all Model API turns, including queued,
  scheduled and child turns, await their running marks before edits.
  Stored destructive Restore/Redo requires the actual attached Model API
  session; backend/trust is rechecked before file mutation and atomic commit.
  Every workspace-cwd Muse Code serve, including account-only probes, and
  configured local stdio MCP server publishes
  sticky unsafe presence before spawning. Extension-managed CLI commands, sandbox helpers and
  interactive/auth/MCP/installer terminals await the same native marker
  before process or terminal creation, then recheck application shutdown and
  manager generation. Terminal closure does not prove every descendant stopped.
  Shell/hook I/O retains an activity
  mark until its actual promise settles; without locally owned full shutdown
  proof it first publishes sticky unsafe presence. Current launched-process
  runners provide no such proof: normal exit, pipe drain, native host/window
  close and owner PID death do not prove all descendants stopped. A shell
  that could not start at all (no interpreter on `PATH`, `spawn` refused by the
  operating system or throwing) proves that no process exists and publishes no
  unsafe presence. Native,
  active-on-crash and old/unknown presence never age-expire into safety.
  Restoration is refused until explicit confirmed recovery removes only the
  exact stale unsafe presence JSON; saved records/refs/history are preserved.
  Current-version windows sharing the physical canonical root and this
  global-storage namespace share these fences; old workspace-specific stores
  remain read-only and unchanged. Older versions, different profiles/users/hosts,
  independently managed editors/processes and remote HTTP MCP services are
  outside that ownership guarantee. Pure file-tool Model API sessions can
  remain eligible. Native pre-edit
  exclusion and full shutdown still need upstream proof; their unsafe
  destructive path is disabled. A tool write whose preimage cannot be staged fails with a
  localized reason; failure logs contain error kinds rather than storage
  paths.
  A restore refuses a path whose canonical form is not the workspace's
  canonical root plus the path (a link or junction on the way) before each
  write or delete. A restore deletes only regular files, checks each file's
  content against what it expects just before changing it, writes through a
  temporary file that keeps an existing file's permissions (a re-created
  file gets default permissions with the execute bit it had), and leaves a file changed outside
  the conversation's turns, by another conversation's overlapping turn, or
  with unsaved editor or notebook changes as it is. File names reach git as
  literal paths, never as pathspec magic. None are taken in Restricted Mode.
- **Path confinement (Model API backend).** Every path a file tool names is
  resolved through the file system (links, junctions and short names)
  before it is read or written, and refused when it leaves the workspace,
  except that the memory tools are confined to their memory folders (the
  personal ones are outside it) and `read_file` may also read under the
  permission profile's `extraRoots`;
  the search worker skips any listed file that does. Edit Review and the
  rewind apply the same check before writing a file back. Windows names
  that would be reinterpreted are refused: alternate data streams
  (`a.txt:x`), device names (`NUL`, `COM1`), trailing dots or spaces.
- **Code intelligence (both backends).** The file a code intelligence tool
  is asked about is confined the same way, and a result VS Code's language
  service returns from outside the workspace (a library's declarations,
  another folder, a file reached through a link that leaves it) is left out
  and counted: its location and lines are never shown. A hover shows what a
  declaration says, so a hover for a symbol defined only outside the
  workspace is held back, unless the definition is in a language's library
  inside VS Code's installation or an extension's folder. What a language
  service infers still flows through: a symbol defined in the workspace
  whose type comes from a file outside it (an import from `../`, a
  `tsconfig` path) shows that type in its hover and its diagnostics, as it
  does in the editor. `rename_symbol` refuses a rename that would touch any
  file outside the workspace, create, move or delete files (seen through
  the edit's internal entry list, since VS Code's API lists only text
  edits; an edit that does not show its list is refused too), or change a
  file with unsaved changes, one VS Code holds differently from the disk,
  or one whose edit ranges no longer cover the old name (an edit the service
  made from an older version of the file). On the Model API backend it asks
  as an edit (a protected write when any of its files is one, named first on
  the card), and every file is confined and read again after the card and
  once more right before its own write, so nothing a formatter, a hook or
  the user wrote meanwhile is overwritten; a Stop before the first write
  writes nothing. On the Muse Code backend the `ide` server's code intelligence tools
  change nothing and declare themselves read-only (its image tools write
  images and its web fetch is not read-only); its rename returns the edits for
  Muse Code's own edit tool, and Muse Code 1.4.0 asks its own card for these
  tools in its on-request mode. The repo map reaches the Model API's
  instructions only in a trusted workspace.
- **Protected writes (Model API backend).** A file tool's write to `.git/**`, `.husky/**`,
  `.vscode/**`, `.idea/**`, `.devcontainer/**`, `.github/workflows/**`,
  `.agents/**`, `.muse/**`, another coding agent's folder (`.claude/**`,
  `.codex/**`, `.cursor/**`, `.gemini/**`, `.github/hooks/**`,
  `.github/copilot/**`, `.devin/**`, `.windsurf/**`, `.kiro/**`,
  `.clinerules/**`, `.amp/**`, `.opencode/**`, `.continue/**`, `.roo/**`:
  hooks, MCP servers, plugins and settings that agent runs outside these
  approvals), an agent's MCP or instruction file (`.mcp.json`,
  `opencode.json`, `opencode.jsonc`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`,
  `.cursorrules`, `.windsurfrules`, `.roomodes`, `.clinerules`,
  `.github/copilot-instructions.md`: an instruction steers the next agent
  that reads it), `.envrc` or `.gitmodules`, at any depth and in any letter
  case, and judged by where links and junctions lead, shows an approval card
  in every mode but Bypass (Plan refuses it), and no "always allow" rule
  covers it. The one exception is a Markdown note written by the memory
  tools inside a memory folder, which is an ordinary edit.
- **Protected writes (Muse Code backend).** Muse Code flags its own
  protected writes. The extension also judges each Muse Code file-write
  approval (`fileAccess`, any access but a read) by the list above. Muse
  Code names the file by its absolute path, so both separators split it and
  a file outside the workspace (`~/.claude/settings.json`) counts. Such a
  write is shown as protected, "Edit automatically" and the Auto reviewer
  never answer it, and its card offers no "Always allow" rule Muse Code
  could answer later writes by. A write Muse Code makes without asking is
  outside the extension's reach: in a live check (Muse Code 1.4.2, sandbox
  off, Manual) it wrote `.claude/settings.json` and a file outside the
  workspace without asking.
- **Saved plans (both backends).** **Save plan** is the extension's own
  write to `.agents/plans/`, and it asks in a modal first, as a protected
  write does. It creates a new file by a hard link from a hidden stage, so
  it never replaces a file. The plans folder must be the workspace's own
  `.agents/plans`: a link or junction to anywhere else is refused, and the
  folder is checked again after it is made and just before the link, so
  one swapped for a junction after the check is refused too (memory notes
  get the same re-check). A file system without hard links refuses the
  save rather than risk replacing a file. Restricted Mode refuses both
  saving a plan and implementing one.
- **A plan file is untrusted content.** Anything in `.agents/plans/` may
  have been written by a cloned repository or a tool, so a plan picked
  from **Plans…** starts a conversation in Manual (Plan when that is the
  starting mode), whatever `initialPermissionMode` says, and the model is
  told nobody confirmed who wrote it. Only a reply saved from a Plan-mode
  turn of the conversation on screen is sent as the plan the user
  approved; even then Bypass is never the starting mode in a remote
  window. What the model gets is what the panel showed, by construction:
  a plan reply is rendered, and its brief written, from one rewritten
  Markdown tree in which a link's destination, a picture's source, a
  title, a definition, a footnote and a code fence's info string are all
  shown text. Raw HTML, which the panel never renders, is the exception: a
  reply holding it is saved with a warning and not started. A control or
  format character (a direction override, a zero-width character, DEL or a
  C1 control) makes the panel paint text otherwise than the model reads
  it, so a reply or a plan file holding one is neither saved nor started.
- **Shell commands.** On the Model API backend the extension's own shell
  tool runs the command as an argument array through PowerShell or bash,
  never as a shell string, in the workspace root, with a timeout and an
  output cap, and, in the modes that ask, only after the user's approval, a
  matching allow rule, or (in Auto) the opt-in Auto reviewer's ALLOW. On
  the Muse Code CLI backend the CLI runs the commands inside its OS sandbox
  where that is set up; `museSpark.shellSandbox` at `auto` starts the CLI
  without the sandbox for a Windows workspace under the user's profile
  (where the sandbox does not reliably run commands: 1.4.2 ran one there
  on the owner's machine and never finished one on a freshly set-up rig,
  2026-10-04), and `off` never sandboxes; both leave the approval cards in
  place for commands.
- **Muse Code's file writes.** Muse Code asks before none of its file-tool
  writes except those to `.git`, `.muse` and `.agents`, in every mode, Plan
  included (Plan is its `denyUnmatched`, which still lets the file tools
  edit). With its sandbox the file tools cannot write outside the workspace
  ("absolute path is outside the workspace"); without it (`--disable-sandbox`)
  they can write anywhere the user can, with no approval, as Meta's
  permissions page documents and the 2026-10-04 probes confirmed. Other
  coding agents' configuration folders inside the workspace (`.claude`,
  `.cursor` and the like) are ordinary files to Muse Code. The extension can
  judge only what Muse Code asks about (by the protected-write list above),
  and the MSP protocol offers no way
  to add rules ("select, never create"), so it warns once per window when
  the sandbox is off and says in the Diagnostics report where the file
  tools can write; the rest is Muse Code's to change.
- **Check commands and `then_run` (Model API backend).** The commands the
  extension runs after the agent's edits (`museSpark.checkCommands`,
  machine-scoped, none by default) and the one an edit's `then_run` names
  take the shell tool's own hooks and permission path: the user's
  PreToolUse, PostToolUse and PostToolUseFailure hooks see each as a call
  of the shell tool (a denial, a rewrite or a demanded question holds), as
  does PermissionRequest wherever the shell's card would show; they ask wherever a shell command would ask (Manual,
  Edit automatically and Auto, unless one of your command rules allows them),
  never run in Plan mode or Restricted Mode, and
  run with the shell tool's runner, job object and time cap. The agent can
  change what a check runs (a `package.json` script), which is why they
  ask. Their "Always allow in this session" is kept apart from the shell
  tool's rules (in both directions: a check's grant never answers for the
  agent's own shell call of the same command, nor a shell grant for the
  check), and before any live Model API conversation or subagent in this
  workspace starts writing a file that may decide what a command
  runs (the manifest, a `Makefile`, a tool's configuration, a file the
  command names by its path, its name, its path without extension, as a
  dotted module or as its folder's entry file; for a command with quotes,
  escapes, variables, substitutions, globs or operators, any file) it no
  longer answers until the user's next message. A pending write still
  invalidates the grant after a new message and in newly opened sessions;
  a check started during the write cannot certify its completed state.
  Project memory writes and a new note's index notify the same ledger when
  inside the workspace. That is judged on the
  command the rule is keyed on (after a hook's rewrite) and again right
  before the command runs. The shell tool's own session rules keep their
  earlier behaviour (PLAN §3 Q12). Edited file names reach a check only as quoted
  arguments after `--`, and only files that exist in the workspace; a name
  that starts with `-` or `@` or holds a control character keeps the check
  from running, and on Windows so does one holding `"`, `&`, `|`, `<`, `>`,
  `^`, `%` or `!`, which Windows PowerShell 5.1's argument passing and
  `cmd.exe` (for a `.cmd` or `.bat` program) would read as syntax (measured:
  `x&echo.INJECTED` ran a second command through a `.cmd`). `then_run` runs
  only if the file still holds what the edit wrote.
- **Opening files for their diagnostics.** VS Code's language servers
  report only on files an editor shows, so the verify loop and the
  `getDiagnostics` tool open files. Opening a file can make an extension
  load its configuration as code (an ESLint or Prettier JavaScript config,
  `package.json`, `node_modules`), so neither ever opens or formats such a
  file, and once any live conversation or subagent starts writing one the
  loop opens and formats nothing
  more until the user's next message. `getDiagnostics` opens only a file
  inside the workspace by its real path (links and junctions resolved).
  Every later act on an edited file (format on edit's write-back, `then_run`,
  the diagnostics' show and read, a check's file arguments) uses the real
  path and canonical name confinement found at the edit and checks, just
  before, that the file is still there and still holds what the edit left
  (a check's arguments: still there). Format on edit's write-back is a
  conditional write: the file's bytes are compared with what the edit wrote
  before the write and again immediately before the rename, and a changed
  or removed file, or one an editor holds unsaved text for (by either name), is left alone (its folder is not made again). What
  remains is the moment between the last comparison and the rename: on
  POSIX a change saved in it is replaced, and a program still writing
  through a handle it held on the old file writes into a file that no
  longer has a name; on Windows a program holding the file open makes the
  rename wait and compare again, but a change saved and closed in that
  moment is replaced.
  Muse Code's own edits are not seen by the extension, so after Muse Code
  writes such a config, a later `getDiagnostics` request for an ordinary
  file can still open that file and let the extension load the config.
- **Installing Muse Code.** The panel runs only Meta's published install
  command for the platform (`constants.ts` `MUSE_INSTALL_COMMANDS`), and
  only after a confirmation that shows it, in a visible terminal. It never
  runs it silently or with arguments from the workspace.
- **Hooks (Model API backend).** Off by default and machine-scoped, and
  loaded only in a trusted workspace. Hook commands run as the user outside
  the agent sandbox, with an environment that excludes the Model API key
  and any `*_API_KEY`, standard input capped at 256 KiB, output capped at
  16 KiB, a timeout of at most 600 s, and the process tree ended on cancel.
  A hook can approve an ordinary tool call but never a paid call or a
  protected write: a paid call always reaches the paid-use popup (Plan
  refuses it), unless
  the user allowed that feature always in this (trusted) workspace, and a
  paid image aimed at a protected path asks even then.
- **MCP servers (Model API backend).** Started only in a trusted
  workspace. A local server sees only an allow-listed part of VS Code's
  environment plus its own `env`; the Model API key is never passed. On
  Windows each stdio server runs in a job object that ends its descendants.
  Remote error bodies and authentication challenges stay out of tool
  errors and logs.
- **Import from other agents (D64).** Import copies an item only to a place no more exposed than where it was: personal stays personal, a git-ignored file is never copied into a tracked one. It does not look for credentials in what it copies.
  Canonical paths classify personal versus project scope; `git check-ignore`
  through the safe metadata runner distinguishes ignored from tracked.
  A non-repository folder counts as tracked; unknown classification refuses
  the item. Targets are classified again after final path checks at write
  or editor edit time. Project sources require trust. Project target
  components refuse symbolic links and junctions, including dangling links;
  bounded reads verify file identity, creates publish whole exclusively,
  and rules appends refuse changed prior text or a result past the limit.
  The current folder, trust and activation are checked synchronously after
  the last await and before showing or editing a project target. Config
  entries are unsaved WorkspaceEdits for user review and save, never direct
  writes or clipboard transfers. Preview/picker output contains metadata
  only; logs contain counts and fixed reasons only. Active MCP transport
  values stay unchanged; inactive and unknown fields are dropped by name.
  Unsupported hook restrictions are refused, so nothing is widened.
  Item names remain visible; the import makes no content-based promise that
  a file is free of credentials. Native writer races at the last filesystem
  step remain bounded by the existing checks, not eliminated.
- **Web fetch (both backends).** The model can ask the extension to read a
  page. Only `https://` URLs without credentials, of at most 2,048
  characters, on public internet addresses: the name is resolved on the
  user's machine and refused when any answer is loopback, private,
  link-local, carrier-grade NAT, a cloud metadata address or reserved
  (IPv4 carried inside IPv6, the network's own NAT64 prefix included, is
  judged as IPv4; while that prefix cannot be learned, no IPv6 answer is
  used), and local or reserved names, with any trailing dots, are
  refused before any lookup. The connection is pinned to the checked
  addresses, raced as RFC 8305 says (TLS verifies the name); through a proxy
  the tunnel is asked for that address, and only an answer that arrived over
  TLS is read. Same-host redirects are checked and pinned again on every
  hop, with no deadline of ours: the fetch waits until the page answers or
  Stop ends the wait, saying how long it has waited; another host's is handed
  back to the model, which asks again. At most 5 MiB of decompressed body
  is ever buffered per page (a caller-named smaller ingress cap still
  refuses past itself); past the window the stream stops and the page
  converts truncated-with-notice, never refused, so a gzip/Brotli bomb or
  a fast text stream costs no more than the window of host memory. Text
  types only. HTML is parsed
  by parse5 on a worker thread per page (at most two at once) stopped at
  10 seconds or 512 MiB, its output bounded; only what is never page text
  by structure (scripts, styles, template content, `<noscript>`, embedded
  media, form controls, SVG, MathML) is left out, and no rendering is
  emulated, so the model gets the page's text as served, including text a
  stylesheet, a hiding attribute or a script would keep off screen, all of
  it marked untrusted; XHTML is refused. On the Model API backend each host asks in
  every mode but Bypass (Plan refuses), and a `PermissionRequest` hook's
  allow does not replace that card; on Muse Code the `ide` tool is listed
  only in a trusted workspace without `sandboxNetwork: restricted`, carries
  `readOnlyHint: false, openWorldHint: true`, the extension asks before
  every call, and a call Muse Code stops waiting for (its request closed, or
  `notifications/cancelled`) fetches nothing more. The page reaches the model
  between random markers as untrusted content; only short tokens of what a
  server sent appear outside them. Residual risk: an intranet service on a
  public address looks like the internet, the URL itself can carry
  conversation text to the host the user approved, and the proxy decides
  for the address, not the name (PLAN.md §9).
- **Browser check (both backends, M81).** The page runs in Google's Chrome
  for Testing headless shell, one version pinned per extension release,
  downloaded only after the user's consent (or `browserCheckRuntime` set
  to `download`, machine-scoped, never a repository's) through VS Code's own
  network stack, with at most three redirects that stay on the pinned
  storage origin and path. The archive's length (1% slack while it streams)
  and SHA-256 are checked before any byte of it is read; the ZIP reader takes
  only what the pinned archives use (one disk, no ZIP64, no data
  descriptors, stored or deflate, regular files, safe and unique names,
  every write inside its folder, every entry's length and CRC, output
  bounded while inflating), files are created private (0600, the pinned
  executables 0700), the executable's length and SHA-256 are checked, and a
  receipt and one rename publish it; another window's winner is used only
  after it verifies. Before each check the executable's metadata is read
  again (hashed again when it changed), and a pin 45 days past Google's
  publication refuses. The browser starts with a fixed command line (CDP
  over a pipe, never a port; a fresh private profile; a projected
  environment), and its own report of that command line is held to it: each
  switch exactly once, none of the forbidden ones (another proxy or
  resolver, a debugging port, extensions, the sandbox off, features, policy).
  Its network goes to the check's own proxy on 127.0.0.1 (Chrome's implicit
  loopback bypass removed, the same proxy on the private context): plain
  HTTP only to loopback or a host the user widened, parsed strictly, heads
  bounded (16 KiB, a request head within 3 s, 64 connections), sign-in
  challenges and credentials removed both ways, CONNECT only to a widened
  host. The browser's resolver rule fails every name but the loopback
  addresses; integrated sign-in is allowed only for a reserved name that
  cannot exist, and a CDP sign-in request is cancelled. The check's own
  canaries (default, page and audit phases, fresh nonces, exceptions bound
  to one frame and phase) must show the route, the sign-in stripping, WebRTC
  and WebTransport held, or the check refuses; a network-service restart
  refuses too. Residual risk: `https` and WebSocket tunnels to a widened host
  are opaque, and a site there may use this computer's account (on Windows
  especially); the network service runs with Chrome's own sandbox settings,
  not an OS sandbox of the extension's; and the confinement is the
  browser's construction checked at runtime, not a kernel boundary
  (`docs/certification/m81.md`).
- **Webview.** `default-src 'none'`, a per-load script nonce, no remote
  origins, no inline styles; every message between the host and the
  webview is validated against a schema.
- **Review (M70).** A review's git material (diffs, file names, branch
  name, commit message) reaches the model between random markers under
  a sentence that calls it untrusted data; a marker the material already
  holds is replaced. Git runs for a review only in a trusted workspace, as
  the prompt's git facts do: no `core.fsmonitor` hook (an empty value, which
  older Git reads as disabled too), no signature program, no replace refs
  (`--no-replace-objects`), no external diff driver or text conversion
  (`--no-ext-diff`, `--no-textconv`), and every configured clean and
  process filter program and its required flag overridden for each call
  (their names are read, never their commands; the working-tree diff
  compares saved text). A revision the user names can never read as a git
  option. Each request is bound to its folder's physical identity (canonical
  path, device and inode), so a link or junction retargeted while a picker
  is open or git runs cancels the request before foreign material is
  returned; the last check before the turn is sent is synchronous and does
  not exclude an unrelated replacement after it (the residual every
  path-then-act check has). Files that may hold secrets are left out of every
  diff. Repository branch names and recent commit subjects are omitted from
  Reviewer system instructions: git material belongs in the untrusted turn
  block. The date and trusted workspace rules remain. On the Model API the
  Reviewer has only tools that read, and any
  other call is refused in every mode, Bypass included; on Muse Code the
  review turn runs in Plan mode, which Muse Code's own allow rules still
  apply to, so it is not claimed strictly read-only, and the mode the user
  had comes back when it ends (Bypass only while its setting still allows
  it). The review pane's Revert writes back through the same workspace
  confinement as Edit Review (canonical path, links and junctions), refuses
  a file whose editor has unsaved changes, serializes writes to one file,
  and runs as a checkpointed edit like any other explicit edit. Its writer and
  deletion adapter invoke the original/canonical dirty-buffer predicate inside
  that admission, immediately before I/O; a buffer dirtied during the wait
  refuses the operation and releases the activity lease.
- **Prompt injection.** Workspace files, rules, skills and custom agents
  reach the model by design in a trusted workspace, and so do fetched web
  pages (marked as untrusted content); the permission modes and the approval
  cards are the control, and the transcript shows each tool call.
- **Custom agents (Model API backend, M76).** An `AGENT.md` is input someone
  else may have written: it is read only up to 64 KB and only as a regular
  file, parsed with a schema, and refused when its front matter cannot be
  read whole (so a list or a repeated key never reads as "every tool"); its
  fields are bounded and free of control and direction characters. It can
  only narrow the session: its tool list binds every call, its permission
  mode never exceeds the session's (and survives a mode switch), and a model
  it names passes the contributor-tier checks of your own choice.
  Contributor models are blocked in a confidential workspace
  (`museSpark.confidentialWorkspace`); a model different from the parent's
  asks the paid-use popup even when subagents are allowed always. The agent's
  prompt is explicitly labelled as untrusted, with its source, below the workspace rules; in
  an untrusted workspace no agent is offered and a project file's prompt is
  left out of a resumed child's instructions. A model writing an agent file
  is a protected write (`.agents/**`) and asks in every mode but Bypass
  (Plan refuses it).

- **Imported sessions (M84).** A session-export file may come from anyone.
  Parser failures do not quote the file, and field names are scrubbed before
  bounded validation details reach notices or logs. Export scrubbing covers
  every string value, including arbitrary ids and error labels, and removes
  the credential shapes the log redactor knows (`src/core/redact.ts`, the
  one list) and the key digest; a secret in any other shape is not
  recognised, so the redacted file is shown before it is saved. Ordinary
  UUIDs and protocol words stay intact. The share view's section keys include
  their position and import remints ids, so redacted ids carry no live reference.
  It is parsed whole before use: at most 16 MiB and 20,000 items, the known
  format and version, and no field the schema does not name. An import
  takes nothing privileged from it (no permission mode, model, session
  rules, goals, schedules, patches or ids), hands the model each imported
  turn as untrusted data in a user message, and opens the conversation in
  Manual (or Plan) every time, whatever the initial mode; only the user's
  own mode change relaxes it; a plan written in it is implemented as
  untrusted content, in that asking mode too. A share file renders
  read-only: its code blocks have no Insert or Apply, nor do an imported
  conversation's, and its links go through the same http, https and mailto
  filter as a reply's.
- **Release pipeline.** A tag is released only when it names the manifest
  version and points at a commit on `main`; the Marketplace PAT reaches one
  step, after an install that runs no package scripts; no checkout keeps a
  token; every job has a timeout.
- **The macOS dictation helper** is ad-hoc signed, not notarised (owner
  decision); it is not quarantined when VS Code installs the extension, so
  Gatekeeper normally does not assess it; a copy that carries the quarantine
  attribute is assessed and refused.

Fixed runtime account ports keep their backend identity through display-order
changes and account removal. A missing non-default binding cannot use the
legacy Meta key; only an absent Meta default record uses that fallback.
Malformed configured provider records refuse before any fallback key read.

More detail: `docs/PRIVACY.md` and PLAN.md §9.

The packaged Muse Judge phase-2 factory starts no service at activation.
Explicit CLI/MCP dispatch loads it without a chat backend; unavailable source
and offline/surface adapters refuse before inference. Its loopback boundary
requires exact Host, rejects every Origin, authenticates every request with
a fresh private bearer and bounds streamed input before calling an injected
runtime. macOS extended ACLs refuse startup. Installed Windows ACL and
integrated admitted-source receipts remain required before that surface is
supported; fake boundary tests do not certify durable paid admission.

## Headless CI boundary (M80, PLAN D65)

The frozen M80 contract adds memory-only stdin authentication to exec and a
second trusted installed scanner child. Lanes A to D are implemented (their
fake-only checks were deleted on 2026-10-17); the live receipt LA passed on 2026-10-05,
L and LR acceptance is pending, and this policy defines its required boundary.
The Action step directly execs its trusted absolute launcher. Only that initial
run-step environment holds the Model API key; launcher deletes variable before
children and holds it in memory until cleanup. It sends key only by private
stdin to exec and scan-secrets. Neither stores it or passes it to children.
Git/tools/hooks/checks/install/apply/publish never receive it via env/argv/file.
Local OS credential authentication is unchanged; CI uses no auth set/keyring.

One bounded owner covers diff generation, exec, extraction, patch Git, scanner
and publication. Stop revokes eligibility, starts no later child, forwards exact
signal, escalates/reaps under fixed bounds and clears references/staging in
finally. Scanner failure/cancellation/overflow withholds entire patch. Exact
staged-byte scan includes removed/context/deleted lines; binary/image changes
withhold the whole fix. No redaction rewrites published patch bytes. A
stopped or failed wrapper publishes nothing, not even its result.
Every Git command runs with no system and an empty global configuration, no
inherited `GIT_*`, empty hooks, fsmonitor, external diff/textconv and signing
off, and its configuration closed by shape: any effective configuration name a
fresh `git init` does not write (URL rewrites, includes, ssh commands,
upload/receive-pack, credential helpers, filters among them) refuses the
command before it starts. Network commands use only the validated remote's own
transport and never discover a parent repository. Tokens are explicit
one-command headers only. A candidate digest is visibly unsigned. Registry
installation requires npm 11.19.0's same verified bundle, subject/lock/registry
SHA-512, release predicate and signing-certificate URI identity.

Residuals: initial OS environment remains inspectable by same user; deleting
variable cannot erase that record or guarantee memory zeroization. Private
self-hosted warns; public self-hosted refuses. Collaborators can change workflows
under GitHub trust. Use secret-free checkout: ordinary readable workspace files
can reach Meta; no M78 deny-read guarantee exists. Instruction markers do not
prove prompt-injection immunity. Redaction/scanning covers known patterns/exact
literals only. A patch can change unprotected scripts/actions that execute later.
Run proposal, secret-free tests and privileged push in separate jobs, and **read
proposal before maintainer approval**. Passing tests are information, not approval.
POSIX signal e2e is skipped on Windows; argv/injected-env hashes do not establish
full environment-block audit. Full boundaries, bounds and pending receipts are
in [docs/ci.md](docs/ci.md) and [m80.md](docs/certification/m80.md).

## Resource ownership and disk cleanup (M107 candidate)

The governor narrows concurrency and defers new work; it never kills,
suspends, raises priority above normal, requests elevation or installs a hard
memory ceiling. Stop/cancel use the independent registered-tree API. Native
actions require membership plus birth identity immediately before acting;
unknown proof retains occupancy and refuses fallback signals. Windows keeps
owned job/member handles. Linux cgroup operations use held descriptors and
verify containment, including exclusion of the harness. Direct cgroup kills
retain their descriptors until settlement. A harness found after freezing is
reported as `harness_in_tree` and thawed without signalling it.

Empty Linux scope removal uses a pinned parent, but the final identity read
and `rmdir` remain two syscalls. A same-user racer can substitute an empty
leaf between them; nonempty replacements are refused and no contents are
recursively removed. The SDK's private shutdown ladder and native launch
bindings require separate qualification; they are not governed actuator proof.

Cleanup requires a private canonical base, recorded creation identity and
marker, fresh tree exit and handle-confined traversal. Foreign/platform
helpers must be trusted and missing proof refuses cleanup. Content moved into
an already harness-created root follows the owner's stated content rule;
replacements of the root or ancestors do not. The final DK repair is joined: POSIX
publication and quarantine/restore use no-replace operations and held/name
identity checks; creation rejects adoption of an older directory and binds its
marker to the native creation identity. The final same-user empty-name window
can remove an empty replacement only, never populated file content. Persisted
registry discovery, retained publication-artifact recovery and macOS/Windows
native qualification remain required before cleanup is certified.

Resource history removal (retention and **Delete history**, RVM107W2G/W2H)
never deletes a checked pathname: the entry is renamed to a fresh `.removing-*`
name in its validated parent and deleted only once that name proves to be the
validated entry (dev/ino) in the same parent; success means the entry and
every quarantine of its name, in the current or the earlier
`.removing-<uuid>` format, are gone. Linux runs every step through the
parent's no-follow descriptor (`/proc/self/fd`). Windows holds a handle on the
entry, which makes Windows refuse to rename any of its ancestors, through the
rename and the delete. Node offers neither on macOS, so a same-user process
that replaces directories inside the private data folder, timed to the
operation, can (a) during the rename, move an outside entry to a quarantine
name in its own directory (that call refuses, never deletes it, and puts it
back only when it is reachable from the validated parent), and (b) between
the last proof and the delete, redirect the delete to an entry with that same
quarantine name under the swapped-in directory; that call is not guaranteed to
notice (it reports `usageRemoveIncomplete` when the directory is swapped back
before its final check, and can succeed when it is not). On every platform the
recursive delete inside a proven quarantine is Node's path-based `fs.rm`, so a
same-user process writing into that quarantine while it is deleted could swap
a subdirectory for a link.

A refused removal puts the entry back without replacing anything that took its
name: a file by `link` (no-replace on every platform) and then unlink; a
directory on POSIX after claiming the name with an exclusive `mkdir`, so the
rename can replace only an empty directory (a same-user racer that swaps its
own empty directory in for the claim in that instant loses that empty
directory, never content); if that rename fails, the claim is removed again
with `rmdir`, which never recurses. Windows never renames over a directory but
does over a file, and cannot claim the name for a directory, so the put-back
checks that the name is free immediately before the rename and leaves the
entry quarantined if it is not: a file created at the name between that check
and the rename is replaced (the residual). Anything not put back stays under
its quarantine name. A refusal by the commit fence is reported as the fence's
own error (`resourceHistoryLockLost`); `usagePathChanged` means the entry or
its parent changed.

Appends, live minutes, daily rows, retention and **Delete history** run under
one write lease, and every append, live minute, daily-row write and retention
removal commits through a fence: at the last step, after the destination is
open or staged (before the write on the open append handle, before the stage's rename, before
a proven quarantine is deleted), it refuses unless the lease's generation is
still current and the change is after the reset boundary. A lease is reclaimed
only once it is 30 s old, and a reclaim moves the generation. A holder paused
between that check and its final call can land only in the tree it opened or
staged in. A tree that Delete history removed meanwhile takes that write with
it: an open append writes to the removed file (POSIX), and a staged write's
stage is gone, so its rename fails (every platform). On Windows an open append
handle makes that Delete history fail instead, to be retried.
Reads drop journal, live and daily-row data at or before the boundary. Static
links inside the store are refused on every operation; links above the data
folder (Windows profile junctions, macOS `/var`) are resolved once and are
normal. Each claim has a test (RVM107W2G and RVM107W2H in
`test/unit/resourceHistoryReview.test.ts`).

D100's per-job process/birth caps use the independent registered-tree stop API
only for the offending job. Ordinary machine pressure still never kills work.
Observed births are sampled, so very short-lived unobserved descendants remain
a native launch/accounting qualification. Unknown membership never permits a
raw PID or process-name fallback.

Actuator lifecycle, runtime/UI/source mounts, persisted registry discovery,
all-volume watch targets and journal/paired-device joins are recorded as
explicit ports in [M107](docs/certification/m107.md); no production fake fills
them. Host-API, split, artifact-size and package gates remain required.

## Deterministic reports (M113)

Report data crosses strict schema boundaries and the shared structured scrub
before hashing, rendering, caching or history storage. Confined bounded storage
refuses links and serializes writers through PID/birth-identity ownership leases.
Source deadlines, bounded Git output and network admission prevent a source from
holding collection indefinitely. Network readers retain one rate queue per host,
recheck live policy before dispatch and discard canceled late responses. Saved
reports verify their canonical content hash and exact workspace/kind/scope before
retrieval or comparison. Rendered HTML runs inside an empty-sandbox frame under
a nonce-bearing outer CSP. No backend is imported by a reporting bundle.

Store/workflow/release and posting service shapes are not inferred. They remain
unavailable until approved captures and identity-owning adapters exist. Scheduled
saves, mail and browser destinations likewise require the M115/M109/M110 authorities;
no unbound destination is presented as delivered.

## Issue watchdog (M115w)

The watchdog reads a repository's issues and posts as your own GitHub
sign-in, read silently from the credential store only by the commands that
call GitHub; no token is printed, logged or put in a record. Issue titles,
bodies and comments are untrusted data: the evidence pack fences them, the
guard names instruction-like phrases, and no code path takes a command, a
path, a label or a permission from issue text. Until M109's taint lane
merges the watchdog is report only and posts the acknowledgement alone; a
spam verdict closes its record without any post. Every post carries an
automated note and an invisible marker naming its flow, round and kind; the
step that reads, posts and records runs under the repository's cross-process
lock, so a restart or a second window never posts the same thing twice.
Public posts are English. Its record files hold the policy, each issue's
stage, findings, a hash of the title and body, and no credential.

## Multimodal adapter boundary (M105)

Companion media upload is an unmounted M104 integration adapter, not a new
listener. Its tested contract requires exact loopback Host and Origin,
per-window bearer, custom header, Fetch Metadata and no cookies; streamed
bytes are capped, sniffed and kept in an exclusively created private temporary
file. Cancellation, session-epoch changes and completion remove that source.
Native attachment bridge frames carry metadata/tokens, never file bytes or
credentials. Production mounting waits for M104's guarded launch exchange and
private storage; provider consumption waits for captured capability, consent,
exact budget and Files ledger bindings. Missing ports refuse explicitly.

## MCP connector boundary (M124, PLAN D106 and D240)

- **Authority stays here.** A connection grant (workspaces, scope
  families, content, user library) is created only with a typed
  confirmation in an interactive terminal and stored owner-only outside
  every repository; launching `mcp` or trusting a repository grants
  nothing. Re-enabling after the kill switch needs the same confirmation;
  revoking and switching off never ask.
- **Our approval decides effects.** Every write returns `awaitingApproval`
  and takes effect only when our loopback approval page (M104 C's
  companion server: one-use launch code in the URL fragment, a per-window
  bearer kept in page memory, exact Host/Origin, Fetch-Metadata and CSP)
  posts a decision for the digest it showed. The digest binds principal,
  grant generation, workspace, tool, exact payload, target generation,
  price and a 120-second expiry; the dispatch re-reads them and consumes the
  approval once. MCP arguments (strict schemas refuse unknown fields such
  as `confirm`), client responses, elicitation answers and tool annotations
  never reach the decision. No tool answers approvals, edits grants or
  exposes a shell, files, credentials or OAuth administration.
- **Residual:** another process running as the same OS user could open the
  approval page if it obtained a launch code (it passes once through the
  OS browser opener's arguments) or edit the owner-only grant files; the
  connector does not isolate same-user processes, as D106 states.
- **Stop is never gated.** `muse_stop` and `muse_schedule_cancel` skip the
  call limiter, the kill switch, the approval queue and audit failure; they
  still require a live grant and the workspace.
- **Bounded and audited.** 64 KiB frames (refused before parsing) and
  results, 60 calls a minute per connection with a burst of 10, 4 reads at
  once, 2 pending approvals, a 2-second poll floor and a 15-second call
  deadline. Reads and writes fail closed when their audit line cannot be
  written. Paid authority is zero; `paid:request` cannot be granted.
- **Child processes.** The runtime removes credential variables from its
  environment before the connector loads; the only process the connector
  starts is the fixed OS opener with the checked loopback URL.
- **The HTTPS endpoint is the person's own (D240).** `mcp serve-http`
  binds loopback unless the person names a wider address, serves plain
  HTTP only on loopback behind a tunnel of theirs, and runs no service,
  domain or account of ours. Its authorization server is the PC itself
  (`oidc-provider`): authorization code with PKCE S256, tokens bound to
  this one resource and verified on every request, rotating refresh
  tokens whose reuse ends the sign-in, and consent that needs an owner
  code printed only in the connector's terminal. Discovery and the
  sign-in redirect use only the public URL the person set, so a
  forwarded host or an absolute-form request line cannot point the
  token, key or revocation address somewhere else. Tokens are stored as
  digests in the same owner-only folder; revoking the grant or removing
  a client ends its tokens at once. A sign-in grants no authority beyond
  the connection grant above, and no token becomes a provider key or
  reaches a child process.

## Home node LAN profile (M110a0 S0)

- **Verified install.** The LAN installer (`deploy/install/install.sh`)
  refuses any tarball whose SHA-256 entry or GitHub attestation does not
  verify for the exact file, and refuses reinstalls, unknown versions and
  non-root runs. The layout step pins every mode (directories 0755, files
  0644, the state root and workspaces 0700) and fails the install when a
  member is missing or the node runtime cannot be read.
- **Two users, one bus.** `muse-node` (10001) owns the state and serves;
  `muse-tools` (10002) will run tools with no write access to it; both
  share the `muse-bus` (10003) group. Fixed numeric ids keep ownership
  identical across reinstalls.
- **The node's port only.** The profile opens `8443/tcp` and nothing else;
  the guides bind a chosen LAN address, never a wildcard, on native Linux
  and both Docker Desktops.
- **Wipe destroys.** `wipe --confirm-wipe` holds the lock, destroys the
  key slots and the identity, then removes the state root and the recorded
  workspace volume together. Without the flag, or on a running node, it
  refuses and keeps everything.
- **Stale locks are the operator's.** A crash leaves `service.lock`
  behind; the CLI refuses while the file exists, and recovery is an
  explicit `rm` after checking no node runs — never automatic.
- **No credentials in the installer.** Attestation runs under the
  operator's own `gh` sign-in; the installer takes no key, token or
  passphrase and stores none.
- **Residuals:** serving still refuses `unavailable` (no supervisor yet),
  so no listener, passkey or session boundary is claimed; the attestation
  success path and every host runbook in
  `docs/certification/m110a0-hosts.md` await their PCs.
