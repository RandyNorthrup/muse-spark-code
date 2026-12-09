<p align="center">
  <img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/banner.png" alt="Muse Spark Code: Meta's Muse Spark as a coding agent in your editor" width="100%">
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=RandyNorthrup.muse-spark-code"><img alt="Marketplace version" src="https://badgen.net/vs-marketplace/v/RandyNorthrup.muse-spark-code?label=Marketplace&color=3b6cf6"></a>
  <a href="https://marketplace.visualstudio.com/items?itemName=RandyNorthrup.muse-spark-code"><img alt="Marketplace installs" src="https://badgen.net/vs-marketplace/i/RandyNorthrup.muse-spark-code?color=3b6cf6"></a>
  <a href="https://open-vsx.org/extension/RandyNorthrup/muse-spark-code"><img alt="Open VSX version" src="https://badgen.net/open-vsx/version/RandyNorthrup/muse-spark-code?label=Open%20VSX&color=3b6cf6"></a>
  <a href="https://open-vsx.org/extension/RandyNorthrup/muse-spark-code"><img alt="Open VSX downloads" src="https://badgen.net/open-vsx/d/RandyNorthrup/muse-spark-code?label=Open%20VSX%20downloads&color=3b6cf6"></a>
  <a href="https://www.npmjs.com/package/muse-spark-code-acp"><img alt="ACP agent: npm version" src="https://badgen.net/npm/v/muse-spark-code-acp?label=ACP%20agent%20(npm)&color=3b6cf6"></a>
  <a href="https://github.com/RandyNorthrup/muse-spark-code/releases/latest"><img alt="ACP agent: GitHub Release" src="https://badgen.net/github/release/RandyNorthrup/muse-spark-code?label=ACP%20agent%20(GitHub)&color=3b6cf6"></a>
  <a href="#install-in-your-editor"><img alt="Total downloads (all channels)" src="https://badgen.net/https/muse-marketplace-hook.objectipy.workers.dev/badgen/downloads"></a>
  <a href="#git-and-pull-requests"><img alt="GitHub app installs" src="https://badgen.net/https/muse-marketplace-hook.objectipy.workers.dev/badgen/app-installs"></a>
  <a href="https://github.com/RandyNorthrup/muse-spark-code/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/RandyNorthrup/muse-spark-code/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.bestpractices.dev/projects/17538"><img alt="OpenSSF Best Practices" src="https://img.shields.io/cii/summary/17538?label=OpenSSF%20Best%20Practices"></a>
  <a href="#install-in-your-editor"><img alt="Editors: VS Code-based (engine 1.99 or newer) and ACP" src="https://img.shields.io/badge/editors-VS%20Code--based%20%C2%B7%20ACP-2b7de9"></a>
  <img alt="WCAG 2.2 AA checked" src="https://img.shields.io/badge/WCAG%202.2-AA%20checked-2b7de9">
  <a href="#languages"><img alt="15 languages" src="https://img.shields.io/badge/languages-15-2b7de9"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-green"></a>
  <a href="https://www.paypal.com/donate/?hosted_button_id=Q9VC7B42R7K82"><img alt="Donate via PayPal" src="https://img.shields.io/badge/donate-PayPal-0070ba"></a>
</p>

**Muse Spark Code** puts Meta's Muse Spark model to work in your editor as a
coding agent: as an extension in VS Code, Cursor, Windsurf, VSCodium and other
VS Code-based editors, and through its ACP agent in Zed, JetBrains IDEs,
Neovim, Emacs and more ([install](#install-in-your-editor)). A chat panel streams answers, reads and edits your files with
reviewable diffs, runs commands behind permission modes, and delegates to
subagents you can watch and steer. It also remembers past conversations and
takes dictation from your microphone. It runs on your Muse subscription
through the Muse Code CLI, or on a Meta Model API key, and never hands the
key to the CLI.

> Unofficial. Not affiliated with or endorsed by Meta. "Muse Spark" and "Muse
> Code" are Meta trademarks. You bring your own credentials.

[Enjoying Muse Spark Code? A star on GitHub helps other people find it.](https://github.com/RandyNorthrup/muse-spark-code)

The [roadmap](ROADMAP.md) shows what is in the next release, what is being
built, what is planned and what each release shipped.

**Contents:** [What's new](#whats-new-in-0191) · [Roadmap](ROADMAP.md) ·
[Governance](GOVERNANCE.md) ·
[Highlights](#highlights) · [Screenshots](#screenshots) ·
[Get started](#get-started) · [Backends](#backends) · [Subscriptions](#subscriptions) ·
[Permission modes](#permission-modes) ·
[Several accounts](#several-accounts-per-provider) ·
[Developer options](#developer-options) ·
[Rules, skills and memory](#rules-skills-and-memory) ·
[Muse Code's own tools](#muse-codes-own-tools) · [Web fetch](#web-fetch) ·
[Browser check](#browser-check) · [Design](#design) · [The panel](#the-panel) ·
[Voice dictation](#voice-dictation) · [Paid features](#paid-features) ·
[Languages](#languages) ·
[Limits](#limits) ·
[Commands](#commands-and-keybindings) · [Settings](#settings) ·
[Requirements](#requirements) · [Privacy](#privacy-and-security) ·
[Troubleshooting](#troubleshooting) ·
[Reporting a problem](#reporting-a-problem) · [Development](#development)

Candidate schedule budgets and consent, and rental cost evidence, use exact decimal USD. Saved
reports write money version 2; historical numeric reports retain their original
hash verification and migrate when read.

## What's new in 0.19.3

- **Meta `muse-ember-1.1` and full native Meta model listing.** Added
  `muse-ember-1.1` (Standard mode, 1M context, 524,288 max output,
  `minimal`–`max` reasoning effort, flat `$0.07` / `$0.002` cached / `$0.35`
  per 1M published rates) and updated **Models & Agents** to list
  `muse-wonder-1.0`, `muse-ember-1.0`, and `muse-ember-1.1` alongside
  `muse-spark-1.1`–`1.3` with each tier's own price card.
- **Pinned VS Code chat viewport (fixed double scrollbar).** Locked the chat
  webview shell so only the inner transcript and bounded popovers scroll —
  keeping the header pinned at the top and the composer flush at the bottom
  with no outer scrollbar or blank gap below.
- **Provider catalog and agent SDK refresh (`2026-12-08`).** Updated the
  vendored `models.dev` snapshot across all 15 providers (`+13` OpenRouter
  including `meta/muse-ember-1.1:free`, `-11` retired, `+2` Hugging Face,
  refreshed rates) and bumped `@agentclientprotocol/sdk` to `2.13.2` and
  `@agentclientprotocol/claude-agent-acp` pin to `0.115.1`.
- **Archived standalone OS/image milestones (`M110`, `M111`) and Chrome
  split-patch pin check.** Moved Muse Node and Muse Desktop to
  `docs/plan-archive/milestones.md` (existing files preserved; `M100` paired
  devices and `M103` maker tools stay active) and handled Chrome Desktop
  split-patch Stable releases in the release browser-pin check.

The full list is in the [CHANGELOG](CHANGELOG.md#0193---2026-12-08).

### Earlier in 0.19.1

- **An MCP server cannot quietly change its tools.** The first listing pins
  each tool's description and schema; later changes or added tools stay held
  until you inspect the full text (hidden characters spelled out) and accept
  them in MCP Servers, ending any "always allow in this session" grant, while
  unpinned read-only claims ask in Auto and are refused in Plan and secret form
  fields stay masked.
- **Claude Agent never bills a Claude plan.** Claude's preset is named Claude
  Agent and runs only on your Anthropic API key or Console account
  (`--hide-claude-auth`, `@agentclientprotocol/claude-agent-acp` `0.115.0`);
  plan tokens (`CLAUDE_CODE_OAUTH_TOKEN` and kin) are never forwarded to agents
  or child commands.
- **Hardened security posture and OpenSSF Best Practices Passing.** Registered
  [OpenSSF Best Practices project `17538`](https://www.bestpractices.dev/en/projects/17538),
  cleared all CodeQL, Dependabot, secret-scanning, `npm audit`, Rust, and
  Python OSV advisories, hash-pinned Python CI toolchains, added repeatable
  packaging, CycloneDX 1.6 CBOM generation (`cryptography.cdx.json`),
  ASan/UBSan checks, `fast-check` property-based fuzzing, and post-quantum
  TLS 1.3 hybrid `X25519MLKEM768` preference.
- **Exact headless Meta accounting restored and verified live.** Removed a
  stale `externalResponseAccounting: true` bypass in `execFetch`/`runExec` on
  headless Meta `POST /v1/responses`, guarded `--team` default-model
  accounting, synced `action/lib/result.mjs` with `execResultSchema` v2, and
  fixed `BigInt` budget clamping in the live real-use launcher.
- **Standard retries, windowed big files, and paged tool results.** Only
  transient errors retry with exponential backoff, jitter, full `retry-after`
  waits, and visible progress with Stop; `read_file` and `edit_file` support
  `byteOffset`/`byteLength` windows; and `search`, `list_files`, diagnostics,
  and web fetches page by offset.

### Earlier in 0.19.0

- **Provider refusals read as the provider's refusal.** A wrong key reads as
  a rejected key and an unknown model as no such model; a quota or spend-cap
  refusal is never retried, while a bare rate limit still is.
- **The conversation keeps the model you chose.** After a restart the next
  message goes out on the model shown, the panel shows the model each request
  really used, and a message that would run on another model is not sent.
- **The chat no longer takes the keyboard from a file you just opened**, and
  a question that arrives while you are elsewhere waits with its badge.
- **No time limits of ours on slow machines.** Reports wait for a slow
  GitHub, Marketplace, Open VSX or npm answer instead of giving up after
  5 seconds, and steps that read or end processes through Windows
  PowerShell, `taskkill` or the process table are no longer killed after
  20 seconds. Stop, or a deadline you set, still ends them.
- **GitHub sign-in and Git without VS Code's Git extension**: commit, push
  and open pull requests from editors that have no Git extension of their own.
- **llama.cpp server and LM Studio presets** in Models & Agents, and reports
  that cover more ground without a model call.
- **One package per platform**: the Marketplace and Open VSX serve your
  platform's own package, carrying only its native pieces, with a fallback
  for other systems.
- **The browser check runs on Chrome for Testing 156.**
- **Known issue:** in VS Code on Linux the vault can be set up only when your
  account can reach the machine's TPM (usually the `tss` group); the
  terminal agent uses your desktop keyring.

The full list is in the [CHANGELOG](CHANGELOG.md#0190---2026-10-21).

### Earlier in 0.18.2

- **The landing screen shows the extension's own mark.** The empty chat panel
  showed the Meta logo beside the product name; it now shows the product's
  own squiggled "m", blue in dark and light themes and in the theme's text
  colour in high-contrast themes.

### Earlier in 0.18.1

- **Your own providers, a ChatGPT plan and Copilot work again.** In 0.18.0
  a turn on any of them stopped before it was sent, with an internal error.
  Sorry for the broken release; Meta's own models were not affected.
- **Usage from earlier versions is counted again.** 0.18.0 left those records
  out as not exact; nothing was deleted.
- **Report a Problem opens again** if you had changed a setting with a second
  dot in its name; it used to answer "That did not work".

## /report

Open the local kind picker with `/report`, **Muse Spark: Show report…**, or
Account & usage's **Usage Report**. A report reads named sources without a
model call or a charge. **Needs You** comes first; every source names its
availability, freshness and observation time. Missing integrations remain
visible as unavailable.

| Kind                 | Input                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------- |
| Project              | `/report project`                                                                           |
| Milestone            | `/report milestone M113`                                                                    |
| Release              | `/report release latest`                                                                    |
| Changes              | `/report changes`; `since <tag, branch, or YYYY-MM-DD>` selects Git ancestry                |
| Quality              | `/report quality`                                                                           |
| Usage                | `/report usage`; `30d --by model` scopes the window and breakdown                           |
| Session              | `/report session`                                                                           |
| Key Bindings         | `/report keybindings`                                                                       |
| Accounts             | `/report accounts`                                                                          |
| Security             | `/report security`                                                                          |
| Estimate             | `/report estimate M113`; `--by <date>` sets the deadline, `--fleet minimum` picks the setup |
| Engineering Playbook | `/report playbook`                                                                          |
| Schedules            | `/report schedules`                                                                         |
| Issues               | `/report issues`; `--repo owner/name` picks one watched repository                          |

Each table shows at most ten rows with an omitted-row count; `--full` retains
all available rows. Next steps follow the plan's declared delivery order and
only become ready when their required milestones are complete. At most three
next steps are shown.

The tab provides **Save As…**, **Copy as Markdown**, **Attach to Message**,
**History**, **Diff With Previous** and **Refresh**. Save as exports Markdown,
HTML, JSON or text through the editor's save dialog. A saved report retains
its original observation time; Refresh collects again. History is scoped to
this workspace and kind. Identical comparisons say **No change since** the
previous observation. Turning off `museSpark.reports.keepHistory` stops new
history saves. Existing entries remain readable. A malformed or unfinished writer lease can
block publication; it is preserved because ownership cannot be proved. Manual
repair requires every relevant writer to have stopped. No automatic deletion
is attempted.

`museSpark.reports.network` is machine-scoped: `whenSignedIn` (default) reads
GitHub using the editor's existing sign-in, `always` also reads GitHub without
requiring sign-in, and `off` forbids network collection. Reports never open a
sign-in prompt.
The terminal requires `--network` on every collection, and uses `gh`'s own
identity. CI egress remains denied. Cache reads and writes use confined,
owner-only storage, validated decoded data and ETags; interrupted requests
retain honest unavailable or partial status. Store, workflow and release
adapters await approved live captures.

`museSpark.reports.agentSources` defaults to an empty array. Only agents you
explicitly enable (`claudeCode`, `codex`) have their confined local usage files
read. A missing usage capability, ledger, account or future feature produces
an unavailable source; a subscription never implies known token or cost data.

`museSpark.reports.planMaxBytes` caps the plan file reports read, in bytes.
No limit unless you set one: `0` (the default) reads the whole plan however
large, and a plan past a set value is refused with `input-size` drift naming
your limit. Machine-scoped. In a terminal or an ACP editor the same bound is
`reportsPlanMaxBytes` in the agent data folder's `settings.json` (`0`, the
default, reads whole).

The shared CLI/ACP engine supplies the same report data to every editor.
Installed native editor tabs are certified by M104; the portable MHP 1.2
report methods are already validated. In a terminal, the command is
`muse-spark-code-acp report <kind>`; bare `report` retains the problem-report
command. See the [ACP guide](docs/acp.md#deterministic-reports-m113).

The estimator also checks the workspace plan without forecasting.
`/estimate --check-plan` checks every plan row independently of any forecast's
dependency closure and answers empty for a clean plan. Use the flag alone,
with no goal or other flags; it requires plan-format-v1 and a lane table.
The exclusive standalone check is `muse-spark-code-acp estimate --check-plan`:
exit 0 means a clean plan, 1 means problems or an unavailable check, 2 means
usage.

![Local report tab with export actions](https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/deterministic-report.png)

## Orchestrator playbook policy (M116)

The CLI `playbook <status|record|settings ...>` and
`/playbook <status|record|settings ...>` in the ACP agent and in the VS Code
panel's composer read journal records and settings locally without starting
a backend or a model turn. In VS Code the Agent map also opens the same
journal's status, record and settings (**Playbook Settings**). Settings
changes need a reason and record the owner. The CLI also runs one of the
workspace's check commands (`playbook run <name>`) through the same
admission, journal and record as the panel, and exits with the check's own
exit code. The reviewer charter ships as the `orchestrator-playbook` skill.

Muse Code starts subagents without asking; the panel counts their observed
rounds and reviews their work, and cannot stop a start. A child's first row
opens its round before the CLI supplies its session id, and each round is
matched to one of its children by subagent id and item id. Its own ended row,
the next review or the conversation closing ends it; a history repost ends
nothing. A window with no playbook folder loads no playbook code for child
work, including when the optional bundle is absent.

### Release roles (M131)

On top of the seven core team roles (`research`, `design`, `marketing`,
`engineering`, `qa`, `code-review`, `docs`), eight built-in release roles ship
through the same copy-and-narrow `AGENT.md` role keys: `merge-share`,
`fix-round`, `branch-review` (using the isolated `review-fix` workspace mode),
`real-use`, `suite-triage`, `test-truth-audit`, `security-audit`, and
`notes-truth`. Five report shapes (`verdict`, `share`, `fix`, `real-use`,
`triage`) validate machine-read `Verdict: mergeable` / `Verdict: not mergeable`
decisions, forbid skipped tests or widened timeouts during triage, reconcile
`real-use` runs against M102 usage journal records under a stated model tier,
call cap and dollar cap, and enforce candidate ancestry discipline,
generated-file regeneration, verify-the-verdict tree checks, and explicit
not-taken records while keeping the orchestrator in charge of merging.

## Highlights

- **Streaming chat with tools you can see.** Every read, edit, write and shell
  command is a row in the transcript: green when done, pulsing while running,
  red when refused, grey when a stopped turn cut it off. Edit rows show the
  diff, the path opens the file with the changed lines selected, **Click to
  expand** opens VS Code's diff editor, and any output opens in an editor tab
  with a click.
- **Code intelligence from your editor.** The agent finds definitions,
  references, symbols and callers, reads hovers, maps the repository and
  renames symbols through VS Code's own language services instead of
  searching text, on both backends ([more](#code-intelligence)).
- **Permission modes, like Claude Code.** Manual, Edit automatically, Plan and
  Auto (Bypass behind a setting), switched from the mode button or
  `Shift+Tab`. Gated commands arrive as approval cards with the CLI's own
  choices; questions from the agent arrive as question cards with radios,
  checkboxes, tabs and an "Other" answer.
- **`/` for everything.** The palette loads its action registry on first use, with loading, failure and
  retry available. It holds the actions, the model, effort
  and thinking, the permission mode and your skills; type a letter after the
  `/` and it narrows to the slash commands, as in Claude Code.
- **Subagents on a map.** When Muse Code delegates, or the Model API backend
  runs the paid subagents you turned on, each agent is a row and an
  **N agents** pill opens the Agent map: role, status, tokens, each agent's
  own transcript, and the controls the backend offers.
- **Workflows you can follow.** When Muse Code runs a multi-agent workflow,
  the run is a card that keeps updating after the reply: its agents with
  their state, time and tokens, and the result it returned. Owner controls
  wait for a live accepted-command capture.
- **Reply and quote with context.** A reply's ⋯ menu has **Reply to This
  Output**; highlight anything in the chat and right-click for **Ask About
  This** or **Comment on This**. The passage, its author and your intent
  travel with the message.
- **Voice dictation at no cost.** Tap or hold the microphone (`Ctrl+D`) and
  speak; the words land at the caret. Windows and macOS use the recogniser
  built into the operating system; Linux x64/arm64 uses offline English Whisper
  tiny.en after one consented helper and model download, so no audio goes to a paid service unless
  you turn on Muse Voice.
- **Paid extras, only if you ask.** On a Model API key: web search with its
  sources, image files made on request, and Meta's Muse Voice for
  dictation. Each is available by default on Model API; spending requires paid-use consent, marked
  paid wherever it is used, and tallied in Account & usage.
- **Scheduled prompts under your control.** On the Model API backend,
  `/loop` saves a recurring prompt in this conversation. By default a due
  prompt waits for you to run and confirm it; unattended v2 delivery is disabled,
  and the running editor does not request v2 consent or reserve its paid caps.
  Your key is never spent
  without your consent. Scheduled turns currently cannot read video or audio:
  verified upload storage, the captured media codec and production calibration bindings are
  unavailable (PLAN D85.6, M105). The shared paid accounting refuses bills
  above an admitted reserve and retains that reserve as uncertain liability.
- **Two backends, one per conversation.** Your Muse subscription through the Muse Code
  CLI, or a Meta Model API key (pay as you go) with the extension's own
  tools. The pasted key is never handed to the CLI.
- **Set up from the panel.** No Muse Code yet? **Install Muse Code** shows
  Meta's command and runs it in a terminal; **Sign in with your Meta
  account** shows its approval code in the panel.
- **Context the way you work.** `@` mentions with `.gitignore`-aware fuzzy
  search, the open file or selection as a chip, images (and, on the Model API
  backend, PDFs) pasted or dropped, and `Alt+K` to mention the editor
  selection. On either backend the agent can also read the Problems panel.
- **History that survives the window.** Every conversation in the workspace,
  searchable, resumable with its full transcript, archivable, with fork and
  rewind on every sent message. The sidebar picks its last conversation back
  up within ten minutes, and an editor-tab conversation comes back after a
  window reload.
- **Account & usage.** On Muse Code, your subscription's current and weekly
  windows; this conversation's tokens (and cache hits, on the Model API); and
  what has been eating your usage (reminder agents, subagents, long
  sessions), from `/usage`.
- **In your language.** English and fourteen more of VS Code's display languages, with the
  model's side kept in English so it behaves the same everywhere.
- **Accessible and observable.** Checked against WCAG 2.2 AA in every default
  theme, and a log that records what happened without what you wrote.
- **No telemetry, no hosted server of its own.** What leaves your machine and where
  it goes is written down in [PRIVACY.md](docs/PRIVACY.md).

## Screenshots

M106 development: the Model API client paces tagged background requests from
the provider's observed rate-limit headers and 429 answers, with no invented
pace of its own. A queued request reports that it is waiting for rate-limit
headroom and keeps waiting until Stop; retries follow the provider's
Retry-After and its documented guidance. Public status
failures expose fixed text and safe status fields. Its service-status read and usage/report
presentation ports await the integration bindings listed in
[the lane R certification](docs/certification/m106-r.md).

Rendered from the shipped panel by its own UI harness (`npm run
readme:shots`, one harness scenario per image) against a scripted session,
so they match the build.

<table>
  <tr>
    <td align="center" width="50%"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/turn.png" alt="A turn whose summary row, Read a file, edited 2 files, and ran a command, is open: Thought for 1s, Read, an Edit row with its diff and Click to expand, a Write row, a PowerShell row with its input and output; then the reply, Working…, and the diff tally 2 files changed +3 −1 with Review"><br><sub>A turn: thinking, read, edit with its diff, write and shell under one summary row, the reply, and the diff tally</sub></td>
    <td align="center" width="50%"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/agents.png" alt="The Agent map over a transcript: the 2 agents pill, this conversation, two agents, one running and one with its result ready, with their duration and tokens"><br><sub>Subagents: the <b>2 agents</b> pill and the Agent map</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/palette.png" alt="A slash typed in the prompt and the palette above it: Context actions, Git and pull request actions, and the model and effort controls"><br><sub>Type <code>/</code>: context, Git and model actions above the prompt</sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/slash-commands.png" alt="The prompt holding /co and the ranked Slash commands list above it: /commit, /compact, /config, /cost, /changes, /clear, /export, /handoff and /help, each with its description"><br><sub>A letter more: the slash commands, ranked as you type</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/approval.png" alt="An approval card docked above the message box: Muse wants to Set-Content, step 1 of 2, a feedback box, and Allow once, Always allow in this workspace and Reject, one line each at one height; above it the diff tally, 2 files changed +3 −1 with Review; in the conversation the earlier steps fold into Read a file and edited 2 files, and the PowerShell row says it waits for your approval"><br><sub>An approval card, docked above the message box, with the CLI's own choices</sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/question.png" alt="A compact Open question marker with Answer in the transcript and one question card pinned above the composer, with Colour and Toppings tabs, choices, Other, Submit and Explain instead"><br><sub>One question card, pinned above the message box; Answer on its transcript marker brings it into focus</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/quote.png" alt="A reply right-clicked in its highlighted passage: three blue pills, Copy, Ask About This and Comment on This, fanned close around the row’s ⋯ button"><br><sub>Highlight, right-click: <b>Copy</b>, <b>Ask About This</b> or <b>Comment on This</b></sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/rewind.png" alt="A sent message's menu with five blue pills close to its ⋯: Fork Conversation, Fork and Rewind, Rewind, Save Prompt and Share Prompt…"><br><sub>Every sent message's ⋯: fork, fork and rewind code, or open <b>Rewind</b></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/modes.png" alt="The Modes menu: Manual, Edit automatically, Plan and Auto, with descriptions and the effort row"><br><sub>Permission modes and effort; <code>Shift+Tab</code> cycles modes</sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/history.png" alt="The History dialog: sessions grouped by day, search, Show archived"><br><sub>History: search, resume, archive</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/usage.png" alt="The Account & usage modal on Muse Code: auth method, plan, backend, the current window and week bars, this conversation's tokens and context, what is contributing to usage by day or week, and Add Model API key"><br><sub>Account & usage: windows, tokens, and what is eating the usage</sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/voice.png" alt="The composer listening: the red microphone and the Listening placeholder over a new conversation with its keyboard tips"><br><sub>Voice dictation: tap or hold, <code>Ctrl+D</code></sub></td>
  </tr>
  <tr>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/open-question.png" alt="An Open question in the attention dock: Colour, Blue, Green, Other, Submit and Explain instead; its folded transcript row and the 1 open question chip with Previous and Next controls remain visible"><br><sub>Answer an open question from the dock; its transcript row and navigation chip keep it easy to find</sub></td>
    <td align="center"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/help.png" alt="Help and Reference searched for Next open question, showing question-handling details and deferral behavior"><br><sub>Type <code>/help</code>: search the reference for features, commands, settings and shortcuts</sub></td>
  </tr>
</table>

## What's on out of the box

| Enhancement                                               | Default                                 | First use                                                                                                                                                                                                                                                |
| --------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Observation packing                                       | On, Model API                           | Long outputs shrink after two requests; originals remain recallable                                                                                                                                                                                      |
| Hooks                                                     | On, Model API                           | Inert without configured hooks; trusted workspaces only                                                                                                                                                                                                  |
| Reply tokens and cost                                     | On, Model API                           | Display only                                                                                                                                                                                                                                             |
| Images, Auto reviewer, child agents and scheduled prompts | Available, Model API                    | Price and shared daily budget in Allow once / Allow always / Deny popup                                                                                                                                                                                  |
| Hosted search                                             | Available, Model API                    | Transport refused under the finite daily cap until billing bounds are verified                                                                                                                                                                           |
| Muse Voice                                                | Available, both backends                | Three-minute recordings reserve the daily budget before connecting; a set conversation cap refuses microphone recordings, and attached audio is transcribed only when its bounded cost still fits the cap; final reported duration supplies the estimate |
| Best-of-N                                                 | Available as a separate explicit action | Ordinary turns still use one model; its dialog and consent name extra attempts                                                                                                                                                                           |
| Dictation                                                 | Free OS/offline recognizer              | Paid engine choice is separate (`dictationEngine`)                                                                                                                                                                                                       |
| Repo map in the prompt                                    | Off                                     | Q11 awaits its paired M75 arm; the repo-map tool remains available                                                                                                                                                                                       |

Explicit `false` settings stay off. Interactive paid extras can share a daily
limit you set, `museSpark.paidDailyBudgetUsd` (none by default; machine-scoped,
across windows, workspaces and keys in this extension profile). With no limit,
nothing is checked or written for a paid request. With one, each request's
reported cost joins the local day's total after it ends; nothing is held for a
request in flight, and a sent request with unknown usage counts as cost
unknown, never as its estimate. Unreadable storage refuses paid requests while
a limit is set. When a request's estimate would pass the limit, choose
**Raise for Today** or **Stop Until Tomorrow**; both choices are shared on disk.
Stop remains in force even if another window's pending raise finishes later.
Cancelling admission refunds an unsent request; late budget-dialog answers
cannot change today's policy. Switching backends preserves accepted prices
and workspace **Allow always** grants; explicitly turning a feature off
withdraws them. Packing adds recall only when a request carries packed output,
so enabling unused packing keeps the ordinary request and cache key unchanged.
Hosted-search approvals bind the provider, model and quoted price. A model
change while the question is open asks again. A higher price also asks again;
an equal or lower price can use the workspace's approval for that same model
and provider. **Ask again** invalidates pending answers and saves; saving one
model cannot restore another model’s approval. The newest Always approval sets
the tariff ceiling across conversations and windows, including a cheaper price.
Parallel conversations keep their own approved requests; child tasks inherit the
parent’s search authorization within its bound and existing budgets. A dispatched
request settles at its original quote. Accounting
keeps exact decimal amounts, and paid displays round upward so a positive
charge is never shown as free. Hosted-search product wiring remains subject
to the verified billing-bound availability described above.
Tab's own daily budget, when the person sets one, is separate and is never charged into this extras ledger.
The optional per-conversation cap still applies independently. ACP and
headless execution retain explicit flags and their hard budget policy.
Muse Code's subscription and its existing explicit key-paid opt-ins are unchanged.

## Get started

1. Install **Muse Spark Code** from the
   [Marketplace](https://marketplace.visualstudio.com/items?itemName=RandyNorthrup.muse-spark-code)
   (VS Code 1.99 or newer), or from a `.vsix` attached to a
   [GitHub Release](https://github.com/RandyNorthrup/muse-spark-code/releases):

   ```bash
   code --install-extension muse-spark-code-linux-x64-0.19.1.vsix
   ```

   Each release ships one `.vsix` per platform
   (`muse-spark-code-<target>-<version>.vsix` for `win32-x64`,
   `win32-arm64`, `darwin-x64`, `darwin-arm64`, `linux-x64` and
   `linux-arm64`) plus the fallback `muse-spark-code-<version>.vsix`,
   which carries the Linux helpers and which VS Code serves on platforms
   without their own package (Alpine and 32-bit ARM Linux servers keep
   installing the way they always have). Pick the file matching the
   machine VS Code runs
   on — in a Remote SSH or Dev Container window, the machine holding
   the workspace folder.

   Other editors install it from
   [Open VSX](https://open-vsx.org/extension/RandyNorthrup/muse-spark-code)
   or run the ACP agent from
   [npm](https://www.npmjs.com/package/muse-spark-code-acp); see
   [Install in your editor](#install-in-your-editor).

2. Open the **Muse Spark** view from the activity bar (or press
   `Ctrl+Shift+Alt+Esc` on Windows, `Cmd+Shift+Esc` on macOS,
   `Ctrl+Shift+Esc` on Linux for a conversation in an editor tab).
3. If Muse Code is missing, **Install Muse Code** opens a confirmation dialog
   showing Meta's exact command for this operating system. The same action is
   in **Account & Usage** while you work with a Model API key. **Run Installer**
   opens a visible VS Code terminal;
   the panel checks for the CLI and offers sign-in when it appears. You can also
   open [Meta's installation instructions](https://dev.meta.ai/products/muse-code/).
   If VS Code cannot open the installer terminal, the panel reports that
   directly and keeps the manual instructions available.
   Sign in, one of two ways:
   - **Sign In With Your Meta Account** shows an approval code in the panel.
     Open its sign-in page in your browser and approve the code within ten
     minutes, before it expires. **Cancel Sign-In** stops the temporary CLI
     sign-in process; if the browser approved just before, the panel
     follows what Muse Code saved. If you deny the code, it expires, or Muse
     Code cannot save the sign-in, the panel says so; an ending Muse Code
     has not been seen to send is shown in its own word. Work is billed to
     your Muse subscription.
   - **Use a Model API Key** takes a key from dev.meta.ai (Meta's current
     keys start with `LLM_`; older ones look like `LLM|<id>|<secret>`),
     stores it in VS Code's secret storage and runs the Model API backend
     with the extension's own tools, pay as you go. **Account & Usage** lets
     you add or replace that key while Muse Code is signed in; there the key
     pays only for paid features you turn on. After a CLI install, **Account
     & usage** also offers **Sign In With Your Meta Account**.

   Signing out ends the old account's conversations and clears them from the
   panel; your unsent draft stays. If sign-out cannot finish, see
   [Troubleshooting](#troubleshooting).

4. Type a message and press `Enter`. `/` shows the palette, `@` mentions a
   file, the microphone dictates.

VS Code opens the extension's four-step walkthrough on install; **Muse
Spark: Open Walkthrough** brings it back.

### What's New after an update

When the extension updates, **What's New in Muse Spark Code** opens in an
editor tab (it works the same in VS Code's forks and remote windows): each
new release's Highlights, with a **Try It** button where there is a command
or setting to try, then its notes from the CHANGELOG. Full notes ship for
the newest two releases; when neither has Highlights, the page also carries
the newest earlier Highlights. Older upgrades can follow the page's full
changelog link for all intervening details. It shows once per
update and in one window only, waits until no turn is running and you have
stopped typing, and does not take the keyboard. After a fixes-only patch a
quiet notification offers it instead. A fresh install shows nothing. **Muse
Spark: What's New** (or **What's New** in the panel's palette) opens it any
time; `museSpark.showWhatsNewOnUpdate` or the page's **Don't show on
updates** box turns it off. In an ACP editor (Zed, Neovim, Emacs and the
others in [Muse Spark in other editors](docs/acp.md)) `/whatsnew` reads the
same release notes as text, with no model turn. The page's words follow your
display language; the release notes are in English.

Each panel is its own conversation, started on the first message with the
standard `muse-spark-1.3` model (never a contributor-tier model by default).
The model pill shows the model as soon as the panel opens.

## Tab completions

Tab is **on by default**. Press `Alt+\` in a code editor to request ghost
text, then **Tab** to accept or **Esc** to dismiss it. The status bar shows
Tab from startup; click it for **Tab Menu**, languages, multi-line mode,
snooze, Copilot choices and Account & usage. The Command Palette also has
**Muse Spark: Turn Tab On**, **Turn Tab Off**, **Snooze Tab**, **Tab Menu** and
**Tab Languages**.

Tab uses your stored **Model API Key**, on either chat backend; your Muse
Code subscription never pays for it. With no key the status says **no key**
and sends nothing. Before the first charge in a window, it asks with the
model's rates and your budget: **Allow Once** covers that window until it
closes, **Allow Always in This Workspace** remembers revocable consent, and
**Deny** snoozes Tab in that window. Closing the question denies it too.
The question names the model the request will use, and your answer covers
that model at its price only: a request for another model asks again, even
under **Allow always**, and **Allow once** never reaches another window. An
**Allow always** kept by an earlier version asks a migration question. Only
answering **Allow always in this workspace** saves the model and price;
answering **Allow once** saves nothing and the next window asks again.
Accepting another paid feature's price or turning voice off preserves Tab's
**Allow once**. **Ask again** and Tab's own price acceptance changes end its
consent; a changed model or price asks again for its own key. A request whose
model, consent or hook configuration changes before it goes out sends
nothing; the last check runs immediately before the request is sent.

There is **no daily budget unless you set one**: nothing is reserved or
locked. When you set `museSpark.tabDailyBudgetUsd`, that budget applies
across every window on this machine and is reserved before each request.
The status shows today's spend; Account & usage shows requests, tokens,
cached tokens, today's cross-window total, this window's reported cost and
your configured budget (or that no budget is set). Requests
without reported usage retain their worst-case reservation. The next local
day, or a larger budget, permits requests again. At the probe's token counts,
Standard's projected average was $0.00242 per fast request and $0.00706 per
multi-line request; actual usage and cache hits change the cost.

Invoke is the default trigger because the contributor-model probe measured
**3.8 seconds median to first text** (p95 8.4 seconds); Standard latency is
assumed equal, not measured. `museSpark.tabTrigger: automatic` opts into
requests after a 350 ms typing pause. At most two requests are open and
20 start per minute. A sent request finishes for accounting even if you
type past it; its answer remains available to the typing-through cache.

All Tab settings are machine-scoped:

| Setting                       | Default                                      | Effect                                                                                                                                                             |
| ----------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `museSpark.modelApiTab`       | `true`                                       | Offer Tab, with consent required before the first charge.                                                                                                          |
| `museSpark.tabModel`          | `muse-spark-1.3`                             | Standard: Meta does not train on your code. The cheaper `muse-spark-1.3-contributor` tier trains on the code sent.                                                 |
| `museSpark.tabDailyBudgetUsd` | `0` (no budget)                              | Optional local-day USD cap: `0` is no budget, a set budget starts at $0.05 with no maximum.                                                                        |
| `museSpark.tabLanguages`      | All except plaintext, Markdown and SCM input | Per-language switches over a `"*"` default, like Copilot's enable setting.                                                                                         |
| `museSpark.tabMultiline`      | `auto`                                       | Automatic requests add context on a blank line or block opener; `onInvoke` and `never` keep automatic requests in fast mode. Explicit Invoke uses multi-line mode. |
| `museSpark.tabTrigger`        | `onInvoke`                                   | Alt+\ or **Inline Suggest: Trigger**; `automatic` enables typing triggers.                                                                                         |
| `museSpark.tabWithCopilot`    | `yield`                                      | Yield automatic requests in languages Copilot serves; Invoke works. **Run Both** opts in; turning off Copilot's suggestions asks before changing its setting.      |

Fast mode uses the current file. Multi-line mode adds bounded excerpts of
recent edits and definitions on the cursor's line, ordered by path. Every
file passes the same privacy checks: trusted workspace, inside its folder
including resolved links, private/protected names, git ignores,
`.cursorignore`, `.continueignore`, `files.exclude` and the size limit.
Secrets are redacted before excerpts are cut. Related unsaved buffers use
a conservative UTF-8 size bound. Tab has its own cache and never reads or
changes a chat's history or memory.

**Inline Suggest: Accept Next Word** (**Ctrl+Right**, **Cmd+Right** on macOS)
and **Inline Suggest: Accept Next Line** (assign a key in Keyboard Shortcuts)
accept part of a suggestion; typing through serves its rest without another
request. Snooze offers 15 minutes, an hour or until this window restarts.
Copilot's sign-in state cannot be detected, so an installed active Copilot
can cause yielding even when signed out.

Cursor's `beforeTabFileRead` and `afterTabFileEdit` hooks run from the project
`.muse/spark-hooks.json` or your `spark-hooks.json` beside Muse Code's settings,
when hooks are enabled and the workspace is trusted, on either chat backend.
Imported Cursor groups keep their format and source event; their matchers are
`TabRead` and `TabWrite`. Before a file enters a request, each matching guard
must exit 0 with `permission: allow`; denial, invalid output, a crash, a
1,500 ms timeout or an oversized payload refuses that read. Verdicts are
cached by path and content and cleared when the configuration changes.
Accepted full and inferred partial edits carry real line text and a 1-based
range; typing alone fires nothing. Edit hooks observe asynchronously and
cannot veto an accepted edit. With no configured hook, completion text and
command arguments remain unchanged.

These hooks are local processes you configure, and they see your code as it
is: a `beforeTabFileRead` hook receives the file's absolute path and its
**full, unredacted text**, the workspace folders, the Tab model and the
request id, for the current file and for every context file. An
`afterTabFileEdit` hook receives the path, the accepted text and the line
before and after it (512 characters each at most) and the range. The
extension sends neither payload anywhere else; the command decides what it
does with it. Hook processes get a scrubbed environment and never the Model
API key.

A `spark-hooks.json` that exists but does not load in full (invalid JSON,
an unreadable or oversized file, or any reported problem, such as an unknown
event name or a `beforeTabFileRead` matcher that never names `TabRead`)
stops Tab reading any file, and the status bar says **Tab paused: hook file
has errors** until you fix it; the Muse Spark log names the problem. Only a
scope with no hook file reads without a guard. Each request is bound to the
trust, Tab settings, `files.exclude`, ignore files and hook configuration in
force when it starts: if any of them change before it is sent or before its
answer shows, it is dropped. The fake-hook receipts and current release
blockers are in [the M94 record](docs/certification/m94.md) and
[the hook wiring record](docs/certification/m94-k.md).

## Backends

| Backend                                                                      | Sign-in                                                          | Billing                | Tools                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Muse Code CLI** (`muse serve`, Muse Session Protocol via `@muse-code/sdk`) | The CLI's own device-code browser sign-in                        | Your Muse subscription | The CLI's, inside its OS sandbox where that works (see `shellSandbox`); its bundled skills, your user rules, its own memory, subagents, and the Problems panel through the extension                                                                                               |
| **Meta Model API** (`https://api.meta.ai/v1`)                                | A key from dev.meta.ai, kept in SecretStorage, sent only to Meta | Pay as you go          | The extension tools: read, edit, write, search, list, shell, skills, questions, todos, goals, memory and diagnostics; configured MCP servers; trusted configured hooks and bounded paid subagents; paid extras with consent and daily budget admission; workspace rules and skills |

`museSpark.backend` picks: `auto` (default) uses the CLI when it is installed
and signed in, otherwise the Model API when a key is stored; `museCode` and
`modelApi` force one. The palette's **Backend** row shows which one this
window runs on. The CLI looks for `muse` through `museSpark.museBinaryPath`,
then `PATH`, then the platform's install folder (`%LOCALAPPDATA%\Programs\muse`
on Windows, `~/.local/bin` elsewhere).

### Muse Code subscription

The Model API backend can bill your Muse Code plan instead of a pay-as-you-go
key. Turn on **Use Muse Code Subscription** (`museSpark.useMuseCodeSubscription`,
off by default): the extension reads the subscription key the Muse Code CLI
already holds after a browser or device-code sign-in and uses it for Model
API calls. A pay-as-you-go `muse auth set` key never counts: it is refused,
never billed as plan. Those calls count
against the plan, never the card; **Account & usage** labels them **Muse Code plan**
with no dollar price. While the setting is on, a missing or unreadable CLI
sign-in stops Model API calls with the fix instead of billing a stored key.
The key is held in memory only: it is never shown, logged, copied into
settings, or stored anywhere. Exact redaction keeps rotated values in memory
until the process ends. Each attempt binds its billing and credential together;
a billing-account change during admission stops it before sending. Rotation
keeps saved sessions visible under the same resolved sign-in path, ignoring
Windows path casing. Signing out and back in on the same host keeps unrelated
provider models usable.
Paid images, enabled hosted search, subagents, Auto review, Best-of-N, hook
models and Judge require the
stored Model API key and their normal price, daily-budget and use consent.
A search response also bills its model tokens to that key, disclosed before
use; remembered search consent includes the payer kind and token rates.
Deny keeps chat on the plan. Disabled extras stay quiet. Voice keeps using
the stored key. Outside VS Code, pass `--subscription` to
`serve` or `exec` (Model API backend only); a headless subscription run
still needs `--max-budget-usd` and `--max-requests`, and its receipt reports
`$0` billed for the plan-covered chat requests.

Conversations on the Model API backend are saved as they go under VS Code's
workspace storage for the extension, so the History dialog lists them after
a reload, and a resumed one continues with its transcript and its edit
patches while the same Model API key is stored. History, resume, reads and
forks are limited to that key's sessions. Replacing the key starts a fresh
conversation; older sessions remain on disk for their original key. Sessions
saved before ownership was recorded remain on disk but cannot be reopened
because their account cannot be proved. The CLI backend keeps its own session
store. Replacing its secondary Model API key keeps the Muse Code conversation
running. A paid image awaiting its popup or a retry stops if that key changes;
the old request cannot use the new key. If the panel itself
ever fails to render, it shows the error and a **Reload** button instead of
going blank; Reload brings the conversation back as it was, running turn and
waiting cards included.

Sign-out and account replacement clear the panel's transcript, loaded tool
output, agent transcripts and retained file chips before another account
signs in. Unsent draft text stays in the composer. When an installer makes a
signed-in Muse Code CLI available in `auto` mode, the current Model API
session ends before the next message starts a fresh CLI session.

## Other editors

The experimental [Thonny plugin](integrations/thonny/README.md) offers
**Open Muse Spark**, **Stop machine**, **Hand the port to Muse Spark**, and
**Give the port back to Thonny** in Tools. It reads bounded text already
shown in Thonny's shell. Hand-over waits for the provider's validated welcome
and disconnects Thonny before the runtime acquires the serial lease;
give-back requires confirmed release before
reconnecting. Both require user clicks. Device bytes go through the runtime's
serial session only. Runtime wire integration and hosted certification are
still pending; the plugin has not been published.

The same two backends run outside VS Code as `muse-spark-code-acp`, an
agent for editors that speak the Agent Client Protocol (Zed, JetBrains IDEs,
Neovim, Emacs and others), attached to each GitHub Release since 0.10.0 and
published to npm since 0.11.0.
[docs/acp.md](docs/acp.md) covers installing it, where it keeps a Model API
key (the operating system's credential store), and the editor's settings.
VS Code forks built on VS Code 1.99 or later install the extension itself,
from Open VSX or a `.vsix`.

### Install in your editor

Get it from the
[VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=RandyNorthrup.muse-spark-code),
[Open VSX](https://open-vsx.org/extension/RandyNorthrup/muse-spark-code),
[npm](https://www.npmjs.com/package/muse-spark-code-acp) (the ACP agent) or
[GitHub Releases](https://github.com/RandyNorthrup/muse-spark-code/releases)
(both the `.vsix` and the agent's `.tgz`).

| Editor                                                   | How                                                                                                                                                                                                                                                |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **VS Code**                                              | Search **Muse Spark Code** in the Extensions view, or run `code --install-extension RandyNorthrup.muse-spark-code`                                                                                                                                 |
| **Cursor**                                               | Search **Muse Spark Code** in the Extensions view (Open VSX), or download the `.vsix` from the [latest release](https://github.com/RandyNorthrup/muse-spark-code/releases/latest) and run `cursor --install-extension muse-spark-code-0.14.0.vsix` |
| **Windsurf (Devin Desktop), VSCodium, Kiro, Positron**   | Search **Muse Spark Code** in the Extensions view (Open VSX); in VSCodium also `codium --install-extension RandyNorthrup.muse-spark-code`. Any of them: **Extensions: Install from VSIX…** with the release's `.vsix`                              |
| **JetBrains IDEs** (IntelliJ IDEA, PyCharm, WebStorm, …) | Install the ACP agent (below), then add it to AI Assistant (below). Not yet tested here                                                                                                                                                            |
| **Zed**                                                  | Install the ACP agent (below), then add it to Zed's settings (below)                                                                                                                                                                               |
| **Neovim, Emacs, JupyterLab**                            | Install the ACP agent (below), then follow [docs/acp.md](docs/acp.md#configure-the-editor) (CodeCompanion, agent-shell, Jupyter AI)                                                                                                                |

#### Arduino IDE 2.3.x

The experimental Arduino package ends in **`-arduino.vsix`**. It is the same Muse
Spark Code (Unofficial) product, built for Arduino IDE's VS Code API 1.96,
Node 20.14 and Chromium 124. Arduino supports themes officially; this full
extension is an unsupported side-load. There is no extension store in the IDE.
The macOS qualification run passes **34/34 integration tests** with the explicit
TypeScript capability expectations described below. JSON diagnostics use a positioned local fallback when the host emits no report;
VS Code's native reports stay preferred. The fallback also checks Muse permission
settings using the schemas shipped with the extension, without downloading a
language server. Verification loads only on first use. Arduino has no TypeScript
language service: semantic tools explain that limitation and direct the model to
search and read_file; diagnostics with no report stay explicitly unchecked.
Run your project's check command before relying on diagnostics in this experimental
host. See [the JSON completion record](docs/certification/m103-a3.md) and
[the prior qualification record](docs/certification/m103-a2.md), including its
explicit host expectations. Machine-scoped settings are read from user/global settings
even when the IDE accepts a workspace override; a repository cannot enable
Bypass or paid features, or replace the CLI.

Quit Arduino IDE, unzip the asset, and copy its `extension/` directory to
`~/.arduinoIDE/plugins/muse-spark-code/` (on Windows,
`%USERPROFILE%\.arduinoIDE\plugins\muse-spark-code\`). Restart the IDE,
then open **Muse Spark: Open in New Tab** from its command palette. Updating
means replacing that directory while the IDE is closed; uninstalling means
removing it. Keep your normal Muse Code sign-in or Model API key setup.

The IDE's optional `vscode-arduino-api` provider supplies the selected sketch,
FQBN and port. Reading that selection opens no device. Close the IDE's Serial
Monitor before using another serial tool: it holds the port, and another
window may hold it too. Hardware actions retain the shared maker approval
policy when the maker lanes are integrated.

Build the Arduino asset locally with these commands (Node 22 for tooling):

```sh
node scripts/typecheck-arduino.mjs
node scripts/build.mjs --production --arduino
node scripts/package-arduino.mjs
```

The typecheck installs pinned `@types/vscode` 1.96.0 into `temp/arduino-types/`
and checks the shared host and integration sources without changing the
regular project's declarations. Packaging runs the regular bundle-size,
split, host-global, notices, localization and VSIX-size gates. The regular
VS Code and ACP builds retain their existing floors. For offline maintainer
qualification, the existing Arduino host runner accepts
`MUSE_ARDUINO_OFFLINE_CACHE` pointing to a prior private test directory's
public CLI cache. It copies only indexes, libraries and tools, isolates the
new CLI directories, and denies external requests; it never copies account
or credential files.

#### ACP agent and editors

**The ACP agent** needs Node.js 22 or later. Install it from npm:

```bash
npm install -g muse-spark-code-acp
muse-spark-code-acp --version
```

Or install the `.tgz` attached to a GitHub Release, replacing `<version>`
with the release's version:

```bash
npm install -g https://github.com/RandyNorthrup/muse-spark-code/releases/download/v<version>/muse-spark-code-acp-<version>.tgz
```

**Zed** (this setup was checked in Zed 1.20.2, against a stand-in for Muse
Code, not yet in a real conversation): add this to `settings.json`, then pick
Muse Spark under External Agents in the Agent Panel's new-thread menu.

```json
{
  "agent_servers": {
    "Muse Spark": {
      "type": "custom",
      "command": "muse-spark-code-acp",
      "args": [],
      "env": {}
    }
  }
}
```

**JetBrains IDEs**: in the AI Chat tool window choose **Add Custom Agent**,
which opens `~/.jetbrains/acp.json`, and add the agent under
`agent_servers` ([JetBrains' ACP guide](https://www.jetbrains.com/help/ai-assistant/acp.html)).
This setup follows JetBrains' documentation and has not been tested here yet.

```json
{
  "default_mcp_settings": {},
  "agent_servers": {
    "Muse Spark": {
      "command": "muse-spark-code-acp",
      "args": []
    }
  }
}
```

Add `"--backend", "modelApi"` to `args` in either editor to use the Model
API backend instead of Muse Code.

### Phone chat control over Tailscale

Control live Muse Spark conversations from your phone over your private
Tailscale tailnet without any custom OS or container image (`M132`, `D267`):

- **In VS Code:** run **`Muse Spark: Open Phone Companion (Tailscale)`**
  (`museSpark.openPhoneCompanion`) from the Command Palette. It loads lazily on
  first use, opens a pairing tab with an SVG QR code and one-time launch link,
  attaches to your active VS Code conversation, and tears down the loopback
  server and `tailscale serve` automatically when you click **Stop Session** or
  close the tab.
- **From the CLI / ACP package:** run the portable companion on loopback and
  expose it privately to your tailnet via `tailscale serve`:

```bash
muse-spark-code-acp panel --help
muse-spark-code-acp panel --companion --tailscale --workspace .
```

Both paths bind strictly to loopback (`127.0.0.1`), verify via
`tailscale status --json` and `tailscale serve status --json` that Tailscale
Funnel (public internet access) is off, start a foreground `tailscale serve`
HTTPS proxy (port `8443` by default, or `--tailscale-port 443|8443|10000`)
that tears down automatically on exit, and issue a one-time `#k=` launch URL
with a QR code to scan from your phone. To manage `tailscale serve` yourself on
the CLI, pass `--tailscale-origin https://<machine>.<tailnet>.ts.net[:port]`
instead. `Tailscale-User-*` headers never bypass the one-time launch code,
closure-scoped Bearer token, or host approval and paid-use gates; D48 paid-use
confirmations stay in VS Code.

**ChatGPT subscription sign-in (M95b preview):** terminal-capable ACP editors
offer Continue with ChatGPT, Remove and Check; other editors show the same
commands to run by hand:

```sh
muse-spark-code-acp providers add chatgpt
muse-spark-code-acp providers status chatgpt
muse-spark-code-acp providers remove chatgpt
```

Add requires Plus or Pro, prints the plan/credit notice and the browser URL,
and saves only eligible models from the account's own catalogue in the
user-level providers file. Tokens stay in the OS credential store. Status
reads local state without a network request; Remove attempts revocation and
clears local sign-in and configuration. If the store is unavailable, sign in
from an interactive desktop session with an unlocked store (Linux also needs
Secret Service). These commands certify sign-in management; combined M95b
model dispatch and editor acceptance still await integration certification.

**Grok subscription sign-in (awaiting xAI's registration):** terminal-capable
ACP editors offer Continue with Grok (browser and device code), Remove and
Check; other editors show the same commands to run by hand:

```sh
muse-spark-code-acp providers add grok --client-id <id>
muse-spark-code-acp providers add grok --device --client-id <id>
muse-spark-code-acp providers status grok
muse-spark-code-acp providers remove grok
```

Add requires SuperGrok or X Premium, prints the subscription notice and the
browser URL (or the device code and address), and saves only the
subscription catalogue's models in the user-level providers file. Until xAI
issues this app a client id, sign-in refuses before any request and says so.

**On Windows**, npm installs `muse-spark-code-acp` as a `.cmd` launcher,
which some editors cannot start. If the editor says it cannot find or start
the agent, use `node` as the command and the agent's script as the first
argument, before any others. `<npm root -g>` is the folder `npm root -g`
prints, usually `%APPDATA%\npm\node_modules`. This form works on every
platform ([docs/acp.md](docs/acp.md#install)).

```json
{
  "command": "node",
  "args": [
    "C:\\Users\\<you>\\AppData\\Roaming\\npm\\node_modules\\muse-spark-code-acp\\dist\\acp.js"
  ]
}
```

[docs/ide-compatibility/hosts.md](docs/ide-compatibility/hosts.md) records
which editors have been tried. The extension's integration tests pass in
VSCodium, Cursor, Devin Desktop (formerly Windsurf), Kiro and Positron.
code-server and Eclipse Theia ran it only against a stand-in for Muse Code,
by hand and in checks since deleted, so they are not yet tried for real. The agent has
run in Zed, Emacs (agent-shell), Neovim (CodeCompanion) and JupyterLab
(Jupyter AI) only against that stand-in, so none of them is yet tried for
real either.

## Muse Node

Muse Node is Muse Spark Code on your own machine: one home PC holds your
workspaces and serves them over your home LAN, to a browser on another PC
and to a terminal UI on the machine itself. The home node is the first
deliverable (M110a0); the later phases add bare-metal OS images, packs, an
orchestrator host and team mode.

The home node serves: `serve` starts it on the interface setup chose,
prints its certificate fingerprint, and answers files, terminal, dashboard
and sign-in over HTTPS; `stop` shuts it down. `lock` and `unlock` refuse
with `The node feature is unavailable.` until the control transport lands;
`init`, `status` and `wipe` run. Writes, repository Git, maker actions and
vault reads answer unavailable until their peers land.

- [Install on a home PC](docs/node/home.md): native Linux and Docker
  Desktop on macOS and Windows, firewall rules, wipe and stale-lock
  recovery.
- [Serving](docs/node/serve.md): what `serve` owns and what each
  command refuses today.
- [The workspace volume and the tool host](docs/node/toolhost.md): what
  `wipe` destroys and the inert tool-host unit.
- The LAN installer lives in `deploy/install/`; its proof and the open
  host runbooks are in
  [the hosts record](docs/certification/m110a0-hosts.md).

## Muse Desktop

Muse Desktop (M111) is Muse Spark Code as its own desktop: a workbench
window per folder — chat on the left, editors in the centre, a terminal
panel and tabbed footer below them, and the rail and sidebar on the
right — inside the Muse shell. The workbench shell (lane WB) is built
and runs on the development machines: quick open, VS Code keys, a layout
remembered per folder, and status items published to the shell's bar.
The installable desktop arrives with the M111 installer; the guide is
[the desktop guide](docs/desktop/workbench.md) and the proof is
[the WB certification record](docs/certification/rlf-m111wb.md).

## MCP connector for other agents (M124)

**In progress: the local phase.** `muse-spark-code-acp mcp` serves Muse
Spark Code's tools to another agent on your machine over MCP on stdio:
Codex, Claude Code and Gemini CLI can list and read your saved prompts,
preview a prompt share, list schedules and pause one, and generate a
deterministic report, within what you grant. A write (for now, saving a new
prompt) waits for **you** to approve it on Muse Spark Code's own approval
page in your browser; the other agent's Allow, Auto or Bypass cannot
approve it. Stop never asks. Fleet status, agent outcomes, lanes, teams and
new schedules answer `unavailable` until their owners expose them.
`muse-spark-code-acp mcp serve-http` serves the same grant from your own PC
over HTTPS with OAuth sign-in (nothing runs on a server of ours): loopback
unless you name a wider address, your own certificate or your own tunnel,
clients you register with `mcp client add`, and an owner code printed in
the connector's terminal before anything connects.

If the approval page closes on idle, the next save request opens a fresh
page. A browser opener failure refuses that request and closes its page;
after the opener recovers, a new save request can ask for approval again.

Grant a connection in your own terminal, and control it from there:

```sh
muse-spark-code-acp mcp grant --workspace ~/code/my-project
muse-spark-code-acp mcp status
muse-spark-code-acp mcp revoke
muse-spark-code-acp mcp kill
muse-spark-code-acp mcp resume
```

Then add it to your agent. These client commands follow each vendor's
documentation (read 2026-10-09) and **have not been run against a real
client**: they write your global client configuration, which this project's
checks never do, and no client is qualified against this server yet.

```sh
codex mcp add muse-spark-code -- muse-spark-code-acp mcp
claude mcp add --transport stdio --scope user muse-spark-code -- muse-spark-code-acp mcp
gemini mcp add -s user muse-spark-code muse-spark-code-acp mcp
```

[docs/mcp.md](docs/mcp.md) has every tool and its availability, the grant
families, the client configuration, the limits and what is recorded.

## Subscriptions

Subscription sign-in is being integrated under M95b; installed-editor and live
success certification is still pending ([record](docs/certification/m95b.md)).

The Models & Agents panel keeps the current section visible while another
section loads. A pending tab indicates loading after 150 ms. Reloads reserve
the section's last measured height; the first visit estimates from the host's
rows and can adjust once when the section arrives.

In **Models & Agents → Providers**, choose **Continue With ChatGPT**,
**Continue With Grok** or **Use My Copilot Models**. The same actions are
available in the command palette. Connecting selects the shared in-process
harness and the account's first eligible model; the model picker can select
another catalogue model.

**ChatGPT:** OpenAI's sanctioned Subscription Sharing preview accepts eligible
**Plus and Pro** accounts. Free and other ineligible accounts cannot use this
flow. The system browser signs in with OpenAI, with a local loopback callback;
remote VS Code windows currently require signing in from a local window.
Models come from your account's catalogue, rather than a fixed example model.
Each model runs with its own documented context window, output cap and
effort levels. The conversation, tools and tool results spend your ChatGPT plan. **Manage
usage** opens the provider's limits page. A limit reached inside a successful
HTTP stream stops the turn and offers usage management. Other plan refusals
say what to do: an ineligible account names signing in with an eligible
account or choosing an API-key model, and unavailable usage keeps the
sign-in and asks for a later retry. Reported plan limit windows appear in
Plan Usage. Remove revokes the
grant and deletes this product's secret record.
The plan notice is remembered for each verified account. Older grants without
that identity keep showing it until a verified sign-in or refresh supplies it.

**Grok:** a SuperGrok or X Premium subscription signs in with xAI and Grok
models run on that subscription, no API key. The system browser signs in
with xAI's OIDC issuer, with a local loopback callback. Remote VS Code
windows cannot sign in from the panel; sign in from the terminal on that
host with `muse-spark-code-acp providers add grok --device`, which prints
a code and address instead of opening a browser. The app's xAI OAuth
client id lives in the **Muse Spark: Grok Client Id** setting (or
`--client-id` on the terminal command); until xAI issues this app one,
sign-in refuses before any request and says so. Models come from your
subscription's catalogue. The conversation, tools and tool results spend
your Grok subscription allowance. Remove revokes the grant and deletes
this product's secret record. Like the ChatGPT grant, the Grok grant
stays in the credential store under its own lane and never migrates to
the vault.

**Copilot:** available only in VS Code hosts exposing `vscode.lm`, using the
host's Copilot consent. Select it again after reloading the window. It spends
your Copilot plan or AI credits under GitHub's terms. Models are marked
**reduced**: token counts are estimates, server reasoning/cache details are
unavailable, and images are refused unless the host adapter has a verified
image capability. Quota and consent errors are explained; confidential
workspaces hide and refuse Copilot. The AI-content note and report link remain
visible with its plan mark. Other editors use ChatGPT through the shared ACP
runtime's existing add/status/remove actions and authentication menu (configure
`--backend model-api`); Copilot
requires VS Code's Language Model API. JetBrains, Visual Studio, Eclipse,
Zed, Xcode, Neovim, Emacs and Sublime use their own Copilot plugin for
Copilot, and this product's shared ChatGPT/API-key routes where implemented.
The ACP agent has no Copilot token route and reads none of Copilot's credential
storage. A compatible extension host must actually expose `vscode.lm`;
a VS Code-like interface alone does not provide it.

Plan requests never consume the harness's USD cap or open its paid-use popup.
Account & usage counts each dispatched request, with reported ChatGPT tokens
and estimated Copilot tokens kept separately. Optional paid extras continue
to require their own supported credential and consent; a subscription does
not pay for them. The captured **Mistral plan** preset now uses the same
origin-bound key transport in VS Code and ACP, shows **plan** in the picker,
links its plan limits, and counts reported tokens and every dispatched
attempt. Its key is read from each host's credential store immediately
before sending. Configured API-key and local providers share the captured
Responses, Chat Completions, Anthropic, Gemini and Ollama codecs; redirects
are refused and each request pins checked DNS answers. ACP reads the same
user-level `providers.json`, using its own OS credential store. The terminal
offers `providers list`, `providers add`, `providers test`, `providers refresh <id>`,
`providers remove`, `providers models <entry> [--add <model>] [--remove <model>]`
and `auth set|status|clear --provider <id>`. A provider's model list freezes at
`providers add`: `providers refresh <id>` stores every live id the file lacks
(filed ids the list lacks stay, reported as still configured), and a run asked
for a model the live list has admits it and files it on use. Free checks use the shared
transport; keys are entered through stdin and stored with their origin.
A provider key is never refused for how it looks: any non-blank key is
sent to the provider's own free key test, and a refusal shows the
provider's reason.
Headless `exec --provider` runs through that same client with model-specific
request admission, settlement, and refunds for unsent reservations. Each request
is capped at the model's own output limit; unknown prices refuse.
For a configured Anthropic key: With no `--model`, exec and ACP use the configured `defaultModel`;
a missing or unavailable default refuses and lists the configured models.
Ephemeral exec omits durable usage history and records
`usageHistory: "omitted_ephemeral"`; ordinary runs retain usage history.
Command `--help` prints only its own usage; `help reference` prints the catalogue.

```sh
muse-spark-code-acp exec --backend modelApi --provider anthropic --model anthropic/claude-opus-5-5 --max-budget-usd 0.10 --max-requests 1 --ephemeral --output json "Reply with the single word: ready"
```

JSON runs show request progress on stderr and return a redacted partial answer
when stopped, with `finalMessageComplete: false` and the incurred or uncertain
cost. Structured output still requires validation.

Deep commands have local help, such as `developer status --help`,
`playbook status --help` and `report usage --help`. The full command,
setting and feature catalogue is available through `help reference`.

installed-editor and live provider certification are still open. MiniMax
and Alibaba plan presets await captures, and Hugging Face OAuth awaits
application registration.

OpenRouter’s **Connect OpenRouter Account** opens browser authorization and
keeps the returned key in the host’s draft until **Save** stores it through
the same origin-bound key path as a pasted key. Local windows require no
copy-paste; remote windows ask for the single-use authorization code in a
password box. Models & Agents and Account & usage read OpenRouter’s key
endpoint to show total, daily, weekly and monthly usage, the limit and
remaining balance. Models & Agents reads on open, after Save and on **Refresh**;
filtering and sorting use the cached observation. Pending reads are shared.
Missing,
changed or unreadable credentials discard the previous key's amounts.
**Cancel**, **Back**, and closing the panel stop pending authorization and
usage requests; a late connection cannot save a key. A discarded created key
is named with its removal page. Terminal Connect asks before replacing a
stored key and cancellation preserves the previous credential. Terminal usage
retains the exact wire decimals. These are
free account reads, with no model request. New setups keep no data retention
(ZDR) routing. A failed read says so instead of displaying zero usage. The ACP agent offers
`providers connect openrouter` and `providers usage <id>` through the same
portable flow; see [the terminal and remote-editor guide](docs/acp.md).
Scan this computer probes each local preset's loopback port and model-list path.
Local models retain their scanned context window. The provider wizard and
Models table also accept a positive whole-token **Context window** for each
model; enter the window actually loaded on the server. Manual values override
scan values and survive rescans and edits. A missing window is refused before
inference. LM Studio's captured `/v1/models` list has no window, so enter it
manually. The ACP CLI accepts `providers add --preset lmstudio --model
qwen3-0.6b --context-window 8192`; its window applies to all selected models.
ACP reads the same validated per-model `modelLimits` in user-level
`providers.json`, including `contextTokens` and `outputTokens` (positive whole
counts, output no larger than context). Manual and automatic compaction use
the selected model's saved window.
Provider exports include subscription configuration without credentials. A
confirmed import requires credentials to be entered again, clears credentials
for imported and removed ids, and replaces providers and the validated default
model together. Cancelled or invalid imports leave configuration and keys intact.

The provider wizard's spending limit is the setting for every conversation.
Leaving the prefilled value alone keeps the current setting. If you edit it
and the setting changes meanwhile, the wizard shows the new current limit and
asks you to confirm yours. The provider is saved first; a later limit failure
explicitly says the provider was saved and why the limit was not changed.
Saved custom providers keep their editable per-model limits, and Back keeps
incomplete limits so you can return to Models and finish them. **Edit** and
**Change Key** preserve the saved connection, routing and default model;
changing a limit leaves the default alone. Save writes only changed fields,
keeping newer stored values for untouched fields and keys, including changes
made while a private-network question is open. A key is replaced only if you
enter one in this draft. Save validates everything before writing, then saves
the provider, entered key, explicitly chosen default, edited spending limit and
requested conversation model in that order. If a later step fails, completed
writes stay saved; the panel names what was saved, what failed and what was
not applied. Reopen the provider to finish a key/default/model failure. An
address change whose key write fails shows the key as missing: the old key
remains bound to its old origin and cannot serve the new address. When a provider
retains that refused key, reopen **Edit**, enter and test a replacement,
then save it. Confirmed spending-limit retries keep receipts for the provider,
key and default already saved, even if the retry fails. If a field
you edited also changed elsewhere, Save
keeps the form open and offers **Reload** before you save again. Save disables
its buttons while working and ignores repeated submissions. A refused
private-network question keeps the form open and asks you to confirm access.
If Save finishes but the panel cannot refresh, it says the provider was saved
and asks you to reopen the panel. A refresh failure keeps every earlier partial
outcome visible. A budget-only partial save with a fresh snapshot can retry;
a failed refresh retires that form to prevent retries against stale values.
Two editor windows saving the same provider at the same moment can overwrite
fields both changed. Cross-window serialization is a planned follow-up.
The panel and the terminal agent share the provider list but keep keys
separately: keys you enter here stay in the editor's secret storage, and
keys entered through `muse-spark-code-acp` stay in the agent's own OS
credential store entries — so this panel reads "No Key Stored in the
Editor" for a provider whose key only the terminal agent holds.

## Questions

The integrated question paths, fake-only checks and the 2026-10-06 live checks
through the ACP agent on both backends are recorded in
[M112's certification](docs/certification/m112.md); installed-editor checks
remain with the release lead.
The integrated panel pins agent questions in the attention dock above the
composer, after approvals, and keeps only a compact marker in the transcript. Once
the seconds you set have passed, Muse continues work that does not depend on
the answer. The card
becomes an **Open Question**. Its compact transcript marker keeps the icon,
title and **Answer** button. Answer reopens the pinned card and focuses its first
control, even after deferral; the open-question chip also opens it. A card with
focus or a draft stays expanded. **Dismiss** closes an open
question without guessing an answer. Approvals still wait for your decision;
MCP forms keep their five-minute expiry and cannot be answered after expiry.

**Next Open Question** and **Previous Open Question** cycle through the open
cards. In a focused VS Code chat their keys are Ctrl+Alt+J and
Ctrl+Alt+Shift+J (Cmd+Option+J and Cmd+Option+Shift+J on macOS). The view badge,
tab title and History marker show the count. Native editors use their own
bindings: these keys conflict with defaults in JetBrains and Visual Studio.

`museSpark.questions.deferAfterSeconds` is machine-scoped: no limit unless
you set one (0, the default, waits indefinitely; otherwise any whole number
of seconds, used as set).
A workspace setting cannot change it. Open questions survive a reload and
resume, with at most 20 open per session and two reminders per question.
A late answer is your own message in the current mode and approves nothing.
In the panel it steers a running turn or starts a new one, billed normally.

In ACP, a client with forms gets a form that the agent withdraws at the
deadline. A client without forms gets the text and immediate deferral,
including with a deadline of 0. `/questions` lists open questions;
`/answer <n> <text>` answers one by its displayed number. A late form answer
or `/answer` steers a running prompt, or is kept before your next message
when idle. It is announced as queued until the next prompt sends it. Stop
cancels the backend without waiting for question storage. The agent announces
these commands alongside skills. Configure
its deadline with `--questions-defer-after <seconds>`; the default and limits
match the setting. [The ACP guide](docs/acp.md#questions) explains the details.

Headless `exec` still declines questions immediately, reports
`question_declined`, and starts no question clock. Best-of-N, worktree
conversations and the evaluation keep their immediate cancellation or
clarification. Scheduled/unattended prompts defer at once and keep the
question open, even when interactive deferral is disabled.

## Several accounts per provider

Accounts keep separate credentials, labels, order, limit groups and thresholds.
Native Meta Model API requests in VS Code and ACP choose accounts at request
boundaries. A choice made mid-request queues for the next request; the current
request keeps its original payer. Automatic swaps and background admission
respect each account's thresholds, provider terms and the shared budgets.
`museSpark.accountSwap` and `museSpark.accountParallel` are machine-scoped
and on by default. Device placement, isolated local profiles, foreign-provider
billing joins and account usage mounts retain their separate pending owners.

The installed CLI, ACP agent and headless runs share one account service
over the runtime's providers file and the OS credential store. Meta's Model
API entry is built in, so listing, adding, ordering, thresholds and
per-account credentials work with no pre-existing file; a corrupt file is
reported, never clobbered. Any other provider needs its stored metadata row.
Display order never selects a backend credential.

Manage metadata through the agent (credentials only from standard input,
never an argument or a file):

- `muse-spark-code-acp providers accounts list --provider <id>`
- `muse-spark-code-acp providers accounts add --provider <id> --account <id> --label <label>`
- `muse-spark-code-acp providers accounts thresholds --provider <id> --account <id> --thresholds <JSON>`
- `muse-spark-code-acp auth set --provider <id> --account <id>` (then paste the key)
- `muse-spark-code-acp exec --account <id> <prompt>` pins one run to one account

ACP's `/accounts` and the `account` picker read the same live metadata on
the Model API backend. Choosing another native Meta account queues it at the
next request boundary. `exec --account-pool` explicitly opts a stored-key
headless run into that pool; CI's `--key-stdin` never pools. The Muse Code
backend stays on its subscription without a Meta account picker. A vendor
limit stops its account or shared limit group, and the stop names the blocked
account and reset even without a usage page.
Second Muse Code accounts and cross-account native replay/cache evidence
wait for the Q-M108 captures. The usage-page mount awaits M102's journal;
it must keep outstanding reservations and uncertain charges across resets.
The shared paid gate, daily budget and conversation cap never reset on a
swap, and a different account needs its own first-charge consent. In VS Code
and in ACP editors, a paid use billed to the default account keeps this
workspace's consent, unchanged; another account's first paid use asks for
that account, naming its price and the shared daily budget
(`museSpark.paidDailyBudgetUsd`, or the agent's own), and its **Allow always**
lapses with **Ask again** or the feature's price. Revocation in another
window also ends **Allow once** and refuses an open question's old answer;
ACP revokes account approval when another agent drops the feature's flag.
User/machine budget changes keep **Allow always**; the user's daily cap
still binds. A budget supplied by the repository re-asks with the new amount
before the next first charge. The VS Code setting is machine-scoped, so a
normal repository setting cannot change it; the agent's own setting is
user-owned. The account adapter also checks workspace/folder and language
override provenance for hosts that expose a repository budget.
Native Meta VS Code and ACP requests can bill another account after that
account's own first-charge consent. Headless `exec --account` retains its
explicit paid flags and hard budget.

## Developer options

`muse-spark-code-acp developer` opens the terminal's machine-local Developer
options after typed confirmation; `developer status` shows its state.
`developer --help` prints its usage; any other misuse reports the usage with exit 2. Testing mode is badged and audited, expires, and Reset stops and removes only
its recorded profiles. Profile start and cleanup report unavailable until their
resource owner is bound; no successful cleanup is claimed in its absence.
Revoking testing authority closes admission immediately and attempts to stop
recorded profiles before saving. Persistence failures are reported; a durable
revocation audit prevents restoring the previous enabled grant. Removing an
unknown profile reports an error without changing the current grant.

The [policy record](docs/certification/m108-policy.md), checked 2026-10-05,
lists every provider's pooling decision with its clause, source and date.
“Confirmation required” quotes the restriction and offers Confirm, Only at
my own caps, or Cancel; one-account-per-person rules also apply at user caps.
Accounts sharing a vendor limit group add no capacity against that limit.
These rules hold on every device and in developer mode. Nothing creates
accounts, changes request identity or moves a credential to another device.

## Permission modes

| Mode                   | Model API backend                                                                                                                                                                                      | Muse Code backend                                                                                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Manual**             | Asks before every edit and every command that no allow rule, session allowance or hook settles                                                                                                         | The CLI decides: it applies file edits without asking (only `.git`, `.muse` and `.agents` ask) and asks before commands its own allow rules do not cover                   |
| **Edit Automatically** | Approves plain file edits, asks before commands that no allow rule, session allowance or hook settles                                                                                                  | The same as Manual: under `muse serve` the CLI raises no file-edit approval to answer                                                                                      |
| **Plan**               | Refuses edits and commands                                                                                                                                                                             | The CLI refuses protected writes and the commands its own allow rules do not cover, but its file tools still edit without asking ([Plan on Muse Code](#plan-on-muse-code)) |
| **Auto**               | Runs edits (protected writes ask), asks before commands; the paid, on-by-default [Auto reviewer](#auto-rules-and-permission-profiles-model-api) may allow plain commands and MCP calls no rule settles | The CLI runs simple commands; [eligible approvals](#the-auto-reviewer-on-muse-code) are reviewed, with card fallbacks                                                      |
| **Bypass**             | Only with `allowDangerouslySkipPermissions`; nothing asks except paid uses and a hook that demands a card                                                                                              | The same, except paid uses and [web fetch](#web-fetch), which the extension asks about before every call                                                                   |

A paid use asks in the paid-use popup in every mode, Bypass included, unless
you allowed it always in this workspace; on the Model API backend, Plan
refuses paid images and child tasks.

Through 0.11.0 the Modes menu said Auto on Muse Code approves "actions that
pass a safety check". It did not: `muse serve` has no approval judge (the
CLI's LLM judge runs only in its interactive and `exec` commands), so Auto
skipped only the commands the CLI classifies as simple, and every script
asked (PLAN.md D69). The menu now says what each mode does on each backend.

### Makers safety (Unreleased)

> The Model API backend asks once for every exact agent shell command in a
> hardware workspace, with no standing, reviewer or hook grant. Approval binds
> target identities and expiry, and is spent at native spawn after preparation.
> The visible conversation panel must have focus when approving. Bypass and
> unattended hardware commands are refused. OS session-lock presence is not
> qualified; the focus check does not certify a person at the machine.
>
> One context owner supplies both backends, the modes menu, ACP and headless
> execution. It latches from the planned board/firmware/machine markers,
> connected serial devices and host-registered targets. Missing or unreadable
> folders fail closed. Disconnecting a device or removing a marker cannot
> unlatch a session. Windows inventory currently refuses agent shells
> until its discovery is qualified; the full maker registry/UI remains
> in the other M103 lanes.
>
> Muse Code's captured MSP has no synchronous process-start binding contract.
> Hardware turns and approval grants are therefore unavailable on that backend;
> use the Model API backend. No blind allow frame is sent for hardware commands.
> This includes steering, child messages/follow-ups and goal wakes after latching.
> Read-only preflight refuses hardware resume before the CLI can restart queued
> work; stored history remains readable. Sessions select their actual workspace's
> shared lease. The hardware Modes menu explains the Model API migration.
>
> Registered canonical Stop runs through a trusted host adapter without a card,
> including unattended runs. HTTP Stop directly executes absolute curl with
> startup config disabled and no inherited environment; serial Stop writes
> the registered bytes directly. The CLI copy is rejected, preventing a second
> ambient-shell execution. Extra staged approval fields cannot gate Stop.
> Transport failures and uncertain delivery fail the Stop row and report that
> delivery is unconfirmed; check the machine and use its physical E-stop.
> Real hardware, USB identity acquisition and the editor matrix are still
> unqualified. Keep the machine's physical E-stop available.

### The Auto reviewer on Muse Code

In Auto on the Muse Code backend, an approval Muse Code raises for the
running turn that no rule settles may go to a reviewer before it reaches you. The reviewer is the
Model API backend's Auto reviewer (its instructions, its input and its
strict answer), run as one short turn of a hidden side session in the same
`muse serve`, on your Muse subscription: Plan mode, thinking off, the
conversation's model, in an empty folder of the extension's own, so it reads
none of your workspace files, rules or skills in the captured setup and is never listed in History. CLI-global context is not excluded. It answers ALLOW or ASK
with a reason:

- **ALLOW**: the approval is answered _Allow once_ (never an "always"
  choice), for each stage while its subject and user request stay the same. The tool row says
  "Decided: approved (Auto reviewer)" with the reviewer's reason.
- **ASK**, an answer it cannot read, no answer within 45 seconds, an error,
  or a side session still busy: the card asks you as before, with the
  reviewer's reason on it when there is one.

After three declines or failures in a row, or ten of the last fifty, it
stops until your next message. It is never asked about anything the
extension's own rules answer, a protected write, a paid call, a child
task, a question, an escalated or unknown subject, an approval without
an allow-once choice, or a request in Manual, Edit automatically, Plan or
Bypass, or one replayed to a second panel. Two panels sharing the session
also go straight to cards. One review runs at a time in a
window. The first review in a window says so in a notice. Each review is
one short Muse Code turn: the live check counted four model attempts
(the reply and three of Muse Code's own reminder agents) and about 33,000
input tokens, most of them Muse Code's own instructions. Turn it off with
`museSpark.museCodeAutoReviewer`.

Plan mode does not disable Muse Code's native tools: the SDK's
`SessionConfig` only configures `mcpServers`. Any item other than the
prompt's echo, Muse Code's reminder agents, reasoning or the reply cancels
the review turn, shows the card with the generic failure reason, and
recreates the side session. A command covered
by your always-allow rule could run in the empty folder before the cancel
lands. The verdict text itself is never executed. A changed subject or an
accepted new message or steer invalidates the old verdict. The side session
is also recreated after host exit/restart, closure, timeout or busy fallback,
a model change, and ten reviews. Only a completed reply in a successfully
completed turn can allow an action; the 45-second deadline includes setup.

A Manual approval still needs your answer if you open the conversation
in another panel set to Edit automatically. Joining a conversation never
approves a card that was already waiting. A Manual panel's new edit
approval also stays Manual when an older Edit automatically panel remains
open on that conversation. While two panels share a conversation, every
approval needs an explicit choice. Edit automatically resumes when it is
the only panel holding that session.

"Always allow in this session" on a command allows that exact command line
again, nothing broader; on an MCP tool, that tool; on a [web fetch](#web-fetch),
that host. On the Model API backend a web fetch asks in Manual, Edit
automatically and Auto, and Plan refuses it; on Muse Code the extension asks
before every fetch, whatever the mode. An MCP tool asks like a
command on the Model API backend; Auto runs one its server marks read-only
without asking, as Muse Code does, and Plan refuses all but those, which ask. The Model API backend's file tools refuse any path
that leaves the workspace, including through a symbolic link or junction
inside it (only `read_file` may read under a permission profile's
`extraRoots`). Muse Code refuses such a write while its sandbox runs
("absolute path is outside the workspace"). Without the sandbox
(`shellSandbox` set to `off`, or `auto` for a Windows workspace under your
profile) its file tools can write anywhere your account can, and Muse Code
asks before none of those writes, in any mode, Plan included: Meta's
[permissions page](https://dev.meta.ai/docs/muse-code/permissions) says
`--disable-sandbox` "also removes workspace confinement from the file
tools", and probes of 1.4.2 on 2026-10-04 confirmed it
([certification](docs/certification/musecode-write-asks.md)). The panel
warns once per window when Muse Code runs without its sandbox, and
**Muse Spark: Diagnostics** says where its file tools can write.
On Linux, where Muse Code's sandbox is bubblewrap with a user namespace, a
machine that cannot create one (an outer sandbox, or Ubuntu's AppArmor
default `kernel.apparmor_restrict_unprivileged_userns=1`) stops every
command Muse Code runs without asking with a `bwrap` error. At host start
the app probes that same mechanism once, and when the sandbox cannot start
it says so once in words on every surface — panel notice, editor-protocol
session update, terminal log — naming the two ways out (turn
`museSpark.shellSandbox` off, or allow unprivileged user namespaces,
e.g. an AppArmor profile granting `bwrap` the `userns` rule as
[Claude Code documents](https://code.claude.com/docs/en/sandboxing)).
The posture never changes on its own: turning the sandbox off stays your
choice, and the model hears it once too, so it never reads a failing
read-only command as a dead shell
([certification](docs/certification/sandbox-say.md)).

**Protected writes.** On the Model API backend, writes to files that
configure or run code always ask, whatever the mode: `.git`, `.husky`,
`.vscode`, `.idea`, `.devcontainer`, `.github/workflows`, `.agents` (the
agent's own skills and memory), `.muse` (Muse Code's hooks), other coding
agents' folders, whose hooks, MCP servers, plugins and settings those agents
run on their own (`.claude`, `.codex`, `.cursor`, `.gemini`,
`.github/hooks`, `.github/copilot`, `.devin`, `.windsurf`, `.kiro`,
`.clinerules`, `.amp`, `.opencode`, `.continue` and `.roo`), their MCP
server and instruction files (`.mcp.json`, `opencode.json`,
`opencode.jsonc`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`,
`.windsurfrules`, `.roomodes`, `.clinerules` and
`.github/copilot-instructions.md`), `.envrc` and `.gitmodules`. An
instruction file runs nothing, but it steers the next agent that reads it,
so a planted instruction would outlive the conversation. They match at any
depth and in any letter case, and a link or junction is judged by the
folder it leads to. Plan refuses them and Bypass skips the card.

On Muse Code the CLI decides which writes ask. When it asks about a file
write that is its own protected write or on the list above, the card says
"Protected write", "Edit automatically" and the Auto reviewer never answer
it, and the card offers no "Always allow" rule. That holds wherever the
file is, `~/.claude/settings.json` outside the workspace included. A write
Muse Code makes without asking never reaches the extension: in a live check
(Muse Code 1.4.2, sandbox off, as for a workspace under your user profile)
it wrote `.claude/settings.json` and a file outside the workspace without
asking, even in Manual. A note saved with the memory tools is
the one exception under `.agents`: those tools write only Markdown notes in
the memory folders, so they are treated as ordinary edits (see
[Memory](#memory)). Muse Code 1.4.2 itself asks only before writes to
`.git`, `.muse` and `.agents`; every other file, other coding agents'
folders such as `.claude` and `.cursor` included, it writes without a card
in every mode, so none of those writes reaches the panel.

### Plan on Muse Code

Plan selects Muse Code's `denyUnmatched` mode. It refuses the commands its
own allow rules do not cover and writes to `.git`, `.muse` and `.agents`, but Muse Code's file tools still
edit other files without asking: inside the workspace with the sandbox,
anywhere without it (probed on 1.4.2, 2026-10-04). The model is asked to
plan, and in practice it does, but nothing stops an edit it makes. A
read-only plan mode needs Muse Code's Read-only permission profile, which
`muse serve` cannot select yet
([meta-models/muse-code-sdk#43](https://github.com/meta-models/muse-code-sdk/issues/43)).

### Plans as files

In Plan mode, the latest reply gets two buttons once it has finished, when
the message it answers was sent in Plan mode; a press is refused unless the
turn stayed in Plan mode.
Pressing either one approves the plan; neither backend marks a plan or its
approval any other way. The extension reads the reply back from the backend
on every press, so after a restart it resumes the conversation first, and it
says why when it cannot.

- **Save Plan** writes the plan to `.agents/plans/YYYY-MM-DD-<slug>.md`.
  This is where Muse Code's own `plan` skill keeps plans. The slug comes
  from the plan's top-level heading, or else from your request. When the
  name is taken, the file gets `-2`, `-3` and so on; an existing file is
  never replaced.
  - The file holds the plan byte for byte. On Muse Code, a plan reply opens
    with the skill's "This is a plan, not a special mode…" line and closes
    with its "Reply `go` to execute this plan…" line; those two lines are
    left out. Any other reply is saved whole.
  - Pressing again the same day finds the file already saved with the same
    content and writes nothing.
  - `.agents` is a protected folder, so the save asks first.
  - A plan saves at any size.
  - The file is published by a hard link; on a file system without hard
    links the save is refused rather than risk replacing a file.
  - The reply you approve is shown as the model will get it: a link's
    destination follows its text (`details <https://…>`), a picture is its
    alt text and source, and definitions, footnotes, titles and a code
    block's whole info string are shown as text. Raw HTML (a comment, a
    tag) is the one thing the panel never shows: a plan holding it is saved
    with a warning to read the file. A plan holding a control or format
    character (a direction override, a zero-width character), which the
    panel would paint otherwise than the model reads it, is neither saved
    nor started. That includes emoji joined with U+200D (👨‍👩‍👧) and the
    left-to-right and right-to-left marks some right-to-left text uses.
  - Restricted Mode saves nothing.
- **Implement in a Fresh Conversation** saves the plan (unless it is
  already saved), then starts a new conversation on the same backend:
  - the plan is attached as named text, the same way a picked text file
    is (both backends), written from what the panel showed of it, so
    every character the model gets is one you saw;
  - nothing else from the planning conversation comes along, and it stays
    in History;
  - Plan mode gives way to your starting mode (`museSpark.initialPermissionMode`,
    or Manual when that is Plan; never Bypass in a remote window), except
    that a plan replied over imported history starts in Manual (Plan when
    that is your starting mode);
  - a plan holding raw HTML is saved but not started: read the file, then
    implement it from Plans….
- **The todo list.** On the Model API backend, the plan's numbered steps
  (or its bullets, when nothing is numbered) become the todo list before
  the first request, and the brief tells the model what they are. Muse Code
  keeps its todo list to the model, and MSP has no command to set it, so
  there the brief asks Muse to put the plan's steps on its list.
- **Plans…** in the palette lists the saved plans, newest date first, to
  open one or implement it. A plan file may come from anywhere (a cloned
  repository, a tool), so implementing one from Plans… starts in Manual
  (Plan when that is your starting mode), whatever your starting mode is,
  and tells the model nobody confirmed who wrote it.

A side chat stays in Plan mode, so it offers only Save plan. Implementing a
saved plan is refused in Restricted Mode, because its content goes to the
model as workspace text. Implement and handoff Start share one operation
lock: either asks you to wait while the other is still starting.

### Handoff to a new conversation

`/handoff`, optionally with a goal after it, asks the model — as your own
turn in the current conversation — for a distilled brief of it: the goal,
the decisions, the files touched, the open work and the todo list. The
model is asked to mark anything drawn from tool output, fetched pages or
imported files `[untrusted]` in the brief (nothing checks that it did), and
the new conversation is told what that mark means. The brief opens in a dialog before anything starts, with the open
items the new todo list will hold under **Tasks**: review it, edit it if
you need to, then **Start New Conversation**, or **Cancel** and nothing
starts. Starting leaves the old conversation in History and seeds the new
one with the brief alone — the goal and the open items travel in its note,
and on the Model API backend the open items become the todo list before
the first request. The generated or edited brief reads at any size.
Cancel closes a handoff before the new conversation commits. A
brief that is ready while Account & usage, the Agent map or a share file is open waits
until you close that dialog, then opens.

While the model distils the brief, a composer send is refused with the
busy reason. Its images come back, and its exact draft comes back if you
have not edited it meanwhile. A brief read held by sign-in or key activation says
why and retries when sign-in completes, including a read that failed
while admission was held. Cancel still releases the waiting handoff.

The model wrote the brief, so the new conversation starts in your
starting mode (`museSpark.initialPermissionMode`, as an implemented plan
does: Manual when that is Plan, never Bypass in a remote window) only
when the dialog showed you all of it. A brief or an open item holding a
character the dialog does not show (a direction override, a zero-width
character) starts in a mode that asks, Manual (Plan when that is your
starting mode), and the panel names the mode. A handoff from a
conversation in Plan mode stays in Plan.

Automatic compaction, its exact todo continuation and the memory flush are
implemented in the shared Model API engine and on by default: the M75
binding run passed on 2026-10-12 (receipts in
`docs/certification/m101-binding-report.json` and
`docs/certification/m101-binding-report.md`).
`museSpark.modelApiAutoCompaction` defaults to `true`; set it to `false` to
turn the mechanism off. `museSpark.modelApiAutoCompactThresholdTokens` and
`museSpark.modelApiAutoCompactTailTokens` both default to `0`, which uses the
selected provider's recommended compaction defaults (`900,000` tokens for Meta
1M, `150,000` trigger / `50,000` minimum occupancy for Anthropic, `85.5%` of
context for OpenAI, `50%` trigger / `30%` preserved tail for Gemini, and `90%`
trigger / `50%` minimum occupancy / up to `20,000` or `8%` tail when a provider
publishes none); setting any positive integer overrides the default with no
hardcoded upper cap. The ACP agent uses the same core: compaction is on
by default and its first paid use asks once through the editor's permission
request, naming the model, the price and the daily budget; `--no-auto-compaction`
turns it off, and where the client cannot show the approval it stays off.
Headless `exec` never asks, so it compacts only with `--auto-compaction`
under `--max-budget-usd` (see `docs/ci.md`). Muse Code continues to compact
itself. A team-worker (child) session never compacts automatically: the
engine excludes child sessions before any admission is requested, so nobody
is asked and nothing is charged, and a child that fills its context fails
that child's turn with the route's context-full stop. A scheduled turn is an
ordinary turn of its session for this policy and compacts under the same
per-host rule above.

With the M75 pair passed and the shared paid gate/ledger connected,
compaction is considered inside your turn after a settled tool batch. A
registered todo completion can trigger it when the expected token saving
repays the summary call, cache-write premium and carried debt. Cost decisions
require at least 50% context occupancy and two ordinary requests since the
last compaction. At 90% occupancy, protection bypasses those economic guards;
a classified overflow gets at most one automatic compact-and-retry per turn.
The first paid charge requires the shared price/daily-budget consent, and
every attempt is tallied. Stop and final account/key/budget checks still apply.

The memory flush writes a labelled, untrusted host snapshot through the
ordinary memory permission path: Manual asks; Plan and Restricted Mode refuse
the write while compaction can continue. The next request restores the exact
host todo list and goal as data, including completed items. It adds no separate
model call to guess the list. An unsuccessful summary keeps the existing
conversation; failed or refused automatic work clears economic debt.

When a Model API turn fills its context window, it reports **Context window
full: /compact or /handoff**. Ordinary requests are refused locally only when
their lower input estimate exceeds the full window; a high upper estimate
still lets the provider decide. Quota and billing failures keep their own errors.
Manual `/compact` remains available after that refusal. Context pressure
and text-file read budgets use the selected model's supplied window, with
each dispatched attempt retaining its admitted window and format. The documented
Muse window applies only to verified legacy Muse ids without a registry resolver;
an authoritative missing row stays unknown. Provider
registry wiring must supply each BYO model's window; Ollama needs its loaded
`num_ctx`, rather than its trained maximum. Automatic recovery is active after
the passing evaluation: in the editor a classified overflow compacts once and
retries inside the turn, as a paid model call under the paid-use consent; the
ACP agent does the same after its one-time editor approval; headless `exec`
does it only with `--auto-compaction` under `--max-budget-usd`.

Handoff runs on the Model API backend only: on Muse Code the command says
so, where Muse Code compacts its own conversations. It starts from the
main conversation, never a side chat.

## Rules, skills and memory

In a trusted workspace the agent follows the same files Muse Code does:

- **Rules:** `AGENTS.md` at the workspace root (`CLAUDE.md` where there is no
  `AGENTS.md`), and the same files in subdirectories, which apply once the
  agent touches a path beneath them; the deeper file wins.
- **Skills:** `.agents/skills/<id>/SKILL.md` in the workspace (project scope)
  and Muse Code's personal root `~/.config/muse/skills`
  (`$XDG_CONFIG_HOME/muse/skills` when set). The palette's **Skills** group
  lists them, `/id arguments` invokes one, and the model loads one itself
  when a task matches its description. `user-invocable: false` in the front
  matter keeps a skill out of the palette. The extension also brings four
  skills of its own; see [Bundled skills](#bundled-skills).
- **Agents** (Model API backend only): `.agents/agents/<id>/AGENT.md` in the
  workspace (project scope) and the personal root `~/.config/muse/agents`
  (`$XDG_CONFIG_HOME/muse/agents` when set), plus the built-in `explore` and
  `second-opinion`. The folder is this extension's own: the Muse Code CLI
  names none. The model runs one through `subagent_spawn` with `agent` set to
  its id; see [Custom agents](#custom-agents).
- **Memory:** Markdown notes the agent keeps for later conversations, in
  Muse Code's three places, on both backends; see [Memory](#memory).

**Muse Spark: Create AGENTS.md** starts `AGENTS.md` where the workspace
root has none. `muse init` writes it when the CLI is installed and the workspace
is trusted (the CLI's own scaffold, no model call); otherwise the extension
writes the same layout. An existing `AGENTS.md` is opened, never
overwritten; a `CLAUDE.md` is not checked, and the new `AGENTS.md` is read
in its place.

On the CLI backend Muse Code loads the rules, skills and memory itself (the extension starts
it with `--trust-workspace`), plus its bundled skills and your user rules.
On the Model API backend the extension loads the files above and nothing
else:

- **Sizes:** a rules file, a `SKILL.md` or an `AGENT.md` over 64 KB is
  skipped with a warning in the log (a skill or agent file is read only up to
  that size, and only when it is a regular file); the rules together are cut
  at 256 KB, and each scope's `MEMORY.md` at 200 lines or 32 KB.
- **Encodings:** UTF-8, or UTF-16 with a byte-order mark; a file that is not
  text is skipped with a line in the log. Memory notes are UTF-8 only, as
  Muse Code reads them.
- **Links:** a skill or agent folder may be a symbolic link or junction. In
  the workspace it must lead to a place inside it or it is skipped; links in
  the personal root are followed wherever they lead.
- **The system prompt** also carries the date, the git branch, the number of
  changed files and the latest commit subjects at session start (metadata
  only), and a short set of working rules (read before editing, no commits
  unless asked, `path:line` references).

In VS Code's **Restricted Mode** (an untrusted folder), neither backend loads
the workspace's rules or skills (Muse Code starts without
`--trust-workspace`). The Model API backend loads no skills at all, no custom agents or memory,
offers no memory tools, starts no MCP servers and runs no hooks. No shell command or `git`
runs (git reads
the repository's own config, which can name programs to run): `@` mentions
come from VS Code's file search and the prompt carries no git facts. Trust
the workspace to enable them. Muse Code itself, by its documentation,
still reads a repository's committed project memory in an untrusted
workspace: treat a checkout's `.agents/memory/MEMORY.md` as text someone
else wrote.

### Bundled skills

The extension ships the three workflows of the
[high-quality-projects](https://github.com/RandyNorthrup/high-quality-projects-skill)
package (MIT, one pinned release, vendored into the extension at build time
and never downloaded while it runs), plus one skill of its own:

- **project_setup:** a new project from a product interview through strict
  quality gates.
- **feature_delivery:** a scoped feature or change in an existing project,
  with tests and red drills.
- **quality_retrofit:** an existing codebase brought up to strict standards.
- **muse_gadgets:** Meta's Muse Gadgets devices (ESP32 firmware and Linux
  services); see [Muse Gadgets](#muse-gadgets). It is a first-party skill the
  extension authors in its own folder, not part of the vendored package, so
  the Muse Code install below does not copy it: it is a Model API skill only.

They lean on the package's shared `scripts/`, `templates/` and `docs/`, so
each workflow is the whole package, never a lone `SKILL.md`. The delivery
helpers need **Python 3.12 or newer** on your `PATH`; they do not check
the version, so an older Python fails with an error, and the skill then
records that gate as deferred. The scripts run only through the shell tool, under the
conversation's permission mode, like any other command.

- **Model API backend:** they are a third skill source, after the project's
  and your own: a project or personal skill with the same id wins. They are
  listed in the palette, invoked with `/project_setup …`, and read by the
  model like the others. When the model reads one from the extension's
  package, the skill's text is preceded by one line naming the package
  folder inside the installed extension, which is the skill's `SKILL_ROOT`.
- **Muse Code:** the CLI reads only its own folders, so the skills are
  installed there on request. **Muse Spark: Install Bundled Skills for Muse
  Code** copies the package to
  `~/.config/muse/skill-sources/high-quality-projects-skill/`
  (`$XDG_CONFIG_HOME/muse/…` when set), marks the copy as the extension's
  (`.muse-spark-bundled.json`), and links each skill into Muse Code's
  personal skills folder, `~/.config/muse/skills/<id>`: a junction on
  Windows, a directory symlink on macOS and Linux. A skill of yours with the
  same name is left alone and named in the result. The first Muse Code
  conversation in each window offers the install, in the panel, with
  **Install** and **Not Now** (Not now is remembered); when the extension's
  packaged release differs from the installed one, it offers **Update** the
  same way.
  **Muse Spark: Remove Bundled Skills from Muse Code** removes the links that
  lead into the marked copy, then the copy, and nothing else. A running Muse
  Code keeps the skills it started with, so both end by offering to restart
  it.

`museSpark.bundledSkills` (on by default, machine-scoped) turns them off: the
Model API backend stops listing them at once, and no install is offered. It
does not remove an install; the Remove command does. Until then the Model
API backend, which reads the same personal skills folder, lists an installed
copy as your own skills.

### Memory

Muse Code keeps memory in three scopes, and both backends read and write the
same notes, so a fact saved in one is known in the other:

| Scope                                          | Where the notes are                                                              | Who sees them          |
| ---------------------------------------------- | -------------------------------------------------------------------------------- | ---------------------- |
| **Your Memory for This Project** (the default) | `~/.local/share/muse/memory/projects/<path-slug>-<hash>`, outside the repository | You, in this workspace |
| **Project memory**                             | `.agents/memory` in the repository                                               | Everyone who clones it |
| **Your Memory for Every Project**              | `~/.local/share/muse/memory/personal`                                            | You, everywhere        |

`$XDG_DATA_HOME` replaces `~/.local/share` when it is set (on Windows too, as
Muse Code does). Each scope may keep a `MEMORY.md` index, one line per note:
`- [Title](file.md) | hook`.
Model API memory tools retain their original Stop, permission-mode, trust and
conversation lifetime across reads, preimage copies and native publication.
A late refusal preserves the old note; a new note already published stays
written if its later index update is refused, with an index warning in the log.
Names with spaces or Markdown punctuation are encoded in the index link, so
the note can still be found and its line removed when the note is deleted.

- **Memory…** in the palette (`/memory`, or **Muse Spark: Memory** in the
  Command Palette) lists up to 500 Markdown notes per scope, nested up to
  eight folders, with each note's scope and what it is about.
  Pick one to open it in an editor, where you read and change it like any
  file, or to delete it (to the trash, after a confirmation). **New Note…**
  asks for the scope, a name and a one-line description, creates the note
  and opens it. A note the view creates gets its line in the scope's
  `MEMORY.md`, and a note it deletes loses its lines, so the index the next
  conversation reads stays true.
- **On the Model API backend** the model has Muse Code's own memory tools,
  `read_memory`, `add_memory` and `edit_memory`, with the same arguments and
  results, so their rows look the same as on the CLI backend. At the start of
  a conversation it is given each scope's `MEMORY.md` and the names of the
  other notes (up to 48 per scope), as Muse Code gives them. A new note gets
  its line in its scope's index. A write asks in Manual, is made in Auto and
  Edit automatically, and is refused in Plan, like any edit; a read asks
  only when a hook demands it. A path Muse Code would refuse (outside the scope, hidden, not a
  `.md` file, or through a link) is refused before any card.
- **On the CLI backend** Muse Code runs its memory tools itself.

A new note is published only if its path is still free. The extension writes
and syncs it under a hidden temporary name, then hard-links the complete file
to the note's name in one step. Another writer's file is never replaced or
exposed half written; a filesystem without hard-link support refuses the
create rather than using a partial-write fallback. The index line is added
only after publication. Updates to an existing note replace it whole (a
temporary file renamed over it). The extension does not take Muse Code's own
lock, so two agents updating the same note or index in the same instant could
lose one of the writes.
The `.muse-memory.lock` file can remain after its owner exits; its presence
or stored PID alone does not show that a write is in progress.

### Agent outcomes

The Agent map separates **Active**, **Waiting** (approval, input, queued or
interrupted) and **Inactive** from an ended agent's outcome: **Complete**,
**Incomplete**, **Failed**, **Cancelled**, or **Ended, Unverified**. Completion
needs structured evidence. Budget limits, unfinished task lists and missing
required checks are incomplete; failed final checks are failed. Final-message
prose never certifies success. An ordinary native end without proof remains
unverified.

Select an ended agent for its redacted, size-limited receipt: reported file
changes and line counts, commands/checks with supplied exits and durations,
stop reason, final message, and observed attempt history. Missing evidence is
labelled unavailable. **Continue** asks first, keeps the same child session and
workspace edits, and sends failure/unfinished items followed by the original
objective. Current permissions, paid-use consent and budgets still apply.
**Retry** asks first and refuses when no isolated checkpoint is available.
Today's children share the workspace or provide no captured checkpoint; shared
changes are kept. Native ended-child recovery remains unavailable until its
preservation guarantees are captured; interrupted Resume is unchanged.

Other editors use ACP's local commands without a model request:
`/agents`, `/agents receipt ID`, `/agents continue ID`, and `/agents retry ID`.
Recovery asks through the editor's permission prompt even in Bypass. Workflow
children and background tasks appear too; missing per-agent evidence and
unsupported recovery are explicit.

### Custom agents

On the Model API backend the model can run specialised agents, each with its
own prompt, tools, model or effort, and permissions: the built-in `explore`
(read-only reconnaissance: it reads, searches and lists, and reports back with
`path:line` references) and `second-opinion` (a high-effort consult told to
advise rather than act; it keeps the session's tools), plus your own. A custom agent is an `AGENT.md` with
front matter above a Markdown prompt:

```md
---
name: reviewer
description: Reviews a change for risks
tools: read_file, edit_file
permission-mode: plan
---

You are a reviewer. Read the change, then report ...
```

Put it in `.agents/agents/<id>/AGENT.md` in the workspace (project scope) or
`~/.config/muse/agents/<id>/AGENT.md` (`$XDG_CONFIG_HOME/muse/agents` when
set), following the skill layout; the folder name is the agent's id, and a
file agent shadows a built-in or personal one with the same id. Agents load
once, when the conversation starts. Each folder loads on its own: one that
cannot be read is named in the log and the others still load. An agent that
folder might define, or that a file there defines but was skipped (unreadable,
too large, refused), is refused by name with the folder or file it names,
never replaced by a personal or built-in agent of the same id; fix or remove
it and start a new conversation.

- **Front matter.** `name` and `description` are required (at most 64 and 240
  characters). `tools` is a comma-separated allowlist of tool names,
  `model` a model id, `effort` one of `minimal`, `low`, `medium`, `high`,
  `xhigh` or `max`, and `permission-mode` one of `manual`, `acceptEdits`,
  `plan`, `auto` or `bypassPermissions`; all four are optional. Write each
  key on one line as `key: value`: a file whose front matter is a list, an
  indented value or a repeated key, whose `tools` line names no tool, or that
  holds a control or direction character in a name, description or model is
  skipped with a line in the log, never guessed at. At most 32 agent files
  load.
- **What an agent can do.** It can only narrow what the session already has.
  A tool outside its `tools` list is not offered and, if the model names it
  anyway, refused, memory tools included. A refused call's row, and the line
  under an edit whose `then_run` it refused, use the installed display
  language; the model is told in English, as is the body of a **Check Edits**
  row, which shows the note the model read. Automatic check commands need
  `run_checks` or the platform shell in the list, and `then_run` (which
  runs any command line) needs the shell. A
  `permission-mode` wider than the session's gets the session's, and a mode
  switch later keeps the ceiling. A child's writes are answered under the
  less automatic of your mode and its own (Plan, Manual, Edit automatically,
  Auto, Bypass permissions, in that order): a child defined as `manual` still
  asks before ordinary writes when its parent uses Edit automatically, a
  child defined as `acceptEdits` cannot automate writes under a Manual
  parent, and keeps its automation under an Auto or Bypass parent. A
  protected, replayed or escalated write always asks, except under Bypass
  permissions.
  This policy survives saving, resuming and forking. Admission uses the tools
  the child can actually use: questions, todos/goals and subagent controls
  belong to the parent. A list with no usable child tool fails the spawn
  before the paid-use popup or the contributor question asks, so nothing is
  asked or billed for it.
- **What it costs.** The run is a paid child task like any subagent (off
  unless paid subagents are on, asking in the paid-use popup before each use
  unless subagents are allowed always in this workspace, Plan refuses it). An agent's `model` goes through the same checks as your
  own choice, and the popup names it: contributor models are blocked while
  `museSpark.confidentialWorkspace` is on and otherwise ask once for each
  spawn, and a model other than the session's asks in the popup even when
  subagents are allowed always here. Whatever a question's wait changes
  (trust, a confidential workspace, the key, the model, the agent's tools)
  is checked before the next question and again before the child starts, so
  no popup follows a spawn that can no longer run. A retry under the same
  `command_id` answers with its child before any of this.
- **Whose words.** The model sees each agent's source (`project`,
  `personal` or `built-in`) in the catalogue, and a child's role below the
  workspace rules, labelled with its source and id, as text that cannot add
  tools or permissions, explicitly marked as untrusted text. A repository's
  files load only in a trusted workspace: a session that loses trust offers
  no agent, including when trust is revoked during the paid-use popup, and a resumed child's
  project role is left out while the workspace is untrusted.
  Project files are read through their approved canonical path, so replacing
  the original link or junction after confinement does not redirect the read.
- **The model runs one** through `subagent_spawn` with `agent` set to its id;
  the catalogue appears in its instructions only while paid subagents are on.
  On the CLI backend Muse Code reads its own agents and this extension sends
  it none.

## Muse Gadgets

Meta's [Muse Gadgets](https://gadgets.muse.ai/) are devices with a Muse
assistant inside, built from the open
[muse-gadget-sdk](https://github.com/facebookincubator/muse-gadget-sdk)
(Apache 2.0): `esp32/` firmware (ESP-IDF 6.0.1) and a `linux/` assistant
service. The extension helps you build gadgets; it never becomes one:

- **Tokens stay secret.** Your per-user SDK token (`mgst_…`) is redacted
  from logs and transcripts like any other secret. Type it yourself, in your
  own terminal, into `idf.py menuconfig` or the Linux installer — never into
  chat, never into a command — and never commit a generated `sdkconfig`
  containing it (`sdkconfig.defaults` is tracked input and token-free). A
  prompt holding a detected secret is held before sending (Send anyway /
  Edit). On the Model API backend a shell command holding one asks in every
  mode, including Bypass. Every approval Muse Code emits has its card redacted
  and offers only one-time approval; Muse Code Bypass can execute without
  emitting an approval, so the extension cannot warn before those commands.
- **Device commands stay bounded.** A monitor never exits by itself, so name
  the shell tool's `timeout_ms` to end it and return what it captured:
  flash, then capture N seconds of serial output, in one call, with no
  process left behind. A command without one runs until it ends or is
  stopped, with a still-waiting notice each minute.
- **The skill knows the drill.** `/muse_gadgets` (a bundled skill, off while
  `museSpark.bundledSkills` is off) covers the SDK layout, the Windows and
  POSIX setup, the bounded-monitor pattern and the token rules. In a clone of
  the SDK, the model reads the SDK's own `AGENTS.md` first.
- **Never a gadget.** The extension never installs, configures or recommends
  the Linux gadget service on a development machine: that service lets the
  cloud assistant run any command there. A Raspberry Pi or a spare box is
  fine. Pinging your phone after a turn (a hook running `musegadget
send-user-msg`) arrives with the hooks milestone.

## Muse Code's own tools

These use the Muse Code CLI, except worktrees, MCP servers and hooks, which
the Model API backend has too (each says how below); memory works on both
backends as [Memory](#memory) describes.

**What its tools show.** Every tool Muse Code runs has a named row, and
the ones that answer in JSON are shown as what they mean:

- **Memory** (Read memory, Save memory, Edit memory): the note saved or read
  back, where it lives (your memory for this project, the project's shared
  memory, or your memory for every project), and an edit as the text
  replaced beside its replacement.
- **Goals** (Set goal, Check goal, Update goal, Goal progress): the
  objective, its status, a progress bar, what the agent is doing now and
  next, and the tokens spent against any budget.
- **Scheduled Prompts** (`/loop` and cron): each prompt with its schedule,
  whether it repeats, its next run and how often it has run.
  These rows report Muse Code's native cron tools, not the extension's Model
  API schedules described below.
- **Web Search**: the results as links that open in your browser, with
  their snippets. Search rows on the Model API backend look the same.
- **Fetch Page**: Muse Code's own `web_fetch` is switched off, so the
  extension offers it one of its own, `mcp__ide__webFetch`; see
  [Web fetch](#web-fetch).
- **Background work**: a command Muse Code moved to the background shows
  what it printed and that it is still running, and it stays running after
  the turn ends instead of reading "Interrupted". See **Background work**
  under The panel for moving one there yourself and stopping it.
- **Pictures**: when the agent reads an image or generates one (the Model
  API backend, or Muse Code through the extension's paid image tools), the
  row shows it; click it to open the file. Only images
  inside the workspace are shown. The preview reads the checked target
  within its own 10 MiB display bound if a workspace link or file changes
  meanwhile (the model still reads the image whole).
- **MCP tools** read "tool (server)", and any tool the panel has no special
  view for shows its arguments and result as indented JSON.

**Skills.** The palette's Skills group has two more rows on the CLI backend:

- **Manage Skills…** is a checklist of every skill Muse Code knows
  (built-in, yours, this project's, plugins); unchecking one turns it off
  (`muse skills disable`).
- **Import Skills…** shows what `muse skills import` would copy from Claude
  Code or Codex into your Muse skills folder, imports it once you confirm,
  and reports what was imported, skipped, failed or quarantined.

Muse Code reads skill changes when it starts, so both end by offering to
restart it; the conversation continues on your next message. Where the
session offers Muse Code's `resume-claude` and `resume-codex` skills, the
palette's Context group has **Continue a Claude Code Session** and
**Continue a Codex Session**.

**Import From Other Agents…** (Customize group, both backends) moves you
off Claude Code, Codex or Cursor: their MCP servers, Claude Code hooks,
custom agents, slash commands and rules files, found where each tool keeps
them and converted to the formats their destination loads.

| From                                                                              | Becomes                                                                                                                                                                 |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slash commands (`.claude/commands`, `~/.codex/prompts`, `.cursor/commands`)       | Skills: the project's `.agents/skills/<id>/SKILL.md`, or your own `~/.config/muse/skills/<id>`                                                                          |
| Custom agents (`.claude/agents`, `.cursor/agents`)                                | Compatible M76 agents in `.agents/agents/<id>/AGENT.md`, or your own `~/.config/muse/agents/<id>/AGENT.md`; the directory id is the Model API `subagent_spawn` selector |
| A project's rules (`CLAUDE.md`, `.cursor/rules/*.mdc`, `.cursorrules`)            | Headed sections appended to the project's `AGENTS.md`                                                                                                                   |
| Your MCP servers (`~/.claude.json`, `~/.codex/config.toml`, `~/.cursor/mcp.json`) | Unsaved editor edits in Muse Code's `settings.json`                                                                                                                     |
| Claude Code hooks (your `settings.json`, or the project's)                        | Unsaved editor edits in your `settings.json`, or the project's `.muse/hooks.json`                                                                                       |

Import copies an item only to a place no more exposed than where it was: personal stays personal, a git-ignored file is never copied into a tracked one. It does not look for credentials in what it copies.

The read-only preview lists kind, item name, source scope, target path and
refusals with their reasons. It never shows bodies, commands, arguments,
environment or header values, or URLs. Picker details show personal or
project scope, never source paths. Names remain visible as the source tool
shows them. Nothing is written until you choose Import; an existing file
is never replaced. Config entries open as unsaved edits in their target
editor for you to review and save; the importer never uses the clipboard
or saves Muse Code's settings or hooks files. Values stay unchanged.

Personal means under your home and outside every open workspace. Project
files are either git-ignored (project-local) or tracked/not ignored
(project-tracked). A non-repository folder counts as tracked. Project-local
may go to project-local or personal; project-tracked may go to any of the
three. Target exposure is checked again at publication or editor edit time.
An unreadable classification refuses the item. The native-path checks also
refuse links and junctions below the project root, including dangling ones.
An arbitrary native writer can still race the final filesystem operation;
Node has no handle-relative publication API to close that window.

Project reads and effects require workspace trust and release of any held
pull-request worktree. This includes Muse settings physically inside an open
project through `XDG_CONFIG_HOME` or a personal path linked into that project;
the importer classifies the resolved path before reading it. Losing trust
stops project reads and effects; closing activation stops pending prompts.
Personal imports remain available in Restricted Mode and held worktrees.
A repository's MCP servers are listed
but are not offered for personal settings; personal rules remain Muse Code's
`/rules import`. Hooks keep supported matchers and restrictions. Unsupported
events, non-command handlers, narrowing fields (`if`, `args`, `shell`),
disabled servers, SSE, WebSockets, OAuth and header helpers are listed and
not converted. MCP conversion copies only the active transport's fields;
inactive and unknown fields are listed as dropped by name, never by value.

Claude agents and commands retain namespaces up to three levels. Agents
are imported only when their front matter uses fields and values the Model
API backend's [custom agents](#custom-agents) support.
Commands keep supported descriptions and argument hints; unsupported
restrictions are refused. One import runs at a time. Project publications
hold the checkpoint lease and count as your own edits, so restoring a turn
preserves them. Rules appends stop on changed prior text or a result over
64 KiB. Skipped-file messages and logs contain counts and fixed reasons,
never item names, paths or content. Only successful publications and config
edits actually offered count as imported.

**MCP servers and hooks.** Muse Code reads both from its own settings file
(`~/.config/muse/settings.json`, or under `XDG_CONFIG_HOME`), and project
hooks from `.muse/hooks.json`. `MCP servers…` and `Hooks…` show configuration without editing it:

- **MCP Servers…** lists each server:
  - Its transport, where it points (a URL is cut to its scheme and host),
    and whether Muse Code stops when it fails ("required") or skips it.
  - The _names_ of its environment variables and headers. The values stay in
    the file.
  - A remote server can be signed in to or out of. That runs
    `muse mcp login` or `muse mcp logout` in a terminal, with the server's
    name quoted.
  - **Restart Muse Code to Load Changes**, since Muse Code reads the file
    when it starts.
- **Loud warnings** for the two settings mistakes that make Muse Code load no
  server at all: both `mcpServers` and the older `mcp_servers` in one file,
  or `required` beside `mode` on a server.
- **On the Model API backend** the window runs the same servers itself, so
  their tools work with your key as they do in Muse Code:
  - **When:** they start with the first conversation, and the first message
    waits for them; they stop with the window, and **Restart the MCP
    servers** in the view restarts them with the settings as they are then.
    At most four start together, so a long server list can make the first
    message wait longer. None runs in Restricted Mode.
  - **The view** shows each one's state: connected with how many tools, still
    starting, turned off, or not running and why. A server's row opens the
    log, where its stderr goes. The extension's own diagnostics server is
    listed as `ide`, built in.
  - **Loud:** a server that is not running is a warning in the panel, once
    per conversation; a _required_ one (the default, unless its entry says
    `"mode": "optional"`) stops the message with the reason and how to fix
    it, as Muse Code refuses to start without it. Both keys in one file, or
    `required` beside `mode`, loads none, as in Muse Code, and says so.
  - **What an entry may hold:** `command`, `args`, `env`, `cwd` and
    `framing` (`auto`, `line_delimited_json`, `content_length`) for a
    local server; `url` and `headers` for a remote one (streamable HTTP);
    `enabled`, `mode`, `startup_timeout_sec`, `tool_timeout_sec`,
    `enabled_tools` and `disabled_tools` for either. A timeout the entry
    names is honoured whole, however long; one it does not name is no
    deadline at all — the server is waited on until it answers or is
    stopped, with a still-waiting notice each minute. `${VAR}` reads an
    environment variable of VS Code's; an unset one keeps the server from
    starting. A local server sees only a short list of VS Code's environment
    variables (`PATH`, `HOME`, `TEMP` and the like) plus its own `env`.
    On Windows a `.cmd` launcher such as `npx` runs through `cmd.exe`, and
    an argument with `"` or `%` is refused there. A hidden Windows job
    helper passes stdin, stdout and stderr as binary pipes, assigns the
    server to its job before it runs, after a private handshake confirms
    this extension process still owns the launch. It ends descendants on Stop,
    server exit or extension shutdown. If Windows cannot load the helper,
    local stdio servers do not start; the view gives the reason. Remote
    HTTP servers can still connect.
  - **Sign-in:** `muse mcp login` signs in Muse Code only. A remote server
    that needs a credential takes it in its entry's `headers`
    (`"Authorization": "Bearer ${MY_TOKEN}"`).
  - **Tools** are named `mcp__<server>__<tool>` and read "tool (server)" in
    the transcript. Their results reach the model as text and pictures;
    audio and files are described instead. MCP servers may request a form:
    review its fields and choose **Send**, **Decline** or **Cancel**, including
    in Bypass. Only flat primitive forms are supported, on MCP 2025-06-18
    and 2026-07-28 alike; unsupported schemas and URL flows are refused.
    The panel closing, Stop,
    or a timeout cancels. Typed values go only to the requesting server,
    never as form answers in logs or saved transcripts. The server’s own
    tool output may repeat submitted values. ACP clients use their form UI;
    clients without forms receive a description and the request cancels.
    Elicitation and ElicitationResult hooks run through the host seam.
    Resources, prompts and sampling
    are not supported.
- **Hooks…** lists the project's, yours and your administrator's hooks, and
  opens the file behind each. A hook runs through your shell outside Muse
  Code's sandbox and approvals, so read a repository's hooks before you
  trust its folder.
  - Beside Muse Code's `.muse/hooks.json` and your settings' `hooks`, it
    lists the extension's own `spark-hooks.json`: the project's in
    `.muse/spark-hooks.json`, and yours beside Muse Code's `settings.json`.
    Muse Code never reads that file. It holds the events only this
    extension runs, and the hooks imported from other agents.
  - Each row says which backend runs the file, and a `spark-hooks.json`
    row names the formats of the hooks imported into it.

### Hooks

**Extension hooks (M91).** `.muse/spark-hooks.json` and the user
`spark-hooks.json` beside Muse Code's `settings.json` hold extension events;
Muse Code never reads these files. The same trust and `museSpark.modelApiHooks`
opt-in apply. **Muse Spark: Run Setup Hooks** runs `Setup` with matcher `init`;
**Muse Spark: Run Hook…** and `/hook run <name>` run one `Manual` hook by command
or description, showing bounded output. These operations work on both backends
without a model turn. The standalone agent also accepts
`muse-spark-code-acp --trust-workspace setup [--maintenance]`; headless `exec`
still refuses trust and never runs hooks.

File changes require a matcher and an indexed workspace path; protected,
ignored and escaped paths are excluded. Changes are debounced and capped.
Settings notifications send an empty path and reason `settings`, because
VS Code's settings event does not identify a file. Hook token additions appear
separately from packing savings. The integrated runtime also routes CwdChanged,
elicitation and MessageDisplay. Event and platform qualifications are recorded
in [M91 certification](docs/certification/m91.md).

On the **Model API backend**, `museSpark.modelApiHooks` is a machine-scoped
setting, on by default and inert without a hooks file. A new session in a trusted workspace
reads the same managed, user and project hook sources. No hook loads or runs
while the folder is in Restricted Mode.
The implementation currently fires `SessionStart`, `UserPromptSubmit`,
`PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure`,
`PostToolBatch`, `PreLLMCall`, `PostLLMCall`, `PreCompact`, `PostCompact`,
`SubagentStart`, `SubagentStop`, `Stop`, `StopFailure`, `SessionEnd` and
`Notification`;
unsupported events and handlers are reported and skipped. Hook commands run as your user,
unsandboxed, with a narrow environment that excludes the Model API key.
They get JSON on stdin, have a timeout and output cap, and may approve an
ordinary tool call that would otherwise ask. Paid calls, protected writes,
web fetches, asks your command rules or permission profile settle, and shell
commands too complex for the rules still need your confirmation. A `PreToolUse` hook that asks forces a human
card for memory reads or writes, including in Bypass and Edit automatically;
Plan still refuses memory writes. Review each source with
**Muse Spark: Hooks** in the Command Palette before enabling the setting.
On the Model API backend, that picker shows the machine setting's on/off state
and opens it. Turning the setting off stops hook dispatch in an open session;
source file changes are read at the next session start.

Two machine-scoped settings bound hook loops. `hooksMaxStopContinuations`
is how many times in a row a blocking Stop hook may continue a finished
turn: no limit unless you set one (0, the default, keeps going until the
turn ends on its own; a set number of times is honoured as set).
It governs only Stop-hook continuations: a task write a hook keeps refusing
pauses the turn after the set number of refusals in a row, and an idle
teammate stops being kept working after the set number of keeps. `hooksMaxRunningCommands` (default 0, minimum 0) is how many hook commands run at once: 0 starts them all at once, as Muse
Code does, otherwise at most this many per dispatch and per hook process
(including plugin hooks). It is read per dispatch, so a changed setting
applies to the next event.

The Model API also accepts `http`, `mcp_tool`, `prompt` and `agent` handlers.
An `http` handler supplies `url` in a user hook file. It uses HTTPS, follows
no redirects and requires an entry in the machine setting
`museSpark.hookHttpAllowedHosts` (empty by default): an exact host or
`*.example.com`, which covers subdomains only. IP literals are refused except
explicitly allowlisted loopback addresses. Restricted network posture stops it.
An `mcp_tool` handler supplies `server` and `tool`, and uses that configured
tool's ordinary permission path. Both receive the bounded event payload.

`prompt` and `agent` supply `prompt`, on `PreToolUse`, `PermissionRequest`,
`UserPromptSubmit`, `Stop` or `SubagentStop`. These model hooks are available
by default when hooks are enabled; `museSpark.modelApiHookModels` switches
them off. Each run asks through the three-choice paid popup with its token
price, unless remembered for this workspace, and appears separately in
Account & usage. `agent` can use only read, search, list and read-only code
intelligence. Hidden model turns fire no hooks. Typed answers can refuse,
narrow or add context; they cannot approve another operation.
A session limit, when you set one, covers every request. Model API handlers
also check a daily limit you set. Muse Code handler qualifications
remain in [handler certification](docs/certification/m91-h.md).
The fake-only guard drill script, `python3 docs/certification/m91-h-drills.py`,
runs on the Kubuntu test rig and refuses Windows.

Model-call hooks receive bounded summaries without inline image bytes or the
Model API key. A pre-call veto stops the request before it reaches Meta. A
post-call veto stops returned tools and follow-up requests. An isolated Muse
Code echo capture also ended the run as failed without another model request.
Pasted media data URLs inside ordinary text are removed before any model-call
hook preview is shortened; the original text still reaches the model.
Tool hooks receive bounded previews of arguments and output, with media data
URLs and credential-named fields omitted. MCP tools and the model still use
the original arguments and results. A required MCP server failure ends the
turn even if a post-tool hook asks to stop it.

**Hooks from other agents.** **Import From Other Agents…** copies hooks
written for Gemini CLI, Cursor, Copilot and VS Code, Windsurf, Kiro and Cline
into `spark-hooks.json`, each tagged with its format. On the Model API
backend each one runs in its own agent's shape:

- It gets the input its agent would send, and its answer is read by that
  agent's rules. A guard that blocks, fails or crashes there does the same
  here. No answer approves a call: a foreign "allow" still shows the card.
- Cursor's shell-command patterns and loop limits, and Kiro's file triggers,
  decide whether a hook runs, as they do in those tools. On Windows,
  Copilot, Windsurf and Cline hooks run in PowerShell, as their agents run
  them.
- A hook may replace what the model sees of a tool's output where its agent
  documents that. The row keeps the real output, and a notice says so.

Imported hooks never run on the Muse Code backend, and run under the same
trust gate, opt-in and limits as every other hook.

**Amp and OpenCode plugins.** The import also finds Amp's plugin files
(`.amp/plugins/`, and `$XDG_CONFIG_HOME/amp/plugins/` or
`~/.config/amp/plugins/`) and OpenCode's (`.opencode/plugins/` and
`~/.config/opencode/plugins/`). For each hook a plugin registers by name, it
writes one `spark-hooks.json` entry that points at the file. A plugin whose
hook names it cannot read gets every hook it could fire. The preview shows
file and hook names, never code. Directory plugins, OpenCode's npm plugins,
and a personal plugin that leads into the open folder are listed and not
imported.

- **Where they run.** Only on the Model API backend. Each call runs in a
  child process of its own, under your installed `node` (22.18 or later) for
  Amp and `bun` for OpenCode, with the narrow hook environment. No deadline,
  heap flag, memory bound or answer-size bound of ours: a call waits for the
  child's answer line, an explicit per-hook timeout, or Stop, and the runtime
  answers whole. The wait says how long it has waited while it waits, and an
  explicit timeout or Stop names the wait it kept. You can set your own bounds,
  each `0` (the default) for none: `museSpark.pluginHookTimeoutSeconds` (how
  long a call waits; an explicit per-hook timeout wins), `museSpark.pluginChildMaxMemoryMiB`
  (how much memory a child may use), `museSpark.pluginAnswerMaxBytes` (how large
  an answer may be), and, on Windows, `museSpark.pluginMaxFailures` (how many
  job-launcher failures set plugin hooks aside until **Retry Plugin Hooks**).
  Containment still holds everywhere it did:
  - **Windows:** in a job object, which ends the plugin and everything it
    started.
  - **Linux:** in its own process group, with OpenCode's `bun` run directly.
  - **macOS:** `bun` runs directly, as OpenCode itself runs it.
  - A plugin that outgrows the machine is ended with its tree on an explicit
    timeout, by Stop, or by the operating system.
  - **The ACP agent:** plugin hooks are refused.
- **What they can do.** A plugin can refuse a call, narrow its input, add
  context or replace a tool's output, as its own agent allows. It has no
  shell, no client and no model. Amp's `shellCommandFromToolCall` helper is
  the one helper it can use.
- **Failures.**
  - An Amp `error` stops the call and ends the turn, as it does in Amp.
  - An OpenCode `tool.execute.before` that throws, crashes or times out
    blocks the call.
  - Any other failure is logged and the call goes on.
- **Tools and arguments.** A plugin sees our tools under its agent's names:
  Amp's `Bash`, `Read`, `edit_file`, `create_file`; OpenCode's `bash`,
  `read`, `edit`, `write`. Arguments are renamed only where a source shows
  them: OpenCode's `read` takes `filePath` and `bash` takes `command`.
  - Every other argument keeps our name. So an OpenCode guard that reads
    `output.args.filePath` on `edit` or `write` throws, and the call is
    blocked, never let through.
  - Five OpenCode hooks have no event to fire on yet, and are listed and not
    imported: `command.execute.before` and the bus's `todo.updated`,
    `permission.replied`, `file.watcher.updated` and `message.updated`.
- **Windows job failures.** If Windows cannot prepare the job that contains
  plugins, plugin hooks fail by their rule and say why. The job is tried
  again after a few seconds, and keeps being tried. If you set
  `museSpark.pluginMaxFailures`, that many failures in a row set plugin hooks
  aside until you run **Muse Spark: Retry Plugin Hooks** to try again.

**Worktrees.** **New Worktree…** asks for a new branch and its base (the
current commit or any local branch), creates it in a folder of its own, and
offers to open it in a new window, so a conversation there leaves your
checkout alone:

- **Where it goes:** `<repository>.worktrees/<branch>`, beside the
  repository, so the second copy never lands inside your workspace. A `/` in
  the branch name becomes `-` in the folder's.
- **Refused:** a name git rejects, a branch that already exists, and a folder
  that is already there.

**Remove a Worktree…** lists the others (never the main checkout or the one
this window is in) and deletes the chosen folder. Its branch stays. A
worktree with uncommitted changes is removed only after a second
confirmation that says the changes will be lost. Both commands need a
trusted workspace, since git does not run in Restricted Mode.

## Git and pull requests

From finished work to an open pull request without leaving the panel, on
both backends. The **Git and Pull Requests** group of the `/` palette
(`/commit`, `/push`, `/pr`, `/checkout-pr`, `/github-login`,
`/github-logout`) opens each step above the composer.

Open the repository or worktree root for these actions; an ancestor
repository returned for a workspace subfolder is refused. Git actions are
also unavailable while a pull request worktree is held.

- **Commit.** The form lists the staged and unstaged files and commits
  through VS Code's own Git, with **Include Unstaged Changes and New Files**
  when you want everything. A final dialog shows the message, branch, file
  scope and Git execution consequences before committing. The form and
  consent are checked against the current branch, staged/unstaged diffs and
  new-file bytes; changed input requires reopening the form. No post-commit
  command runs.
- **A message written for you, only when you ask.** **Write With Muse** in
  the commit or pull request form sends your own message ("Write a commit
  message for my changes.") in the conversation, with the staged diff, or
  the branch's commits against its base, marked as data for the model. It
  is an ordinary turn of your conversation: nothing is written on its own
  and nothing is billed beyond your turn. The reply fills the form; you edit
  it and press the button.
  A pull request draft uses the base you edited in the form and the fetch
  remote for its destination repository. For a fork this is its parent,
  never the fork's older base. A missing base is fetched through checkpoint
  admission and verified; no matching remote or unresolved ref refuses
  generation. Cancelling, reopening or successfully committing retires the
  old form's generation, so its reply cannot fill a later form.
- **Push.** Always asks, in a dialog naming the remote, its address (any
  credential in it masked), the branch and how many commits go up. It goes
  through VS Code's Git, so your credential helpers and VS Code's sign-in
  prompts apply. It never force-pushes: a branch behind its upstream is
  refused (pull first), and so is a branch or remote whose name git would
  read as an option or a force.
- **Open a pull request** on github.com, with the window's GitHub sign-in
  ([below](#github-sign-in): VS Code's own the first time, where your editor
  has it). The form is the confirmation: the
  repository, the remote, the branch, the base, the title and the
  description are all shown and editable, and the pull request opens as a
  draft unless you untick it. A branch not yet pushed is pushed first,
  asking as above. From a fork it opens on the repository the fork came
  from. A credential-shaped string in the title, description or commit
  message is masked and sent back to the form, so nothing goes out that you
  have not seen. GitHub only (github.com).
  The destination is bound to the form you saw: a changed remote, fork
  parent or branch stops creation instead of sending its body elsewhere.
- **Cancellation and changes.** Busy forms freeze their editable fields;
  **Cancel** closes the form and stops later steps. Repository, conversation
  and trust changes are checked after dialogs and sign-in. Git may run
  repository hooks, signing programs or credential helpers, as the consent
  explains. A Git or GitHub call already started may finish; cancellation
  does not undo a completed commit, push or pull request.
  If GitHub completes a pull request while Cancel waits, the panel reports
  success with its URL and stops subsequent linking and status reads.
  Each operation captures the physical repository before lookup and rechecks
  its original and canonical directory identities before Git entry. A
  junction or symbolic link that changes during consent stops the operation,
  even with identical cached HEAD and remotes. Native checkout uses the
  captured canonical directory; an observed loss never revives old consent.
  An own-PR sibling folder keeps the selected workspace alias in its name
  and record; canonical execution does not rename that destination.
  Root checks also accept genuine Windows short names when the
  Git API spells the same directory with its long name.
  Commit, push, PR fetch and checkout also wait for the window's checkpoint
  process admission. A restore reservation refuses their start; once Git
  starts, file restore remains unavailable because its helpers may write
  files or leave a process running.
- **Linked to the conversation.** The pull request shows above the composer
  with its state and checks (passed, failed by name, running), refreshed
  when the conversation opens and when you press **Refresh**, and again
  whenever you resume that conversation.
- **A conversation in a worktree.** A worktree made with **New Worktree…**
  or **Open a Pull Request in a Conversation…** opens in its own window,
  where both backends run with the worktree as their root, so the
  conversation there cannot reach the main checkout. The panel says which
  branch or pull request the window is on.
- **Open a Pull Request in a Conversation…** (a number, like `51`, or the
  pull request's address) fetches its head through VS Code's Git and checks
  it out, detached, in a worktree of its own, in a new window:
  - The fetched `FETCH_HEAD` must match the head GitHub showed; an old commit
    merely present locally does not qualify. Git checkout hooks are disabled
    while creating the worktree, so a relative hook path cannot execute code
    supplied by the untrusted pull request before its trust card.
  - **Yours:** beside the repository, as `<repository>.worktrees/pr-<n>`.
  - **Someone else's:** under the extension's own storage, and held. That
    window keeps the conversation in Plan mode with the worktree's project
    rules, skills, hooks and MCP servers off (Muse Code starts without
    `--trust-workspace`, the Model API backend reads none of them), and
    runs no `!` command, until you press **Trust This Worktree…** in the
    card above the composer, whatever VS Code's own workspace trust says.
    Other extensions follow VS Code's trust, which this extension cannot
    lower, and the card says so.
    Git never checks it out. The worktree is added with `--no-checkout`, its
    index is filled from the commit with `git read-tree` (which touches no
    file and runs no filter), and the extension writes every file itself,
    byte for byte as the commit stores it, from one `git cat-file --batch`.
    So no clean, smudge or process filter, hook or conversion runs, wherever
    your Git configuration defines it (a conditional include that applies
    only inside the new worktree, an attributes file it names, or the pull
    request's own `.gitattributes`). The confirmation says what this means:
    LFS files stay pointers and line endings stay as committed; a symbolic
    link becomes a file holding its target (as Git writes one where links
    are off), and a submodule an empty folder. Trusting the worktree does
    not rewrite them. Every Git command of this checkout runs with hooks,
    fsmonitor, replacement objects and automatic maintenance off (Git 2.36
    or newer); none runs in the worktree once a byte of the pull request is
    in it, and nothing of the extension runs Git there while it is held.
    The pull request is refused whole, before anything is written, when a
    path would leave the worktree, name `.git` (in any case, or as `.git.`,
    `.git ` or `GIT~1`), use a name Windows cannot hold (on Windows), or
    collide with another path where letter case does not count (Windows and
    macOS).
    Each file is created without replacing anything, in a folder whose
    canonical path must be the worktree's: a link or junction on the way
    refuses the checkout, and the half-written worktree is removed.
- **Held PR ceiling.** Implementing an approved reply or a saved plan cannot lift a held PR
  worktree out of Plan mode. Worktree Git actions, Best-of-N, the session
  board's worktree reads, `/review` of Git's changes and IDE web fetch also
  honor this extension's hold until its trust card is accepted.
  The backend's first workspace folder decides project trust. A confirmed
  worktree in another folder never releases that first folder's hold, and
  a confirmed folder above a pull request's worktree never releases it:
  the deepest record decides.
  Worktree creation/removal rechecks trust and the owning activation after
  pickers, discard confirmations and native metadata waits.
- **Restricted Mode.** None of this runs there, and the panel says why:
  git can run programs a repository's configuration names.

### GitHub sign-in

Every GitHub call (a pull request, its status and checks, someone else's
pull request) takes its sign-in from three sources, in this order; the
first one that already has a sign-in is used, and the panel names it:

1. **Your editor's own GitHub sign-in.** VS Code and the forks that ship
   VS Code's GitHub sign-in ask for it the first time, as before. The token
   stays in the editor.
2. **Muse Spark's own sign-in, with GitHub's device flow**, through the
   project's GitHub OAuth app "Muse Spark Code (Unofficial)" (no client
   secret; it asks for the `repo` scope only). Where the editor has no
   GitHub sign-in of its own (Arduino IDE 2, some forks), **Sign In to
   GitHub** starts it; anywhere, `/github-login` (**Sign In to GitHub With
   a Code**) does. A card above the composer shows the code with **Copy
   Code**, **Open GitHub** (only `https://github.com/login/device` is ever
   opened, whatever a reply says) and **Cancel**, and when the code
   expires. The token is kept in the editor's secret storage (the
   operating system's keychain behind it), never in a file, a setting or a
   log. In a terminal, `muse-spark-code-acp auth github login` prints the
   same code and keeps the token in this computer's credential store
   (Windows Credential Manager, the macOS login Keychain, or the Secret
   Service on Linux); `auth github status` says whether one is stored.
3. **Your existing `gh` login**, only after you turn on
   `museSpark.github.useGhLogin` in your user or machine settings (a
   repository's settings cannot): `gh auth token --hostname github.com`
   runs for each GitHub call, and the token is kept for that call only.

Below the pull request strip or form, a line names the GitHub account and
the sign-in in use. **Sign Out** there (or `/github-logout`, or
`auth github logout` in a terminal) deletes Muse Spark's own token and
opens the app's page on GitHub, where **Revoke** ends the grant: GitHub's
revocation API needs a client secret, which a public app does not have.
Your editor's sign-in and `gh` keep theirs. A token GitHub refuses (401)
is dropped, and you sign in again.

Like the extension, the app is unofficial and not affiliated with or
endorsed by Meta or GitHub. Its GitHub Marketplace listing is awaiting
GitHub's review.

**Without VS Code's Git extension.** An editor built on VS Code that does
not ship its Git extension (Arduino IDE 2, some forks) gets the same
commit, push and pull request steps through your own `git` on PATH: the
same forms, confirmations and refusals (never a force-push), each change
checked again after every wait, with one lock per repository across
windows. **Open a Pull Request in a Conversation…** still needs VS Code's
Git there. JetBrains IDEs, Visual Studio, Eclipse and the editors served
through the editor protocol get these steps when their panels arrive.

<!-- Marketplace listing (draft, pending GitHub review): https://github.com/marketplace/muse-spark-code-u
     Turn this into a link in the release that follows approval. -->

<!-- reference: streamed-argument-previews -->

## Streamed argument previews

On the Model API backend, a selected model with verified streamed-argument
support shows an **Argument preview** in its tool row, in the shared panel
and in ACP. The preview shows only declared top-level string fields after
their closing quote validates: file paths, shell commands, search patterns
and fetch URLs. These values pass through the existing credential scrubber
before display. File content, edits, nested values and other fields stay
hidden. An offered IDE or MCP tool declares its own string fields the same
way; a tool the request never offered shows a received byte count only.

One model has that verified record today: `muse-spark-1.3-contributor`.
Every other model keeps the completed-call row until its own stream is
captured.

An unfinished string never appears. Malformed JSON, duplicate keys,
non-string values for declared fields or excessive nesting freeze the last
safe display with **Preparing arguments…** until valid complete arguments
arrive. Retained input and display text are bounded at 16,000 characters;
the byte count continues after that bound. Updates coalesce every 100 ms,
with a final safe flush before interruption. A preview does not execute a
tool, request approval or run a hook; only the existing completed-response
path admits execution. Previews never enter model replay.

Completion, promotion and interruption clear a call's preview. Reloading
the panel clears saved previews even while the same turn continues, because
a turn ID cannot prove a tool is still pending. A fresh update restores an
active preview to its original call row. Recognized credential patterns
and registered literals are scrubbed; arbitrary unregistered secrets in a
declared field remain outside that scrubber's contract.

VS Code and interactive ACP use the selected record’s documented output
maximum (131,072 tokens for Muse Spark), clamped by their budget. Headless
`exec` requests up to the same record maximum: its run ledger reserves the
worst case before dispatch, so a money budget must cover the larger worst
case, and `--max-output-tokens` lowers the request — and its reservation —
where less is needed. Headless exec records completed tools and does not
display live argument previews.

<!-- /reference: streamed-argument-previews -->

## Code intelligence

The agent finds its way around code the way the editor does: from VS Code's
own language services (the ones behind Go to Definition, Find All
References, the outline and Rename Symbol), not by searching text. Whatever
language extensions you have installed answer; TypeScript and JavaScript
work out of the box.

| Tool                | What the agent gets                                                                     |
| ------------------- | --------------------------------------------------------------------------------------- |
| `find_definition`   | Where a symbol is defined, with the line                                                |
| `find_references`   | Every use of a symbol, its declaration included                                         |
| `workspace_symbols` | The workspace's classes, functions and variables matching a name                        |
| `document_symbols`  | A file's outline                                                                        |
| `hover`             | A symbol's type and documentation, as the editor's hover shows them                     |
| `call_hierarchy`    | Who calls a function, or what it calls, where the language supports it                  |
| `repo_map`          | The files other files use most, with their most used definitions, within a token budget |
| `rename_symbol`     | A rename everywhere the symbol is used                                                  |

- **Naming a symbol.** By path, line and column; by its name on a line or in
  a file; or by name alone, looked up among the workspace's symbols.
- **What comes back.** Workspace-relative `path:line:column` with the line's
  text, sorted, and capped with the rest counted. A result outside the
  workspace (a library's declarations, another folder) is left out and
  counted. A hover for a symbol defined only outside the workspace is held
  back, unless it is defined in a language's own library (TypeScript's
  `lib.*.d.ts` in VS Code, an extension's bundled stubs). A file whose
  language has no service in VS Code, or that declares no symbols, says
  **No language service**; a service that answers for a file but finds
  nothing at the place says so, and that not every language provides every
  kind of answer (JSON and YAML have outlines but no references), so an
  empty answer is not proof that nothing uses a symbol.
- **Unsaved files.** The language services read the editor's text, while
  `read_file` reads the disk. In a file with unsaved changes a line number
  is refused; a name is found in the editor's text, and the answer says its
  lines are the editor's. An editor is matched to a file by its real path,
  so a workspace opened through a link (whose files the language service
  names by their real paths) counts the same editor.
- **Reads in every mode (Model API).** On the Model API backend all but
  `rename_symbol` run without a card in every permission mode, Plan and
  Restricted Mode included.
- **Renames are edits (Model API).** `rename_symbol` asks like an edit: its
  card names the files, a protected one first (a protected write when one of
  them is). Every file is checked again after you approve, and each once more
  right before it is written, so nothing a formatter or you saved meanwhile
  is overwritten; Stop before the first atomic file write starts writes nothing,
  including while its final file check waits. The row keeps
  one patch across what was written, so Revert and rewind undo it, a rename
  stopped partway included. It refuses a rename that would touch a file
  outside the workspace, create, move or delete files (or one VS Code does
  not say that of), change a file with unsaved changes, or whose edits no
  longer match the file (the service answered from an older version). A hook
  that matches `Edit` runs for a rename too, and its `PreToolUse` input
  names the files it would write: the rename then writes that same plan.
- **On the Muse Code backend** the same tools reach Muse Code through the
  extension's tool server as `mcp__ide__findDefinition` and the rest, each
  marked read-only (`readOnlyHint`). Muse Code decides whether to ask: in
  its on-request mode it showed its own card for `findReferences` (Muse
  Code 1.4.0), as for any MCP tool. Its `renameSymbol` changes nothing: it
  hands Muse Code the diff, and Muse Code's own edit tool applies it under
  its approvals and rewind.
- **The repo map in the prompt** (`museSpark.modelApiRepoMap`, off by
  default, machine-scoped): in a trusted workspace the Model API backend
  puts the map in its instructions, within about 1,000 tokens, so the model
  starts out knowing the workspace's layout. It is made once per
  conversation; a try that finds nothing (TypeScript's service knows the
  workspace's symbols only once one of the project's files is open) is
  made again on the next turn, three times at most, and a child task and a
  fork use the conversation's map. It adds those tokens to every request.
  Muse Code's instructions are its own, so there the model asks for
  `repoMap` when it wants one.

## Tasks

The task list above the prompt can collapse to two lines: its title with
"3 of 7 done", and the task in progress. Its chevron expands the list again;
reloading starts expanded. **Open in a Tab** on the list, or **Muse Spark:
Open Tasks in a Tab**, opens a read-only editor tab for the conversation in
view. It follows that conversation's task list and title live, rebuilds the
list whenever its webview reloads, and says when the conversation closes.
It has no prompt box, and nothing in it can send a message.

When the editor provides it, **Move Into New Window** focuses the tasks tab
and runs the editor's own window-move action. Its limits:

- The floating window is a VS Code window: it follows the editor's theme
  and closes with the editor; it is not an app of its own.
- A webview that moves reloads, so the tab rebuilds its list from the
  extension each time it loads.
- The tab is not restored after a full window reload, since its
  conversation may no longer exist.
- The window-move action uses VS Code's built-in
  `workbench.action.moveEditorToNewWindow` command. The host-API record
  lists the APIs that probe and execute it, not command IDs; editors
  without it get the plain tab, which
  their tab context menu may still move.
- Chat tabs opened with **Open in New Tab** move the same way.

## Session goals

Give a conversation a goal and Muse keeps working toward it across turns, on
both backends, as Muse Code's `/goal` does.

- **Set one** with `/goal <objective>` in the prompt, or choose `/goal` in
  the `/` menu, which leaves `/goal ` ready for the objective. When nothing
  is running, Muse starts on it at once; a reply that is running takes it up
  instead.
- **The goal strip** above the task list shows the objective, its status
  (Active, Paused, Complete, Blocked, or a limit reached), a progress bar,
  and what the agent says it is doing now and next.
- **Its controls**: Pause or Resume, Edit (the objective changes in place;
  a paused goal stays paused) and Clear. Typed, they are `/goal pause`,
  `/goal resume`, `/goal edit <objective>` and `/goal clear`. Stop pauses
  an active goal. A command that cannot apply (there is no goal, or the
  goal is finished) says why.
- **On Muse Code** these are Muse Code's own goal verbs. Its goal loop also
  continues unfinished work on its own and checks the work before the goal
  closes; each of those is a model turn on your subscription. A resumed
  conversation shows its goal.
- **On the Model API** the agent has the same four goal tools (Set goal,
  Check goal, Update goal, Goal progress, with Muse Code's rows), the goal is
  kept with the conversation, and it is pinned into every request while it
  is active. A turn starts only when you set, edit or resume a goal while
  nothing runs: the backend never continues on its own and runs no check of
  its own, so your key pays for nothing you did not ask for. A token budget
  the agent gives a goal stops it once spent.

## Estimates

The composer `/estimate <goal> [--by <date>] [--fleet
current|minimum|optimum]`, ACP `/estimate`, **Open Estimator**, and standalone
`muse-spark-code-acp estimate` use one lazy engine. The snapshot reads your
workspace `PLAN.md` with its git and `gh` evidence: lane hours, Starts
dependencies, rigs, file affinities, the delivery order and §10 releases.
Every declared prerequisite and release member must resolve, even those
outside the selected goal; duplicate lane identities and unknown unfinished rigs
refuse with all unresolved references named. Completed lanes remain addressable
with zero remaining work and require no placement. Merge evidence uses origin's
default branch; a current replacement branch overrides older merged PRs.
Failed or incomplete enabled evidence collection refuses by source name. Git-only
forecasts remain available while network reads are disabled; PR goals then refuse.
Editor network reads follow the current Reports network/sign-in policy and trust
admission on every estimate. ACP/headless network reads remain disabled.
ACP, CLI and TUI preserve the named refusal so the plan or source can be repaired.
`muse-spark-code-acp estimate --help` shows the
standalone syntax without starting a model or asking for credentials.

- **Verified against real plans.** The engine returns quantile finish dates,
  critical-path schedules, limiting resources and current/minimum/optimum setups. Figures
  carry parameter-specific evidence and sample sizes; unknown capacity and
  approximate placement stay qualified. Below 20 samples, fitted parameters
  remain priors. Bases older than seven days carry a schedule-risk flag. A goal
  whose lanes lack hour estimates is refused naming the lanes, instead of a
  partial forecast; per-lane metered demands the plan never carries are
  disclosed zero-sample assumptions until calibration replaces them per kind.
  Issue and label goals resolve once their lane associations land with M113 N.
- **Owner observations.** Panel and ACP use structured account and machine
  facts from the existing usage owners, including Model API account balances
  for every normalized source. Each measurement may independently be unknown.
  Observations belong to their account and sign-in generation; switching either
  leaves limits unknown until a new observation arrives. Current request, token,
  percentage and money allowances constrain work even without a renewal period.
  Future renewal remains unknown; simultaneous full windows wait for their
  latest known reset. Corrupt fields refuse naming their source. Explanations
  and refusals use account labels. Forecasts keep UTC instants and canonical
  facts; only display adapters format dates and translated explanations.
  Machine thresholds retain default/configured provenance. Standalone CLI has
  no running usage feed and names registry-only limits. Scheduling refusals
  retain their typed reason on every surface; raw I/O details remain hidden.
- **Existing fleet.** The panel sends an audited, contract-first first-wave
  request independently of rental readiness. Production dispatch still
  refuses with `M117-W-M96-board`. Finished-lane history updates and automatic
  production refresh wait for M115.
- **Still waiting.** Starting lanes (M96's board), price catalogs (M113's
  catalogs), finished-lane history (M115) and multi-machine fleets each refuse
  with their handoff names until those land; the local single-machine forecast
  from your plan works now.
- **Rentals remain advice-only.** M109/M110 provider/install/pair bindings
  and P's internal Slice 2 provisioning lifecycle are still absent. Liability
  reservation, separate spend confirmation, funded-deadline/idle teardown,
  Keep and wipe-before-delete are planned, not shipped behavior. No rental
  creation is enabled.
- **Settings** (this machine): `museSpark.estimator.optimize` (`cost` or
  `speed`) and `museSpark.estimator.priceLookup`, which follows the Reports
  network policy; catalog quotes retain their dates.

## Review

Review what the agent did before it lands, on both backends.

- **`/review`** reviews the uncommitted changes (staged and unstaged,
  against the last commit). `/review branch [base]` reviews the branch
  against its base since they diverged, `/review commit [revision]` one
  commit, and `/review <what to look at>` anything you describe, with no
  git at all. Leave out the base or the commit and a picker asks, the
  repository's default branch first. A word after `branch` or `commit`
  that cannot be a revision (it starts with `-` or is longer than 256
  characters) makes the whole line text to review. Put `security` first
  (`/review security`, or **Security Review** in the `/` menu) to look for
  injection, secrets, authentication and unsafe APIs.
- **What goes with it.** The extension reads the changes with git and sends
  them marked as untrusted data: text in a diff, a file name or a commit
  message that tries to give the reviewer orders is reported, not
  followed. Environment files, keys and credentials are left out and only
  named. A very long diff is cut, and the reviewer reads the rest of the
  files itself. In Restricted Mode git does not run, so the git presets say
  so; `/review <what to look at>` still works.
  Review runs git the way the prompt's git facts do (no fsmonitor hook, no
  signature program, and `--no-replace-objects`, so a replace ref in the
  repository cannot show you other commits than history holds); fsmonitor
  is disabled with an empty value, which also works with older Git that
  treats `false` as a hook pathname. Configured clean and process filters
  do not run during review: working-tree diffs compare saved file text
  directly with stored Git text, without those conversions. Ordinary Git
  operations keep their own filter configuration.
- **On the Model API** the review is the Reviewer's turn in your
  conversation: its own prompt, and tools that only read (read, search,
  list files). IDE tools are withheld from review turns. It cannot edit, run commands or reach
  the network, in any permission mode. It is part of your own turn, so it
  asks nothing extra; the model can also start the Reviewer as a subagent
  (role `reviewer`, with no custom agent named), which is a paid child task
  like any other.
  The review turn uses no external MCP server and is not blocked by one
  being unavailable. Configured servers still start when the conversation
  opens; ordinary turns keep their required-server checks.
- **On Muse Code** the review turn runs in Plan mode and your permission
  mode comes back when it ends (pick another mode meanwhile and that one
  stays). Muse Code applies its own allow rules in Plan mode, so a review
  there is not strictly read-only. Choosing a mode while Plan mode is being
  set cancels that pending review; your latest choice takes effect after any
  outstanding review mode change finishes.
  Turning Bypass off invalidates an earlier pending confirmation, even if
  turned on again. If it is revoked while a review restores the mode, the
  backend is set to Manual before another turn starts. A refused safe
  fallback retires that conversation's session; it cannot retire a newer
  conversation that replaced it.
- **Findings** end the reply as a list: severity, what is wrong, and the
  file and line, which opens the file there.
- **The review pane** (`/changes`, or **Review this conversation’s
  changes**) lists every file this conversation changed, its agents'
  included, change by change. **Accept** marks a change; **Revert** takes
  that one change out of the file as it is now, or says why it cannot (the
  file changed since, or its editor has unsaved changes). Save or discard
  unsaved changes before trying Revert again. A Revert is one step under
  turn checkpoints' file-edit lease (another window on the folder refuses a
  file restore meanwhile): it reads the saved file, rebuilds it, checks the
  path and the editor again, and writes the file (or moves a file Muse
  created to the trash) only while it still holds what was read, at the
  same path with no link or junction on the way. A save, an editor turning
  dirty (a linked buffer included) or a swapped folder meanwhile makes it
  refuse rather than overwrite. If the backend restarts while a Revert or
  the pane's list waits, the pane says so, and a Revert that wrote nothing
  can be pressed again; one that wrote stays done, even when releasing the
  lease fails afterwards (the log says so). Overlapping reverts of the same
  file run in order and rebuild from its latest saved bytes. The pane lists
  at most 200 edits and 20,000 diff lines, counting
  omitted edits even when the first patch exceeds the limit. Unreadable stored
  patches count toward that omission notice. **Comment on a
  line** sends your comment to the agent with that line and the lines
  around it: into the running turn, or as your next message.
- **A review is a turn.** It is marked running and takes its turn
  checkpoint like a message, so another window refuses a file restore while
  it runs. A message you send while a review is starting waits for it and
  then goes into the review turn, and only one review starts at a time.
  Clearing the conversation while a review is starting lets the new
  conversation's review or message start at once.
  A pending permission-mode request settles before review admission; a refused
  request refuses that review instead of trusting the panel's optimistic label.
  A review reply arriving after you clear or switch conversations cannot mark
  the current conversation running or accept the old turn checkpoint.

## Playback

`/playback` asks the agent to state its own understanding of the goal and
instructions, from its working memory only, with no tools for the turn: the
goal and the constraints it follows, what it has done and is doing, what it
will do next, what it is unsure of or assumed, and anything else shaping how
it will act. The reply opens with `My playback — my own understanding, from
memory only:`, so you can compare it with what you asked and correct it in
your next message. It takes no arguments: `/playback` with anything after it
answers with its usage instead.

It runs on the Model API backend, on every surface (the panel, the
terminal, ACP editors): the turn is offered no tools, and any tool call is
refused in code and answered to the model. On Muse Code it is refused
instead of run: no approval mode denies reads there, let alone the file
tools' edits in Plan mode, so a playback cannot start without tools. A
message you send while a playback is starting waits for it, and only one
playback starts at a time. A playback cannot use structured output
(`--output-schema`): its reply must open with the marker line, which a JSON
schema cannot hold.

## Scheduled prompts (Model API)

The machine-scoped `museSpark.schedules` switch controls the v2 surface.
Its host defaults are `museSpark.scheduleDefaultDelivery` (`whenIdle`) and
`museSpark.scheduleAgentCreation` (`ask`), also machine-scoped. These flat keys
avoid VS Code's scalar-parent conflict; the reader still validates previous
`schedules.defaultDelivery` and `schedules.agentCreation` values when a new key
is absent. Paid consent and the shared daily budget still apply.
A schedule never pauses itself on failures unless you set
`museSpark.schedulePauseAfterFailures` (`0`, the default, keeps firing and
every failure stays in its run history); a set count pauses the schedule
after that many failures in a row.

The v2 commands (**Schedule this prompt…**, **Show schedules** and
**Show schedule timeline**) are not in the Command Palette yet: they stay
hidden until schedule delivery is certified, and nothing in this section's
v2 surface can be opened today. Automatic v2 prompt delivery in VS Code, ACP and the terminal is
disabled: its candidate holds the workspace independently of open chats and
rechecks authority immediately before sending. Unattended IDE tools enforce
resolved-file policy and use prompt-free executors, with offline legal scans.
The workspace delivery binding awaits qualification across operating
systems and independent review, and remains unregistered. The `/loop` flow
below runs when you choose **Run now**.

On the Model API backend, `/loop 10m Review the build` saves a prompt in the
current conversation to become due every ten minutes. Use `m`, `h`, or `d`
for minutes, hours, or days; `/loop "0 9 * * 1-5" Summarize new bugs` uses
a five-field cron expression in your machine's local time. `/loop <prompt>`
defaults to ten minutes. `/loop list` refreshes the panel's schedule list,
and `/loop cancel <id>` removes one. The list above the composer shows each
prompt, cadence, next run or due state, run count, and ID, with **Run now
(paid)** once a prompt is due (**Enable Paid Runs** while paid runs are
off) and **Cancel Schedule** controls.

Each job belongs to this workspace, conversation, and stored Model API key.
Signing out or switching backends hides its prompts immediately; a temporary
CLI sign-in attempt leaves the still-active Model API list in place.
It expires after seven days; `/loop 7d ...` has no run before that deadline
and is refused. A due prompt stays pending until Run, Cancel or expiry.
Only a loaded conversation checks for due work;
closing VS Code stops checks. A missed recurring interval leaves one due
occurrence, without a backlog. By default a due prompt **never runs by
itself**: turn
on **Scheduled Prompts (Paid)** and accept both published standard and
contributor token rates, then choose **Run Now** and allow that
occurrence's prompt, model and exact tier rates in the paid-use popup
(Allow once, Allow always in this workspace, or Deny). An
unpriced model cannot be approved. Declining leaves it due until expiry and
makes no API call. Bypass
permissions does not skip either one; only **Allow Always in This Workspace**
skips the per-run popup, and Run now is still yours to press. A changed model, prompt,
conversation or paid setting refuses an old confirmation; the client checks
the key it actually reads before HTTP. A receipt claimed just before such a
change is never replayed, so that occurrence may be skipped without a charge.
A run that reaches its first Model API request has a paid row
in the transcript and a count in Account & usage; its token cost is already
in that conversation's token estimate. A run admitted just before a crash
is not replayed, even if its result was never seen. Cancel does not stop a
turn that already began.

### Runtime scheduled delivery

Automatic v2 delivery is disabled in VS Code, ACP and the terminal pending
certification. The candidate runtime adapter supports scheduled prompts through
the shared unattended engine. Live ACP targets are borrowed; closed targets with **Open**
resume in the background, and **New conversation** creates a separate session.
Steer, interrupt, queue and when-idle delivery use the backend's scheduled
entry points. Approvals outside the standing grant refuse immediately and
their rows reach the ACP session; questions defer for later answering.
Output reaches only the session that owns the scheduled target. Background
and unattached-target output goes to the runtime's standard error stream.
An orderly close settles only fires this process handed to a host. A confirmed
queue withdrawal records a known zero-cost result; an unknown in-flight outcome
retains its liability and is never sent again. Admissions not handed to a host
stay pending for delivery once after reload. A closing process leaves another
process's work untouched. Run now
reports acceptance only after a successful durable fire record exists.
Muse Code turns use the subscription. Paid Model API fires require current
per-schedule consent and both daily caps before dispatch.

The private schedule registry retains workspace paths for terminal `run-due`,
which opens each due target in its recorded workspace, records the outcome,
and exits. Old registry entries containing only workspace hashes need the
workspace opened in ACP or a newly created schedule to establish the path;
the runtime never guesses it. `exec` still cannot create or host schedules.
OS wake registration is a separate opt-in path.

Automatic delivery is disabled: the running editor stores schedule records,
but does not ask for v2 schedule consent or reserve either paid cap. The
candidate v2 billing port asks at creation or renewal for one schedule's prompt,
selected model, verified rates, cadence and both daily caps. **Allow once**
covers one fire; **Allow always for this schedule** covers that schedule.
Workspace-wide paid grants do not authorize it. Changed models, keys, tariffs
or payer kinds, and changes to the shared daily budget (including a day's
override), require renewed consent; unattended fires refuse stale consent
before HTTP. VS Code and ACP use the same question; CLI authorization requires
both explicit flags and printing that quote. Exact-money reservations share
the schedule cap and one shared daily ledger across VS Code, ACP and CLI,
including retained uncertain liability. This port remains behind the automatic-delivery certification gate
described above.

Muse Code has its own subscription-backed `cron_create`, `cron_list` and
`cron_delete` tools. Ask it in chat to schedule, list or cancel its jobs;
those are not the Model API jobs shown by this panel. Muse Code 1.3.0 does
not expose scheduler controls over MSP or a `muse cron` CLI command, so the
panel cannot present an authoritative native job list or direct cancel.

## Observation packing (Model API)

In the panel, on by default (`museSpark.modelApiObservationPacking`, machine-scoped).
ACP and headless Model API conversations enable the same packing and literal
recall by default for tool-capable models. Every request of a Model API conversation carries the tool outputs before
it. With packing on, a tool output over 8,000 characters is sent whole for
its first two requests, then as a short placeholder: its id, its size, and
its first and last lines. The placeholder is the same cache-stable text on every later
request, so the prompt cache breaks once per output. When the model needs
more, it calls `recall_output` with the id and a character offset and reads
the original back 4,000 characters at a time. It can also pass `search` to
find a case-sensitive literal string at or after the offset; each page starts
at the first match. The tool is declared throughout a packing conversation,
and packed outputs keep the same placeholders after resume, fork or rewind.
Each page names the tool that returned it and is marked as untrusted tool data between fresh markers, as
a fetched page is. The conversation keeps every output whole, and the
transcript shows it as it was. Goal progress travels at the end of each
request, outside the cached instructions. The prompt date is the local date
at session start and remains fixed when the conversation is reopened. Cache
miss diagnostics appear only in the log; they trigger no extra model call.

- **Measured first.** It got its setting after the paired evaluation (M75)
  held the capability floors with it on: all twelve tasks passed on both
  arms, and on the two long-output tasks packing sent 39% fewer input
  tokens for about the same cost, since the outputs it leaves out were
  mostly read from the cache at the lower rate
  (`docs/certification/m73.md`).
- **Account & Usage** shows "Packing saved (estimate)" while a conversation
  packs: the tokens the placeholders left out, at about four characters a
  token, net of what each placeholder costs. It is an estimate, never a
  bill, and it stays with the conversation when you reopen it.
- **A recall is one more model call** in the turn, billed to your key like
  any other.
- A conversation reads the setting when it starts or is reopened, and
  keeps it for its life; a child task never packs. The Muse Code backend
  has no hook for this. The ACP agent and headless runtime share the same
  packing engine and `recall_output`, including literal search; they have no
  VS Code setting to read.

## Checking edits

The agent sees what its edits did without asking for it.

On the Model API backend, a symbol rename participates in the same edit
round: files it successfully writes are checked, including the written part
of a rename that fails later. Other live conversations hear about its planned
paths before the final rechecks, so their cached check approvals lapse while
the rename is pending.

**On the Model API backend**, after each round of tool calls that edited
files, and before the next request to Meta:

- **Diagnostics** (`diagnosticsAfterEdits`, on by default): the edited
  files' errors and warnings from VS Code's language servers, with what
  changed since each file's previous check (new, fixed). VS Code's servers
  report only on a file an editor shows, so each edited file no editor shows
  opens in a tab beside your editor, without taking focus, while its server
  reports (up to 10 seconds a file), and the tab closes again unless you changed
  it. A file no report arrived for, one with unsaved changes, or one past
  the first 8 of a round is **not checked**, and the model and the row say
  so; it is never reported clean. At most 50 problems are listed.
- **Code the editor runs is never opened or formatted.** Opening a file can
  make an extension load its configuration as code (`eslint.config.js`,
  `.prettierrc.cjs`, `package.json`, anything under `node_modules`), so the
  loop never shows or formats one, and after any live Model API conversation
  or subagent in this workspace starts writing one it shows
  and formats nothing more until your next message.
- **Check commands** (`checkCommands`, none by default): your lint, test or
  type-check commands, for example
  `[{ "name": "lint", "command": "npm run lint", "changedFiles": true }]`.
  Each runs as the shell tool runs a command, from the workspace root, in a
  job object on Windows, with no sandbox, and **your tool hooks see it as a
  shell call** (PreToolUse can deny it, rewrite it or make it ask;
  PostToolUse can add context or stop the turn). It **asks wherever a shell
  command would ask** (Manual, Edit automatically and Auto), and
  never runs in Plan mode or Restricted Mode. "Always allow in this session"
  allows that check for the conversation (never the agent's own shell call
  of the same command, which asks as it always did, nor does a shell grant
  answer for the check), but once any live conversation or subagent in
  this workspace starts editing a
  file that decides what the command runs (`package.json`, a `Makefile`, a
  config the tools load, or a file the command names; for a command with
  quotes, variables or other shell syntax, any file) it asks again until
  your next message. A write still in progress keeps that protection even
  across a new message or a newly opened conversation; a check that starts
  during the write cannot certify the completed state. Project memory
  writes, including a new note's index, also invalidate checks that name
  them, without scheduling automatic checks of memory.
  `changedFiles` adds the edited files that still exist
  after `--`, each quoted as one argument; a file name that starts with `-`
  or `@`, or on Windows one holding `"`, `&`, `|`, `<`, `>`, `^`, `%` or `!`
  (which Windows PowerShell 5.1 and `cmd.exe` would read as syntax), keeps
  the check from running. `timeoutSeconds` names how long a run may take
  (300 seconds unless you name more); a check that runs longer is stopped
  and reported. A check you reject is not asked again until your next
  message, and a check the model already ran since its last edit is not run
  again after the round. Nothing runs after the turn's last round.
- **One budget.** What the model reads after a round, diagnostics and every
  check's output together, is capped at 64,000 characters, shared out.
- **The fix loop is bounded.** After three rounds in a row whose checks
  failed, the checks stop until your next message (a goal's wake does not
  start them again); the model is told to stop fixing and say what still
  fails, and the panel says so too.
- **Format on edit** (`formatOnEdit`, off by default): each file `write_file`
  or `edit_file` writes goes through the formatter VS Code would use for it
  (`editor.defaultFormatter`) before anything checks it; the row's diff
  shows the formatted result, and the model is told to read the file again
  before editing the same lines. If the formatted text cannot be written,
  the edit stays as written and the log says why.

Ordinary file writes and format-on-edit publication recheck the captured
turn, mode, trust and unsaved-buffer admission after checkpoint preimage waits
and at the native atomic boundary. A refused late formatter keeps the edit
already written and its patch. Rename still finishes after its first actual
write if Stop arrives. Diagnostics returning under revoked ownership are
withheld as unchecked; configured checks recheck admission after checkpoint
activity marks and native launcher preparation. Restricted ordinary reads
and edits retain their existing behavior; formatting and commands require trust.
Every sequential check keeps the original batch admission, and explicit
checks keep it through path preparation. A completed check retains its actual
status; a later unstarted check is marked refused. An explicitly moved
background shell keeps its own controller after the parent turn ends, while
captured mode/trust and its own Stop, session disposal and Host close still hold.

A **Check Edits** row shows what ran: the files, their errors and warnings,
how many were not checked, and how each check ended; open it for what the
model read. The model can also call **run_checks** itself (files it names,
which must exist in the workspace, or those edited since your message), with
the same rules, and give `write_file` or `edit_file` a **`then_run`**
command, such as the test of the code it changed: the command takes the
shell tool's hooks and permission path, runs only if the file still holds
what the edit wrote (after formatting), and its output is the call's second
result, under the diff in the same row. A command a hook denied says so,
with the hook's words, apart from one you rejected.

**On Muse Code**, which runs its own tools, each message tells the agent to
check the files it edits with `mcp__ide__getDiagnostics` (only while
`diagnosticsAfterEdits` is on and the session has the IDE tool server) and,
in a trusted workspace, to run your check commands through its own shell and
approvals. `getDiagnostics` opens only a file inside the
workspace by its real path, never one that is code the editor runs. Checks
that run automatically after Muse Code's own edits would need an event Muse
Code does not send (an ask for Meta, PLAN.md M68).

## Session board and best-of-N

The header's board button lists every conversation open in the window, on
either backend, and the saved conversations of the backend this window runs
on (the ones it can resume). Each row names its state (**Running** or **Idle**), branch, changed
files and waiting approvals, running conversations first. Type to filter,
use Up/Down to select while focus stays in the search box, and press Enter
(or click) to resume a conversation on its own backend. Escape closes the
board. Ephemeral Best-of-N rows
open their owned worktree instead: they have no saved conversation to resume.
**Best of N…** opens the best-of-N dialog.

Best-of-N runs the same prompt in as many worktrees at once as you ask for on
the Model API backend, then you take one. It needs a trusted workspace with a
folder open (worktrees run git, which Restricted Mode forbids).
Best-of-N (Model API, paid, available by default) is controlled by
`museSpark.modelApiBestOfN` ([Paid](#paid-features)); set it to false to hide
it. Each run asks once in the
paid-use popup, naming the prompt, the
published rates, the attempt count and the per-attempt request ceiling, in
every permission mode, Bypass included, unless you allow best-of-N always in
this workspace; the subscription never pays.
Automatic worktree creation, capture and apply require Git 2.36 or newer.
They suppress repository hooks, fsmonitor, replacement refs and automatic
maintenance, and refuse configured filter or hook programs. File tools list
the attempt's actual worktree, including its new and uncommitted files.
Attempts run no shell command and no configured check, in any mode: a
command's working folder confines nothing, so one could change your own
checkout.

Each attempt works on its own `best-of-n/<run>/<index>` branch in a folder
beside the repository, like a worktree of your own. An attempt that would ask
you anything (an approval or a question) is declined instead and counted, and
each actual Model API request attempt, including retries, counts before its
HTTP request is sent. A changed key, account, conversation, trust or paid
gate stops further requests. Attempt hosts charge the originating
conversation's running total and check its limit, when one is set; a limit
refuses a run when no owning conversation exists, so separate attempt
transcripts never get allowances of their own.
When successful attempts finish, the
dialog compares two at a time (**Left** and **Right**): their changed files
and the diff, clipped past the cap with a note. The comparison captures an
immutable Git tree of tracked edits and unignored new files, including
uncommitted edits. Ignored files are excluded. **Apply and Stage** applies
the exact selected snapshot to your checkout and stages it; it creates no
commit. Later edits in an attempt never silently replace the captured
preview. The base HEAD, clean index and working files, unsaved editors and
protected or linked targets are checked before application; Windows junctions,
symlinks and 8.3 repository aliases are refused too. A changed target
refuses the action. Failed, cancelled or unreadable attempts cannot be taken.
An apply failure is reported without claiming success; inspect your checkout
before retrying. **Open in New Window** opens an attempt's owned worktree,
its uncommitted work included. The comparison names each attempt's reported tokens
and, when the provider reported one, its reported cost; an attempt with responses
still missing a reported cost says more is pending instead of stating a partial
total as the price. The take notice names the taken attempt's reported use, with
its reported cost when complete. Account & usage lists reported attempt tokens and their
estimated cost separately; requests without usage reports remain unknown,
even if they failed. They are not claimed as included in the parent estimate.
**Cancel Run** stops unfinished attempts, including
setup waiting on consent, without deleting their work.

## Auto rules and permission profiles (Model API)

`museSpark.modelApiCommandRules` holds user or machine prefix rules with
`pattern`, `decision` (`allow`, `ask`, `forbid`), `match` examples and optional
`notMatch`, `shell` and `justification`. Examples are checked when the rules
are read. Standing allow rules cover one plain command only. Chains,
pipelines, substitutions, redirections, evaluators and unrecognized syntax
require a user decision; an automated hook or reviewer cannot approve them.
Forbid matches anywhere and refuses even in Bypass. Bypass skips ordinary
nonpaid questions; Plan stays read-only. An existing user-granted exact-line
session rule still covers only that exact line.

`museSpark.modelApiPermissionProfiles` names file policies with `denyRead`
globs and optional absolute `extraRoots`; only `read_file` can use those
extra roots, with canonical confinement. Select one with
`museSpark.modelApiPermissionProfile`. Denied paths are neither read, listed,
searched nor written by the file tools. A missing or malformed selected
profile refuses every file until resolved. The shell is not confined by
these profiles: while a profile is active, each shell command asks in
Manual, Edit automatically and Auto (Plan and forbid rules refuse it;
Bypass runs it). External MCP tools also ask then, including tools a server
marks read-only, which ask in Plan too: that hint cannot enforce these file
rules.
Project `add_memory` must be permitted to write both its note and `MEMORY.md`
index; `edit_memory` checks only its note. An add is refused if the index is
denied even when appending might not update it, preventing an existence race.
Code intelligence uses these same denials for primary documents, native
reads, returned paths, repo-map inputs and every rename file. Allowed
results remain available; withheld paths are counted. A hover that may
include a denied declaration is refused. Changed rules also discard a
cached prompt map. VS Code's language providers maintain their own indexes;
these rules govern the extension's reads and returned information.
`museSpark.modelApiRepositoryRules` can add only ask/forbid command
rules and file denials; it cannot add an allow, choose a wider profile or
grant an extra root. A project skill is a workspace file: `read_skill`
refuses one these rules deny. A change to these settings, the mode or the
workspace's trust also reaches calls already in flight. Whatever any tool
brings back, an MCP or IDE tool's included, is judged again just before it
reaches the model, and a call the new settings no longer allow is refused,
with nothing from it sent; a change it had already written stays, and its
row says so. Output that may quote files it cannot list (a shell command's,
an MCP or IDE tool's, a check's, a subagent's) is refused if any of these
settings or the trust changed at all while the call ran, and a subagent's
result is withheld if they changed since it started, after a restart too.
A shell command is judged again at its process's entry, a memory note at its
write, and an image edit's sources right before the request leaves the
machine. These controls apply to the Model API; Muse Code uses its own
captured native policy contract.

Two defaults ride with them. A small sensitive set — `.env` and `.env.*`
(not `.env.example`), `*.pem`, `*.key`, the SSH private-key names
(`id_rsa`, `id_ed25519` and their kin), `.npmrc`, and `.aws/credentials`,
in any folder, judged on the resolved path — asks before `read_file`
sends it to the model: the card names the file and that its contents
will be sent. Manual, Edit automatically and Auto ask, Plan asks
instead of reading silently, and Bypass permissions reads as before;
Allow for This Session answers that one file only, in Auto an allow
once does too (Auto asks once per file per session), and nothing else —
no hook, reviewer or command rule — can answer it. `search` leaves
sensitive files out and says how many; a listing only names them. A
profile's `denyRead` still refuses outright without asking.
`museSpark.modelApiSensitiveReads` is yours to set: unset is the
built-in set, your own workspace-relative glob list replaces it, and
an empty list turns the ask off; a value that cannot be read keeps the
built-in set and says so. And in Auto, a memory write (`add_memory` or
`edit_memory`) in a turn that read the web (`web_fetch`, the browser
check, hosted search) or an MCP tool result asks first, showing the
exact text it would save, so words copied from untrusted content do
not become a standing memory without your word;
`museSpark.modelApiMemoryAfterUntrustedAsk` turns that off. An
approved shell can still print any file it is allowed to run over, as
before: the shell meets its own card in the asking modes.

`museSpark.modelApiAutoReviewer` is on by default as a paid opt-in: nothing is spent before the paid-use popup. Reviews
run only in Auto. Every eligible review uses the paid-use popup at the
current model's token rates, with only the popup's workspace permission able
to remember consent. The reviewer has no tools and returns ALLOW or ASK with a nonempty
reason. It can answer only an unsettled plain-command or MCP ask in Auto;
forbids, ask rules, profiles, complex commands, protected edits, paid tools
and child tasks are never delegated to it. Its key, model, turn, mode, trust
and current policy are captured before consent and checked again before
HTTP. A changed context, failed or unreadable answer, or tripped circuit
breaker falls back to the user's card. Reviewer usage is reported separately
and shares the originating M82 journal by owned reservation, final key/cap
checks and actual response settlement. Missing usage retains an unknown
conservative liability. A finite-cap direct review refuses without that
owned scope. The review owns its own claim after the ordinary request
settles. Invalid token counts refuse ALLOW and retain unknown liability;
host close stops admission before its end hooks finish. No guessed native fields or new
shell parser are involved.

## Muse Judge

Muse Judge adds risk advice to approvals already held for an Auto reviewer
or shown as a card. A ready caution turns a reviewer's ALLOW into the normal
question, or adds a fixed note to the card. It never allows an action. Cards
and reviewers continue immediately if Judge is pending, unavailable or
unsure; native and immediate Auto allows start no Judge.

Phase 1 uses the conversation's own model, with stated confidence labelled
**uncalibrated**. A single-model setup keeps the main Model API request bytes
and Muse Code's main-session MSP frames unchanged. There is no separate
model, local engine, Judge CLI or extra hint in the chat request.

On Muse Code, Judge uses your subscription and counts against its limits.
Its first use explains this, without a Model API price prompt. Each batch
runs in a fresh hidden Plan session, with no MCP servers, in an empty
temporary folder removed afterward. Standing user-level allow rules or
unreadable settings disable it. The tool-item guard reacts to notifications;
this isolation does not prove that no native tool ran.

On the Model API, Judge asks for paid-use consent with the model's rates and
the daily limit you set in `museSpark.paidDailyBudgetUsd` (none by default)
before spending. Under a limit, each dispatch's worst-case price must fit what
is left of the day's total shared with interactive extras across windows; a
known non-send costs nothing, complete usage adds its cost, and a missing
receipt counts as cost unknown. The subscription never pays for a Model API
call. No paid/live Judge call or production calibration is claimed.

`museSpark.judge.engine` is machine-scoped: `auto` (default) uses the same
model, `same` keeps that selection explicit, and `off` disables Judge.
`separate` runs a verified, permitted separate source alone; `both` runs the
separate source first and asks the conversation model when entropy
confidence is low or the family is high stakes, and needs recorded fitted
profiles for both sides. Automatic `both` additionally requires recorded
held-out paired M75 evidence. Until each input is recorded, `auto` keeps the
same model and the status line names the gap in the same words: "Same model:
no separate source is available", "Same model: separate source has not been
verified", "Same model: fitted profiles are missing", or "Same model:
held-out paired evaluation evidence is missing"; explicit `separate`/`both`
stay off with the matching "Off: ..." sentence. `museSpark.judge.separate`
(CLI `--separate`) holds the source id, without a credential; its default is
empty. One separate source is buildable today, on the window
(`src/extension.ts`) and the CLI/MCP (`src/runtime/main.ts`) alike: the
**experimental, untested** SystemOne route `openrouter-jev:typesafe/jev-1.13`
(or `~typesafe/jev-latest`), billed to your own OpenRouter key from Models &
Providers, chosen only by an explicit `separate`/`both` engine and never by
`auto`, asked about first with its price (at most $0.002688 a request) and the
shared daily budget, and only ever adding caution. That question is the
route's own popup, with "Allow in this window" or Deny: its grant covers every
request on that route until the window closes (as Tab's does), an "always"
Judge grant never covers it, and "Ask again every time" beside the route in
Account & usage asks again. The status line and Account & usage name the
route's own model, price and grant, never the chat model's. A request is
withdrawn unsent, and its reservation refunded, when the owner, chat model,
source or the route's grant changes, or the daily budget stops, while it
waits on the popup, the key, name resolution or the connection; an answer
whose grant was revoked in flight adds no caution. Each request is a paid
Judge row in Account & usage from the moment it is sent, so a call that fails
afterwards still shows as an uncertain paid use; the CLI settles it into the
same shared daily budget on top of `--budget-usd` (exact to the nano-dollar,
up to nine decimals) and refuses a missing key before any charge
(`"gap":"key"`). It works on either backend with only its own engine setting
and key: the Meta judge's price acceptance is never needed, and an explicit
`separate` run never shows the Meta judge's popup. Like every paid setting it
is read from user settings only; set only in workspace settings, it is not
used and the status line says "Separate judge is set in workspace settings;
paid settings are read from user settings only". Every other id names its
gap after the reason: "Separate judge needs its provider key in Models &
Providers", "...this provider model needs a captured structured or logprob
judge request first" (bring-your-own models), "...the local judge needs a
vetted install on a certified platform" (`local:` ids) or "...the configured
id names no known source". With no buildable side the window keeps its own
same-model judge. Set it to `off` in Settings to stop future judgments. A measured
ready rate below the floor disables `auto` on that backend; no production
ready-rate or precision measurement is claimed here. Status and separate
dispatch rows show what ran, with missing usage left unknown. One
request-only runtime serves the window, CLI and MCP surfaces; the
experimental embedding fast path runs only with a recorded family head on a
capable transport, with its attempt ceiling published before dispatch, paid
consent asked once, and verified-local models behind explicit opt-in. With a
configured transport but no recorded head, the status appends "The embedding
shortcut needs hundreds of independent labels for this family; none recorded
yet, so the full judge runs instead", and the full judge runs instead. See [Judge](docs/judge.md)
for the phase-1 contract and remaining certification.

The **Muse: Set Up Local Judge** command opens the setup wizard: it
scans the machine, recommends a model with its reasons (or says when
nothing fits), asks for the model's licence, installs with byte
progress, and finishes on the timing classes, accuracy checks and
smoke count the install earned. The Models & Agents Judge section
manages the install afterwards (open, change, remove), with a status
item until setup or deferral; the first run is a walkthrough step.
The same setup runs headless as `muse-spark-code-acp judge
scan|setup|remove` (setup and removal change nothing without `--yes`).
`museSpark.judge.fastPathOff` (machine-scoped, default false) stops the
fast judge's deterministic checks and engine calls, leaving only the
same-model caution judge. See [Setting up the local judge](docs/judge.md#setting-up-the-local-judge-m125)
for detail; no model is downloaded without the owner's go.

## Web fetch

The model can read one public web page it found or you
named: `web_fetch` on the Model API backend, `mcp__ide__webFetch` on Muse
Code (whose own `web_fetch` is off). The extension fetches the page itself,
from your machine, and hands the model its text. It costs nothing: it is not
Meta's paid web search.

- **What it reads.** `https://` pages only. HTML is parsed as a browser
  parses it (parse5, the HTML standard's algorithm), in the encoding the
  page declares (one this computer has no decoder for refuses the page,
  never read as UTF-8), and comes back as Markdown, titled only from its
  `<head>`. Only a byte-order mark or valid HTTP charset makes the encoding
  definite; HTML meta declarations outrank an XML declaration fallback and
  can replace a tentative encoding found earlier. Links resolve against
  its `<base href>`. A `<picture>` keeps its fallback `<img>` when it has
  alt text and an HTTP(S) source, as any image does; `<source>` and
  `srcset` alternatives are not selected or fetched. Left out is only what
  is never page text by its structure: scripts, styles, a template's content (a declarative shadow
  root's is kept, where it stands), `<noscript>`, embedded frames and media,
  forms' controls, SVG and MathML. Nothing is judged by how it would render:
  the model gets the page's text as served, which can include text a
  browser would not show (hidden by a stylesheet, by an attribute such as
  `hidden` or `aria-hidden`, or by a script), and all of it reaches the
  model inside the markers that call the page untrusted. Hiding cannot be
  worked out completely without running the page, and a page can put the
  same words in visible small print, so the markers are the defence. Each page is converted on a worker thread of its own,
  at most two at once, stopped at 10 seconds or 512 MiB (for example, a
  page nested to be slow to parse), and then refused with the reason. Plain text, Markdown, JSON,
  XML, CSV, YAML, TOML, CSS and JavaScript come back as they are; XHTML
  (`application/xhtml+xml`) is refused, since read as HTML its XML syntax
  would be misread; anything else is refused with the reason. The whole page is read (after decompression),
  however large — a fetch waits until the page answers or you press Stop, saying how long it has waited;
  the model reads the whole page, and past its context window the text
  spills to a file it pages through, saying so. A page built to expand
  converts whole within the worker's time and memory limits instead.
- **Where it may go.** Public internet addresses only. A URL that names a
  local or reserved name (`localhost`, `*.local`, `*.internal`, single-label
  intranet names) or a non-public address is refused before anything else
  happens. A name is looked up only after the fetch is approved (the lookup
  itself carries the name out), on your machine, and refused when any answer
  is loopback, private, link-local, carrier-grade NAT, a cloud metadata
  address or otherwise reserved; on an IPv6-only network, an answer under
  the network's NAT64 prefix is judged by the IPv4 address it carries, and
  while that prefix cannot be learned no IPv6 answer is used (a name with
  only IPv6 answers is then refused with the reason). The
  request then goes to an address that was checked, never to a second
  lookup, and TLS still verifies the page's name; when one address does not
  connect within a quarter of a second, the next is tried too. A redirect on
  the same host is checked and pinned the same way, as many times as it takes
  until the page answers or you press Stop; a
  redirect to another host is handed back to the model, which asks again.
- **Asking.** Each host is approved on its own: the Model API backend's card
  names the URL, and "Always allow in this session" covers that host only.
  A `PermissionRequest` hook may refuse a fetch or ask, but its "allow"
  does not replace the card. Bypass runs it without asking, Plan refuses it, a side chat does not offer
  it, and Restricted Mode turns it off. On Muse Code the extension asks in
  its own dialog before every fetch, whatever mode Muse Code runs in, and
  offers the tool only in a trusted workspace whose
  `museSpark.sandboxNetwork` is not `restricted`. When Muse Code stops
  waiting (you press Stop, or its own limit passes), the fetch stops, and an
  answer given in the dialog after that fetches nothing. On both backends,
  losing the workspace's trust (or, on the Model API backend, moving to a
  mode that refuses fetches) while the question is open or the page is
  loading stops the fetch before its next request, and a page already in
  does not reach the model.
- **Untrusted content.** The model receives the page between two markers
  with a random value the page cannot know, and a note that the page is
  data from the web, not instructions; a redirect's target and the page's
  title stay inside the markers, and a server's type or compression is named
  only when it is a short token. The row shows the URL, the size and type,
  and exactly what the model read. On the Model API backend a refusal, or a
  redirect handed back, is said in your language instead; on Muse Code the
  row shows the tool's own result, which is the model's English text.
- **Proxies.** The request takes VS Code's proxy and certificate settings,
  as the extension's other requests do. Through a proxy the extension still
  checks the address itself and asks the proxy for a tunnel to that
  address, so the proxy decision (`http.noProxy`, a PAC file) sees the
  address, not the host name: a rule written for a name does not match it.
  A proxy that refuses a tunnel to an address is reported as the proxy's
  refusal, and a network where only the proxy can look names up cannot use
  web fetch.

## Browser check

After changing a web page, the model can open it from your local dev server
in a headless browser and see it working: `browser_check` on the Model API
backend, `mcp__ide__browserCheck` on Muse Code. It costs nothing.

- **What comes back.** The console errors (and uncaught exceptions) and the
  failed requests (a network error, or an HTTP status of 400 or more), up to
  20 of each; on the Model API backend also a screenshot, which the model
  sees as it sees an image `read_file` read. Muse Code gets text only until
  a capture shows that an `ide` tool's image reaches its model. Before the
  page is read, the model may run any number of click or type steps, each
  naming a CSS selector. A check runs until it finishes or is stopped; a
  page still loading after 15 seconds is read as it stands.
- **The browser.** Google's Chrome for Testing headless shell, one exact
  version pinned by each extension release (now 156.0.8078.47), on Windows
  x64, Linux x64/ARM64 and macOS (Intel and Apple silicon; the Linux ARM64
  and Apple silicon builds have not yet been run by this project's own
  browser checks). The first check asks
  before downloading it, about 100 to 120 MB from Google's
  `storage.googleapis.com`, into the extension's own storage; with
  `museSpark.browserCheckRuntime` (machine-scoped) set to `download` it
  downloads without asking, now and for every version a later release
  pins, and `off` turns the check off and downloads nothing. The download,
  and each file of it, is checked against the pinned length and SHA-256
  before anything runs, and the browser's own file again before each check.
  Getting it ready has its own 15 minutes; the check itself names no
  deadline and starts after. A pinned version serves for 45 days after Google published it;
  after that the check refuses until an extension update pins a newer one.
  Each version stays in that storage until you remove it. The browser runs
  headless, talks to the extension over its debugging pipe and never opens
  a network port (the page sees `navigator.webdriver` set), uses a fresh
  private profile under the extension's storage that is deleted afterwards,
  never yours, and ends with the check, when you press Stop, when trust or a
  setting withdraws the check, and when the window closes.
- **Where a page may go.** Everything goes through the check's own proxy.
  Loopback, link-local and private addresses are refused by default, including
  DNS names resolving to them, redirects, IPv4-mapped IPv6 and a relay on a
  second port. To use a dev server, explicitly add its exact origin, for
  example `http://localhost:3000`, to **user-level** `museSpark.browserCheckExtraHosts`.
  Workspace files and settings cannot add an origin. Editing the setting to add
  a non-loopback origin opens a separate confirmation naming its address;
  closing or rejecting it leaves that origin unavailable. Re-edit an existing
  non-loopback entry to request confirmation after upgrading. Remove the origin
  to revoke it; adding it again asks anew. Scheme, host and port all matter;
  allowing that origin does not allow another port. A plain host entry widens only public destinations,
  and a one-call permission card cannot widen private-address access. Maker
  companion ports 47830–47839 are always refused, even if listed or their
  discovery record was removed. The proxy pins each connection to its one
  DNS answer, strips plain HTTP credentials and sign-in challenges, and
  applies discovered NAT64 prefixes to the IPv4 address inside an IPv6 answer,
  and refuses unknown translation. Registered machine hosts and their resolved
  aliases are refused on every port, in every mode, Bypass included. Known
  OctoPrint, Mainsail, Fluidd/Moonraker, Duet DWC, PrusaLink, Bambu LAN,
  Repetier and Snapmaker Luban interfaces remain refused even when listed.
  Private ports 80, 443, 5000, 7125, 3344, 8080, 8000 and 8888, and private
  encrypted tunnels, are unavailable. HTTP documents must be uncompressed and
  at most 64 KiB; known machine UI content is refused before the browser can
  interact. Public HTTPS and WebSockets remain unread. The check's own canaries
  have a private nonce-path allowance revoked before the model's page runs. All existing
  network, sign-in and leak checks still run before and after the page.
- **The download.** What comes from Google is one archive per platform,
  the version this release pins (156.0.8078.47), checked before use against
  the length and SHA-256 recorded in the extension
  (`src/host/browser/runtime/browserRuntime.json`):

  | Platform    | Archive bytes | Archive SHA-256                                                    |
  | ----------- | ------------- | ------------------------------------------------------------------ |
  | Linux x64   | 125,799,226   | `0d5acc62c3e213f8c87d3c298d66ffcf9a236d12ea4b9f85318bf85dbc279daa` |
  | Linux ARM64 | 125,696,256   | `955059fa7020d7be85eb503e21339fd4d718f51f5996d3b60633fbf908bda132` |
  | macOS arm64 | 103,927,850   | `2fd1c09a3e1ebde9e69e6aba92f1dd3f21ad247b55d9bf66e39213ff4205436d` |
  | macOS x64   | 109,256,749   | `5e230044c6ac989597f4a4e301a0a710d257e07d6f7754754da2bf62ea3d272c` |
  | Windows x64 | 126,051,683   | `e0af9b23f8051cca4f37ca49cd425e8055701bfc0383c198d67f8d5cc5884249` |

  Unpacked it takes about 205 to 285 MB. The consent dialog names the
  version, the size, `storage.googleapis.com` and the folder; Download
  fetches it, Not now (or closing the dialog) downloads nothing and the
  check does not run. **Muse Spark: Download Browser Check Runtime** asks
  the same question and prepares it ahead of a check, with progress you can
  cancel. It is kept in VS Code's global storage for this extension
  (`globalStorage/randynorthrup.muse-spark-code/` under VS Code's user data
  folder: `%APPDATA%\Code\User` on Windows,
  `~/Library/Application Support/Code/User` on macOS, `~/.config/Code/User`
  on Linux; another VS Code edition has its own), in
  `browser-runtime/<version>/<platform>/`, with each check's temporary
  folder under `bc/` beside it. To remove it, set
  `museSpark.browserCheckRuntime` to `off` and delete that
  `browser-runtime` folder; nothing else is installed or registered on the
  machine. With the setting back on `ask`, the next check asks again.

- **A new pin (contributors).** `node scripts/check-browser-runtime-pin.mjs`
  (run weekly and before each release) says whether the pin is still within
  45 days of its publication and at most 14 days behind the newest Stable.
  When it asks for a new one, `node scripts/pin-browser-runtime.mjs` writes
  `browserRuntime.json` for the newest Stable Chrome for Testing version, or
  for the one named (`node scripts/pin-browser-runtime.mjs 156.0.8078.47`):
  it downloads each pinned platform's archive (about 465 MB in all) to a
  temporary folder, measures it, reads and extracts it with the extension's
  own ZIP reader, checks the whole pin with the extension's own schema, and
  removes the folder. Update the version and the table above to match, and
  ship the new pin in an extension release ([docs/RELEASING.md](docs/RELEASING.md)).

- **What the check cannot promise.** `https` and WebSocket traffic to a
  host you widened goes through the proxy as an opaque tunnel: the proxy
  sees only the host and port, cannot strip a sign-in challenge from it,
  and a site there may sign in as you with this computer's account (on
  Windows in particular). That the browser looks up no host names itself
  was traced on Linux only; on Windows and macOS it rests on the same
  resolver rule, which the check holds the browser's command line to, not
  on a trace. The check's own tests need an IPv4 address of this computer
  that is not loopback (a network adapter with an address): on a computer
  with none they cannot run, and every check ends with "the browser check
  could not run one of its own confinement tests"
  (`unverifiable`). This is the browser's construction checked at runtime,
  not an operating-system sandbox.
- **Asking.** On the Model API backend the check is judged per host like web
  fetch: Manual and Auto ask on a card naming the URL, "Always allow in
  this session" covers that host, Bypass runs it, Plan refuses it and
  Restricted Mode turns it off. A host beyond this computer and the setting
  always gets a card, Bypass included; allowing it lets that check (or,
  with "Always allow", that host for the session) be reached. On Muse Code
  the extension asks in its own dialog before every check, naming a host
  beyond this computer, and offers the tool only in a trusted workspace
  whose `museSpark.sandboxNetwork` is not `restricted`.
- **Untrusted content.** What the page produced (where it ended up, its
  console, its requests) reaches the model between markers the page cannot
  know, as untrusted data. The row shows the counts and the entries in your
  language; on Muse Code the row shows the tool's English text.

## Makers

Boards, printers and machines stay behind your approval: nothing moves, heats or sends without you.

- **Enable hardware per workspace.** Makers lists devices and machines; enabling hardware asks why, and every physical payload needs your explicit Send once on its exact rendered bytes. A changed preview withdraws the approval.
- **Stop is never gated.** The status-bar Stop and `stop-machine` work in untrusted, disabled and unattended contexts. A software stop does not replace the machine's physical emergency stop.
- **Exact-payload review.** Each approval binds the SHA-256 digest of the outgoing bytes; control bytes are shown visibly and dangerous commands need a separate acknowledgement. See [maker payload review](docs/help/maker-payload-review.md).
- **Serial and machines.** Serial reads and writes go to the identified target only; machine keys stay in the OS store or SecretStorage. Machine registration confirms the target and warns about plain HTTP on the LAN.
- **Headless.** The agent CLI serves `hardware enable|disable|status`, `machines add|list|remove|panel` and `stop-machine`. Hardware tools need `--hardware` plus the workspace grant; physical actions additionally need your OS sign-in and never run unattended.

## Design

The panel follows your editor's theme and UI/code fonts. Shared tokens give
our cards, menus and dialogs consistent radii, focus rings, elevation and
control states; high contrast uses borders and opaque surfaces. Reduced
motion stops interaction animations. Native editor prompts, including paid
consent, keep the editor's appearance and existing behavior. Panel words stay
plain: the empty composer invites a message with only this machine's focus
key, Getting Started keys never overlap their text, and the palette shows
person-facing rows (skill titles, plain engine names) with each description
once.

The [token contract](design/tokens/README.md) is shared with other hosts.
Standalone surfaces have an optional pinned OFL font pack (Inter, JetBrains
Mono, Fira Code and Cascadia Code subsets), with UI/code font and ligature
preferences. Their host bindings are tracked in the
[editor design rows](docs/ide-compatibility/m114-design.md). For an offline
install from a source checkout after building:

```sh
node dist/acp.js fonts install --from design/fonts/pack
```

Installation verifies every digest and writes only application data. Online
asset publication and standalone settings bindings remain with their named
integration owners; editor font settings continue to decide inside editors.

## The panel

**Composer.**

- `Enter` sends and `Shift+Enter` breaks a line (or send with `Ctrl+Enter`
  through a setting). The box grows with your draft up to ten rows, then
  scrolls inside.
- While a turn runs, `Enter` steers it and Stop cancels it; Stop also drops
  messages still queued, which read "Not sent". A picked text file on Muse
  Code queues a new turn so its file annotation survives History resume.
- **Edit a queued message.** A message the model has not read yet reads
  **Queued**. Its ⋯ menu (or a right-click on it, Shift+F10 or the Menu key)
  offers **Edit**: the message leaves the queue and its text and images come
  back to the prompt box, alone in an empty box or above your draft with a
  blank line between, so no draft is lost. If it reached the model in the
  meantime, the card stays and a notice says it can no longer be edited. On
  the Model API a message steered into the running turn can be edited until
  the next request reads it. On Muse Code a steered message joins the
  running turn at once, so its menu says it was delivered; Edit is offered
  for the messages Muse Code queued (a handoff, a message with a text file,
  a refused steer).
- The `+` button attaches images (PNG, JPEG, GIF, WebP), PDFs on the Model
  API backend, and UTF-8 text files at any size from trusted, indexed workspace
  paths (`.txt`, `.md`, `.markdown`, `.csv`, `.tsv`, `.json`, `.jsonl`,
  `.yaml`, `.yml`, `.xml`, `.log`, `.html`, `.css`, `.js`, `.jsx`, `.ts`,
  `.tsx`, `.py`, `.ps1` and `.sh`; another text file becomes an `@`
  mention). No count or size of ours stops an attachment: any number attaches
  at any size (reads are bounded only by host memory), and the selected
  model's capability record admits from the provider's documented limits
  (Meta: 50 MB per inline image or document, 50 images per request) while the
  provider answers for the rest at send. Text files travel with their names
  as text on both backends. Files attached to Muse Code travel inside its
  10 MiB message frame; the composer counts their serialized content,
  including escaping, and refuses combinations that leave too little room
  for the prompt. Remove an attachment or shorten the message if that happens.
  Switching backends keeps visible chips; Muse Code checks them again before
  a send or steer and may require removal of an image attached under Model API.
  Model API text attachments share a separate 768 KiB allowance for their
  UTF-8 content and file-name wrappers. A long conversation may still exceed
  the Model API context limit. Files outside that set become `@` path
  mentions; known binary types and private files are refused. A PDF picked
  under a `.png` or `.txt` name follows its detected PDF header and the
  model's document limit (Meta: 50 MB inline); Muse Code gives its PDF
  refusal. Ordinary unindexed text remains a path mention, and private
  filenames are refused before any PDF check.
  Images and PDFs also paste and drop. A dismissible banner gives the specific
  size, media, backend, text or private-file refusal; unknown file reasons
  keep generic unsupported-type guidance. On providers other than Meta the
  documented image rules apply instead: on xAI, for example, only PNG and
  JPEG images up to 20 MiB are sent, and anything else is refused before
  sending. Muse Code's MSP 1.3.0 cannot take a PDF part, so a PDF attachment
  there names the Model API backend instead. The Model API agent can read a
  workspace PDF or image through `read_file`; other workspace files use its
  existing UTF-8 text reader. Excluded text files share only a path mention,
  and the Model API reader confines paths to the workspace. Picker reads are
  bounded only by host memory even if the file grows during the read. A native
  picker still open after New Conversation or sign-out cannot add an old file
  or mention to the new draft. Model API text,
  image and PDF reads use the checked canonical workspace target if a link
  changes after confinement. Host file I/O also rejects an observed change
  to that checked path when a parent directory becomes a junction after the
  first check; paid image output reservations recheck before fill and cleanup.
  Replayed requests keep newer media within the provider's per-request image
  budget, announcing when older media is omitted from the request.
  Paste/drop checks the first 1 KiB of image-labelled files: a PDF named
  `.png` or `.txt` takes the PDF media type at any size, and a real image is
  taken at any size the message transport carries. The check is discarded
  if the conversation changes before it finishes. Plain text clipboard content
  keeps its normal paste behavior; text-named files without clipboard text are
  probed and ignored when they are not PDFs. Private names are refused first.
  A PDF whose page tree cannot be counted without ambiguity still weighs all
  50 image slots when a request is packed against the provider's budget,
  including when comments, escaped names or indirect `/Count` or `/Type`
  references obscure the real tree beside a visible decoy.
  The original attachments remain in local history. A batch of Model API
  `read_file` tool calls uses the same media cap; a file over that batch cap
  gets a failed tool result before its bytes are retained. PDF and image
  tool rows use the installed panel language and number format; the model
  receives its English result.
- **Multimodal integration status (M105).** The picker recognizes video and
  audio; paste/drop sends approved host URI tokens without reading their bytes
  in the browser. A bytes-only audio/video paste is refused. On the Muse Spark
  1.2 and 1.3 contributor models, a video (mp4 or mov) goes to Meta's Files API
  once, with a seven-day expiry, and later turns replay its file id. It can be
  attached in the panel (picker, drop, paste), through ACP (`/attach`, resource
  links, embedded media) and with `exec --attach`, or read by the model with
  `read_file`. Other models refuse video with the reason. Attaching asks once
  per conversation on a contributor model (Send, Use the Standard model,
  Remove), and always for a screen recording; the ACP agent takes
  `--allow-contributor-models` as that consent. Muse Spark 1.3 ignores a
  video's soundtrack; 1.2 hears it, according to the recorded captures. On
  1.3 the sound is transcribed by [Muse Voice](#paid-features) ($0.18 per audio
  hour, asked first with the price and the shared daily budget, reserved on
  that budget and any conversation cap, counted on the tally) where a trusted
  converter can extract it, and the transcript goes beside the video;
  declining sends the video without its sound, and so does a machine with no
  converter. Standalone Meta audio is never sent as audio, because the capture
  found it silently ignored: a WAV or MP3 is attached only while Muse Voice is
  on (`--muse-voice` for the ACP agent) and becomes its transcript. A 16 or
  24 kHz mono 16-bit WAV is sent as it is; anything else converts first.
  `exec` has no Muse Voice and explicitly refuses standalone audio. ACP
  linked audio and embedded contract WAV are transcribed with `--muse-voice`.
  `museSpark.mediaAudioAction` selects `transcribe` or `sendAudio` in VS Code.
  `sendAudio` is refused on captured Meta models, which ignore standalone
  audio; it never falls back to transcription.
  The converter is the machine's configured `ffmpeg`
  (`museSpark.mediaConverterPath`, or `mediaConverterPath` in the agent's
  `settings.json`), which must pass the trusted-path check or is refused with
  the reason, else a documented install (Program Files or winget on Windows,
  Homebrew or MacPorts on macOS, `/usr/bin` or `/usr/local/bin` on Linux).
  `PATH` is never searched and launcher shims are refused. Conversion runs on
  Linux (memory watched through `/proc`) and Windows (in a kernel job with a
  memory cap, in VS Code and the runtime) and macOS (memory read through `ps`
  for that encoder alone), in a fresh owner-only folder inside a private root
  in the host's own storage, never a shared temporary folder.
  **Attach Screen Recording…** and ACP `/record` require an installed recorder
  binding and otherwise explain that recording is unavailable. **Attach Latest
  Screen Recording** can inspect an existing Linux recording, but admission
  still requires the media bindings. Remote windows need the companion route,
  whose server is pending M104. The Windows VM has no working direct-capture
  receipt. `mediaMaxUploadMiB` caps an upload only when set (0, the default,
  opens any size). Uploads carry
  `mediaUploadExpiryDays` (seven days by default; a whole number of days of
  1 or more is honoured as set); releasing the last
  session that refers to an upload deletes it at once, however young.
  Deleting a session, or the `cleanupPeriodDays` purge, releases its
  uploads the same way; only orphans no release ever saw wait out the
  provider expiry. **Delete Uploaded Files…** lists the account ledger
  and deletes the chosen files early (ACP `/uploads`, same); a file another
  session still uses is never deleted. These commands do not establish
  provider/editor certification.

  | Backend/model                                | Images and PDFs                                                                                                                                                                                                                           | Video                                                                                                                                                                                               | Standalone audio                                                                          |
  | -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
  | Model API, current production binding        | Inline; on contributor models every image (attached, read or from an MCP tool) is priced at the calibrated bound. No PDF page rate exists: an uncapped PDF counts its bytes, a capped one is refused. Models without captures count bytes | Attached (panel, ACP, `exec --attach`) or `read_file` mp4/mov on the 1.2/1.3 contributor models (Files upload, id replay); 1.3's soundtrack transcribed by Muse Voice where a converter extracts it | WAV/MP3 transcribed by Muse Voice (paid, asked first) while it is on; never sent as audio |
  | Muse Code                                    | Existing image path; established document rules                                                                                                                                                                                           | Off: U16/MSP capture pending                                                                                                                                                                        | Off: needs captured Model API route                                                       |
  | Gemini / OpenAI-compatible and other vendors | Their future captured capability record                                                                                                                                                                                                   | Off: vendor captures pending                                                                                                                                                                        | Off: captured capability/codec pending                                                    |

  Lane V bound these in production: attach tokens with a part-to-source
  registry, Muse Voice's transcription POST, the trusted converter, the paid
  consent and reserve adapters, and the ACP and exec media port.

  Portable core and editor adapters have fake-based tests. Installed-editor,
  native recording and live provider receipts remain open in
  [M105 certification](docs/certification/m105.md).

- A path with a space, `#` or `"` is written in quotes,
  `@"my notes/a b.md"#5-10`, and the menu searches what you type after `@"`.
- The model pill reads `model effort` (effort tiers Minimal to Ultra, each
  model offering the tiers it serves); the mode button opens the Modes menu;
  the microphone dictates.
- The **context meter** is a ring beside the mode button that fills
  clockwise with the share of the context window used, the whole percent
  inside it: rounded down, "<1" under one percent, "100" once the window is
  full or exceeded. From 70 % the ring takes the warning colour and from
  90 % the error colour; the number always carries the value. Its name and
  tooltip give the tokens used and the window, the pressure word the
  backend reports, and say when the window is exceeded. Click it to compact
  now. A backend that has not reported a window shows no meter.
  On the Model API backend, `/compact` builds a structured summary with the
  exact open tasks and file paths, and keeps recent whole turns verbatim
  (up to roughly 20,000 tokens, scaled down for smaller model windows).
  Repeated compaction without new work makes no model call. Empty or
  incomplete summaries leave the conversation as it was; transient stream
  failures use the same bounded retries as a reply. Where the model supports
  keeping tools with history, compaction retains the last request's cached
  prefix. A requested tool is discarded and retried without tools; no
  compaction tool executes. Paid hosted-search requests use that tool-less
  path directly. Input is rebuilt from the current replay, so Stop's removed
  media stays removed. File lists include only successful operations and the
  arguments actually used after hooks. Model changes during hooks resolve the
  new window and capabilities before dispatch. ACP editors and the headless
  runtime recognize an exact `/compact` prompt through this same session core;
  an empty headless session returns a no-op without a model call (exec reports
  `incomplete`, exit 8, with `no_compactable_history` because there is no model
  response to certify).
- **Stop** turns red on hover and keyboard focus; in the high-contrast
  themes its icon and border take the error colour instead.
- Every row of the palette and the `/` list has a one-sentence tip, as its
  tooltip and its accessible description. A skill's tip is its own
  description, or "Run the _name_ skill." when it has none.

**`/`: the palette and the slash commands.** A `/` on an empty prompt stays
in the box and shows the palette above it; the `/` button opens the same
palette with a filter box of its own. Its groups:

- **Context:** attach, mention, clear, resume, new and remove worktree, and
  Continue a Claude Code or Codex session (CLI backend).
- **Git and pull requests:** commit, push, open a pull request, and open a
  pull request in a conversation.
- **Model:** switch model, effort (Left and Right step it), thinking. Effort dots and
  keyboard selection follow the served catalogue when present; unfamiliar
  tiers are disabled. ACP and headless runs admit the same selectable tiers.
- **Customize:** permission mode, Focus view, Send with Ctrl+Enter, MCP
  servers, hooks, memory, settings, keybindings.
- **Account & Usage** (with the paid features' toggles where the backend can
  use them), **Skills** (the session's own, plus Manage and Import on the CLI
  backend), **Slash Commands**, **Review** (the review presets and the review
  pane) and **Support**.

Type a letter after the `/` and the palette gives way to a flat list of slash
commands narrowed as you type: `/agents`, `/changes`, `/clear`, `/compact`,
`/config`, `/cost`, `/export`, `/goal`, `/handoff`, `/hooks`, `/logout`, `/mcp`,
`/legal`, `/memory`, `/model`, `/permissions`, `/playback`, `/resume`, `/review`,
`/security-review`, `/usage`, `/loop` (Model API backend),
and the session's skills. Names that start with your letters come first. Up
and Down move, `Enter` runs a command (a skill, `/goal`, `/review` or `/handoff`
is completed so you can add what follows it), `Tab` completes the name and
`Esc` closes the list. With nothing matching, `Enter` sends the text as it is.

**Transcript.**

- Replies render as GitHub-flavoured markdown with highlighted code and
  **Copy**, **Insert at Cursor** and **Apply** on every block (an imported
  conversation's blocks carry **Copy** only); a finished
  reply's ⋯ menu has **Copy Response** (the ⋯ shows a check for a moment
  after) and **Reply to This Output**. A relative link in a reply
  (`src/parser.ts#L12`) opens that workspace file at those lines.
- Tool rows show the diff or the command and its output from the start;
  read rows open on click, and a chevron marks the rows that open. A shell
  row's IN and OUT are one bordered block split by a rule, each part showing
  five lines (and at most 2,000 characters) with its own **Show More**; your
  own `!` commands look the same. Other outputs show 12 lines or 2,000
  characters, with **Show More**. A backgrounded call carries a
  "background" badge.
- **Steps fold under what they did.** A run of two or more finished steps
  (tool and reasoning rows with nothing between them) folds into one
  summary row, such as "Edited 2 files, ran a command, and read 3 files",
  which opens in place. Files count once however often they were touched.
  A failure is named in the summary, with its red dot; a step waiting on
  you never folds, and a running one stays below the summary until it
  finishes. **Focus View** (`Ctrl+Alt+F`) folds every step that is not
  waiting, under the same summary.
- While Muse works, the status line shows a small looping circle-pattern
  mark, the verb, and a heartbeat trace centred in the chat (hidden below
  260 px). With reduced motion both stand still.
- **Message times.** Hover a message or move the keyboard into it to see
  when it was sent or received, at the card's corner: the time alone for
  today, otherwise the date and time, in the display language; its tooltip
  gives the full date and time. "Today" is judged when the card is shown,
  so a card left open past midnight keeps its time and its tooltip names
  the day. Tab reaches every card's time: through the card's ⋯, or, on a
  card with no ⋯ (an imported message, a reply still streaming), through
  the time itself. Muse Code's times are its own recorded ones (live and
  in History). The Model API stores a time with each message and reply from
  this release on, so a conversation saved before shows none; a time is
  never guessed. A card you just sent shows the moment you sent it until
  the backend's time arrives.
  During a turn, edit rows keep their visible diff or written content;
  their stored patch loads when you reopen the row or the turn ends.
  Turn end also retries an open row whose patch read failed.
- The path of an edit or read row opens the file with the changed lines
  selected. Click a tool's output to open it in a read-only editor tab (a
  stored output in full, up to 16 MiB); **Click to expand** on an edit diff
  opens VS Code's diff editor (the file side is editable).
- Thinking rows stream their summary while the model thinks and end as
  "Thought for Ns" (a resumed conversation's read "Thought").
- Each actionable message, reply, tool output or restore notice has one **More
  Actions** (⋯) button, revealed on hover or keyboard focus and always visible
  on touch screens. Right-click its row, or press Shift+F10 / the Menu key,
  to open the same radial menu: each action is one crisp blue pill, its icon
  then its name, every pill the same size, in a fan beside the pointer or
  the ⋯ and inside the panel. Arrow keys move, Home/End go to the first and last,
  Enter or Space picks. A message's menu has **Fork Conversation**
  and a **Rewind** pill that opens a second burst of the rewind and restore
  choices; Escape returns from that burst first, then closes the menu and
  returns focus to ⋯. An edit row's menu has **Open Output**, **Review** (the
  diff editor) and **Revert**: it asks first, then puts back that one edit's
  lines, leaving (and naming) a file whose lines changed since; it is not
  offered while a turn runs. A reply has no Retry (a resent prompt would run
  its tools a second time): **Rewind Conversation to Here** on the prompt's
  card puts the prompt back to send again. With text selected in a row,
  right-clicking that row opens the highlighted-text menu at its ⋯ button.
  A row without an opener uses the pointer. Both bursts keep 6 px between
  pills and a shallow arc close to the opener, centred on it when there is
  room and shifted whole at a panel edge. Pill width is limited by the room
  beside the opener, keeping it clear even in a narrow panel; long labels
  end in an ellipsis with their full tooltip. Every element-anchored menu follows its ⋯ button during scrolling,
  panel resizing and content reflow, and closes if the button leaves the
  visible panel or is removed. Hover and pressed decoration stays inside
  each pill; neighbouring keyboard focus rings retain at least 2 px clearance.
- A reply's ⋯ menu has **Reply to This Output**: the next message carries
  that output (up to 8,000 characters) to the agent as context. Highlight any text in the chat and
  right-click it for **Copy**, **Ask About This** or **Comment on This**; the
  passage, its author and your intent travel with the message. The composer
  shows a chip for either; × drops it.
  The highlighted-text menu fans into the same labelled pills, fitting panels
  as narrow as 320 px. Every pill is the same size; a label longer than its
  pill ends in an ellipsis, with the whole label in its tooltip. Arrow keys
  move between actions, Home/End select the first/last, Enter/Space choose,
  and Escape closes and returns focus. Reduced motion shows the pills in
  place, without their scale-in; forced colors uses bordered pills.
- Approval cards carry the backend's choices: on Muse Code the CLI's own
  (Allow once, Always allow in this workspace or Allow for this session,
  Reject), on the Model API Allow once, Always allow in this session and
  Reject; Reject takes optional feedback;
  multi-step shell lines are approved one step at a time.
  - **The card is docked** just above the message box while it waits, in
    view wherever you have scrolled. Its row in the conversation says it is
    waiting, then shows the decision.
  - **Several approvals** are taken in the order Muse asked: the oldest is
    docked, with a count of how many wait.
  - **Focus** moves to an arriving card unless you are typing; it is
    announced either way.
  - **Each step takes one decision.** The card locks at your first click and
    stays locked until Muse Code answers. A step that moved on before your
    choice arrived shows the step Muse Code now waits on, and says so on the
    card.
- If Stop follows a choice immediately, it waits for that decision and
  rejects the next waiting step before stopping the turn. Panels showing
  the same session share the decision's result.
- A Muse Code replay fault offers **Restart Now**, which restarts Muse
  Code and preserves running Model API conversations. A fault notice's
  recovery buttons can be used once, including after the panel is restored;
  **New Conversation** in the header remains available.
- Question cards stack radio buttons for one answer and checkboxes for
  several, put multiple questions on tabs, offer **Other** beside the options
  (a question without options is a text box), and keep
  **Submit** greyed until every question has an answer; **Cancel** declines
  the prompt, and **Explain Instead** answers in your own words (up to 500
  characters) rather than choosing, so the agent reads it and decides again.
- The transcript follows new entries while you are at the end; scrolled up,
  it holds still and **New Messages** jumps to the newest. The agent's task
  list pins above the composer, and the composer shows how much of the
  context window is used.
- **The diff tally.** Once the conversation has edited a file, a row above
  the goal, schedule and task panes reads, for example, "8 files changed
  +313 −96": the edit rows' own line counts added up, each file counted
  once. It is a sum of this conversation's edits, not `git diff`: changes
  made by shell commands or by you are not counted, as its tooltip says.
  The added and removed numbers use the editor's git-decoration colours.
  Its **Review** button opens the review pane on the same edits, as
  **Review This Conversation’s Changes** (`/changes`) does.

**Edits and rewind.** Muse applies in-workspace edits as it goes, so review
comes after: the edit row shows the diff, its path opens the file at the
change, and **Click to expand** opens the diff editor. One edit can be
undone from its row's ⋯ menu (**Revert**). To undo more, use the ⋯ menu on
any sent message (or right-click it):

- **Fork Conversation**.
- **Restore Files to Here** (a message whose turn has a checkpoint, in a
  connected Model API session) undoes the model's own file-tool edits from
  that turn on, while each file still holds exactly what the model left;
  commands, hooks, MCP tools, your edits and other windows' writes are never
  undone. It asks first, then says what it
  restored and names every file it left as it is. See **Turn checkpoints**
  below.
- **Rewind Conversation and Restore Files** does both, after one
  confirmation that names both: it checks the conversation can be rewound,
  restores the files, then rewinds the conversation below. When a file was
  left short (unsaved, changed since, could not be changed) the conversation
  stays as it is, and the panel says so.
- **Rewind Conversation to Here** starts a branch before that message and
  puts its prompt back in the composer. The original conversation stays in
  History. Images return when the backend still has their bytes; the panel
  warns if it cannot restore one. A Model API conversation cannot be rewound
  before its latest compaction. A rewind queued for a session the tab has since
  left is ignored. Messages steered into one turn use the last earlier turn as
  their branch point; if none exists, the conversation rewind choice is hidden.
  Wait for the selected turn to finish before rewinding its conversation.
  A just-sent Model API image can be restored before History is reopened.
  Conversation rewind is hidden for each PDF or named text file card because
  its bytes cannot be restored reliably on every backend and History path;
  an earlier text-only card in the same turn keeps its rewind choice. A
  request made outside the menu is checked against the served card and cut
  before the conversation changes.
- **Rewind Code to Here** reverts every edit made after that message, the
  conversation's and its subagents', in the reverse of the order they
  landed. A file the edit created goes to the trash, unless you have added
  to it since, in which case your lines stay.
- **Fork and Rewind** (offered where the turn has no
  checkpoint) is one action: the confirmation, the reverts, then the fork.
  Declining the confirmation does neither.

Both **Rewind Code to Here** and **Restore Files to Here** ask first, each in
its own confirmation.

**Turn checkpoints.** On by default (`museSpark.turnCheckpoints`). **Restore
files to here** undoes the model's own file-tool edits from that message
onward, while each file still holds exactly what the model left. Stored
file restore and **Redo** require a connected Model API session, git on
`PATH`, a trusted workspace and confirmed workspace-process safety. Muse
Code has no stored file restore; its native rewind is separate.

- **What is recorded.** Each write by the Model API's file tools, image
  tools, workspace memory tools and `rename_symbol` records the file's
  bytes before and after. Format on edit is recorded too. This includes
  files ignored by git when those tools write them. No workspace captures
  or ignored-file scans are taken.
- **What a restore does.** The recorded writes from the chosen message
  onward must form an unbroken chain for each file, ending in exactly what
  is on disk now. A restore returns that file to its state before the first
  write, deleting a file the tools created. Files already in that state
  are counted separately and left alone. A file changed between tool
  writes or since the last write is left as it is and named, as is a file
  with unsaved changes or a path reached through a link or junction. Empty
  folders created by the recorded writes are removed when their files are
  removed. Existing files keep their current permission bits; a recreated
  file gets its recorded earlier mode. Restore leaves HEAD, the index,
  branches and the stash alone.
- **What is never undone.** Changes by commands, hooks, MCP tools, your own
  edits and other windows' writes. When commands, hooks or MCP tools ran,
  or background work was alive during those turns, the result says so;
  it does not list or undo their file changes. Check your version control.
  Personal memory outside the workspace is never restored. Edits you make
  in the Memory view, exports, plan saves and other writes made for you by
  the extension are not recorded as model edits.
- **Formatters.** A formatter run by a `PostToolUse` hook or `then_run`
  changes files outside the recorded tool writes and makes those files
  not restorable. **Format on edit** (`museSpark.formatOnEdit`) writes
  through the recorded file-tool path and is restorable.
- **Conversation rewind.** **Rewind Conversation and Restore Files**
  restores first, then branches before the message and returns its prompt
  to the composer. A refused file blocks the conversation rewind; a
  commands note by itself does not. Files already in the earlier state
  do not block it. The original conversation stays in History.
- **Redo.** The result offers **Redo**, which puts back the writes of that
  restore in the same conversation. A later recorded write to a file blocks
  its Redo; other changes are checked against the recorded bytes too. A
  file already at Redo's target is counted as unchanged. Refused files
  stay available for another try. Once all files are restored or unchanged,
  that Redo is spent.
- **Storage and windows.** Records and file bytes stay under this extension
  profile's global storage, `checkpoints/<canonical-root-key>`; windows
  sharing that storage and physical workspace root share the store. The
  shadow git repository holds objects and compare-and-swap records, and
  each window has a durable write journal. Nothing is written into the
  workspace's `.git`, and copies are not sent anywhere. Only one restore
  or Redo runs at a time; while any turn runs, file restoration is refused.
  Native processes and windows whose safety cannot be proved also block
  it. If another window runs an older Muse Spark version, reload that
  window before restoring. M72 records remain read-only; a range containing
  an older record cannot be restored, and M72 restores cannot be redone.
- **Incomplete records and caps.** A range with missing turn records or
  incomplete edits is refused; this can follow a reload or crash during an
  edit, a recording failure or a turn run with checkpoints off. A file over
  16 MiB or whose earlier bytes exceeded the per-turn copy budget is not
  restorable and is named. Exceeding the per-turn write-record budget makes
  the range incomplete. A journal write that fails, including on a full
  disk, refuses the tool's write before it changes the file. Oldest whole
  records, their journal data and copies are removed by conversation
  sequence; archiving hides the conversation's records from other windows.
  Small identity records keep retired owners and sequence numbers distinct
  from unexplained missing records. Shared journals keep their metadata until
  their instance's units are all retired. Cleanup sweeps unreferenced copies,
  including failed writes with no journal intent, after a one-hour grace period
  while no writer is live. Each pass is bounded and resumes on the next pass.
  Ordinary sends and trusted startup recover abandoned cleanup reservations;
  live or uncertain owners remain protected.
- **Off.** No new turns are recorded with `museSpark.turnCheckpoints` off
  or in Restricted Mode. A turn that started recording keeps recording
  until it ends, even if the setting is switched off. A restore range
  containing a turn that ran without recording is refused.
  A child keeps its spawning turn's decision across reloads. A historical
  child whose decision is unknown does not run. Redo checks later transcript
  turns too; missing history or a historical batch without a recorded
  transcript boundary refuses the range.
- **Limits.** If someone else writes exactly the bytes the model left,
  restore cannot tell (the ABA limit). Foreign writes in other windows are
  judged by bytes, not their order. The filesystem writer checks again
  immediately before replacing a file, but a change between that final
  comparison and the rename can still be overwritten; the filesystem has
  no conditional rename. See SPEC v3.1, sections 3, 4 and 12, in
  [the M86 design](docs/design/m86-restore-by-tool-writes.md).

**Side chat.** Use **Side Chat** in the header to open a separate Plan-mode
conversation with the completed turns as reference. Its inherited goal is
cleared; the original tab keeps its session, goal and running turn. A delayed
side-chat request is ignored if the original tab has since changed sessions.
On the Model API backend, the side branch keeps Plan mode after reopen,
suppresses local hooks and refuses external MCP tools, including ones their
server labels read only. It also refuses scheduled prompt creation, cancellation
and paid runs before any job claim or Model API request. On the Muse Code
backend, the side branch stays in Plan mode and the panel refuses every
approval it raises — answered with the card's own rejection, or, when the
card has to be shown, by refusing any approving click on it — so the branch
cannot approve a write. Writes the CLI's own project and session allow rules
already cover still run without asking;
review those rules before treating that branch as strictly read only. Close the side
tab to return to the main one; its branch stays in History. It uses the
selected backend's normal model allowance or key billing; it does not route
Model API calls through a Muse subscription. In a side chat, `Shift+Tab`
moves keyboard focus normally because its permission mode is fixed. A side
panel's History shows only its own side branches; the same boundary applies
when the window reloads.

Each edit is undone only where its own lines (the changed lines and the few
around them) are still exactly as the edit left them. If you added or
removed lines above them since, they are found where they moved to, as long
as they appear in exactly one place. An edit whose lines you changed, or that
could match more than one place, is left alone and says why, rather than
guessed at; your other changes to the file are kept. A file's BOM and line
breaks survive both.

**Unsaved editors.** Muse reads and edits the files on disk. With
`museSpark.autosave` on (the default) every message saves your editors
first; with it off the panel names the files whose unsaved changes Muse will
not see. On the Model API backend the file tools also refuse a file an
editor holds unsaved changes to, keep a file's BOM, line breaks and final
line break, refuse files that are not UTF-8 text rather than rewrite them,
and replace an existing file with `write_file` only after reading it (as
Claude Code does). A linked path checks both its requested and canonical
editor locations for unsaved changes.

**History.** The clock icon lists the workspace's conversations by day with
search, resume (full transcript), archive and **Show Archived**. Archive with
the row's × or, while the search box is empty, `Delete` on the highlighted
row, which also restores an archived one. Sessions idle for
`archiveInactiveSessions` days are hidden, not deleted. Click the header's
title to rename the conversation. A hidden panel shows a dot when Muse
finished or needs a decision.

**Export.** `/export` (or **Muse Spark: Export Conversation**) saves the
conversation as Markdown where you choose: messages, thinking, and tool calls
with their arguments and visible output. Your `!` commands include an exit
code or termination signal when Muse Code reports one. On the CLI backend **Export session
log…** also saves Muse Code's own JSON record of the session (`muse
export`), which includes everything, stored outputs too, as a raw backend
record. Accepted prompts can therefore retain secrets in that native log;
Markdown and portable JSON exports remove recognized credentials. The native
log needs a folder on this machine. An export asked for while a reply runs is refused until it
finishes, and a conversation too long for Muse Code to replay is pointed to
the session log.

**Export, import and share a session.** **Export Session as JSON…** (on
either backend) writes the conversation as a portable file: the same history
the Markdown export holds, without stored outputs, patches or anything that
belongs to the running session. Credentials of a known shape and the key
digest are removed from every string, item ids and error labels included:
API keys and tokens of common services (Meta, GitHub, GitLab, npm, Google,
AWS, Slack, Stripe-style keys, Muse Gadgets SDK tokens), bearer and basic credentials, JSON Web
Tokens, private keys, credentials in a URL, and secrets named by their key
(`PASSWORD=`, `"api_key": …`, `~/.aws/credentials` lines, an Azure
`AccountKey=`). A secret in any other shape is not recognised and stays, so
read the preview before you share the file. Ordinary UUIDs and protocol
words stay unchanged. Paths (your workspace and home folders wherever they
appear, spaces and all, and any other absolute path or `file://` link, in
any script, to its first space) and account ids
(e-mail addresses) are redacted by default. The redacted file opens read-only in the editor first,
with how much was redacted; nothing is written until you choose **Save
redacted…** or **Save Without Redaction…**. **Muse Spark: Import Session**
resumes such a file as a new conversation on the Model API backend, on your
own model: the file never picks one. It starts in a mode that asks: the
panel's current mode when that is Manual or Plan, otherwise Manual (or Plan
when that is your initial mode, `museSpark.initialPermissionMode`), and
does so every time the conversation is opened again, forked or restored;
only your own mode change relaxes it. A plan written in such a conversation
is untrusted as a plan file is: **Implement in a Fresh Conversation** starts
it in Manual (or Plan) too. It drops session rules, goals,
schedules, todos and patches, and the model reads each imported turn as
untrusted data in a message of yours, never as its own replies or tool calls.
A file whose turns hold more text than the model's documented context window
(counted high, one token per UTF-8 byte) is refused before the import is
confirmed, with both sizes named; it can still be opened as a share file.
The panel offers Copy only on such a conversation's code blocks, never
Insert or Apply, as in a share file.
The ACP agent also applies this safe start to stored sessions marked imported
before advertising their mode or replaying history.
**Muse Spark: Open Share File** reads such a file read-only in the panel:
links and Copy work, code blocks have no Insert or Apply, and nothing in it
reaches a session. It shows 200 items at a time, with **Show More** for the
next, and an item that cannot be rendered says so in its place while the
rest of the file still shows. A file is refused whole if it is another
format or a newer version, or holds any field this version does not know.
At 320 px too, Tab reaches Close, Copy, scrollable code and Show more,
with the theme's focus border; Escape closes the view and focuses the composer.
For a local visual check, `npm run ui:look -- share` renders the scene
from the built webview into `temp/ui-look/`.
The picker reads a local `file:` URI on the extension host through one
checked descriptor, whole at any size and at any transcript item count.
Other file providers are explicitly refused because this
reader cannot bound their allocations.
Validation notices use localized refusals: JSON parser snippets are never
shown, and reported field names are scrubbed before their bounded display.
Nothing is ever uploaded: sharing is a file on your disk.

**Your own shell commands.** Start a message with `!` to run it as a shell
command in the workspace instead of sending it to the agent, as Muse Code's
`!` does: `!git status`. The prompt switches to the editor's font and says
**Shell**; the command runs at once, outside any turn (also while a reply
runs), and gets its own row: **You Ran** with the command, its exit code
and run time, and what it printed, which opens whole in an editor tab. The
agent sees the command and its output with your next message. No approval
card asks first, since you typed it, whatever the permission mode; nothing
runs while the workspace is in Restricted Mode, and a command that could not
run comes back to the prompt with the reason. On Muse Code it runs through
the CLI's own shell and sandbox (a missing Windows sandbox offers the setup,
as the shell tool does); on the Model API backend it runs through the shell
tool's runner, for ten minutes at most, and its row has a **Stop**. There it
is checked once more at its real start (your Stop, the workspace's trust, the
conversation and the window still standing); a command refused at that point
says **The command did not run**, and the agent is told nothing about it.
While a Model API command is still running, another surface sharing that
session shows its row and can stop it. A session loaded in another VS Code
window shows the saved row as interrupted, since that window cannot
control the original runner.

**Background work.** A shell command the agent is waiting on can go on in the
background while the agent carries on: **Move to Background** on its row, or
`Ctrl+B` (also on a Mac) while the Muse panel has focus and its conversation
runs one; VS Code's
own `Ctrl+B` (the sidebar) works as usual otherwise, including while a shell
permission card waits for your answer. A background command
keeps running after its turn ends, marked "background", with **Stop** on its
row; the header pill counts the ones still running, and the Agent map lists
every background task with its own **Stop** and a **Stop All** (also
**Muse Spark: Stop Background Tasks**). On Muse Code these are the CLI's own
`task/background`, `task/stop` and `task/stopAll`, and Muse Code tells the
agent what the command printed when it ends. On the Model API backend the
agent is answered at once that the command moved; it then runs without its
time limit until it ends or you stop it, and what it printed reaches the
agent with its next request (no model call is made for it on its own).
When the last surface leaves a conversation, its remaining background
commands are stopped; another open surface keeps them running. A resumed
conversation restores `Ctrl+B` for a shell command still in the foreground.
A second surface sharing a live Model API session also shows its running
foreground command and can move it with `Ctrl+B`.
If that shell is still awaiting permission, the second surface shows the
same card and leaves `Ctrl+B` to VS Code until approval resolves.
A fork has no running commands from its source; it carries the ending or
lost-output context into the agent's next request for any inherited task.

**Subagents.** When either backend spawns subagents they appear as rows and
an **N agents** pill in the header opens the **Agent Map** (also `/agents`):
this conversation, its agents with role, objective, status, duration and
tokens, the background tasks, and each agent's own transcript.

- Muse Code hides its subagent tools unless `run.subagent_delegation_mode` is
  `"auto"` in its settings file (`~/.config/muse/settings.json`, or under
  `$XDG_CONFIG_HOME`). The map says so and opens the file for you; the
  extension never edits it.
- Muse Code gates `subagent_spawn` behind an approval: in Manual mode the
  card appears (Allow once / Allow for this session); Plan mode refuses it.
- An agent's own replies and tool calls stay in its transcript in the map,
  and the map's details offer the controls Muse Code provides: Interrupt and
  Stop while it runs, a note to it, Resume, Close, and a follow-up task once
  its result is ready. A ready result can be marked read; a closed agent can
  be reopened on the Model API backend. Muse Code's Reopen and Mark result
  read controls wait for a live capture of their accepted MSP commands;
  its captured Interrupt, Stop, Resume and Close controls remain available.
- On the Model API backend, the agent can spawn child sessions at once with
  no limit of their own (`museSpark.subagentMaxConcurrent`: no limit unless
  you set one — 0, the default, starts every subagent at once, and a set
  value is honoured as set; machine-scoped, read when a conversation
  starts); more wait in order. A child has its own
  conversation and the same workspace tools and approvals, but cannot spawn
  again or ask you a question. Children share the workspace and use your
  Model API key; their tokens count in the conversation's usage. Paid
  subagents are available by default. Each new child task asks with the published
  rates and shared daily budget before it starts, including in
  Bypass mode, unless you allowed subagents always in this workspace (a child on another model still asks). Plan refuses the task. A spawn that would start no child asks
  nothing: one asking for worktree isolation, or one reusing
  an earlier spawn's command id for a different task is refused first, and a
  retry of the same spawn under its command id answers with that child.
  One approval covers the task until it ends or is stopped: every actual
  response request, including retries and tool rounds, is tallied as it goes
  at the published rates the card names. A running note uses
  that same grant; a follow-up or reopen needs a new grant, asked for
  unless subagents are allowed always in this workspace. This is
  billed per request, not a dollar limit. Failed requests without a usage report
  appear as unknown cost in Account & usage. A resumed child whose queued
  notes survived a window restart shows those notes in its fresh approval
  before they run. Stopping a
  queued child drops its unsent notes; reopening it starts from its retained
  objective without those canceled notes. A second panel joining during a
  child's pending tool approval sees the same card. Child tokens spent on an
  active goal count against that goal's budget; a replacement goal does not
  inherit an earlier child's cost.

**Workflows.** Muse Code can run a multi-agent workflow: a short script,
written by the model for the task or saved in Muse Code beforehand, that
starts child agents, up to 1,000 over a run, each making its own model
calls on your subscription. The **Workflow** row shows the inline script
when the model wrote one and says whether the run was launched. It does
not infer a source file for a resumed run; that input shape has not been
captured from Muse Code. The run itself is a card below it that keeps changing after
the reply ends, as the run goes on in the background:

- its captured generated label ("Written for this task"), or the entry ID or
  fallback text Muse Code sent for another run, plus its status,
  how many agents, their tokens, and what started it;
- each agent with its label, state (queued, running, completed, failed…),
  attempt, time and tokens;
- a status Muse Code adds later shown in its own words with a neutral mark;
- the result the run returned, or the failure it reported;
- The run and its agents are read-only in this version. Cancel, Skip and
  Retry will need a live capture of accepted Muse Code commands before the
  panel can offer them.

The token figure is the panel's sum of the latest usage reported for each
agent row. It is not a billed total for a run with retries; use Muse Code's
subscription usage for that. A reload of the same session keeps child labels
and usage the panel saved earlier; without that saved state, Muse Code's final
history item may omit those details.

The header's **N agents** pill counts workflow agents too, and the Agent
map lists the runs with the same read-only cards. The map also says how Muse Code
is set to start workflows, from `run.workflow_trigger_mode` in its settings
file (`auto`, its default: the model may start one for large work, and
starts one when you ask; `explicit`: only when you ask; `off`: no workflow
tool), with the file a click away; the extension never edits it. Pausing
and resuming a run are Muse Code's terminal UI's alone (`/workflows`), and a
workflow agent keeps no transcript of its own to open. The Model API
backend runs no workflows.

**Account & Usage** (`/usage`, `/cost`) is a modal over the transcript:

- **Account:** auth method, plan, backend, Muse Code version and model.
- **Usage (Muse Code):** the subscription's current window and week. Muse
  Code reports them only after a reply. The modal reads the latest report
  from the signed-in CLI when opened; it does not use an account-agnostic
  snapshot after a host restart or sign-out. Countdowns update each minute
  while the modal is open. Once a reported reset has passed, that row waits
  for a fresh Muse Code report instead of showing an expired percentage or
  reset countdown. Each observation is dated "as of". The numbers are the
  CLI's account-level percentages and reset times: changing the selected
  model does not create a separate local quota or reset calculation, and an
  opaque plan ID is shown as "Muse Code subscription". Personal Muse
  Power/Maximum plan grants are separate from this CLI usage report.
- **This conversation:** token totals (on Muse Code, prompt tokens as it
  counts them once). On the Model API also the cached tokens, the cache-hit
  rate, what the cache saved in dollars, and a dollar estimate from Meta's
  published per-token prices (standard versus contributor tier, read
  2026-09-26; the dev.meta.ai dashboard is the bill).
- **What's contributing to your usage**, over the last day or week, read from
  the Muse Code CLI's trace logs on this machine: the share of model attempts
  from Muse's reminder agents (which run after every reply), from subagents,
  and from sessions active for 8+ hours. Approximate, this machine only.

**Prompt caching.** The Model API backend sends a stable key for requests
that share a model, instructions and tools, so repeated prefixes can be
billed at the cached rate; the CLI caches on its own. The retention setting
asks Meta for its shorter in-memory default, or up to 24 hours when you
choose that machine-scoped setting. Either is a hint rather than a guaranteed
lifetime. The modal shows the cache-hit
rate instead of a "warm for N minutes" countdown.

**Awareness and budgets.**

- **Notifications.** While the VS Code window is unfocused, a VS Code
  notification tells you when a turn of a minute or more ends, or when a
  turn waits for your approval or answer; **Show Conversation** brings it
  into view. Nothing shows while the window is focused, and a notice two
  panels on one conversation both see shows once. Turn them off with
  `museSpark.notifyOnBackgroundTurn`. VS Code gives extensions no
  operating-system notification, so the notice waits in VS Code's corner
  until you come back.
- **Tokens and cost per reply** (Model API, on by default):
  `museSpark.modelApiReplyUsage` prints the input and output tokens and the
  dollar estimate under each reply. A line covers every request since the
  previous line in that turn, tool steps included, so a turn's lines add up
  to the turn's estimated cost. The line labels dollars estimated; it is
  not a provider billing receipt. An unfamiliar model uses a fallback
  estimate with an unverified price and cannot use a spend cap. Muse Code reports no per-reply totals on its protocol,
  so its replies never carry one.
- **A session budget** (Model API): `museSpark.modelApiSessionBudgetUsd`
  is a limit you set on what each conversation may spend, in dollars at the
  model's list prices (`0`, the default, is no limit). With no limit there
  is no spending check at all on the request path. With one, the
  conversation keeps a running total in memory, added to after each call
  from the usage the provider reported (a child task's, an Auto review's, a
  hook model's and returned search fees included) and saved with the
  conversation after the call, so a resume continues from it. Before each
  request its input is estimated high (one token per byte of what it sends,
  so an attached image or file counts at its encoded size) and
  `max_output_tokens` is lowered so input plus output fits what is left. A
  request whose smallest estimate would pass the limit is not sent, and the
  turn stops and says so in plain words; a reply that used all the output
  the limit left is marked as possibly cut short, and the transcript shows
  what each turn cost against the limit. Once what is left no longer fits a
  request like the last one, the conversation warns you once.
  Each request is priced at the model it was sent to, and what the conversation spent is
  saved as it is spent, even while a call waits for your approval, so a
  reload cannot forget it. A shared spend journal covers hosts opening the
  same account-owned conversation from the same storage directory. Each
  request publishes its own durable liability before HTTP; stale session
  saves cannot erase another host's charge. A capped request needs working
  session storage. If a stop, model, goal,
  key, budget, workspace trust or paid permission changes while the reservation
  is saved, final admission refuses the request and releases its nonsent
  reservation. A sent request whose usage is unknown keeps its whole with its model and outcome in Account & usage.
  reservation, including after a crash or a response timeout. This is
  reserved possible spending, not a claim that Meta billed that amount.
  Explicit 400 or 429 refusals before any response began release it.
  Capped responses do not automatically retry an ambiguous transport or
  server failure under the same allowance; send a new prompt for a fresh
  admission. Explicit rate-limit refusals may retry. With the cap off,
  the normal response retry policy still applies.
  A request begun with no cap still marks its possible spending before
  sending when shared session storage is available. Another window with a
  cap waits for that request's verified usage; a known settlement clears
  this temporary uncertainty. An earlier ambiguous retry or unknown model
  price cannot be certified by the final successful reply, so that history
  needs a new conversation before it can use a cap. Uncapped requests without
  session storage keep their normal behavior and cannot share persisted
  spending. A provided spend journal that cannot be read or saved blocks
  new requests; repair the storage and reopen the conversation.
  Paid subagent requests have their own consent and request ceiling. Their
  reported cost counts toward the conversation, but they are not reserved
  against the parent's cap and can take it past that cap. Each task keeps its
  own paid confirmation, unless subagents are allowed always in this
  workspace. Image generation reserves its published flat
  fee before buying the image and settles it even if saving the image fails.
  Web search is unavailable while a cap is active: no hard bound on its
  billed query count has been captured. With the cap off, its normal paid
  consent applies and reported search fees count in saved spending.
  Muse Voice works with a finite conversation cap: each recording reserves
  three minutes plus 80 ms of tail headroom at $0.18 per audio hour before
  connecting. The shared daily ledger applies on both backends; on Model API,
  the owned conversation journal also reserves the same bound when present.
  A finite conversation cap requires working session storage. PCM is reframed
  into 80 ms messages on Windows, macOS and Linux; both bytes and elapsed time
  stop recording at three minutes. Each send rechecks budgets, account and
  consent context. Final `audioProcessedMs`, rounded down to whole seconds,
  settles the tariff estimate; silence counts too. Without a final duration,
  the tally uses locally sent whole seconds and the full reservation stays
  uncertain until resolved. An idle stream with no sent audio settles zero.
  With no folder and the conversation cap off, the daily ledger still applies.
  The provider's bill cannot be read back; the dev.meta.ai dashboard is the bill.
  The cap depends on conservative input estimates and the published prices;
  actual token billing can differ from the estimate. Unknown historical
  token spending or paid fees cannot be invented as zero: start a new conversation to use a
  cap on such history. A model without a published price here cannot be
  capped, so its requests are refused while a cap is set. The budget is
  machine-scoped, so a repository cannot set it.
- **Cache Savings** (Model API): Account & usage shows what the prompt
  cache saved in dollars, and its share of the uncached price.

**Diagnostics.** The agent can read the Problems panel through a
`getDiagnostics` tool. On the CLI backend the extension serves it on a
loopback MCP server, bound to `127.0.0.1` with a per-window token and
started when a session first needs it; the same server also carries the
code-intelligence tools, web fetch (in a trusted workspace) and, while paid
images are on, the image tools. On the
Model API backend it runs inside the extension under the same name
(`mcp__ide__getDiagnostics`), as a read in attended ordinary turns. IDE tools
are withheld from Plan, review, side chats, subagents and scheduled turns,
including when only static IDE tools were registered. It reports the workspace's files only (the
first folder), by relative path, each message cut at 1,000 characters, and
past 200 problems a count instead of the rest. VS Code's language servers
report only on files an editor shows, so when the agent asks about one file
that no editor shows, the extension opens it beside your editor as a tab of
its own, without taking focus, waits up to 4 seconds for a first report (10
seconds at most while reports keep arriving), then closes that tab.

**Accessibility.** Every screen the panel shows is checked against WCAG 2.2
AA's automated rules in Light Modern, Dark Modern and both High Contrast
themes on every change.

- Menus and lists work from the keyboard: the palette and History lists are
  Tab stops, the effort row moves with Left and Right, History rows archive
  with `Delete`, and `Esc` closes whatever is open.
- Screen readers hear when Muse finishes, fails or is stopped, when an
  approval or a question arrives, when a tool fails, and when dictation
  starts and stops.
- The operating system's "reduce motion" setting stops every animation.
- Text in right-to-left scripts reads right to left, and with an input
  method `Enter` commits the candidate instead of sending.

## Voice dictation

Tap the microphone to start and again to stop; hold it (or `Ctrl+D` /
`Cmd+D` in the composer, or Space on the focused button) to record while
held. The placeholder reads "Listening…", the mic pulses red, and each phrase
lands at the caret followed by a space. Recognition runs in a small helper
on the operating system's engine on Windows/macOS or offline Whisper tiny.en
on Linux, kept warm for five minutes after a recording. Free recognition
is never billed. A separate paid engine is used only when
you turn on [Muse Voice](#paid-features), the paid Meta service using your
Meta Model API key, even when the conversation uses another provider or a
local model. A missing Meta key produces an explicit notice.

Dictation is off in a remote window (SSH, WSL, containers, tunnels,
Codespaces): the extension runs on the remote machine, which cannot hear
your microphone.

| Platform | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows  | `native/windows/dictate.ps1` under Windows PowerShell 5.1 on the .NET Framework's `System.Speech`, the desktop recogniser that ships with Windows (English always; other languages with Windows speech packs). Audio never leaves the machine. Accuracy is the classic engine's, below Windows 11's voice typing; Windows' Speech Recognition training improves it for your voice.                                                                                                                                                                                                                                                                                            |
| macOS    | `native/darwin/muse-dictate-screen-arm64.app` (Apple Silicon) or `native/darwin/muse-dictate-screen-x64.app` (Intel), each a thin signed bundle whose executable at `Contents/MacOS/muse-dictate` is a Swift helper on Apple's Speech framework, built by CI on a Mac and shipped in the Marketplace package. **Dictation (System Settings > Keyboard) or Siri must be on.** Apple picks on-device recognition when its model is installed, otherwise its servers under Apple's terms at no charge (the helper's `--on-device` flag refuses the servers; the extension does not pass it). See the macOS notes below the table.                                                |
| Linux    | Local x64/arm64: the CPU-only whisper.cpp helper recognizes English offline. The helper is not in the Marketplace package: first press asks once before downloading the helper (~7.6 MB, from the extension's release assets) and the pinned tiny.en model (74 MiB, from Hugging Face) into extension global storage. Audio is captured through PulseAudio or PipeWire's PulseAudio service and held only in bounded memory. `linuxDictationModel=false` stops dictation and removes the helper, the model and partial downloads; turn it on and reload the window to enable it again. Interrupted downloads resume after consent; wrong size or SHA-256 refuses recognition. |

Linux needs a running PulseAudio server or PipeWire's PulseAudio compatibility
service, the system's `libpulse-simple` runtime and a working default microphone.
The release helpers are built on Ubuntu 24.04 and need compatible glibc and
libstdc++ runtimes. The recognizer is English only;
Windows/macOS keep their installed system languages. The helper is built in CI
for x64 and arm64, never compiled on the user's machine; helper binaries and
model weights are excluded from the VSIX. Each release publishes the helper
files as release assets, and the packaged extension embeds their SHA-256
pins, so a download whose bytes do not match its release refuses before
anything runs. A window currently downloading owns
its resumable file; another window reports that it is busy rather than
writing concurrently. A crash leaves resumable bytes and a dead-owner lock
that the next attempt recovers. Refusing or stopping preparation captures no
audio and makes no new request; another microphone press can retry.

Offline or air-gapped install: download the release's twelve `linux-*` helper
assets for your architecture and the pinned model file, and place them in the folder the download
card names (the `dictation-linux` folder inside the extension's global
storage). The next microphone press checks their sizes and SHA-256 digests
exactly as it would a download, and refuses loudly on any mismatch.

This Linux binding covers the local VS Code family. Native composer bindings
for JetBrains, Visual Studio, Eclipse and the companion page remain C-M9-1 /
C-M104-1; Zed, Xcode and ACP/terminal editors (Neovim, Emacs, Sublime) require
that microphone bridge or C-M9-1's recorded exception. Remote workspace
hosts retain the microphone restriction above.

On macOS, two things can stop the helper, and the panel's error says which:

- **A permission.** The first time you dictate, macOS asks for speech
  recognition and the microphone on behalf of the helper itself,
  **muse-dictate**, with its own usage descriptions in the Mac's language
  (they come from the signed bundle's localized resources, as screen
  recording's already do), rather than for Visual
  Studio Code; the grants are managed under System Settings > Privacy &
  Security > Speech Recognition and > Microphone. The helper asks under its
  own name because Visual Studio Code, which starts it, declares no
  speech-recognition purpose
  ([microsoft/vscode#307364](https://github.com/microsoft/vscode/issues/307364)),
  and macOS would refuse VS Code without asking; to do so it disclaims VS
  Code's responsibility with a private macOS call (the one Chromium, Qt and
  Electron use), and where that call is missing it asks as VS Code and the
  panel's error explains the refusal. The helper is ad-hoc signed, so macOS
  ties the grant to the build: after an update that changes the helper,
  macOS asks again.
- **The helper itself.** The helper is ad-hoc signed, not notarised; VS Code's
  installer does not quarantine it, so Gatekeeper does not stop it. If the
  error names no permission step, macOS refused to run the helper: its file
  carries the quarantine flag, which a copy through a browser download or an
  archive tool can add. This clears it:

```bash
xattr -d com.apple.quarantine ~/.vscode/extensions/randynorthrup.muse-spark-code-*/native/darwin/muse-dictate-screen-*.app/Contents/MacOS/muse-dictate
```

Diagnosing on Windows: the helper can replay a WAV file instead of the
microphone, which separates a recogniser problem from a microphone one.

```powershell
& "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File native\windows\dictate.ps1 -InputWav C:\path\to\speech.wav
```

Type `start` and press Enter; phrases print as JSON lines, then `stopped`.
Muse Voice's recorder takes the same `-InputWav` (a 16 kHz, 16-bit mono
file) and prints the audio as `audio` lines instead:
`native\windows\capture.ps1 -InputWav …`.
On macOS the helper takes `--input-device <CoreAudio UID>` to capture from
one specific device; a Mac without any input device reports "no audio input
device is available", and step markers on stderr name where a start failed.

## Paid features

Seven settings gate what costs money on your Model API key beyond an ordinary
chat turn. They are always billed to your Model API key, never to your Muse
Code subscription, and all seven are **available by default on Model API**. All seven
work on the Model API backend; images and Muse Voice also work on the Muse
Code backend while a key is stored (web search is Muse Code's own there, on
the subscription):

| Feature           | Price (Meta, read 2026-09-24; token rates 2026-09-26)                         | What it does                                                                                                                                             |
| ----------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web search        | $2.50 per 1,000 searches                                                      | The model may search the web while it answers; the reply lists the pages it cites                                                                        |
| Image generation  | $0.01 per image                                                               | The model may create a PNG file in the workspace with `muse-image-1.0`, or edit workspace images into a new one, asking you each time                    |
| Muse Voice        | $0.18 per hour of audio                                                       | The microphone uses Meta's Muse Voice Transcribe instead of your computer's own recogniser                                                               |
| Subagents         | Selected model's published input, cached input and output token rates         | Child tasks on the Model API backend; every new task asks (unless allowed always) and admits at most four response requests                              |
| Best-of-N         | Selected model's published input, cached input and output token rates         | The same prompt runs in as many worktrees at once as you ask for on the Model API backend; you take one                                                  |
| Scheduled prompts | Selected model's published input, cached input and output token rates         | A due `/loop` prompt runs only after you choose **Run Now** and allow that run's model and rates                                                         |
| Auto reviewer     | The conversation model's published input, cached input and output token rates | In Auto on the Model API backend, a separate model call judges a plain command or MCP call that would ask and that no rule or permission profile settles |

Scheduled prompts use ordinary Model API tokens, rather than an extra
per-run service fee. The paid-use popup names both standard
($1.25/$0.15/$4.25) and contributor ($0.10/$0.002/$0.20) rates per million
input/cached/output tokens. Each due run names only its selected model's
exact tier before any model call; an unpriced model cannot be approved.
Other paid tools you have enabled may
add their own charges during that confirmed turn.

Manage availability in the palette (**Account & Usage** group, where the backend
can use it) or with its setting (`museSpark.modelApiWebSearch`,
`modelApiImageGeneration`, `modelApiVoice`, `modelApiSubagents`,
`modelApiBestOfN`, `modelApiScheduledPrompts`, `modelApiAutoReviewer`). Default-on
availability causes no startup price dialog. Explicitly turning a feature OFF
and ON again confirms its price; the first paid use still asks separately. The settings are
machine-scoped, so a repository cannot turn one on.

**Every paid use then asks first, in a popup**, in every permission mode,
Bypass included. The popup names what is about to be billed, its price and the shared daily budget,
and offers three answers:

- **Allow Once**: this use only.
- **Allow Always in This Workspace**: this use, and every later use of the
  same feature in this workspace, without asking. Offered only in a trusted
  workspace with a folder open. It lapses in every workspace when you turn
  the feature off (or accept a new price), and **Ask Again Every Time** in
  Account & usage takes it back.
- **Deny** (or closing the popup): nothing is billed.

What asks, and when:

- **Web Search**: once per prompt, before its first request, because Meta
  runs the searches inside the response and the model decides whether to
  search at all. Deny sends that prompt without web search. A child task
  searches only if its parent's prompt was allowed to.
- **Images**: before every image, with its path, prompt, the images an edit
  starts from, and the price. Plan refuses it (it writes a file), and a
  path that is taken, outside the workspace, or not a `.png`, or a source
  that is missing, outside the workspace, not a PNG, JPEG or WebP image, or
  past the record's documented edit count (Meta: an edit needs 1–10 items),
  is refused before anything is asked or billed. Edit sources read whole
  (bounded only by host memory) from their checked canonical workspace
  targets, even if a link changes after the check. An image written to a
  protected path (D24) asks even when images are allowed always.
- **Muse Voice**: before each recording. **Allow once** covers one
  recording; **Always** covers the workspace until revoked through
  Account & usage. The popup names the hourly price and shared daily budget.
- **Subagents**: before every new child task, with its objective, model,
  published rates and four-request ceiling; Plan refuses it. Retries count;
  a running note spends the same grant.
- **Best-of-N**: once per run, with its prompt, published rates, attempt
  count and per-attempt request ceiling. Retries count against the ceiling;
  a run is refused before anything is asked while the feature is off, the
  backend is not the Model API, the workspace is untrusted or closed, or a
  run is already going.
- **Scheduled Prompts**: before each run, with its prompt, model and rates.
- **Auto Reviewer**: before each review, with the tool, its command line or
  arguments, the model and its rates; Deny shows you the approval card
  instead.

While one is on, you can always tell, even when it no longer asks:

- **The composer's badge** names every paid feature that is on ("Paid: Web
  search, Images"), with the prices in its tooltip and the features allowed
  always in this workspace; it opens Account & usage.
- **Every use is its own row** marked _paid_: each search, with its query
  and results; each image, with its path; each child task; and each admitted
  scheduled run. The child estimate in Account & usage is part of the
  conversation's total, not an extra charge added to it.
- **On the Muse Code backend**, images come from the extension itself: its
  `ide` tool server, which every Muse Code session loads, offers Muse Code
  an image and an image-edit tool while image generation is on and a key is
  stored. Muse Code's own permission mode decides whether it may use the
  tool; then the same popup asks before the image is bought, billed to your
  key and not to the subscription. The key never leaves the extension, and
  the row is marked paid as on the Model API.
- **The microphone says so**: ringed, and named "Record voice with Muse
  Voice (paid)" with the price in its tooltip.
- **Account & usage keeps the tally** and names each feature allowed always
  in this workspace: this window's searches, images,
  seconds of audio, child request attempts, best-of-N attempts, scheduled
  runs and Auto reviews, with estimated cost when usage was reported. An attempt with no usage
  report has unknown cost. Scheduled-run tokens are included in their
  conversation's estimate. Best-of-N's separate worktree hosts report their
  tokens and cost in their own paid row and extra-feature total; unreported
  HTTP tries remain unknown.
  The dev.meta.ai dashboard is the bill.

Web search's count errs high: Meta does not say how it bills a search with
several queries, so each query counts. Muse Voice counts the final reported
processed milliseconds, rounded down to whole seconds, at the list price
($0.18 per audio hour; contributor discounts do not apply). The visible tally
is a tariff estimate; Meta supplies no billed amount. If no final duration
arrives, local seconds supply the tally and reserved liability stays uncertain.

<table>
  <tr>
    <td align="center" width="50%"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/paid.png" alt="A paid Web search row with its query, the reply with its Sources list, and the composer's badge: Paid: Web search, Images"><br><sub>A search marked paid, the reply's sources, and the badge</sub></td>
    <td align="center" width="50%"><img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/paid-always.png" alt="Account and usage on the Model API: paid feature tallies, Web search allowed always in this workspace, Images, Tab completions with their optional daily budget, Model hooks and Judge"><br><sub>Paid feature tallies, workspace consent and the Tab daily budget</sub></td>
  </tr>
</table>

Muse Voice records the same way as free dictation (tap or hold), and the
transcript lands at the caret when you stop or the three-minute cap stops it.
The microphone starts only after reading the Meta key and reserving both
budgets. Stop waits for the helper acknowledgement or bounded forced cleanup;
a queued Start then gets its own recording, helper and cap. Closing a tab,
stopping a backend or closing the window drains admission and both journal
settlements. Linux announces listening only after its admitted recorder starts.
A notice shows each recording’s duration and estimated cost. The recording is made by a
helper that only records: `native/windows/capture.ps1` on Windows (the
waveIn API that ships with Windows), the macOS helper's capture mode (which
asks for the microphone only), and on Linux the system's `arecord` or
`parec`, so Linux gets a microphone on this engine. Audio recorded between start and stop goes only to Meta; held PCM and the
final tail may finish sending after the microphone stops.

## Usage and cost

Open **Muse Spark: Open usage page** from the command palette, the graph item in
VS Code's status bar, the panel menu, or **Open Usage Page** in Account & usage.
The same page is available through ACP's `/usage page` companion link; ACP
`/usage` and the terminal summary use the same formatter and journal.
ACP loads the summary renderer and journal aggregation on the first usage
action. Headless execution loads its separate bundle on the first `exec`.

The local history counts model calls, input/output/cache tokens, durations,
retries, reported limits and paid feature units across editors. Known costs show
their price source; unknown prices stay unpriced, unresolved calls stay uncertain,
and subscription API-equivalent dollars stay separate from money charged.
Model ids and editor names are technical labels. Prompts, tool arguments, file
paths, workspace names, account identifiers, keys and key digests are excluded.

The shared journal is in `usage/` under `%LOCALAPPDATA%\Muse Spark Code`
on Windows, `~/Library/Application Support/Muse Spark Code` on macOS, or
`$XDG_DATA_HOME/muse-spark-code` (default `~/.local/share/muse-spark-code`)
on Linux. The history is specific to this machine; no history is uploaded or
synchronized. Raw calls are retained for 30 days, then replaced by daily rollups.
With nothing set, every rolled-up day is kept.

`museSpark.usageHistory` is machine-scoped and defaults to `true`;
`museSpark.usageHistoryDays` is unset by default, which keeps every daily
summary until you set a number of days or clear history; a whole number of
days of 1 or more trims as set.
Turning history off stops recording and retains live subscription and budget
sources. The standalone ACP process also accepts `--usage-history=off`.
The companion page stores its history preference locally. Deleting history asks
for confirmation with the record count and removes only the usage journal;
spend ledgers, budgets, conversation history and paid grants are retained.

The installed agent's terminal commands are:

```sh
muse-spark-code-acp usage
muse-spark-code-acp usage --json
muse-spark-code-acp usage --csv
muse-spark-code-acp --usage
muse-spark-code-acp usage export --json --out usage.json
muse-spark-code-acp usage open
muse-spark-code-acp usage serve --stdio
```

JSON includes the checked page state and versioned journal records. Per-call CSV
is available inside the raw 30-day window; summary CSV and JSON also cover
rollups. Export uses the editor's save dialog, a browser download, or the explicit
CLI output path. CSV escapes spreadsheet formulas.

Browser exports allow at most 8 MiB of encoded file data, including JSON
escaping. An oversized export reports the limit and keeps the page usable;
select a smaller date range or use the CLI output path. The bound is displayed
on the page. The terminal's `daily`, `models` and `limits` subcommands select
their respective sections.

History-off pages retain validated live Muse Code windows, captured provider
headers and OpenRouter account observations. Budget views read the existing
shared paid ledger, VS Code's Tab ledger and active parent conversation ledgers,
including retained reservations; viewing them creates no admission or model call.
Unreported provider limits stay unknown. A projection requires an observed start
time and enough elapsed usage; unavailable observations remain unavailable.

The companion page supports filters, charts and accessible tables, model detail,
downloads, counted deletion and the history switch in every editor. It states
that editor settings, folder reveal and the editor's Models panel need a native
adapter, and disables those buttons. Provider console links still open directly.
ACP and terminal summaries state that their text surface is read-only and direct
interactive actions to the companion page. A native stdio adapter advertises
only the actions it actually supplies.

The browser companion listens only on `127.0.0.1`. Its one-use fragment launch
code is exchanged for a separate in-memory bearer in each window. The code is
removed from the address bar; authenticated fetch streams carry replies. There
are no cookies or remote assets. Usage reads and charts make no model request
and send nothing off this machine. Native JCEF, WebView2 and SWT bridges expose
the same page protocol; their editor installations are tracked separately in
[the certification record](docs/certification/m102.md).

The fake-data browser check `node test/harness/usage-companion.mjs` exercises the
shipped authenticated companion for all nine editor routes, including shared
module loading, filtering, the capability notice and downloads.

## Languages

The panel, its notices, the Command Palette's commands and the settings
follow VS Code's display language:

- Simplified and Traditional Chinese
- Japanese and Korean
- German, French, Spanish, Italian and Brazilian Portuguese
- Russian, Polish, Czech, Hungarian and Turkish

Any other display language gets English. Change it with **Configure Display
Language** in the Command Palette and reload the window.

<p align="center">
  <img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/languages.png" alt="The Account and usage modal in German: Konto und Nutzung, Anmeldemethode, Tarif, the current window at 42 % verbraucht, this conversation's Eingabe 20,8K, and what is contributing to the usage" width="60%"><br>
  <sub>Account &amp; usage in German, with its numbers written the German way</sub>
</p>

**The translations are machine-made**, by the same AI that wrote the code,
and checked by a gate rather than by native speakers. That gate checks that
every string is present, every value and code span is kept, and every count
uses the language's own plural forms. If a translation reads wrong,
[open an issue](https://github.com/RandyNorthrup/muse-spark-code/issues)
naming the language and the text; a correction is one line in
`l10n/ui.<language>.json` or `package.nls.<language>.json`.

What stays in English:

- **Text sent to the model**: the context notes, the compaction prompt and
  the tool errors. The model behaves the same in every language.
- **What Muse and the tools write**: replies, tool output, and Muse Code's own
  approval choices.
- **The walkthrough's pages**: VS Code translates the step titles and
  descriptions, not the pages.
- **Log lines no one sees in the panel**, and the names of commands, files
  and settings.

ACP and headless Model API/BYO requests can share a daily spending limit that you set in the agent data folder's `settings.json`: `{"paidDailyBudgetUsd":5}` (USD; none by default), matching the extension's `museSpark.paidDailyBudgetUsd`. With no limit set, nothing is checked, read or written before a request. With one, a request whose estimate would pass what is left of today is not sent and the reason says so; each request's reported cost joins today's total after it ends, in one file per process with no lock, and a request that ended without its usage counts as cost unknown, never as its estimate. Headless also requires `--max-budget-usd`, and BYO attempts use the same usage journal as interactive turns. Image generation still requires its flag and consent (or the headless flag plus hard run budget). Hosted search runs in this runtime only with a verified per-request call bound, because its returned fees have no other dispatch bound.

The spend cap admits a request only when its full reservation fits. Verified exact
counts reserve the exact input; Anthropic reserves its estimate plus 25%, limited
by the UTF-8 byte upper bound; unverified count shapes (including Gemini) reserve
that size bound. Only the last request can exceed the cap when a provider estimate
is too low: its full actual cost is recorded, and another request is refused.
Each retry reserves separately; a sent attempt with no outcome keeps its entire
reservation permanently. Only a provably dead owner’s unsent claim is released.
The v3 ledger imports old history once without modifying it. Simultaneous spending
from an old build is outside the new shared-cap guarantee; upgrade both hosts
before relying on one cap across versions.

## Limits

Model API turns reserve their last permitted call for an answer without tools:
what is done, what was found, and what remains. The phase is decided where every
request is built, so every request sent after a call went out observes it: the
last permitted call always goes out tools-less on every failure path — first
attempt, HTTP retry, whole-stream retry, media recovery and overflow recovery
alike — and a capped turn's reply is never reused as a verdict, review,
draft or landing. The answer stays in the chat;
a translated notice explains that sending a message continues it. If the wrap-up
request itself cannot be completed (rate limit, model error, money stop, hook
stop), the turn still ends at the limit but says the summary could not be
produced and why. If the wrap-up itself overflows the window, the turn ends
failed with "Context window full: /compact or /handoff" instead, and anything
the turn was holding (a goal wake, steered input) is re-queued for its own
turn. ACP returns
`max_turn_requests`; headless exec reports `request_cap` (exit 5) with the answer.
No round count of ours ends a turn: with no caller allowance it runs until
the model answers without a tool call, you press Stop, a hook stops it, the
provider refuses it, or a limit you set is spent. A caller's own allowance
still bounds its run: `exec --max-requests` (no default; a set value is any
positive safe integer) and best-of-N attempt ceilings (production ACP binds
none). The turn's first
model call always runs with tools, even when it is also the last one allowed: an
answer completes the turn (exec exit 0), while a tool request ends it at the
request cap, said plainly. Stop hooks still run on a wrap-up turn; a hook
asking for more work cannot be honoured past the limit, and the notice says so.
A caller allowance of any size remains usable. Paid child-task grants work
the same way: every attempt stays a tool call, and the task runs until done
or stopped. Retries spend calls; money caps
and compaction's own admission and accounting still apply.

The table below describes Meta Muse. M95's provider core resolves capabilities
per configured provider and native model, with user overrides taking precedence
over captures, model lists, the catalogue and presets. Unknown support does not
permit tools or media. Images and PDFs have separate support and limits.
Native image evidence carries a byte bound only where the provider documents
one (Anthropic's documented 10 MB); otherwise no size is enforced locally and
the provider answers for it. Enabled budgeted thinking
uses a positive default even when the catalogue permits zero. Effort is sent
only when the record explicitly lists the selected native level; otherwise
supported thinking uses its native default. Effort-only metadata establishes
its reasoning mode, and sparse model rows retain their original native JSON.
Media omitted from replay explains unsupported capability, MIME refusal or
individual model limits separately from limits consumed by newer media.
Final provider dispatch remains an integration milestone; this core change is
not a claim that every listed vendor is supported in the installed extension.

An output cap below a provider's known minimum is refused when saved and
before sending, including an older stored value. The message names the minimum;
the cap is never silently increased. Meta's captured minimum is 16 tokens.
Custom provider entries can declare `modelCapabilities.<model>.output.minTokens`;
both `output.maxTokens` and `modelLimits.<model>.outputTokens` must meet it.
Providers without a known minimum retain a one-token minimum. Editor settings,
ACP configuration and CLI/exec flags currently expose no separate output-token
cap; they share the provider entry and request validation.

Tool results have their own bound on the Model API backend. One choke point
cuts a result past the byte guard you set, or past a quarter of the model's
remaining window, so one oversized result can never fill the window and end
the conversation. A cut keeps the full text under `.muse-spark/tool-results/`
(git-ignored) for paging and says what was cut and how to read more, to the
model and on the row. The byte guard is `museSpark.modelApiMaxToolOutputBytes`
(no limit unless you set one — 0, the default, keeps results whole;
machine-scoped; values below 1,024 bytes or past the model's window
are refused with the reason); `exec --max-tool-output-bytes` raises it for
one headless run.

MCP tool definitions ride every Model API request, so many servers can
cost tens of thousands of tokens before any work starts. Tools are
always offered in one sorted order (server, then tool name), and a
server that changes its tools mid-conversation applies at your next
message, never mid-turn. Past `museSpark.modelApiMcpDeferTokens`
estimated definition tokens (0, the default, always loads every schema;
10,000 is a good starting point; machine-scoped; `exec --mcp-defer-tokens` sets it for one
headless run), MCP schemas load on demand instead: the model gets a
Find Tools search over the local catalogue, a tool it finds stays
loaded for the session, and built-in tools always load. List a server
in `museSpark.modelApiMcpAlwaysLoad` (by name, machine-scoped, from
your next message) and its tools stay loaded while the rest wait to be
found; it is a setting of ours, not a key in the MCP settings file the
Muse Code CLI also reads, and `exec --mcp-always-load <server>`, repeatable,
says the same for one headless run. Account &
usage shows the estimated tool-definition and rules tokens your
requests sent.

Custom models can declare `modelCapabilities` in their user-level
`providers.json` entry, keyed by native model id. For example:

```json
{
  "modelCapabilities": {
    "my-model": {
      "tools": { "calling": { "state": "yes", "value": true } },
      "reasoning": {
        "modes": { "state": "yes", "value": ["manual"] },
        "effortLevels": { "state": "no" }
      },
      "modalities": {
        "image": {
          "state": "yes",
          "value": { "mimes": ["image/png"], "maxBytes": 1048576, "maxCount": 2 }
        },
        "pdf": { "state": "no" }
      }
    }
  }
}
```

This is a fragment of a provider entry; its existing custom-model limits are
still required. Other record families cover cache, output formats and limits,
context limits, sampling, logprobs, completion and hosted services. Yes carries
a value, no explicitly refuses support, and unknown supplies no evidence.
User-file parsing stamps known overrides with `source.kind: "user"`; a supplied
source cannot elevate their priority. See [M95 N's record contract](docs/certification/m95-n.md).

A Hugging Face entry can pin one router upstream (or a routing policy) with
`upstream`; it is sent as the documented `model:upstream` suffix, and the
panel prices that upstream instead of the dearest list price. For example:

```json
{
  "preset": "huggingface",
  "upstream": "novita"
}
```

`novita` names one provider from the router's live list; `cheapest`,
`fastest` and `preferred` follow the router's policies. Without `upstream`
the router chooses and the panel keeps the dearest price as the bound.

| What                             | Limit                                                                                                                                                                                                                                                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Images and PDFs                  | No count or size of ours: any number attaches at any size (reads bounded only by host memory). The selected model's capability record admits from the provider's documented limits (Meta: 50 MB per inline image, 50 images per request); the transports keep their own frame validity and the provider answers for the rest at send. |
| PDFs on the Model API backend    | No size of ours (Meta documents 50 MB per inline file); images and PDF page images together: 50 per request on Meta. Meta reads text from the first 100 pages and page images from the first 50 (Meta's [file-handling guide](https://dev.meta.ai/docs/file-handling)).                                                               |
| Model API replayed media         | No aggregate character budget; the provider's per-request image budget decides, newest first, with older media named when left out. The platform refuses what it cannot take.                                                                                                                                                         |
| Picked UTF-8 text attachments    | No per-file size of ours from trusted and indexed workspace paths (reads bounded only by host memory); Model API also caps combined text and file-name wrappers at 768 KiB to leave context room.                                                                                                                                     |
| A message to Muse Code           | 10 MiB. Attachment admission reserves 2 MiB for the prompt, context and frame; serialized text and base64 images count toward the rest. The exact outbound frame is checked at send.                                                                                                                                                  |
| Model API: shell commands        | Run until they end or are stopped; a set `timeout_ms` still bounds the run                                                                                                                                                                                                                                                            |
| Model API: retries               | Retryable failures (429, 500, 502 and 503, and a reply stream the server shut down or overloaded) retry honouring `Retry-After` at any length, shown in the transcript; attempts end at Stop, never at a count, and quota never retries                                                                                               |
| Model API: a silent reply stream | Waits until Stop, saying so while it lasts; a provider-named idle still ends silence at it                                                                                                                                                                                                                                            |
| Model API: file tools            | Text up to 10 MiB through the file tools; images and PDFs read whole through the media reader (bounded only by host memory); the search tool skips files over 1 MiB                                                                                                                                                                   |
| Opened tool outputs              | 16 MiB each; every document is kept and stays readable                                                                                                                                                                                                                                                                                |

## Legal scan (M97)

`/legal` runs a deterministic, local licensing and copyright/header scan in
an open, trusted workspace. The slash palette offers the same action.
`/legal src/index.ts` limits per-file header checks; project licenses,
dependencies and distribution remain workspace-wide facts. The workspace
setting `museSpark.legalHeaderPolicy` accepts `required`, `optional` (the
default) and `off`; it does not invent ownership or update old years.

The scanner reads existing manifests, locks, installed metadata, licenses,
notices, bundle inventories and provenance across npm/pnpm/Yarn, Python,
Cargo, Go, Maven/Gradle, NuGet, Composer and Ruby gems. It runs no model,
package manager, build, shell command, hook, formatter or installation and
uses local evidence before optional registry enrichment. The scan costs nothing and requires no account. A live
conversation temporarily holds Plan mode only while the scan owns that hold.
The same scanner serves the Model API's `legal_scan` and Muse Code's
`mcp__ide__legalScan`; tool results requested during a normal model turn can
travel to Meta with that turn and use its ordinary billing.

The report groups evidence by severity and retains exclusions, uncertainty,
recommendations and fixability. A recognized SPDX identifier or a low finding
count does not establish legal compliance. Missing locks or license data,
dynamic metadata, binary files, links, stale artifacts and bounded-out input
remain incomplete. Identifier matching is pinned, and verbatim license texts
match pinned SPDX License List texts exactly; excerpts, modified texts and
unrecognized prose stay heuristic with named incomplete reasons. Holder and
party slots accept names of at most eight normalized tokens, reject restriction vocabulary in every supported
language after case and separator splitting, and keep suspicious slot text quoted
for review. Copyright notices also accept the closed `and affiliates.` and
`et al.` suffixes, a final period after a two-word capitalized name, and a parenthesized
email/URL pair; these forms still pass the restriction guards. Coverage gaps for dependencies that provably do not ship are
informational; a shipped declaration/text disagreement stays a named conflict. **Not legal
advice; for distribution decisions consult a lawyer.**

A reviewed notice-only difference can use an optional `licence-review.json`
array in the scanned workspace root. Each entry names `package`, exact
`version`, the licence file bytes' `sha256`, the found single `spdx` identifier,
and a one-line `reason`. For example:

```json
[
  {
    "package": "lz-string",
    "version": "1.5.0",
    "sha256": "433fc9dfe659dbfb1e91eed8351f13651e97bfa3ac6d03394c3d63f61d4bbc80",
    "spdx": "MIT",
    "reason": "MIT terms are unchanged; only the holder notice differs."
  }
]
```

The package, version, byte hash and found SPDX identifier must all agree with
its declared single licence. Changed bytes or a version bump require review
again. An applied receipt appears as **Reviewed by receipt** with its reason
in the panel, text, JSON and Markdown reports; it resolves only that licence
text check, leaving conflicts and other incomplete evidence visible. Malformed
receipt files leave the scan incomplete. A receipt records a human decision;
create one only after reviewing the actual file and its template comparison.

Select findings or choose **Fix All Safe Ones** to review exact patches before
applying them. Supported fixes add missing SPDX/copyright headers from the
project's existing license and copyright evidence. They preserve old years,
existing headers, BOMs, shebangs, Python encoding cookies and line endings.
Ownership and applicable terms require a separate confirmation. Plan and
Restricted Mode refuse writes; every selected write uses the existing
checkpoint admission and conditional edit path, rechecking saved bytes and
live state. Failures are listed, and a fresh scan follows the apply attempt.
Unknown ownership, conflicting terms, unsupported file syntax, dependency
files and project-license changes remain recommendations.

**Export Markdown…** asks for a local destination and saves the report's
scrubbed evidence, limitations and disclaimer only after that request.
Scanner findings and controls have real translations in all 14 supported
languages; identifiers and SPDX license IDs stay unchanged. Public npm/PyPI
metadata lookup is offered by default after a one-time workspace notice naming
the hosts and disclosing package names and versions. The
`museSpark.legalRegistryLookups` setting disables enrichment. Requests use HTTPS
and refuse redirects; private registry configuration is never contacted.

**Explain Findings (Paid)** is available by default on interactive Model API
under the machine setting `museSpark.legalExplanation`; Muse Code requires an
explicit opt-in, and existing explicit false settings remain off. It requires a stored Model API key,
asks permission with the price and the shared daily limit, and is checked
against that limit like other paid callers when you set one. The machine
setting `museSpark.paidDailyBudgetUsd` is none by default. Only
technical finding categories and recognized license IDs are sent; source,
paths, excerpts and package names are excluded. One request has no tools or
retries and at most 512 output tokens. A sent request without verified usage
counts as cost unknown, never as its estimate. The subscription pays none of
it; deterministic scanning needs no model call.

ACP editors can send `/legal` on either backend without starting a model turn;
`/legal --offline` disables registry lookup. The shared runtime command also
serves companion and native editor adapters. Native adapter certification
belongs to each editor's existing compatibility milestone.

The headless accessibility check runs keyboard, accessibility-tree, narrow
layout and 100%/200% browser-metric zoom checks in four themes and English/pseudo
locales, followed by WCAG checks. Run `npm run test:legal-a11y`; the Windows rig
runs `npm run test:legal-a11y -- --platform=win32 --out=temp/m97-windows-a11y`.
A mismatched platform fails before launching a browser. The input branch has
macOS and Windows/NVDA receipts; the merged package needs fresh platform
certification from the lead. See the [certification
record](docs/certification/m97.md) for receipts and platform scope.

The ACP package also provides the reserved offline command
`muse-spark-code-acp exec legal-scan --json`, with the older top-level `legal`
command retained as an alias; see [its guide](docs/acp.md#deterministic-legal-scan-m97).
The reserved command never becomes a model prompt and never performs automatic fixes.

## Help and reference

Type `/help` in the panel, or run **Muse Spark: Open Help & Reference**, for a
searchable reference of features, slash commands, commands, settings, keyboard
actions and ACP/CLI flags. It shows exact host/backend pairs, paid admission
rules, current/default values, nested setting schemas, command prerequisites
and CLI limits. Environment-variable values stay hidden. Load failures show a
retry action. Auto help names both backend reviewers and their admission rules;
ordinary model questions and MCP server form replies have separate privacy
entries. Search matches the displayed JSON text, Markdown retains argument
placeholders, and modal focus lists both Tab and Shift+Tab. The page follows
the editor’s theme and display language.

ACP editors can send `/help` for the current installed-skill list and the
[generated reference](docs/reference.md). ACP locally handles `/help`, `/compact`, `/legal`, `/usage`, `/questions`, `/answer` and
installed skills; the linked panel slash commands and settings are extension
workflows. In a terminal, `muse-spark-code-acp help --all` (or `help reference`)
prints the full reference in the installed language without a model call. Each command documents
itself: `muse-spark-code-acp help <command>` (or `<command> --help`) prints that
command's own usage, options with defaults and bounds, and two examples, for
`serve`, `login`, `auth`, `providers`, `exec`, `scan-secrets`, `report`, `legal`,
`fonts`, `playbook`, `setup`, `usage`, `resources`, `share`, `prompts`, `judge`,
`lsp`, `supervise`, `stop`, `watchdog` and `panel`.
`exec --help`, `report --help` and `scan-secrets --help` print command-local help
(each command's own options, e.g. the problem report's `--description`,
`--no-facts` and `--no-events`); `--help` prints concise ACP usage.
`providers models <entry>` lists custom providers too, but custom model lists
are read-only in the CLI: use the Models panel to set each model's context
window and output cap. Terminal help states that VS Code current values are
unavailable.

Maintainers run `npm run reference:generate` after changes. The reference reads
the complete contributed setting schema and palette conditions. The CLI parser,
webview keyboard handlers, slash registry, paid tally and paid-use popup share
typed tables with the generator. Enum defaults retain their value and meaning.
`npm run check:reference` checks source coverage, reviewed host capabilities and
admission wiring, option contracts, catalogue descriptions and generated-file
freshness. Conditional descriptions use typed `conditions` with technical
selectors; generic state wording in plain descriptions fails the gate. The
generator renders these conditions on the page, in Markdown and in terminal
help, including enum meanings and paid-default facts. The guard walks the
complete emitted model and rejects the closed state-predicate vocabulary on
every description surface, including shortcuts. A Best-of-N truth regression
exercises the production manager: a finite session cap requires an owned
parent budget scope shared by candidates. Independent tests exercise parser
acceptance and keyboard actions.
Search includes displayed descriptions and keeps related command links reachable.
Installed skills are dynamic and are refreshed
when ACP answers help. Native shared-webview and phone companion integrations
remain planned; this reference does not claim those hosts implement the page.

## Commands and keybindings

| Command                                             | Default keybinding                                                                               | What it does                                                                                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Muse Spark: Open in Sidebar                         | —                                                                                                | Focus the chat view in the activity bar                                                                                                                                                                                                                                 |
| Muse Spark: New Conversation                        | `Ctrl+N` (`Cmd+N`) when `enableNewConversationShortcut` is on, Muse focused                      | Clear the active panel to a new conversation, or open one where `preferredLocation` says                                                                                                                                                                                |
| Muse Spark: Sign Out                                | —                                                                                                | Forget the stored Model API key and sign the CLI out when it is signed in (its `account/logout`, else `muse logout`)                                                                                                                                                    |
| Muse Spark: Open in Terminal                        | —                                                                                                | Run the Muse Code CLI's own interactive interface in a VS Code terminal at the workspace root                                                                                                                                                                           |
| Muse Spark: Create AGENTS.md                        | —                                                                                                | Write the rules file with `muse init` (or the same template without the CLI) and open it; an existing file is opened                                                                                                                                                    |
| Muse Spark: Open Walkthrough                        | —                                                                                                | Open the four-step Get Started walkthrough                                                                                                                                                                                                                              |
| Muse Spark: Open in New Tab                         | `Ctrl+Shift+Alt+Esc` on Windows, `Cmd+Shift+Esc` on macOS, `Ctrl+Shift+Esc` on Linux             | Open an independent conversation as an editor tab (also the `+` in the view title); the panel header's own button starts a new conversation in place                                                                                                                    |
| Muse Spark: Toggle Focus                            | `Ctrl+Alt+Esc` on Windows, `Cmd+Esc` on macOS, `Ctrl+Esc` on Linux                               | Move keyboard focus between the editor and the composer                                                                                                                                                                                                                 |
| Muse Spark: Insert @-Mention for Selection          | `Alt+K`, editor focused                                                                          | Insert `@path#start-end` for the active editor selection into the composer                                                                                                                                                                                              |
| Muse Spark: Toggle Focus View                       | `Ctrl+Alt+F`, Muse focused                                                                       | Flip the `museSpark.focusView` setting (hides tool calls and reasoning)                                                                                                                                                                                                 |
| Muse Spark: Toggle Thinking                         | `Ctrl+Alt+T` (macOS `Option+T`, Linux `Ctrl+Alt+O`), composer only                               | Turn reasoning on or off for this conversation. Claude Code uses `Alt+T`; on Windows that opens the Terminal menu, on GNOME `Ctrl+Alt+T` opens a terminal                                                                                                               |
| Muse Spark: Set Up Shell Sandbox                    | —                                                                                                | Windows: run Muse Code's one-time `muse sandbox windows setup` through a UAC prompt and report the result; elsewhere reports that no setup is needed                                                                                                                    |
| Muse Spark: Show Logs                               | —                                                                                                | Open the "Muse Spark" log channel (keys redacted)                                                                                                                                                                                                                       |
| Muse Spark: Diagnostics                             | —                                                                                                | Write the versions, the backend and CLI facts, credential facts, never a value, the dictation state, the network posture, the shell sandbox readiness and `muse config status` to the log and open it: what a bug report needs                                          |
| Muse Spark: Manage Skills                           | —                                                                                                | Turn Muse Code's skills on or off (`muse skills enable`/`disable`), then offer to restart it so the change takes effect                                                                                                                                                 |
| Muse Spark: Import Skills from Claude Code or Codex | —                                                                                                | Preview what `muse skills import` would copy, import it once you confirm, report what was imported, skipped or failed                                                                                                                                                   |
| Muse Spark: Import from Other Agents                | —                                                                                                | Preview MCP servers, hooks, agents, commands and rules from Claude Code, Codex or Cursor, import the files once you confirm, offer unsaved target edits, preserve source exposure                                                                                       |
| Muse Spark: Install Bundled Skills for Muse Code    | —                                                                                                | Copy the [bundled skills](#bundled-skills)' package into Muse Code's config folder and link each skill into its skills folder (or update that copy); a skill of yours with the same name is kept                                                                        |
| Muse Spark: Remove Bundled Skills from Muse Code    | —                                                                                                | Remove the links into the extension's marked copy, then the copy; nothing else is touched                                                                                                                                                                               |
| Muse Spark: Export Conversation                     | —                                                                                                | Save the conversation in front of you as Markdown where you choose, and open it                                                                                                                                                                                         |
| Muse Spark: Import Session                          | —                                                                                                | Resume a session-export JSON file as a new conversation on the Model API backend, on your model, starting in Manual (or Plan) every time it is opened                                                                                                                   |
| Muse Spark: Open Share File                         | —                                                                                                | Read a session-export JSON file read-only in the panel: Copy and links only                                                                                                                                                                                             |
| Muse Spark: MCP Servers                             | —                                                                                                | Show the MCP servers Muse Code will load (on the Model API backend, how each is running), sign in to or out of a remote one, open the settings file                                                                                                                     |
| Muse Spark: Hooks                                   | —                                                                                                | Show where Muse Code's hooks come from (project, yours, managed) and open each file; on the Model API backend also whether `modelApiHooks` is on, with a link to it                                                                                                     |
| Muse Spark: Memory                                  | —                                                                                                | List Muse Code's memory notes for this workspace, open one to edit, create one, or delete one to the trash, keeping each `MEMORY.md` index in step                                                                                                                      |
| Muse Spark: New Worktree…                           | —                                                                                                | Ask for a new branch and its base, create it in its own folder beside the repository, then offer to open it in a new window                                                                                                                                             |
| Muse Spark: Remove Worktree…                        | —                                                                                                | Delete another worktree's folder (its branch stays), asking again before discarding uncommitted changes                                                                                                                                                                 |
| Muse Spark: Move Running Command to Background      | `Ctrl+B` (also on macOS), while the conversation in view runs a shell command                    | Let the running shell commands go on in the background while the agent carries on; VS Code keeps `Ctrl+B` otherwise                                                                                                                                                     |
| Muse Spark: Stop Background Tasks                   | —                                                                                                | Stop every background task of the conversation in view                                                                                                                                                                                                                  |
| Muse Spark: Restart Muse Code                       | —                                                                                                | Stop `muse serve` and start a fresh one without reloading the window; a running turn is stopped, and each conversation continues with its next message                                                                                                                  |
| (composer) Record voice                             | `Ctrl+D` (`Cmd+D`), composer only                                                                | Tap to start or stop voice dictation, hold to record while held                                                                                                                                                                                                         |
| (composer) Run a shell command                      | Start the message with `!`                                                                       | Run it in the workspace as you, outside any turn; the agent sees it with your next message                                                                                                                                                                              |
| Muse Spark: Start with Your Own Model               | —                                                                                                | Open the setup wizard at "Pick a provider"; keys stay in the host draft until Save, Save validates first and keeps completed writes on a later failure, naming saved and unsaved steps; setup confirmation requires the composer's model receipt. Cancel writes nothing |
| Muse Spark: Models & Agents                         | —                                                                                                | Open the Models & Agents panel: providers with key state, model scans with diffs, removal with Undo, import and export                                                                                                                                                  |
| Muse Spark: Add Model Provider…                     | —                                                                                                | The quick-pick fast path without the panel: pick a provider, enter or connect the key, test it, pick models and confirm                                                                                                                                                 |
| Muse Spark: Show Resources                          | —                                                                                                | Open the resource chip's popover in the chat in view: this machine's readings against its limits, what is waiting, Resume now and Settings; see [Keeping your machine responsive](#keeping-your-machine-responsive)                                                     |
| Muse Spark: Resume Work Now                         | —                                                                                                | Hold this window's resource governor at normal for fifteen minutes; a governor you switched off stays off                                                                                                                                                               |
| Command                                             | Default keybinding                                                                               | What it does                                                                                                                                                                                                                                                            |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------                                                              |
| Muse Spark: Continue with ChatGPT                   | —                                                                                                | Connect an eligible Plus/Pro plan in the system browser and select its catalogue model                                                                                                                                                                                  |
| Muse Spark: Use my Copilot models                   | —                                                                                                | Select VS Code’s Copilot models using host consent and the user’s plan or AI credits                                                                                                                                                                                    |
| Muse Spark: Open in Sidebar                         | —                                                                                                | Focus the chat view in the activity bar                                                                                                                                                                                                                                 |
| Muse Spark: New Conversation                        | `Ctrl+N` (`Cmd+N`) when `enableNewConversationShortcut` is on, Muse focused                      | Clear the active panel to a new conversation, or open one where `preferredLocation` says                                                                                                                                                                                |
| Muse Spark: Sign Out                                | —                                                                                                | Forget the stored Model API key and sign the CLI out when it is signed in (its `account/logout`, else `muse logout`)                                                                                                                                                    |
| Muse Spark: Open in Terminal                        | —                                                                                                | Run the Muse Code CLI's own interactive interface in a VS Code terminal at the workspace root                                                                                                                                                                           |
| Muse Spark: Create AGENTS.md                        | —                                                                                                | Write the rules file with `muse init` (or the same template without the CLI) and open it; an existing file is opened                                                                                                                                                    |
| Muse Spark: Open Walkthrough                        | —                                                                                                | Open the four-step Get Started walkthrough                                                                                                                                                                                                                              |
| Muse Spark: Open in New Tab                         | `Ctrl+Shift+Alt+Esc` on Windows, `Cmd+Shift+Esc` on macOS, `Ctrl+Shift+Esc` on Linux             | Open an independent conversation as an editor tab (also the `+` in the view title); the panel header's own button starts a new conversation in place                                                                                                                    |
| Muse Spark: Toggle Focus                            | `Ctrl+Alt+Esc` on Windows, `Cmd+Esc` on macOS, `Ctrl+Esc` on Linux                               | Move keyboard focus between the editor and the composer                                                                                                                                                                                                                 |
| Muse Spark: Insert @-Mention for Selection          | `Alt+K`, editor focused                                                                          | Insert `@path#start-end` for the active editor selection into the composer                                                                                                                                                                                              |
| Muse Spark: Toggle Focus View                       | `Ctrl+Alt+F`, Muse focused                                                                       | Flip the `museSpark.focusView` setting (hides tool calls and reasoning)                                                                                                                                                                                                 |
| Muse Spark: Toggle Thinking                         | `Ctrl+Alt+T` (macOS `Option+T`, Linux `Ctrl+Alt+O`), composer only                               | Turn reasoning on or off for this conversation. Claude Code uses `Alt+T`; on Windows that opens the Terminal menu, on GNOME `Ctrl+Alt+T` opens a terminal                                                                                                               |
| Muse Spark: Set Up Shell Sandbox                    | —                                                                                                | Windows: run Muse Code's one-time `muse sandbox windows setup` through a UAC prompt and report the result; elsewhere reports that no setup is needed                                                                                                                    |
| Muse Spark: Show Logs                               | —                                                                                                | Open the "Muse Spark" log channel (keys redacted)                                                                                                                                                                                                                       |
| Muse Spark: Diagnostics                             | —                                                                                                | Write the versions, the backend and CLI facts, credential facts, never a value, the dictation state, the network posture, the shell sandbox readiness and `muse config status` to the log and open it: what a bug report needs                                          |
| Muse Spark: Report a Problem                        | —                                                                                                | Open the report dialog, in a new conversation if none is open: preview the scrubbed draft, then copy it, open a GitHub issue page or save it ([more](#reporting-a-problem))                                                                                             |
| Muse Spark: Manage Skills                           | —                                                                                                | Turn Muse Code's skills on or off (`muse skills enable`/`disable`), then offer to restart it so the change takes effect                                                                                                                                                 |
| Muse Spark: Import Skills from Claude Code or Codex | —                                                                                                | Preview what `muse skills import` would copy, import it once you confirm, report what was imported, skipped or failed                                                                                                                                                   |
| Muse Spark: Import from Other Agents                | —                                                                                                | Preview MCP servers, hooks, agents, commands and rules from Claude Code, Codex or Cursor, import the files once you confirm, offer unsaved target edits, preserve source exposure                                                                                       |
| Muse Spark: Install Bundled Skills for Muse Code    | —                                                                                                | Copy the [bundled skills](#bundled-skills)' package into Muse Code's config folder and link each skill into its skills folder (or update that copy); a skill of yours with the same name is kept                                                                        |
| Muse Spark: Remove Bundled Skills from Muse Code    | —                                                                                                | Remove the links into the extension's marked copy, then the copy; nothing else is touched                                                                                                                                                                               |
| Muse Spark: Export Conversation                     | —                                                                                                | Save the conversation in front of you as Markdown where you choose, and open it                                                                                                                                                                                         |
| Muse Spark: Import Session                          | —                                                                                                | Resume a session-export JSON file as a new conversation on the Model API backend, on your model, starting in Manual (or Plan) every time it is opened                                                                                                                   |
| Muse Spark: Open Share File                         | —                                                                                                | Read a session-export JSON file read-only in the panel: Copy and links only                                                                                                                                                                                             |
| Muse Spark: MCP Servers                             | —                                                                                                | Show the MCP servers Muse Code will load (on the Model API backend, how each is running), sign in to or out of a remote one, open the settings file                                                                                                                     |
| Muse Spark: Hooks                                   | —                                                                                                | Show where Muse Code's hooks come from (project, yours, managed) and open each file; on the Model API backend also whether `modelApiHooks` is on, with a link to it                                                                                                     |
| Muse Spark: Memory                                  | —                                                                                                | List Muse Code's memory notes for this workspace, open one to edit, create one, or delete one to the trash, keeping each `MEMORY.md` index in step                                                                                                                      |
| Muse Spark: New Worktree…                           | —                                                                                                | Ask for a new branch and its base, create it in its own folder beside the repository, then offer to open it in a new window                                                                                                                                             |
| Muse Spark: Remove Worktree…                        | —                                                                                                | Delete another worktree's folder (its branch stays), asking again before discarding uncommitted changes                                                                                                                                                                 |
| Muse Spark: Move Running Commands to Background     | `Ctrl+B` (also on macOS), while a Muse panel has focus and its conversation runs a shell command | Let the running shell commands go on in the background while the agent carries on; VS Code keeps `Ctrl+B` otherwise                                                                                                                                                     |
| Muse Spark: Stop Background Tasks                   | —                                                                                                | Stop every background task of the conversation in view                                                                                                                                                                                                                  |
| Muse Spark: Restart Muse Code                       | —                                                                                                | Stop `muse serve` and start a fresh one without reloading the window; a running turn is stopped, and each conversation continues with its next message                                                                                                                  |
| (composer) Record voice                             | `Ctrl+D` (`Cmd+D`), composer only                                                                | Tap to start or stop voice dictation, hold to record while held                                                                                                                                                                                                         |
| (composer) Run a shell command                      | Start the message with `!`                                                                       | Run it in the workspace as you, outside any turn; the agent sees it with your next message                                                                                                                                                                              |
| Muse Spark: Download Browser Check Runtime          | —                                                                                                | Get the [browser check](#browser-check)'s pinned browser ready ahead of a check: the same consent, download and verification a check would do, with cancellable progress; says when it is ready or why not                                                              |
| Muse Spark: What's New                              | —                                                                                                | Open the release notes of this version (back to the newest release with Highlights) in an editor tab; see [What's New after an update](#whats-new-after-an-update)                                                                                                      |
| Muse Spark: Open a Pull Request in a Conversation…  | —                                                                                                | Check a GitHub pull request out in a worktree of its own and open it in a new window; someone else's is held in Plan mode, its project configuration off, until you trust it there                                                                                      |
| Muse Spark: Move Running Command to Background      | `Ctrl+B` (also on macOS), while the conversation in view runs a shell command                    | Let the running shell commands go on in the background while the agent carries on; VS Code keeps `Ctrl+B` otherwise                                                                                                                                                     |
| Muse Spark: Start with Your Own Model               | —                                                                                                | Open the setup wizard at "Pick a provider"; keys stay in the host draft until Save, Save validates first and keeps completed writes on a later failure, naming saved and unsaved steps; setup confirmation requires the composer's model receipt. Cancel writes nothing |
| Muse Spark: Models & Agents                         | —                                                                                                | Open the Models & Agents panel: providers with key state, model scans with diffs, removal with Undo, import and export                                                                                                                                                  |
| Muse Spark: Add Model Provider…                     | —                                                                                                | The quick-pick fast path without the panel: pick a provider, enter or connect the key, test it, pick models and confirm                                                                                                                                                 |
| Muse Spark: Attach screen recording…                | —                                                                                                | Direct recording is unavailable in this build; choose an existing recording file instead                                                                                                                                                                                |
| Muse Spark: Attach latest screen recording          | —                                                                                                | Attach the newest recording the OS already saved to the conversation in view                                                                                                                                                                                            |
| Muse Spark: Delete uploaded files…                  | —                                                                                                | Delete this account's uploaded media before its expiry                                                                                                                                                                                                                  |

Windows keeps `Ctrl+Esc` for Start and `Ctrl+Shift+Esc` for Task Manager,
which is why its two shortcuts add `Alt`. Fifteen commands appear in the
Command Palette only where they can act: Insert @-Mention with an editor
open, Toggle Thinking, Export Conversation, Import Session, Open Share File,
Stop Background Tasks, Attach screen recording, Attach latest screen
recording and Delete uploaded files with a Muse panel in view, Move Running
Commands to Background while one runs, Set Up Shell Sandbox on Windows (or
in a remote window), Create AGENTS.md, the two worktree commands and Open a
Pull Request in a Conversation with a folder open.

## Settings

All settings live under `museSpark.*`; most changes apply to open panels
immediately, and the table names the exceptions (a host restart, or read
when a conversation starts). The settings that choose what runs and what is billed
(`initialPermissionMode`, `backend`, `shellSandbox`, `sandboxNetwork`,
`allowDangerouslySkipPermissions`, `museBinaryPath`, `environmentVariables`,
`modelApiHooks`, `modelApiRepoMap`, `modelApiObservationPacking`,
`modelApiPromptCacheRetention`, `modelApiPromptCacheTtl`, `turnCheckpoints`, `bundledSkills`, `browserCheckExtraHosts`,
`browserCheckRuntime`, `showWhatsNewOnUpdate`,
the verify loop's `checkCommands`, `formatOnEdit` and `diagnosticsAfterEdits`,
`modelApiSessionBudgetUsd`, `modelApiCommandRules`,
`modelApiPermissionProfiles`, `modelApiPermissionProfile`,
`museCodeAutoReviewer` and the eight paid features, `modelApiWebSearch`,
`modelApiImageGeneration`, `modelApiVoice`, `modelApiSubagents`,
`modelApiBestOfN`, `modelApiScheduledPrompts` and `modelApiAutoReviewer`) are machine-scoped: they
take effect from your user settings only, never from a repository's
`.vscode/settings.json`. In a remote window (SSH, WSL, a dev
container) machine settings live on the remote side, where a dev container
definition can set them; there the extension never starts a conversation in
Bypass permissions and asks you once before entering it. Turning
`allowDangerouslySkipPermissions` off moves every open conversation out of
Bypass at once.

| Setting                           | Default                                                                                 | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `museSpark.modelApiTab`           | `true`                                                                                  | Offer Tab, with consent required before the first charge.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `museSpark.tabModel`              | `muse-spark-1.3`                                                                        | Standard: Meta does not train on your code. The cheaper `muse-spark-1.3-contributor` tier trains on the code sent.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `museSpark.tabDailyBudgetUsd`     | `0` (no budget)                                                                         | Optional local-day USD cap: `0` is no budget, a set budget starts at $0.05 with no maximum.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `museSpark.tabLanguages`          | All except plaintext, Markdown and SCM input                                            | Per-language switches over a `"*"` default, like Copilot's enable setting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `museSpark.tabMultiline`          | `auto`                                                                                  | Automatic requests add context on a blank line or block opener; `onInvoke` and `never` keep automatic requests in fast mode. Explicit Invoke uses multi-line mode.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `museSpark.tabTrigger`            | `onInvoke`                                                                              | Alt+\ or **Inline Suggest: Trigger**; `automatic` enables typing triggers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `museSpark.tabWithCopilot`        | `yield`                                                                                 | Yield automatic requests in languages Copilot serves; Invoke works. **Run Both** opts in; turning off Copilot's suggestions asks before changing its setting.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `find_definition`                 | Where a symbol is defined, with the line                                                |
| `find_references`                 | Every use of a symbol, its declaration included                                         |
| `workspace_symbols`               | The workspace's classes, functions and variables matching a name                        |
| `document_symbols`                | A file's outline                                                                        |
| `hover`                           | A symbol's type and documentation, as the editor's hover shows them                     |
| `call_hierarchy`                  | Who calls a function, or what it calls, where the language supports it                  |
| `repo_map`                        | The files other files use most, with their most used definitions, within a token budget |
| `rename_symbol`                   | A rename everywhere the symbol is used                                                  |
| `preferredLocation`               | `panel`                                                                                 | Where **Muse Spark: New Conversation** opens one when no Muse conversation is active: `sidebar` or `panel` (editor tab)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `initialPermissionMode`           | `manual`                                                                                | `manual`, `acceptEdits`, `plan`, `auto` or `bypassPermissions` for new conversations; `bypassPermissions` applies only while `allowDangerouslySkipPermissions` is on, otherwise the conversation starts in `manual`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `autosave`                        | `true`                                                                                  | Save all dirty editors before every turn                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `attachOpenFile`                  | `true`                                                                                  | Show the open-file chip and send the active file / selection with each message                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `useCtrlEnterToSend`              | `false`                                                                                 | Send with Ctrl/Cmd+Enter instead of Enter                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `enableNewConversationShortcut`   | `false`                                                                                 | `Ctrl+N` / `Cmd+N` starts a new conversation while a Muse panel is focused                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `hideOnboarding`                  | `false`                                                                                 | Hide the getting-started tips                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `focusView`                       | `false`                                                                                 | Show only prompts and responses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `respectGitIgnore`                | `true`                                                                                  | Exclude `.gitignore` patterns from file searches and `@`-mentions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `confidentialWorkspace`           | `false`                                                                                 | Block contributor-tier models (Meta may train on their traffic) in this workspace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `allowDangerouslySkipPermissions` | `false`                                                                                 | List Bypass permissions in the Modes menu and the Shift+Tab cycle (sandboxes only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `archiveInactiveSessions`         | `14`                                                                                    | Hide sessions idle for this many days from the History dialog (`1`, `2`, `7`, `14`, or `0` for never); they stay on disk and **Show Archived** lists them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `cleanupPeriodDays`               | `30`                                                                                    | Delete Model API conversations idle for more than this many days when a window lists them (`0` keeps them); Muse Code's own sessions are the CLI's to keep                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `backend`                         | `auto`                                                                                  | `auto`: Muse Code when the CLI is signed in, else the Model API when a key is stored; `museCode` / `modelApi` force one. The pasted key never reaches the CLI. Changing it restarts the host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `shellSandbox`                    | `auto`                                                                                  | `auto`: Muse Code's OS sandbox, except for Windows workspaces under your profile (`C:\Users\<you>\…`), where it cannot reliably run commands, so `auto` turns the sandbox off there; `muse`: always the sandbox; `off`: commands run directly as you, gated by approvals (Claude Code style). **Without the sandbox (`off`, or `auto` in a Windows workspace under your profile) Muse Code's file tools can write anywhere your account can, outside the workspace too, without asking, in every mode, Plan included**; the panel warns once per window. On Linux, while sandboxed, each host start probes whether Muse Code's bubblewrap sandbox can create a user namespace here, and says so once in words on every surface when it cannot (the posture never changes on its own). Changing it restarts the host                                                                                                                                                                                                                                                  |
| `sandboxNetwork`                  | `default`                                                                               | The network Muse Code's shell sandbox gives commands: `proxy-only` asks before each new destination, `restricted` allows none, `enabled` allows all; `default` passes nothing, leaving Muse Code's own default (`proxy-only`) or your administrator's managed configuration. For commands it applies while the sandbox is on. Changing it restarts the host. At `restricted`, Muse Code is also not offered [web fetch](#web-fetch), sandbox or not; the Model API backend's web fetch follows its permission modes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `museBinaryPath`                  | `""`                                                                                    | Absolute path to the Muse Code executable (a relative one is refused); empty discovers it on `PATH` or the install dir. Changing it restarts the host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `modelApiWebSearch`               | `true`                                                                                  | Hosted web search ($2.50 per 1,000 searches); unavailable under a finite budget because no hard query bound is verified. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `modelApiImageGeneration`         | `true`                                                                                  | Image generation and editing ($0.01 per image). Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `modelApiVoice`                   | `true`                                                                                  | Offers Muse Voice ($0.18 per audio hour); free OS dictation remains the default. Muse Voice reserves bounded recordings against the daily budget and any conversation cap. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `modelApiPromptCacheRetention`    | `in_memory`                                                                             | How long Meta is asked to keep the cached start of Model API requests: `in_memory` by default, or up to `24h` when you choose it. Both have the same cached-input price; longer retention may improve cache hits after a pause. Meta may evict sooner. Machine-scoped, so a repository cannot extend it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `modelApiPromptCacheTtl`          | `default`                                                                               | The minimum lifetime asked of OpenAI’s cache on GPT-5.6 and later (`prompt_cache_options.ttl`), on direct Responses API requests with your own key: the provider default (30 minutes, cache writes at 1.25x input) unless you pick `12h` (cache writes at 2.5x input; reads cost the same either way). Earlier models keep `prompt_cache_retention`. Machine-scoped, so a repository cannot raise your cache-write rate.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `modelApiSubagents`               | `true`                                                                                  | Paid child agents: a task runs until done or stopped, billed per request. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `subagentMaxConcurrent`           | `0`                                                                                     | How many subagents work at once on the Model API backend. No limit unless you set one: 0 (the default) starts every subagent at once, and a set number is honoured as set. Later ones queue. Machine-scoped, read when a conversation starts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `modelApiScheduledPrompts`        | `true`                                                                                  | Explicit scheduled Model API runs at the selected model’s token prices. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `modelApiHooks`                   | `true`                                                                                  | On by default; inert without a hooks file. Runs your configured commands outside the agent sandbox, only in trusted workspaces. Review them in Muse Spark: Hooks. Provider credentials are withheld.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `hooksMaxStopContinuations`       | `0`                                                                                     | How many times in a row Stop hooks may keep a finished turn going. No limit unless you set one: 0 (the default) keeps going until the turn ends on its own; a set number of times is honoured as set. Machine-scoped. Governs only Stop-hook continuations: refused task writes pause the turn after the set number in a row, and an idle teammate stops being kept working after the set number of keeps.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `hooksMaxRunningCommands`         | `0`                                                                                     | How many hook commands run at once (minimum 0). `0` starts them all at once, as Muse Code does; otherwise at most this many per dispatch and per hook process. Machine-scoped, read per dispatch so a changed setting applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `pluginHookTimeoutSeconds`        | `0`                                                                                     | How long a plugin hook waits for its child, in seconds. No wait bound unless you set one: 0 (the default) waits for the child's answer or Stop, and the wait says how long it has waited. An explicit per-hook timeout wins. Machine-scoped, read per call so a changed setting applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pluginChildMaxMemoryMiB`         | `0`                                                                                     | How much memory a plugin child may use, in MiB. No memory bound unless you set one: 0 (the default) is the runtime's own default. Machine-scoped, read per call so a changed setting applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `pluginAnswerMaxBytes`            | `0`                                                                                     | How large a plugin answer may be, in bytes. No answer bound unless you set one: 0 (the default) reads answers whole. Machine-scoped, read per call so a changed setting applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `pluginMaxFailures`               | `0`                                                                                     | How many Windows job-launcher failures set plugin hooks aside until Retry Plugin Hooks. No latch unless you set one: 0 (the default) keeps trying. Machine-scoped, read per dispatch so a changed setting applies.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `shell.passEnvironmentVariables`  | `[]`                                                                                    | Names permitted in interactive top-level Model API shell and `!` commands. Can expose credentials to the conversation and model provider. Verification/`then_run`, schedules, child/team workers and hooks never honor this machine-scoped exception. See Privacy and security                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `environmentVariables`            | `[]`                                                                                    | `{ name, value }` pairs for the Muse Code process and the terminals that run the CLI (Open in Terminal, MCP sign-in, `muse logout`); an `XDG_CONFIG_HOME` here is where the extension looks for the CLI's sign-in and settings too. Never put API keys here; use Sign in. Changing it restarts the host                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `modelApiRepoMap`                 | `false`                                                                                 | Put a [repo map](#code-intelligence) in the Model API backend's instructions in a trusted workspace: the workspace's most used files and definitions, made once per conversation in about 1,000 tokens, which every request then carries (billed to your key). Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `modelApiObservationPacking`      | `true`                                                                                  | On by default. Packs old long tool outputs after two requests; recall_output reads the originals. The M75 evaluation passed. Read when a conversation starts or resumes.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `turnCheckpoints`                 | `true`                                                                                  | Records the model’s own file-tool writes for **Restore Files to Here** and Redo while each file still holds exactly what the model left. Commands, hooks, MCP tools, your edits and other windows’ writes are never undone. Requires a connected Model API session, git and confirmed process safety; copies stay in extension storage, outside the workspace’s `.git`. Off in Restricted Mode. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `bundledSkills`                   | `true`                                                                                  | The [bundled skills](#bundled-skills) (`project_setup`, `feature_delivery`, `quality_retrofit`): a skill source on the Model API backend, after the project's and your own, and the install offer for Muse Code (once per window until you choose Install or Not now). Off removes them from the Model API catalogue at once; an install for Muse Code stays until **Remove Bundled Skills From Muse Code**. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `diagnosticsAfterEdits`           | `true`                                                                                  | [Checking edits](#checking-edits): after each round of edits the Model API model gets the errors and warnings of up to 8 edited files from VS Code's language servers; Muse Code is told to read them itself. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `checkCommands`                   | `[]`                                                                                    | [Checking edits](#checking-edits): `{ name, command, changedFiles?, timeoutSeconds? }` lint, test or type-check commands the Model API backend runs after each round of edits, each asking wherever a shell command asks; Muse Code is told to run them. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `formatOnEdit`                    | `false`                                                                                 | [Checking edits](#checking-edits): run the file's formatter on each file `write_file` or `edit_file` writes on the Model API backend, in a trusted workspace; never on a file the editor runs as code. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `modelApiBestOfN`                 | `true`                                                                                  | Offers best-of-N as a separate explicit action. Ordinary turns use one model unless you choose more attempts. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `modelApiCommandRules`            | `[]`                                                                                    | Machine-scoped standing allow/ask/forbid prefix rules, each with matching examples and optional nonmatching ones.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `modelApiPermissionProfiles`      | `{}`                                                                                    | Machine-scoped named file-denial globs and explicit additional read roots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `modelApiPermissionProfile`       | `""`                                                                                    | Machine-scoped selected profile; unknown or malformed selections deny file access.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `modelApiRepositoryRules`         | `{}`                                                                                    | Repository rules may add ask/forbid commands and file denials, never standing allows or extra roots.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `modelApiSensitiveReads`          | `null`                                                                                  | Machine-scoped sensitive files `read_file` asks before sending to the model (and `search` leaves out). Unset is the built-in set (`.env` files, `*.pem`, `*.key`, SSH keys, `.npmrc`, `.aws/credentials`); your glob list replaces it; an empty list turns the ask off.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `modelApiMemoryAfterUntrustedAsk` | `true`                                                                                  | Machine-scoped. In Auto, a memory write in a turn that read the web or an MCP result asks first, showing the exact text it would save.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `modelApiAutoReviewer`            | `true`                                                                                  | In Auto, a paid review judges unresolved risky actions; it cannot override forbidden commands, protected writes or required questions. Available by default on Model API. Before spending, asks Allow once / Allow always in this workspace / Deny with the price and shared daily budget. Explicit false disables it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `museCodeAutoReviewer`            | `true`                                                                                  | Machine-scoped. In Auto on the Muse Code backend, eligible approvals Muse Code raises for the running turn go to [the reviewer](#the-auto-reviewer-on-muse-code) first: one short Muse Code turn per review on your subscription; it allows once or leaves the card to you.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `notifyOnBackgroundTurn`          | `true`                                                                                  | A VS Code notification when a turn of a minute or more ends, or a turn waits for your approval or answer, while the VS Code window is unfocused; never while it is focused                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `modelApiReplyUsage`              | `true`                                                                                  | On by default. Shows tokens and estimated cost under each Model API reply; display only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `modelApiMaxRetries`              | `null`                                                                                  | Retry limit for failed Model API requests, per try after the first (`0` never retries). Unset by default: each provider's documented maximum governs (Anthropic 2, OpenAI 2, Gemini 4, Azure 10, xAI 4, Meta 4), and a provider that documents none retries twice, the official SDK default. [Agent loop guarantees](#agent-loop-guarantees). Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `museCodeMaxRetries`              | `null`                                                                                  | Retry limit for a retryable failed turn on the Muse Code backend: how many times the turn’s own message is resent in the same session (`0` never resends, Retry stays manual). Unset by default: two resends, the official SDK default. [Agent loop guarantees](#agent-loop-guarantees). Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `museCodeQuotaContinue`           | `false`                                                                                 | Continue a Muse Code turn after its subscription usage window resets: a quota-exhausted turn waits out the provider’s reset instant, however long, then resends its message, with Stop. Off by default: quota failures show with Retry instead, and automatic resends never fire before the reset. [Agent loop guarantees](#agent-loop-guarantees). Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `modelApiSessionBudgetUsd`        | `0`                                                                                     | A spending limit in dollars you set for each Model API conversation (`0`: none, the default). With none there is no spending check on the request path. With one, a running total from the usage each call reported is saved with the conversation; a request whose estimate would pass what is left is not sent, and nothing is held for a request in flight. A request that ended without its usage counts as cost unknown, never as its estimate; input estimates and published prices may differ from actual billing. Capped web search is unavailable until its billed query bound is verified, and an ambiguous failure cannot retry under the same allowance. Paid subagent requests keep their own consent and request ceiling: their reported cost is counted, but it is not reserved against this cap and can take the conversation past it. Muse Voice reserves the daily budget before connecting; a set conversation cap refuses microphone recordings, and attached audio is transcribed only when its bounded cost still fits the cap. Machine-scoped |
| `browserCheckExtraHosts`          | `[]`                                                                                    | [Browser check](#browser-check): hosts beyond this computer a checked page may open and reach, as plain host names or IP addresses (no ports, paths or wildcards; one that is not refuses the list); listing a loopback name also lets a local page use `https` and WebSockets. Empty means plain `http` to this computer only, unless you allow a host on a card or in the dialog for one check. `https` and WebSocket traffic to a listed host is encrypted and not inspected, and a site there may sign in as you with this computer's account (on Windows in particular). Only you widen it, never the model. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `browserCheckRuntime`             | `'ask'`                                                                                 | [Browser check](#browser-check): how the check gets its browser, Google's Chrome for Testing headless shell pinned to this extension version (about 100 to 120 MB per version, from `storage.googleapis.com` into the extension's storage): `ask` asks before downloading it, `download` downloads it when a check needs it without asking (for every later pinned version too), `off` offers no browser check and downloads nothing. Machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `showWhatsNewOnUpdate`            | `true`                                                                                  | Open What's New after the extension updates: the page after a release with Highlights, a quiet notification after a fixes-only patch; off shows nothing on updates ([What's New after an update](#whats-new-after-an-update))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `museSpark.reports.planMaxBytes`  | `0`                                                                                     | Largest plan file reports read, in bytes. No limit unless you set one: 0 (the default) reads the whole plan however large, and a plan past a set value is refused with input-size drift naming your limit; machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `paidDailyBudgetUsd`              | `0`                                                                                     | A daily limit in USD you set for interactive paid extras (`0`: none, the default); machine-scoped. Each request's reported cost joins the shared day's total after it ends; daily reservations persist across windows. Tab uses its own separate ledger.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `linuxDictationModel`             | `true`                                                                                  | Free offline English dictation on local Linux x64/arm64. First use asks once before the helper (~7.6 MB, release assets) and model (74 MiB, Hugging Face) downloads. `false` stops dictation and removes the helper, the model and partial downloads; enable and reload to resume. Windows/macOS are unaffected.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `dictationEngine`                 | `"system"`                                                                              | Model API dictation engine: `system` (free default) or `museVoice` (paid, bounded and admitted before connecting). Muse Code retains its explicit voice opt-in.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `mediaMaxUploadMiB`               | `0`                                                                                     | Uploaded media cap in MiB. No limit unless you set one: 0 (the default) opens any size, and a set value has no maximum; machine-scoped. An attachment past a set value is refused before it is read                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `mediaUploadExpiryDays`           | `7`                                                                                     | Uploaded media expiry in days (7 by default; a whole number of days of 1 or more is honoured as set); machine-scoped. **Delete Uploaded Files…** removes them early                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `screenRecordingMaxSeconds`       | `0`                                                                                     | Screen recording length cap in seconds. No limit unless you set one: 0 (the default) records until stopped, and any other whole number of seconds is used as set; machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `mediaAudioAction`                | `"transcribe"`                                                                          | What attached audio becomes: `transcribe` (paid Muse Voice, consent first) or `sendAudio` (only on a model with captured audio support; otherwise an explicit refusal); machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `mediaConverterPath`              | `""`                                                                                    | Absolute path to the `ffmpeg` that converts attached sound for transcription; empty uses documented installs only, never `PATH`. A set path is the only candidate and must pass the trusted-path check; machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `serialPythonPath`                | `""`                                                                                    | Absolute path to the Python 3 this machine uses for serial access to boards (macOS and Linux), for example the `python3` of a virtual environment that has `pyserial`; empty finds `python3` on `PATH` outside the workspace. A set path is the only candidate: it must be a file that exists and must not be inside the workspace; machine-scoped                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `--max-requests <count>`          | 30 / 1–500 (Model API)                                                                  | Uses the remaining allowance, reserves the last model call for a summary without tools, then returns `request_cap`, exit 5, with that summary in `finalMessage`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `--max-budget-usd <usd>`          | Required on Model API                                                                   | Hard spending admission remains separate from the request allowance.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `resourceGovernor`                | `true`                                                                                  | Enable this machine's governor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `resourceCpuMaxPercent`           | `null`                                                                                  | 0–100%; no CPU limit until configured; sustained for 30 seconds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `resourceMemoryMaxPercent`        | `null`                                                                                  | 0–100% in use; no memory-use limit until configured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `resourceMemoryMinFreeGiB`        | `null`                                                                                  | 0 GiB or more; no memory floor until configured; effective floor at most 15% of RAM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `resourceGpuMaxPercent`           | `null`                                                                                  | 1–100%; no GPU probe until configured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `resourceDiskBusyMaxPercent`      | `null`                                                                                  | 1–100%; no disk-busy probe until configured                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `resourceDiskMinFreeGiB`          | `null`                                                                                  | No floor until configured; a set floor of zero or more is honoured as set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

| `mediaMaxUploadMiB` | `200` | Uploaded media cap in MiB, minimum 1 and no maximum; machine-scoped. An attachment over it is refused before it is read |
| `mediaUploadExpiryDays` | `7` | Uploaded media expiry in days (7 by default; a whole number of days of 1 or more is honoured as set); machine-scoped. **Delete Uploaded Files…** removes them early |
| `screenRecordingMaxSeconds` | `0` | Screen recording length cap in seconds. No limit unless you set one: 0 (the default) records until stopped, and any other whole number of seconds is used as set; machine-scoped |
| `mediaAudioAction` | `"transcribe"` | What attached audio becomes: `transcribe` (paid Muse Voice, consent first) or `sendAudio` (only on a model with captured audio support; otherwise an explicit refusal); machine-scoped |
| `mediaConverterPath` | `""` | Absolute path to the `ffmpeg` that converts attached sound for transcription; empty uses documented installs only, never `PATH`. A set path is the only candidate and must pass the trusted-path check; machine-scoped |
| `serialPythonPath` | `""` | Absolute path to the Python 3 this machine uses for serial access to boards (macOS and Linux), for example the `python3` of a virtual environment that has `pyserial`; empty finds `python3` on `PATH` outside the workspace. A set path is the only candidate: it must be a file that exists and must not be inside the workspace; machine-scoped |
| `reportsPlanMaxBytes` | `0` | Largest plan file reports read, in bytes. No limit unless you set one: 0 (the default) reads the whole plan however large, and a plan past a set value is refused with input-size drift naming your limit; machine-scoped |

The Model API backend's shell tool applies `terminal.integrated.env.*` the
way VS Code's terminal does. A restart of Muse Code, for a setting, trust
granted, a sign-in or a crash, keeps the conversation: the running turn is
stopped and the next message resumes the same session.

### Proxies and certificates

- **The extension's own requests** (the Model API, the paid features, Muse
  Voice's socket) go through VS Code's network support, as every
  extension's `fetch` does on every VS Code this extension supports, and
  its WebSocket from VS Code 1.112: `http.proxy`, or
  the system's proxy settings or PAC file; proxy authentication as VS Code
  handles it (Basic and Kerberos); `http.noProxy`; and the
  operating system's certificate store while `http.systemCertificates` is
  on. `http.proxySupport`, `http.fetchAdditionalSupport` and
  `http.webSocketAdditionalSupport` must stay on (their defaults) for that.
  A network that inspects HTTPS needs its root in the system store. Naming
  the root's file in `NODE_EXTRA_CA_CERTS` before VS Code starts works only
  with `http.systemCertificates` off: in the M56 drill the variable did not
  help while that setting was on (its default).
- **Muse Voice on VS Code 1.101 to 1.111**: those versions do not route an
  extension's WebSocket, so Muse Voice's socket goes to Meta directly,
  without VS Code's proxy, proxy authentication, `http.noProxy` or the
  certificates VS Code adds. Behind a proxy or a network that inspects
  HTTPS, use VS Code 1.112 or later for Muse Voice; the Model API's requests
  are routed on every supported version. On 1.99 and 1.100 Muse Voice is
  unavailable (their Node has no WebSocket). While `http.proxy` is set on a
  version that does not route the voice connection, the microphone stays
  unavailable and says so instead of recording audio that cannot be sent.
  An editor built on VS Code may route neither; **Muse Spark: Diagnostics**
  says which of the two this one routes.
- **Muse Code** reads proxy variables from its environment (`HTTPS_PROXY`,
  `HTTP_PROXY`, `ALL_PROXY`, `NO_PROXY`). The extension hands it VS Code's
  `http.proxy` (and `http.noProxy`) when neither its environment nor
  `environmentVariables` sets one, in either case; a proxy VS Code finds in
  the system settings or a PAC file does not reach it, so set `http.proxy`
  or `HTTPS_PROXY` in `environmentVariables`; keep proxy credentials out of
  shared workspace settings. If `http.proxy` or `http.noProxy` has the wrong
  type, the extension ignores that value for Muse Code instead of passing it
  into the CLI's environment; correct the VS Code setting to restore it.
  Loopback bypasses an environment proxy, so Muse Code reaches the extension's
  `ide` tools. Muse Code also has its own `endpoint_transport.proxy` setting,
  which this extension does not manage. Muse Code 1.3.0 trusts the operating system's certificate
  store; `SSL_CERT_FILE` or `SSL_CERT_DIR` replace that store for it
  entirely, so a file named there must hold every root it needs.
- **Muse Spark: Diagnostics** reports which of these are set (never a
  proxy's address), whether this editor routes the extension's `fetch` and
  WebSocket at all, and known-safe source and generation fields from
  Muse Code's managed configuration (`muse config status`). Unrecognized
  lines and failed-command output stay out of the public-issue report.

## Requirements

- VS Code 1.99.0 or newer, on Windows, macOS or Linux, or an editor built
  on it: VSCodium 1.99.3 and 1.135 were tested; code-server and Eclipse
  Theia are not yet tried for real (see [hosts.md](docs/ide-compatibility/hosts.md)). On 1.99 and 1.100, whose
  extension host is Node 20, Muse Voice is unavailable; on 1.101 to 1.111 its
  socket does not use VS Code's proxy support (see
  [Proxies and certificates](#proxies-and-certificates)).
- The [Muse Code CLI](https://dev.meta.ai/products/muse-code/) signed in with
  a Meta account (subscription), or a Meta Model API key (pay as you go).
- `git` on `PATH` for `.gitignore`-aware `@` mentions, worktrees, turn
  checkpoints (**Restore Files to Here**), best-of-N (git 2.36 or newer) and
  the Model API prompt's git facts (optional; VS Code's file search is used
  without it). Commit and push use VS Code’s built-in Git extension, and pull
  requests use VS Code’s GitHub sign-in. The extension runs git only in a trusted workspace and only
  from an absolute `PATH` entry, never a copy inside the workspace.
- Python 3.12 or newer on `PATH`, only for the
  [bundled skills](#bundled-skills)' delivery helpers.
- Voice dictation in a local window: Windows; macOS with Dictation or Siri
  enabled; Linux x64/arm64 with PulseAudio or PipeWire's PulseAudio service
  and consent to acquire the English model.
- A trusted workspace for rules, skills, memory, MCP servers, hooks and
  shell commands; in
  Restricted Mode the panel chats and edits under the chosen permission
  mode, and paid features you turned on still work, but nothing more.
  The first workspace folder is the root: the open-file chip, `@` mentions,
  drops, the Problems panel the agent reads and relative file links all
  belong to it (a folder added inside it counts as part of it); a file in
  another folder is mentioned by its absolute path. Virtual workspaces are
  not supported.

## Privacy and security

### Paired Devices integration in development

Devices is off by default and remains unshipped. The `Muse Spark: Open Devices
in a Tab` command opens the Devices tab; its code loads only when opened, and
the document waits for its ready handshake before host observations replay.
Invitations render as QR codes (with the copyable text as fallback) carrying
the public certificate, fingerprint, address, protocol version and bounded
validity — never a private key. Pairing, discovery, remote execution and
per-action approvals need lane K's owner binding first: those actions refuse
explicitly with recovery guidance instead of proceeding unchecked. Opening the
tab starts no listener, discovery, model or remote task. Devices runs in VS
Code on a local desktop window: in a Remote SSH, Tunnels, WSL, container or web
window it refuses with recovery guidance before storing anything, and the
other editors do not offer it yet. If the QR code cannot load, the tab says so;
the copyable text invitation works on its own, and **Try again** reloads the tab
(offered only while no action is waiting), keeping any invitation text you
pasted. See the
[feature inventory](docs/devices-reference.md) and
[integration certification](docs/certification/m100.md).

The integration caller must provide local execution and approval authorities.
A peer receives no credentials, provider settings, consent, remembered approval
or merge authority. Offers and grants are receiver-local; pairing alone offers
no work. Pause offers is not a physical Stop. Cancellation starts before journal
access, and channel corruption starts Stop before reporting, while occupancy and
spending liability remain held until durable retirement is proved.

QR rendering, mDNS runtime binding, the M95/M96 execution owners, board and Git
result adapters, native Windows storage protection and concrete printer/CNC/MCU
action controls remain prerequisites. Generic software simulator receipts do not
qualify physical hardware or unattended operation. Remote/headless receivers are
refused. Any later listener setup must name its application, selected interface,
port and local firewall exposure. A failed route is reported as blocked or
unavailable; a timeout alone does not identify the firewall as the cause.

The fake-only shared UI keyboard check is `node scripts/devices-keyboard.mjs`.
Set `CHROME_PATH` to the installed Chrome's absolute path if the launcher name
is not resolved on your platform.
Generate the help inventory with `node scripts/gen-reference.mjs`; verify it with
`npm run check:reference`.

- Model-run shell commands and native helpers do not inherit credential
  variables (`*_TOKEN`, `*_SECRET`, `*_PASSWORD`, `*_PASSPHRASE`, `*_API_KEY`,
  `*_ACCESS_KEY`, `*_PRIVATE_KEY`, `*_SECRET_KEY`, `*_CREDENTIALS`, `*_AUTH`,
  `*_PAT` and known cloud credentials), including Azure DevOps PATs,
  `SYSTEM_ACCESSTOKEN`, Terraform's `TF_TOKEN_*` and credentials set by terminal
  environment overrides. Harmless names such as `TOKENIZERS_PARALLELISM` and
  `KEY_PATH` remain available.
  The machine-scoped `museSpark.shell.passEnvironmentVariables` setting is
  an array of names, default `[]`, never values. Naming a credential permits
  an interactive top-level shell or `!` command to receive it: the command
  can expose its value in tool output to the conversation and model provider.
  Verification/`then_run`, schedules, child/team workers and hooks never honor
  this exception. An interactive command moved to the background retains its
  starting environment. The command's origin is captured when it is created
  and its admission is rechecked at spawn: a delayed scheduled command stays
  fenced after its turn ends or another interactive turn starts.
  MCP servers receive only their narrow host environment
  and explicitly configured `env`; browser checks use a private environment.
  Muse Code's own credential inheritance stays unchanged. ACP/headless tools
  remain credential-free and offer no pass-through option.
- Your prompts, attachments, mentioned files and tool output go to Meta
  only when you press Send. The exceptions are ones you set up: on the
  Model API backend an MCP server you configured receives its tool calls'
  arguments, and with `museSpark.modelApiHooks` on your hook commands
  receive your prompt and bounded previews of tool and model calls. With
  `museSpark.modelApiRepoMap` on, every request also carries the repo map
  (file paths and definition names, no file contents). By
  default each message also carries the open file's path and any selected
  text (`attachOpenFile`); on the CLI backend each turn carries a short
  hidden note asking the model to offer choices through the question card.
  In Auto on Muse Code, [the reviewer](#the-auto-reviewer-on-muse-code)
  sends your latest message, the turn's earlier calls and the request it
  judges to Meta as one more Muse Code turn on your subscription
  (`museSpark.museCodeAutoReviewer`). [Muse Judge](#muse-judge) can also send
  a redacted risk question about an already held approval, using that same
  model on your subscription (`museSpark.judge.engine`, `auto` by default).
  The extension has no telemetry
  and no hosted server of its own. Details: [PRIVACY.md](docs/PRIVACY.md).
- A pasted Model API key lives only in VS Code's SecretStorage, is sent only
  to `api.meta.ai`, is never passed to any child process, and never reaches
  settings, logs or the CLI.
- Contributor-tier models (Meta may train on their traffic) are opt-in with
  one confirmation per model in each panel, and refused with
  `museSpark.confidentialWorkspace` at model selection and every message
  dispatch, including steering, queued/timed preparations and review. Checks
  repeat after pending confirmations and setup before a model switch or
  resume. Turning the setting on cancels and retires existing contributor
  sessions; select a standard model before sending again. A resumed session
  discovered on a contributor model moves to a standard model when blocked
  or when its confirmation is declined. Requests already dispatched cannot
  be recalled.
- Voice audio stays in memory on Linux and on the machine on Windows; on macOS Apple recognises on
  the device or on its servers under Apple's terms. With Muse Voice selected (paid; free OS dictation is the default), the recording goes to Meta's Muse Voice Transcribe while
  you record, and nowhere else.
- The paid features (web search, image generation, Muse Voice, Model API
  subagents, Auto reviewer, best-of-N and scheduled prompts) are available by
  default on Model API; nothing is billed before paid-use consent and budget
  admission. A repository cannot change their machine-scoped settings.
- Turn checkpoints keep the model's own file-tool bytes, including ignored
  files its tools change, under this extension profile's global storage,
  `checkpoints/<canonical-root-key>`, as described in the Panel section.
  The shadow repository and per-instance journals stay outside the
  workspace's `.git`; that folder is readable by your user only (on macOS
  and Linux). Copies stay on the machine and are removed by conversation
  retention or by removing that directory. Unreferenced file copies are swept
  after a one-hour grace period when no writer is live. Shared journal metadata remains
  until all its instance's units are retired. See **Turn
  checkpoints** in [The panel](#the-panel).
- Model API conversations are stored, per workspace, in VS Code's storage
  directory for the extension (not in the repository); ones idle longer than
  `museSpark.cleanupPeriodDays` (30 days by default) are deleted, and
  removing that directory deletes them all. The History dialog archives, it
  does not delete.
- A `/review` of git's changes sends their diff, the changed files' names
  and, for one commit, its message with the review turn, as a message would
  send them; environment files, keys and credentials are left out of the
  diff and only named. Reviewer system instructions omit git metadata; the
  review turn carries that material inside its untrusted markers. Date and
  workspace rules remain in the system prompt. The review pane and its Revert
  stay on this machine.
- The log records what happened (sessions, turns and their times, approvals,
  failures) and never your prompts, files, dictated words or the model's
  output; keys are redacted. A Model API MCP server's own stderr is logged
  line by line as the server writes it.
- For [Reporting a problem](#reporting-a-problem), each window keeps a
  small journal of failures in the extension's global storage: fixed event
  kinds, error codes, versions and frames inside the extension's own
  bundles, for 7 days and at most 256 KiB. It never holds prompts, code,
  model output, messages, absolute paths or credentials, and a report
  leaves the machine only through an export you choose. Details:
  [PRIVACY.md](docs/PRIVACY.md#reporting-a-problem).
- The usage insights read the Muse Code CLI's trace logs on this machine and
  send nothing anywhere.
- On the Model API backend Meta caches the start of each request to answer
  the next one faster and cheaper; the extension asks for the shorter
  `in_memory` retention by default. Only your machine-scoped
  `museSpark.modelApiPromptCacheRetention` setting can request up to 24 hours;
  a repository cannot extend your choice. The cache key is a digest of the
  model, instructions and tools it starts with, not a session or user id.
  On OpenAI GPT-5.6 and later your machine-scoped
  `museSpark.modelApiPromptCacheTtl` setting can ask for a 12-hour minimum
  cache lifetime instead of the 30-minute default; OpenAI bills the longer
  lifetime's cache writes at 2.5 times the input rate instead of 1.25 times.
- Behind a corporate network the extension's requests use VS Code's proxy
  and certificate settings, and Muse Code gets the proxy and certificate
  variables described under [Proxies and certificates](#proxies-and-certificates).
- [Web fetch](#web-fetch) downloads the pages the model names from your
  machine and sends their text to the model like any other tool output. It
  asks first for each host on the Model API backend, except in Bypass, which
  asks nothing, and Plan refuses it; on Muse Code the extension asks before
  every fetch, whatever the mode. The full address goes to that site, so a URL the model
  writes can carry what the conversation holds; the approval names it whole.
  Only public `https://` addresses are fetched, the address checked is the
  address used, and the log names the host only.
- The [browser check](#browser-check) runs your page in Google's Chrome
  for Testing headless shell, downloaded from `storage.googleapis.com` after
  you agree (or by `museSpark.browserCheckRuntime`) and checked against the
  version this release pins, with a fresh private profile, never yours, over
  the browser's debugging pipe, never a network port. What the page shows,
  logs and requests goes to the model as tool output; on the Model API
  backend that includes a screenshot of the page, sent to Meta with the next
  request. All its traffic goes through the extension's own proxy, which
  passes plain `http` to this computer only, unless you widen a host; `https`
  and WebSockets to a widened host pass encrypted and unread, and a site
  there may sign in as you with this computer's account.
- Workspace rules, skill files and the memory snapshot are read only in a
  trusted workspace; on the Model API backend their text is part of what
  goes to Meta with each request, on the CLI backend Muse Code sends them
  under its own terms. The memory snapshot is each scope's `MEMORY.md` and
  its notes' names, your personal scopes included; a note's text goes only
  when the model reads it.
- The [bundled skills](#bundled-skills) are files of one pinned release,
  checked against its published SHA-256 when it is vendored, with each
  file's hash pinned by the tests; nothing is downloaded while it runs. Installing them for Muse Code writes
  only under Muse Code's config folder (`muse/skill-sources/` and links in
  `muse/skills/`), only when you click Install or Update or run the command,
  and Remove deletes only what carries the install's mark.
- The Model API backend's file tools resolve every path through the file
  system before touching it: a path that leaves the workspace, directly or
  through a link, is refused, and Windows names that would be reinterpreted
  (alternate data streams, device names, trailing dots) are refused too.
  Text reads and writes use the checked canonical target if a workspace
  link changes between the check and the operation. Paid image output is
  reserved at that same checked target before the API request.
  Its shell tool starts PowerShell or bash by absolute path with the
  environment VS Code's own terminal would give (the editor's internal
  variables removed). Stop and a timeout end everything a command started:
  its process group on macOS and Linux; on Windows the job object each
  command runs in, through a small helper the extension compiles once into
  its own storage with PowerShell's `Add-Type` (where policy forbids that,
  the log says so and a sweep of the process table stands in).
- Git and pull requests: commits and pushes go through VS Code's own Git;
  a push always asks and never forces. A pull request goes to
  `api.github.com` with the token of VS Code's GitHub sign-in, read for
  each call and never stored or logged; it carries only the title,
  description and branch names the form showed you, credential-shaped text
  masked. Someone else's pull request opens held: Plan mode, no project
  configuration, until you trust that worktree in the panel's card.
- The webview runs under a strict CSP (`default-src 'none'`, per-load script
  nonce, no remote origins, no inline styles); every message between host and
  webview is validated with a zod schema.

### Safer Windows paths

On Windows, ambiguous spellings are refused at workspace, checkpoint and
worker admission: device paths and namespaces, alternate data streams,
drive-relative paths, trailing dots or spaces, and reserved names. A
flagged write asks for a one-time manual answer instead. Ordinary
workspaces on any drive keep working, and a UNC path is admitted only
inside a UNC workspace. Schedules, helpers and vault paths verify against
the folder their caller owns: links at or above it are accepted by
resolved identity (a relocated profile stays trusted), and everything
below it must be a plain file or folder.

## Troubleshooting

- **What happened, in order** — **Muse Spark: Show Logs** opens the log.
  - **What it records:** every failure the panel or a popup showed, and
    anything that failed unseen, including an error inside the panel itself.
  - **With ids and times:** each session as it started, resumed or forked;
    each turn with its result, its duration and when its first output came;
    approvals; sign-in changes; and why the backend restarted.
  - **Kept out:** your prompts, files, dictated words and the model's output.
    Keys are redacted. A Model API MCP server's own stderr is logged as it
    writes it.
  - **More detail:** set the channel's level to **Trace** (the gear in the
    Output view) to see how long each Muse Code command and Model API
    request took.
- **A Model API request fails with "The server's certificate is not
  trusted"** — the network inspects HTTPS and re-signs it with its own
  root. Install that root in the operating system's certificate store and
  keep `http.systemCertificates` on, or turn `http.systemCertificates` off
  and name the root's file in `NODE_EXTRA_CA_CERTS` before starting VS
  Code; the variable does not help while that setting is on. Muse Code
  reads the system store too.
- **"The proxy asked for credentials"** or **"The proxy refused the
  connection (HTTP 403)"** — the proxy wants a sign-in VS Code did not give
  it, or does not allow `api.meta.ai`. Check `http.proxy` and
  `http.proxyAuthorization`, or ask for the host to be allowed.
- **Muse Code cannot reach Meta behind a proxy the browser uses** — the
  proxy comes from the system settings or a PAC file, which only VS Code
  reads. Set `http.proxy`, or `HTTPS_PROXY` in
  `museSpark.environmentVariables`, and the next message restarts Muse Code
  with it. **Muse Spark: Diagnostics** says where Muse Code's proxy comes
  from.
- **A permission mode is refused with "Muse Code's configuration … does not
  allow this permission mode"** — its default permission profile or a
  policy your administrator manages caps the modes; choose a stricter one.
  **Muse Spark: Diagnostics** prints `muse config status`.
- **A Model API reply ends with "sent nothing for 300 s"** — the stream
  stalled, so the turn was ended rather than left running until **Stop**.
  Send the message again to retry.
- **A Model API reply ends with "<provider> refused the request"** — the
  provider answered but refused: its account is out of credit, the stored
  key was rejected, the request was rate-limited, and so on. The sentence
  names the provider, says what to do, and quotes the provider's own words.
  A refusal answered before any processing is never billed: the turn's
  result counts it with settled 0 and uncertain 0.
- **The agent says a file is too large (Model API backend)** — the file tools
  read and edit text up to 10 MiB; images and PDFs reach the model whole
  through the media reader (bounded only by host memory); the search tool
  skips files over 1 MiB. The agent can read part of a larger file with a
  shell command.
- **Sign-out does not finish, or the panel stays gated** — sign-out asks
  Muse Code to sign itself out (`account/logout`). Only when Muse Code
  still reads signed in afterwards does it open `muse logout` in a
  terminal, with `museSpark.environmentVariables`, so it signs out the
  same config home. With `META_API_KEY` set, Muse Code cannot confirm the
  logout itself; the extension then reads the sign-in again and opens no
  terminal once it shows none.
  - **Waiting for the terminal:** the panel stays gated, with **Check
    again**, until `muse logout` has run. That command leaves
    `~/.config/muse/auth.json` behind with no sign-in in it, and the
    extension reads that as signed out. Choose **Check Again** once the
    terminal is done. If the terminal could not open, run `muse logout`
    yourself.
  - **An inherited `META_API_KEY`:** it stays outside the extension. Remove
    it from your environment or VS Code's configured environment variables,
    then choose **Check Again**. Browser approval cannot override that key's
    billing priority.
  - **Sign-out protection could not be saved:** finish `muse logout` and
    remove `META_API_KEY` before reopening VS Code.
  - **The old CLI sign-in remains:** a fresh browser approval can replace
    it. The panel uses that sign-in only after Muse Code confirms it.
  - **The stored Model API key cannot be deleted:** sign-out stops this
    window's backend and keeps it gated until the key can be cleared.
- **The panel says Muse Code cannot start because its sign-in file is in
  the macOS format** — the `auth.json` it names came from a Mac: a
  version-2 file, or one whose sign-in lives in the Keychain. Muse Code
  1.4.0 on Windows and on Linux exits at startup with such a file, even an
  empty one. Move or rename the file, then sign in again. With
  `META_API_KEY` set, Muse Code starts anyway and uses the key.
- **The panel shows signed in on macOS, but the first message asks you to
  sign in** — on a Mac the token is in the login Keychain, and the
  extension asks Muse Code about it only when you act: a click in the
  panel (sign-in, sign-out, **Check Again**), or the **Sign Out** or
  **Diagnostics** command. That goes for any `auth.json` on a Mac but the
  empty one a sign-out leaves, since what Muse Code 1.4.0 does there with
  another file has not been seen. A Keychain prompt never appears just
  because VS Code opened. Choose **Check Again** to have Muse Code asked
  afresh now. **Muse Spark: Diagnostics** says whether the Keychain item exists,
  looked up without reading the secret; it also asks Muse Code for its
  sign-in, and Muse Code may read the Keychain to answer, which can show
  the Keychain's prompt.
- **Browser sign-in fails with "keychain write failed (internal error
  -2147483648)" on Windows or Linux** — Muse Code 1.4.0-R4161.1 could not
  save a sign-in there
  ([#38](https://github.com/meta-models/muse-code-sdk/issues/38),
  [#53](https://github.com/meta-models/muse-code-sdk/issues/53)). R4302.1
  fixed it, and Muse Code's launcher updates itself; 1.4.0-R4302.1 or later
  needs nothing more (**Muse Spark: Diagnostics** shows the version). Only
  if you are stuck on R4161.1: add `TBH_CREDENTIAL_BACKEND` with the value `file` to
  `museSpark.environmentVariables` and to the terminal you sign in from.
  That undocumented switch, which Meta's own SDK tests use, keeps the
  sign-in in `auth.json`. Remove it after updating, and never set it on
  macOS, where it hides a Keychain sign-in.
- **Every shell command fails with `sandbox enforcement unavailable`** — Muse
  Code runs commands inside an OS sandbox that needs a one-time administrator
  setup on Windows. The panel offers it in a notification ("Set up now"
  relaunches `muse sandbox windows setup` through the UAC prompt); the same
  flow is **Muse Spark: Set Up Shell Sandbox**. Start a new conversation
  afterwards. Linux and macOS need no setup.
- **"Muse Code's Windows sandbox is still being prepared"** (the command
  failed with `ACL publication lock … timed out`) — after the setup, Muse
  Code 1.4.2 gives its sandbox read access to your files once, in a
  background worker, and a command that needs that worker's lock gives up
  after two minutes. On a large user profile the worker can take a long
  time (over an hour on a test machine with many repository copies in the
  profile). Try again later; the setup is not needed again.
- **Shell commands run in `C:\Windows\System32\WindowsPowerShell\v1.0`
  instead of the project, or never finish** — Muse Code's Windows sandbox
  does not reliably run commands in folders under `C:\Users\<you>`
  ([meta-models/muse-code-sdk#26](https://github.com/meta-models/muse-code-sdk/issues/26)).
  1.3.0 and 1.4.0 started them in PowerShell's folder. 1.4.2 ran them in
  the project on one machine, but on a freshly set-up machine a sandboxed
  command there never finished, even after the worker above had run
  (2026-10-04). On 1.4.3-R5018.1 the owner's prepared machine again printed
  the project directory, but its approved shell file write was denied
  (2026-10-05); a fresh setup has not been retested. With
  `museSpark.shellSandbox` at `auto` the extension
  starts Muse Code without the sandbox for such workspaces: commands run
  directly as you, in the project, still gated by the approval cards, but
  Muse Code's file tools can then write anywhere without asking, and the
  panel warns once per window. A workspace outside your user profile (such
  as `C:\code`) keeps the sandbox. `muse` keeps the sandbox regardless
  (worth trying if commands run for you); `off` never sandboxes.
- **No Rename, conversation rewind or Side chat with Muse Code on Windows** —
  Muse Code refuses `session/rename` and `session/fork` on Windows (1.3.0,
  1.4.0, 1.4.2-R4684.1, 1.4.3-R5018.1 and 1.4.4-R5419.1, retested October 10;
  [#30](https://github.com/meta-models/muse-code-sdk/issues/30),
  [#31](https://github.com/meta-models/muse-code-sdk/issues/31)), so the
  panel does not offer fork-based actions there, whatever the version, until
  a release is verified to fix them; **Rewind Code to Here** still works
  (**Restore Files to Here** needs a Model API session on every platform),
  and the Model API backend offers all of them.
  The [Windows 1.4.4 capture](docs/certification/m53.md#c-m53-1-windows-144-retest-2026-10-10)
  includes completed-turn cuts, a second host, close/resume and TUI `/fork`;
  all still fail. Rename's trace reports `unsupported_platform`.
- **"Muse Code applies your approvals in this conversation but reports an
  error for each one"** — Muse Code on Windows can fail its own approval
  ledger after applying a decision ("approval ledger durability fence",
  [#29](https://github.com/meta-models/muse-code-sdk/issues/29)). On
  1.4.2 this affected every decision of a conversation that went through
  the fault below. The panel says so once. The card follows what Muse Code
  does next and is never offered again, because the decision applied.
  Upstream reports #29 fixed in **1.4.3 or later**; a 1.4.3-R5018.1 shell
  approval returned `accepted`, `terminal: true` without the fault on
  October 5. On older versions the notice includes the update command:
  Windows PowerShell `irm https://dev.meta.ai/install.ps1 | iex`
  (macOS/Linux: `curl -fsSL https://dev.meta.ai/install.sh | sh`). Restart
  Muse Code after updating. The extension still detects and reports an
  actual ledger fault on newer or unknown versions. **New Conversation**
  also avoids the older fault. This check did not certify recovery of an
  already damaged session; [the live receipt](docs/certification/muse143.md)
  records its scope.
- **"Muse Code refuses every message in this conversation"** — Muse Code 1.4
  ("approval replay failed: decision stage evidence contains an unrecorded
  human resolution") fails every message of a conversation whose turn
  stopped while a multi-step command was partly approved. **Restart Now**
  stops Muse Code, and your next message starts it again and continues the
  conversation. **New Conversation** starts afresh. The panel now rejects
  the waiting step before a Stop, which keeps the conversation usable.
- **A stored-output read that takes a while** — a busy Muse Code answers
  stored-output reads one after another, and the panel waits for each one
  instead of giving up, saying so while it waits. The row keeps the diff it
  already has, and collapsing and expanding the row asks again. An open row
  without a page also retries once when the turn ends. Automatic edit-row
  reads wait until then. At most four reads per panel go to Muse Code at a time,
  so late replies can still supply the patch.
- **Muse Code is stuck, or slow and you want a fresh one** — run **Muse
  Spark: Restart Muse Code**. It stops `muse serve` and starts it again
  without reloading the window; a running turn is stopped, and each
  conversation continues with your next message.
- **"Muse Code is not answering. Restart it with "Muse Spark: Restart Muse
  Code"."** — three waits in a row went unanswered and nothing at all
  came from Muse Code for 90 s. The waiting commands keep waiting, with a
  still-waiting notice each minute, but new commands fail at once until
  Muse Code answers or restarts. When no turn was running, Muse Code was
  restarted already ("Muse Code stopped answering and was restarted.");
  while a turn runs, its notice offers **Restart Now**, which stops the
  turn. If Muse Code answers again on its own, commands go through again.
- **"Muse Code did not confirm your message reached the running turn"** —
  the message was for the running turn, and Muse Code stayed silent while
  the panel waited. It may still reach the turn, so it is not sent again;
  the composer keeps it. Look at the conversation before you send it again.
- **"This conversation's Muse Code log is damaged"** — Muse Code 1.4.2
  failed the session's event log ("event log failed: …"), after which it
  fails every message of that session. The panel refuses new messages to it
  instead and offers **New Conversation**; the conversation stays in History
  to read, and is not resumed by itself after a restart.
- **Model API charges while using the CLI** — the extension never hands your
  pasted key to the CLI (the "muse serve credentials" line in the Muse Spark
  log says which credential it started with). If the CLI itself holds a
  pay-as-you-go key (`muse auth set`) or `META_API_KEY` is exported in your
  environment, the CLI uses it, exactly as Meta documents.
  The standalone ACP agent strips credential variables and gives Muse Code
  only allowlisted process, profile, configuration-home, proxy and
  certificate-path variables. Its provider keys stay in the OS credential
  store and are read when used.
- **The Agent map says delegation is off** — Muse Code hides its subagent
  tools until `run.subagent_delegation_mode` is `"auto"` in its own settings
  file; the map's button opens that file. The extension never edits it.
- **Muse never starts a workflow** — Muse Code's `run.workflow_trigger_mode`
  may be `off` (no workflow tool) or `explicit` (only when you ask); the
  Agent map says which and opens the settings file.
- **A workflow has no Cancel, Skip or Retry button** — this increment
  follows its progress read-only. Owner controls wait for a captured
  accepted-command and outcome shape from Muse Code.
- **The Muse Spark sidebar is blank in Eclipse Theia** — Theia 1.75 does not
  start an extension when its webview view opens, so the view waits until
  something else starts it. Press **Ctrl+Esc** or run any Muse Spark command
  (**Open in New Tab**, **Show Logs**) and the sidebar fills in; it works
  from then on in that window.
- **The microphone says "Voice dictation failed: No microphone is available"**
  — Windows sees no recording device from this session (Remote Desktop hides
  the host's devices unless the client redirects a microphone). On macOS,
  "Siri and Dictation are disabled" means Dictation must be switched on in
  System Settings > Keyboard.

## Reporting a problem

**Muse Spark: Report a Problem** builds a bug report for this repository
without recording your conversation. The panel opens the same dialog from
the palette's **Support** item **Report an Issue…**, from **Report This** on
a recorded error notice or failed turn, and from **Report a Problem** on the
panel's crash screen. With no conversation open, the command opens one and
shows the dialog there; if the panel never becomes ready, the editor itself
offers the same report as **Copy Report**, **Save to a File** and **Open
Issue Page**, and **Report This** on a recorded row falls back to the same
editor-native way out when the dialog cannot open.

- **What goes in:** your description, support facts (versions, platform,
  backend and sandbox settings, whether the CLI was found and is signed in,
  whether a key is stored or `META_API_KEY` is set, what the Model API
  sign-in reads from that, the backend actually running conversations, the
  names of Muse Spark settings you changed, where you were when the dialog
  opened, the last notice you were shown, your last sign-in attempt and how
  the backend
  choice resolved — all in fixed words, never your text) and up to the last
  50 recorded failures with their ages, including sign-in, CLI probe and
  backend-choice events recorded before any conversation exists. The draft
  carries its build time (the ages' anchor), marks the event a **Report
  This** meant, and counts the records it left out; a fact its read could
  not answer reads `unknown` with a fixed reason instead of losing the
  report. Each item has **Remove**. The preview shows the exact, scrubbed
  text every export uses.
- **Where it goes:** **Copy Report**, **Open Issue Page** (this repository's
  new-issue form in your browser, filled in), **Save to a File**, or, where
  VS Code has it, **Use the VS Code Issue Reporter**. No description is
  refused: the field asks what you did, what you expected and what happened
  instead, and every export stays available with an empty one. The extension
  posts nothing itself, makes no network or model call and has no GitHub
  access.
- **When nothing can connect:** the dialog says so above the form and offers
  the landing screen's own two actions (sign in to Muse Code, add a Model
  API key). It never blocks the report.
- **When the draft cannot be rebuilt:** the dialog says so in its own status
  line and keeps your last draft; your next edit retries.
- **After a crash:** at its next start the extension offers once, "Muse
  Spark Code stopped unexpectedly last time — report it?". It cannot tell a
  crash from a killed process or a power loss, and it cannot see a crash in
  the moment after the extension starts, before its recorder has loaded.
- **Other editors:** `/report problem <what happened>` in any ACP editor
  (Zed, JetBrains, Neovim, Emacs) answers the same scrubbed draft in the
  reply with the issue link, and `muse-spark-code-acp report` prints the
  same kind of report in a terminal
  ([docs/acp.md](docs/acp.md#report-a-problem-m93)). The printed report
  takes an optional `--description` and says why it could not be built
  (field and fixed reason) on stderr and in the log; `--out <file>` writes
  the file. A report also builds on `android` (code-server on Termux).

What the recorder keeps, where, for how long, and what each export does:
[PRIVACY.md](docs/PRIVACY.md#reporting-a-problem).

## Headless and CI (M80)

The ACP package (`muse-spark-code-acp`) gains one-turn `exec`, a counts-only
`scan-secrets` command and versioned JSON/JSONL schemas. `action/` is a
same-repository GitHub review and fix Action, with an `action/apply`
sub-action. Their fake-only tests and the fake-only Action check were deleted on
2026-10-17 (no fakes; [`docs/real-life/unproven.md`](docs/real-life/unproven.md)
lists what they covered); the first live receipt with a real key (LA, on a candidate package) passed on
2026-10-05, but L, and LR after a release, are still pending, so this is
**not certified yet**. The Action installs the agent from npm and checks its
provenance (0.12.0 is the first npm release with `exec`), or a candidate
tarball you pin (`agent-package` with `agent-package-sha256`). With no
`max-requests` input the Action sets no request limit; a set value allows any
positive number of billable HTTP attempts, retries included.
[The CI guide](docs/ci.md) lists every option, exit code, bound and recipe.

```text
muse-spark-code-acp exec [options] <prompt>
muse-spark-code-acp exec [options] --prompt-file <path>
muse-spark-code-acp exec [options] -
muse-spark-code-acp scan-secrets <file> [--key-stdin] [--timeout <seconds>]
```

| Exec flag                | Default / range        | Limit behavior                                                                                                                                                   |
| ------------------------ | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--max-requests <count>` | 30 / 1–500 (Model API) | Uses the remaining allowance, reserves the last model call for a summary without tools, then returns `request_cap`, exit 5, with that summary in `finalMessage`. |
| `--max-budget-usd <usd>` | Required on Model API  | Hard spending admission remains separate from the request allowance.                                                                                             |

One turn runs through the existing ACP engine. Plan is the default and
Accept edits the only other mode; trust, bypass and hosted search are refused.
Every ordinary approval is denied and questions are declined. A Model API run
stays untrusted, so it starts no shell, check, hook, MCP, Git or web-fetch tool
process. Muse Code exec uses the existing sign-in, never starts a login and
takes no USD budget. Headless `exec` offers no subagent tools, by design:
child tasks are paid and headless has no one to consent, so the agent has
no flag for them — the built-in explore/second-opinion agents and custom
agents (roles) cannot run headless.

`exec` takes one literal prompt, `--prompt-file <path>` or `-` for stdin, plus
up to eight `--untrusted-file <path>` resources. `--output` is `text`, `json`
or `jsonl`; `--timeout` is an optional process deadline in seconds (any positive integer) — without it the run has no deadline of ours. Model API requires
`--max-budget-usd` and accepts `--max-requests`, `--ephemeral` and
`--key-stdin`; without `--key-stdin` it reads the local OS store. The stdin key
stays in memory and conflicts with a stdin prompt. CI never runs `auth set` or
gives the agent a key environment variable.

Budgets are positive ASCII decimals with at most six fractional
digits, parsed straight into integer micro-USD; the person sets the amount
with no ceiling of ours. Each request reserves its conservative input estimate
plus the resolved output cap (1024 by default), including cache-write premiums.
The refusal shows the input and output arithmetic. At 131,072 output tokens the
minimum reservation is $0.117965 for the contributor model ($0.127965 with
images) and $1.703936 for standard ($1.713936). The contributor model needs
`--allow-contributor-models`; its content may be used for training under
Meta's contributor terms. `--image-generation` also needs
`--permission-mode acceptEdits`; images are off by default and tallied per
use. `--muse-voice` likewise needs acceptEdits: attached sound is then
transcribed before sending, its bounded cost reserved against the run
budget before dispatch and settled from the receipt, tallied per use.
Each liability rounds upward. Missing receipts, transport loss,
cancellation and HTTP errors keep the full reservation. Only the latest
verified completed response plus ACP `end_turn` exits 0; unverified accounting
exits 9. Tool output text never leaves exec, and a cut-short agent message is
withheld whole.

`scan-secrets <file> [--key-stdin] [--timeout <seconds>]` scans one bounded UTF-8 file locally,
prints only a count and exits 0 when clean, 10 on matches or 2 on refusal or
error. The scan runs until it finishes or a signal stops it; `--timeout <seconds>`
sets a deadline per run for callers (such as CI) that want one.
Only known literals and patterns are covered.

`prompts use <id> [--chat active|new]` prints the prepared prompt text after
one review of the filled variables; the terminal inserts nothing into an
editor, so the review asks to print, not to insert. A script passes variables
as repeatable `--var name=value` and confirms explicitly with `--confirm`:
preview first without it (the run shows the text and stops, exit 7), then
repeat with it.

A ChatGPT plan model (`exec --backend modelApi --model chatgpt/…`) runs on
the ChatGPT subscription sign-in through the same path as the editor
protocol, with or without a Meta key; its attempts count against
`--max-requests` at no USD reservation. Without a grant the refusal names
the ChatGPT sign-in, never a Meta key.

With no unlocked credential store (Linux without Secret Service) the agent
still starts and the host opens: status commands and every refusal say
stored keys cannot be checked. A session attributes its spend to an
account, so with no readable store one starts only with a key passed for
the run (`--key-stdin`) or a file-configured provider; nothing is ever
written in plain text without an explicit choice.

On Windows a forced stop (an output pipe closed, or output still queued when
the cleanup grace runs out, or a distinct second signal's 300 ms grace ends)
terminates the process itself: process exit 1,
and buffered stdout/stderr may be lost. A result that was delivered keeps its
first-stop status, signal and logical exit code. Drained Windows exits and
POSIX keep the normal table. Standalone POSIX signal tests are skipped on
Windows.

The Action accepts triggers from OWNER, MEMBER and COLLABORATOR on
same-repository pull requests. Forks, bots, `pull_request_target`, public
self-hosted runners and a changed API head are refused before anything is
installed. It installs the agent before checkout and runs every Git child
through one sanitized runner. Only its launcher holds the key, and it passes
the key over stdin to exec and to the scanner. Only a completed run with exit 0
posts the sticky review comment or publishes a scanned text patch. Any binary
change (a generated image included) or detected secret withholds the whole
patch. Preparing and testing a patch and the maintainer-approved push are
separate jobs: read the proposal before you approve it. A candidate tarball is
unsigned and pinned by digest; a registry install checks npm 11.19.0's verified
bundles and the signer identity.

`npm run schema:report` regenerates the [report-v1 schema](docs/schemas/report-v1.schema.json).
`npm run schema:report -- --check` checks its committed bytes against the strict
shared report boundary. The schema ships beside the exec schemas in the ACP package.

`npm run schema:exec` regenerates the
[result](docs/schemas/exec-result-v2.schema.json) and
[event](docs/schemas/exec-event-v2.schema.json) schemas, and `-- --check`
compares the committed bytes; both ship in the package's `schemas/`.
After the production build, `node scripts/package-acp.mjs` packs the ACP
tarball.
`.github/workflows/action-live.yml` is the one live Action check (receipt LA): the
repository owner starts it by hand to run the real Action, on the product
package from the same commit, against one pull request, with the real key,
the contributor model and a hard $0.25 budget.
`.github/workflows/real-use.yml` is the live product check (receipt RU): the
owner starts it by hand to pack the product from any input ref and run the
`docs/real-use/` steps file against the real provider on the contributor
model by its explicit name, under the stated calls and dollar cap.
`scripts/real-use-setup.mjs` verifies the tarball is the ref's commit and
plants the startup traps, `scripts/real-use-run.mjs` holds the key (deleted
from its environment first, memory only, over private stdin solely to one
`exec --key-stdin` child per step) and writes the transcript, and
`scripts/real-use-check.mjs` judges it with no key anywhere and gates the
transcript's publication: a rejected run publishes nothing.

See the [ACP guide](docs/acp.md), the [CI guide](docs/ci.md) and the
[M80 record](docs/certification/m80.md) for tests, deliberate breaks, platform
results and what is still open.

`exec --team --backend modelApi --permission-mode acceptEdits
--max-budget-usd <usd>` runs the configured workspace team in-process.
Teams need two models — the run's own plus a second runnable model —
so with one model the run refuses and says so.
Every worker request shares the hard run budget; local engines need no key.
Questions deny, protected or unreviewed merges are held under a named ref
instead of discarded, and ordinary merges enter the run's
working tree after local checks, for M80's exact patch review. The run records
its board, copies and task refs in a cleanup ledger and removes them on
shutdown; a later run sweeps what a dead run left. Store the workspace `TeamSnapshot` in the
agent data folder's `acp/<workspaceKey>/team.json`; Default follows exec's
provider/model, and `.muse/team.json` can only lower limits. Muse Code and
external workers cannot run headlessly. See [the headless contract](docs/ci.md)
for snapshot fields, billing and cleanup.

The same stored team runs in the ACP agent's own sessions with
`muse-spark-code-acp --team` (either backend): a session is admitted on the
same two-model rule, its tasks ride the plan and task tool calls, and merges
ask in the editor carrying the diff. See
[Teams in ACP sessions](docs/acp.md#teams-in-acp-sessions).

### Other CI systems

Templates for GitLab, Azure, Jenkins and Bitbucket live under
[`ci-templates/`](ci-templates/gitlab-ci.yml); setup is documented in [the
CI systems guide](docs/ci-other-systems.md). They are not certified or
supported: no hosted run or release carrying the launcher has been
demonstrated, so no credential, execution or publication behavior is claimed
here. (The heading stays because the help reference links this anchor.)

## Keeping your machine responsive

M107's integration candidate adds one portable governor per harness process.
It is on by default and loads on the first governed launch. It holds nothing
back until you set a limit: with no limits set it measures and shows the
machine's state, and delays new background work only once your limits say the
machine is busy; running work continues. At pause, new
background launches and containment-helper builds are refused at once with
`Resources: Paused`, the words `muse-spark-code-acp resources status` prints.
Every launch names its lifetime: `login` runs in your terminal; browser and
clipboard hand-offs wait up to ten seconds for the OS adapter, discard its
output and never stop the browser it opened; CLI shutdown stops the work it
started. As policy, the governor
never kills or suspends a process, never imposes a hard memory limit, and never
controls your own terminals, editor or other applications. Model requests,
Tab, approvals, paid consent and Stop do not wait for it. It does not change
provider capabilities, permissions, paid consent or budgets.

On macOS, memory headroom includes free, inactive and purgeable pages. Runtimes
with libuv 1.52 or newer use Node's available-memory API. Older runtimes
(including Node 22 and older VS Code extension hosts) use the packaged signed
helper, with one idle child per governor and one request per sample. It asks
for no privacy permission and exits when the governor closes. If the helper
is missing, fails or times out, or a newer runtime has no available-memory
API, the reading stays unknown; free pages alone never stand in for headroom.
The shared sampler applies to the extension and ACP/headless hosts, including
editors that embed an older Node runtime.

These settings are machine-scoped; workspace values are ignored. Settings
names below start with `museSpark.`.

| Setting                      | Default  | Range or meaning                                                                                                             |
| ---------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `resourceGovernor`           | `true`   | Enable this machine's governor                                                                                               |
| `resourceCpuMaxPercent`      | `null`   | 0–100%; no CPU limit until configured; sustained for 30 seconds                                                              |
| `resourceMemoryMaxPercent`   | `null`   | 0–100% in use; no memory-use limit until configured                                                                          |
| `resourceMemoryMinFreeGiB`   | `null`   | 0 GiB or more; no memory floor until configured; effective floor at most 15% of RAM                                          |
| `resourceGpuMaxPercent`      | `null`   | 1–100%; no GPU probe until configured                                                                                        |
| `resourceDiskBusyMaxPercent` | `null`   | 1–100%; no disk-busy probe until configured                                                                                  |
| `resourceDiskMinFreeGiB`     | `null`   | No floor until configured; a set floor of zero or more is honoured as set                                                    |
| `resourceRelocate`           | `paired` | `paired`, `ask` or `off`; needs a paired device or runner route, not available yet. Paired-device relocation is unavailable. |

Levels are **normal**, **throttle**, **relocate** and **pause**. At throttle,
background capacity narrows to one per kind; at pause, new background work
waits. With an active approved runner route, sustained pressure can move queued
heavy checks to that SSH runner. The check keeps its existing command, repository,
snapshot and permission guards; the receiver rechecks load while reserving its
slot. Without an active route, pressure goes directly from throttle to pause,
and status says that work stays here. **Ask** asks before dispatch; **Keep here**
withdraws work until the receiver admits it. Lost admission replies retain
ownership and never trigger a duplicate local check. Paired-device relocation
remains unavailable. Foreground work has a twenty-second maximum wait at pause. **Run Now**
releases that wait; **Resume Now** overrides pressure for fifteen minutes,
without turning on an explicitly disabled governor. Unknown readings are shown
as unknown: they neither trip nor clear a level. Recovery has hysteresis and a
minimum dwell, so near-threshold readings do not flicker between levels.

Free disk space is sampled even with the optional disk-busy probe unset.
When you set a floor, disk-heavy launches wait below it; critical-volume
writes refuse with a reason whether or not you set one. The temporary-root
registry confines cleanup to recorded harness roots,
requires fresh exit and ownership proof, and retains failed-run roots for 24
hours. Native cleanup and all-volume watch bindings still need qualification;
the integration record names the remaining native delivery and storage qualifications.

The CLI accepts `muse-spark-code-acp resources status --json` and
`muse-spark-code-acp resources resume --json`. Status describes that command
process, rather than another running session's queue. Each
`muse-spark-code-acp` process has one governor, which the ACP agent, a
headless run and terminal commands share; the processes it starts are that
governor's work, so at throttle one background item per kind runs. Resume writes the
machine's bounded marker, read by loaded runtime hosts on their next refresh.
`resources history` and `usage resources` print the machine's resource
history, the same summary the usage page's **Resources** section shows
(`--json` gives the validated aggregate). The VS Code window's governor and
the ACP agent record minute readings, level and override events and the CPU
time and peak memory of the processes each started (not yet on macOS) into a
local journal under the usage folder, with the
usage-history setting as consent, checked when each reading is collected. It
keeps seven recorded days of detail (at most 10,080 minute readings and 1,000
events), shows the open minute as "This minute so far", and keeps one row per
completed day ("Earlier days") for the usage-history days. The usage page's
**Delete History** names how many resource entries it also deletes, and no
running window or agent writes anything from before the delete. One-shot commands and headless runs only read it. An unreadable
journal is reported as such, never shown as empty history. ACP's shared
command adapter provides `/resources`, `/resources resume` and
`/usage resources` through its injected runtime port.
See the [ACP guide](docs/acp.md#resource-status-and-resume) and
[CI guide](docs/ci.md#resource-governor-in-headless-runs).

In VS Code, after the window's first governed launch, a **Resources** chip
sits beside the heartbeat (or above the composer when no turn is running).
Its popover shows CPU, memory in use and available memory against your limits
(GPU and disk busy when you set them), what is waiting, any **Resume Now**
override and that relocation is not available on this build. Its buttons are
**Resume Now**, **Open settings** (the machine's `museSpark.resource*`
settings) and **Show Resources**, which opens the Usage & cost page where
resource history lives. A status bar item appears while the governor is
throttling or paused; at pause, one notice per conversation names
the reading, its limit and what is waiting, with the same three actions.

<p align="center">
  <img src="https://raw.githubusercontent.com/RandyNorthrup/muse-spark-code/main/media/readme/resources.png" alt="A running turn with the Resources: Throttling chip beside its heartbeat and the chip's popover open: CPU use 93% of 85%, memory in use 71% of 90%, available memory 4,939.2 MB against a 2,147.5 MB floor, relocation unavailable, two background checks and one worker waiting, and Resume now, Open settings and Show resources on one row, with Close focused" width="60%"><br>
  <sub>The <b>Resources</b> chip while throttling, opened by <b>Show resources</b></sub>
</p>

| Command                         | What it does                                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Muse Spark: Show Resources**  | Opens the chip's popover in the chat in view (opening a chat if none is), after one fresh reading |
| **Muse Spark: Resume Work Now** | Holds this window's governor at normal for fifteen minutes, then the readings decide again        |

Neither command turns on a governor you switched off; both say so and offer
the settings instead. Resume now applies to this window's governor; the CLI's
`resources resume` writes the machine marker its own runtime hosts read. The
chip and its schema load on first use, never with chat's first paint, and the
status item and notice load with the governor. The chip shows nothing for a
status that fails its schema check.

Other editors: ACP clients get `/resources`, `/resources resume` and
`/usage resources` through the runtime port, and terminals get
`muse-spark-code-acp resources`. JetBrains, Visual Studio and Eclipse (MHP's
native status widget and embedded chip) and the companion page can reuse the
same shared chip, status adapter and controls once their host bridges bind
them (M104); none does yet. The usage page (VS Code, the companion page and
native hosts' embedded page) mounts the usage-history section lazily from the
usage service's validated state. The actuator lifecycle, runtime spawn
binding, M96/M96c slots and M100 paired-device dispatch remain explicit
integration handoffs. The runner factory consumes the scheduler's complete
approval, ownership and task/Traffic ports; those production ports are not
joined in an installed editor yet, so no runner route is active and queued
checks stay on this machine. The [runner binding record](docs/certification/cm1073.md) names the
adapter contract and checks. Moving team tasks to paired devices, or moving a
running check after explicit **Move to** and proven retirement, remains with
the device route. Pairing, offers, repository mapping, receiver permissions and
paid consent remain required; headless relocation is refused.
The [M107 integration record](docs/certification/m107.md) and
[editor resource matrix](docs/ide-compatibility/resources.md) distinguish
component receipts from installed-editor acceptance.

## In progress

Integration work is tracked in the [roadmap](ROADMAP.md#in-progress).
Dormant schedule-v2 and estimator commands stay out of command discovery and
refuse when typed. Legacy `/loop` and manual `/compact` keep working.
Compatibility-only Settings values are retained without runtime reads. The
schedule switch controls the legacy `/loop` shortcut in Muse Code chat;
draft delivery selects the delivery carried in new drafts. `resourceRelocate`
controls the missing-route note on resource pauses,
and `modelApiAutoCompaction` turns automatic compaction on and off.
`vault.agentFence` still controls the
credential fence for interactive Model API shell commands; verification,
schedules, workers and hooks always remain fenced.

The unbound features include:

- <a id="estimates"></a>Capacity estimates
- <a id="the-vault"></a>Credential vault

The M110 base agent toolset layer pins all development tools for amd64 and
arm64, stages verified artifacts for an offline build, and measures the
base and separate compiler pack against their budgets. See the
[toolset build commands and integration limits](deploy/toolset/README.md);
this layer is groundwork for the node and sandbox editions.

## Development

The internal B1 confinement build is `npm run build:confine` on Linux.
It writes the native helper, generated privacy policy and portable inspect
API to `temp/confine/`; these artifacts are excluded from product packages.
The internal runner checks protected/private paths on canonical operands,
rejects noncanonical helper input, and lets a cancelled caller detach from
the shared self-test while session disposal still waits for its cleanup.
The runner is unbound from editor approvals. Its certification record is
[`docs/certification/m125-f1a.md`](docs/certification/m125-f1a.md), including
the Windows exception and the macOS capture requirement. F1b owns approval
integration; the shared runner adds no editor-specific behavior.

Resource admission and the lazy launch shims are shared through
`dist/resourceAdmission.js`; sampler, queue, tree accounting and disk policy
stay in lazy `dist/resourceGovernor.js`, and the governed process launcher
(profiles, the attested Windows job, bounded commands, hand-offs) loads beside
it as `dist/resourceProcess.js`. Windows helper preparation launches through
that launcher, so it ships with its callers (activation, `dist/acp.js`).
The controls and history have their own closure budgets, including history CSS,
without raising the 900 KiB startup or original 50 KiB deferred caps. The split
and packaging gates cover both VSIX and ACP delivery. See
[W's gate-fire record](<docs/certification/m107-w-wiring,-docs-and-gates-(last).md>).

## Sharing

### Saved prompts

Right-click your own message, a history entry, the composer, or an editor's
selected text and choose **Save Prompt**. History lets you choose the exact
user message first. **Prompt Library** offers search, tags, edit, delete,
duplicate, import, share, and insertion. Scope labels distinguish **My prompts**
from workspace prompts; **Copy to My Prompts** makes a personal copy.

The composer's compact **Prompt Library** toolbar menu offers **Save Prompt**,
**Share Prompt…** and **Use Saved Prompt…**. Right-click the input for the same
actions: VS Code uses its native menu; other shared-panel hosts open the compact
menu at the pointer. Save and Share appear only with nonblank text. Escape closes
the compact menu and returns focus to the input. Outside VS Code,
**Shift-right-click** retains the host's own clipboard menu; clipboard keyboard
shortcuts also remain available. Native/companion panel mounting still awaits M104.

Personal prompts live in the agent data folder, shared across workspaces and
editors on this machine. Workspace prompts live in `.muse/prompts/` and may
be committed to git. A saved personal prompt can be loaded in a fresh empty
workspace. **Use Saved Prompt…**, **Insert** and **Run with variables** review
variables and imported content, then fill the composer; they never send a
message. Save no secrets. Settings Sync mirrors personal prompts only when
`museSpark.syncPromptsAndBookmarks` is explicitly enabled globally. Turning it
on registers and merges the mirror immediately, even before opening the library.
Named variables accept whitespace inside `{{ name }}`; inserted values stay
literal, including text that looks like another variable. Prompt action failures
appear as error notices in the conversation.

Copy exports scrubbed text or Markdown. File export uses `.muse-prompt.md`
with versioned JSON front matter. Closing the prompt sharing UI cancels a pending
export, including one waiting on the Save dialog. Import from a file or a pasted public HTTPS
raw-file link (including a raw gist link) reads the whole prompt at any size
(a link reads under web fetch's own 5 MiB body bound), shows the
whole prompt, declared variables and destination scope, and marks the result
untrusted. A gist web page is HTML, so use its raw-file URL. Publishing secret
gists is phase 2; node links, team libraries and email are phase 3.

### Prompt sequences

**Prompt Sequences…** in the palette (or `/sequences`) keeps ordered lists
of prompts. Starting one sends the first step as your own message; each later
step goes only after the previous turn completes, and the run ends when a
turn fails or is cancelled, on **Stop**, on a session switch, or when the
panel closes. A run row above the composer names the step with **Stop**. On
the Model API each step is an ordinary billed turn under the session budget,
and the start dialog says so with the conversation and its permission mode.
Personal sequences live in the agent data folder, workspace ones in
`.muse/prompts/sequences/`; sequences never sync.

### Bookmarks

The header star bookmarks the open conversation; in History every row has a
star, and **Alt+B** toggles the highlighted row from the search box. The
**Bookmarked** group comes first, newest bookmark first; a stored title
stands in for a session the list has not named yet, marked not available
here with **Remove** as its only action. A bookmarked Model API session is
kept past `museSpark.cleanupPeriodDays`. Bookmarks sync only while
`museSpark.syncPromptsAndBookmarks` is on, per workspace.

### Sharing a chat

Use **Share** in the header or **Muse Spark: Share chat…**. Choose the whole
chat or inclusive message endpoints, then **Conversation Only** or **Full
transcript**. Conversation only keeps user and assistant text; full includes
portable activity, commands, outcomes, shown decisions and reasoning. Code
blocks and attachment names start on; diffs and attachment contents start
off. Metadata-only history cannot recover attachment bytes or unseen patches;
unavailable selected content refuses instead of silently including it.

Choose Markdown, static self-contained HTML or versioned share JSON, then
copy, save or open locally in a browser. Review the exact scrubbed bytes and
highlighted redactions before **Confirm Sharing**. Preview creates no file,
clipboard write or browser window. Files stay within the workspace or the
host's private sharing folder. This share JSON is distinct from a resumable
session export.

Sharing always removes recognized credential shapes, currently registered
secret values, account identifiers and private path prefixes. Workspace paths
become relative, home/user identities become markers, and other absolute paths
are redacted. Full mode keeps the same scrub. Unknown secret formats can
survive: inspect the preview. A confidential workspace refuses every share;
unavailable confidentiality policy also refuses.

The [ACP guide](docs/acp.md#local-prompts-and-sharing) covers the installed
CLI and ACP commands. VS Code-family editors use the shared React surfaces.
ACP saves/lists prompts and returns prepared text or exact share previews;
its final share button and composer insertion, native menus in JetBrains,
Visual Studio, Eclipse, Zed, Xcode, Neovim/Emacs/Sublime, and the companion
page wait for M104's bridge. The TUI waits for M110a0 lane T. The
[certification](docs/certification/m118.md) names each pending binding; shared
logic and fake adapter tests do not establish installed-editor parity.

## The vault

Windows native development builds use `node scripts/build-windows-vault-pipe.mjs`.
CI packages the resulting pipe helper; installed users do not compile it.
Its owner-only pipe refuses remote clients and relays kernel-attested client
identities. The guarded native probe checks the server's user SID and DACL,
sends no private bytes, and returns its PID/start time for the lock check.
Late close or reply frames for
retired clients preserve other connections. Credential Manager results are
validated, copied into owned byte buffers and erased. File checks refuse
widened DACLs and linked paths. The POSIX native paths are bound behind the reviewed availability switch;
the Windows pipe helper still waits on lane C-M109-1c and the Windows
installed-build checks in [the M109 record](docs/certification/m109.md).
Windows also adopts protocol v2's import receipts and two-step reset, with
typed Credential Manager repair reasons and anchor removal under the exclusive writer.
A vault writer keeps exclusive ownership for its entire operation, even if
suspended or hung. Its thirty-second lease and ten-second renewals are
informational: another writer may take over only after proving that the
recorded process has exited, using this installation's machine identity,
boot identity, PID namespace and OS birth. Host names are display labels;
matching names on different machines never prove death. A different boot on
the same installation proves death. Unknown ownership refuses access.
Notes are flushed before atomic exclusive publication and stay complete
throughout the operation. A failed release is retried and this process can
adopt its own abandoned note. Reset and Restore can replace unreadable,
foreign or unknown ownership only after explicit confirmation naming the
known holder and warning that another program still writing would lose its
changes. Confirmation applies to the exact note shown, which is checked
again at retirement. Ordinary operations keep refusing. Fences detect local
ownership mistakes; exclusivity does not depend on a fence check being
atomic with a filesystem or credential-store mutation.
Local operations share one queue by native vault-directory identity, including
case variants, and await every dispatched file or OS-store mutation before
releasing ownership. A protected anchor behind an authenticated vault file is
never accepted: a valid pending journal repairs it forward, otherwise opening
refuses the regression. Linked directory components remain refused.

Windows damaged-document retention is repaired and qualified; production
Reset/Restore process-death recovery also passes on Win11. The installed
broker/panel bindings are connected; macOS replay and the Windows pipe
helper stay pending as named in the record.

The per-user encrypted vault is still moving in as the key store: it will hold API keys, OAuth tokens, SSH keys, sudo and other passwords, website logins with their TOTP seeds, session cookies and any named secret. Agents get handles and approved, scoped, logged uses, never values. Every approval names the exact use and binds to it. One click locks everything where the vault panel runs; see
[the M109 record](docs/certification/m109.md) for the lanes, the captures and
what is still open.

The `Vault` command (`museSpark.vault`) opens the vault panel and `Lock vault
now` (`museSpark.lockVault`, Ctrl+Alt+Shift+L / Cmd+Alt+Shift+L) ends every
use in every window. `Undo Retired Vault Entry` (`museSpark.vaultUndoRetired`) brings a retired
sign-in back as the current value, as does Undo beside it in the vault panel's
Retired entries. The panel host and the native editor ship in
`dist/vault.js`, loaded on the first vault command; activation reads no vault
and starts no broker. The installed POSIX client and broker factory are bound
behind the reviewed availability switch, and the Models & Agents panel mounts
the vault section around the same broker-backed service. Every broker use
still refuses while the broker itself is unavailable, and every destructive
step keeps its explicit confirmation. No value is ever logged, and no handle
is substituted into a command, a file or the model's text.

Settings (all machine-scoped, so no workspace can change them):
`museSpark.vault.enabled` (on; an explicitly stored legacy `museSpark.vault`
boolean remains effective until the new flag is explicitly configured) and
`museSpark.vault.agentFence` (on: the credential fence for interactive Model API
shell commands; verification, schedules, workers and hooks remain fenced).
`museSpark.vault.protection`, `museSpark.vault.lockAfterIdleMinutes` and
`museSpark.vault.lockOnScreenLock` are stored for compatibility and have no
runtime effect: the vault always uses the operating system's credential store,
the same one every editor and the ACP agent use, plus a one-time recovery code
shown at setup. The internal POSIX broker uses Linux Secret Service and the macOS login
Keychain. Linux requires an available Secret Service and an unlocked keyring;
a signed-in desktop session normally supplies them. Known issue in 0.19.0: the
VS Code extension's Linux build carries no Secret Service component, so in VS
Code on Linux the vault can be set up only with a TPM your account can reach
(usually by joining the `tss` group); the terminal agent
(`muse-spark-code-acp`) includes the component. macOS needs an unlocked
login Keychain. Touch ID / Keychain biometry is not
offered: the required Apple Developer ID is unavailable (M109 decision 10).
Linux hardware unlock and screen-lock integration remain in C-M109-2.

The terminal/ACP/headless handlers run against the same broker-backed vault
on Linux and macOS, and on Windows through the broker's pipe helper, where
the vault is protected by Windows DPAPI. The companion page has no
vault surface yet, and existing extension keys still live in SecretStorage
until the key-store migration moves them.
No activation read or broker start is added. The VSIX package check follows production build and lazy-loader dependencies and refuses every omitted sibling bundle. On POSIX, the session owns a broker
started through governed handoff: closing its first window or CLI does not stop
other clients. Simultaneous starts wait for one broker; the last disconnect
starts the 30-second idle period, then Lock runs before exit. Signal shutdown
uses the same cleanup. Client registrations are removed on exit, and a later
start prunes proven-dead registrations. Internal broker composition,
its installed-runtime contract and the native receipts are documented in
[the broker process contract](docs/design/vault-broker-process.md) and
[the POSIX certification](docs/certification/cm109-1b.md).
The generated-only Linux native receipt runs with a private bus and keyring:
`sh test/hosts/run-vault-posix.sh` (requires `dbus-run-session`,
`gnome-keyring-daemon`, `setsid`, and a production build). It checks the native OS-store
slot and installed broker without reading the desktop vault or calling a model.
The
receipt names `finished-native-helper-membership-race` only when the exact
sampler work has ended and its native process group is gone; live or
unclassified resource warnings fail acceptance. It verifies helper-tree and
temporary-file retirement before cleanup.
On macOS the composed broker wraps the key with the login Keychain only;
it does not use the Secure Enclave.

The terminal, ACP and headless commands load `dist/vaultRuntime.js` on the
first vault need. Its POSIX connection and broker factory ship as lazy installed siblings
behind the reviewed availability switch, which is on for Linux and macOS.

The terminal grammar is `muse-spark-code-acp vault` followed by `setup`,
`recover`, `reset`, `status`,
`unlock [slot-id]`, `lock`, `list`, `add <metadata-json>`, `remove <item-id>`,
`grant <grant-json>`, `revoke <grant-id>`, `audit`, `import <path>`,
`receipts`, `public-key <item-id>` or `watch`. Every handler was run successfully against
an injected fake-only local port in the H certification; installed-command
success remains the integration check. `audit` accepts `--item`, `--requester`,
`--kind` and `--outcome`. IDs, metadata and grant JSON use the shared schemas.
Keep secrets out of names, labels and command arguments.

`setup` creates the vault: it prints the one-time recovery code and writes
nothing until you answer that you saved it; cancelling leaves no vault.
`recover` unlocks with that code, read from the terminal with echo off. Both
refuse without an interactive terminal, so headless runs never set up or
recover a vault.

`reset` is offered only when the vault can no longer be opened (its files are
missing or damaged while this user's anchor still names it). It states that
every stored secret is gone and that rollback protection restarts with a new
anchor, asks you to continue, then asks you to type `RESET`. It records the
reset in `reset.v1` beside the vault (a value-free line), keeps a copy of the
damaged document aside, and clears the exact anchor state under the writer
lock; a file from the old vault never
opens again. The Vault section shows **Reset Vault** in the same state, with
the same two steps. Reset refuses while the vault is unlocked and detects
missing or damaged documents and pending transactions as well as slot files.
Its public framing checks also detect impossible MAC, nonce, tag, salt,
wrapped-key and ciphertext lengths or encodings, inconsistent identities and
generations, invalid pending history, and a candidate that matches neither
the protected anchor nor an intent's prior state. Reset requires an interactive
terminal; a headless refusal names Reset explicitly.

`add` reads private material as one bounded JSON line from standard input,
with byte fields encoded as base64. Terminal echo stays off while reading;
base64 is only an input encoding, not encryption. Values never come from an
argument, environment variable or file. An explicit `import <path>` imports
only a credential file the vault discovered in your home folder (SSH keys,
`.git-credentials`, `.netrc`, `.npmrc`, AWS credentials, Docker config). The
import is all or nothing: every credential in the file goes in under one
commit, or none does, and a cancelled import writes nothing. It prints each
imported item's name and kind, never a value; the items are hidden from
agents until you review them. Profile and field identities remain private in
the encrypted material after source deletion. Import verifies every parent and
the opened file within your home; replacing a directory with a junction or
symlink refuses Import and Delete. Closing or locking the panel cancels a sent
import, while ordinary change notifications preserve your Keep/Delete choice.
If the report or Keep/Delete step fails after an import committed, the panel
reloads the stored items and reports the failure. A changed source file is
kept when Delete refuses.
You then keep the original file or delete it. `receipts` lists imports
whose record was kept or orphaned and whose source or secret still exists,
so a refused Delete can be finished from the terminal with the same Keep or
Delete choice the panel offers. `grant` displays every
scope field and requires explicit terminal confirmation. `watch` displays
exact requester/use details, asks through the terminal, and answers only the
same unexpired request id and digest. Pipes cannot approve grants or uses.

ACP `/vault` supports `status` (the default), `list`, `lock` and `audit` locally,
without sending the command to a model. Vault permissions offer Allow once,
Allow for this session where permitted, and Deny; ACP's `allow_always` means
that session choice only. Bypass does not grant a secret. Lock can interrupt
an active turn or permission question.

Lock, cancel and expiry withdraw a pending vault permission and settle its
card. Command-bound TOTP consent says that the process sees the code. Agent
audit replies include only currently visible items. Headless refusals retain
their reason; only a missing unattended grant recommends creating one.

Turning `museSpark.vault.agentFence` off applies only to an interactive shell.
Workers, schedules, checks and hooks retain the credential and Git-helper
fence. Approved environment injection cannot restore loader or startup
variables.

Companion and native panel routes carry only public state and bound
answers; add/edit opens the host's local terminal and never sends a value
through the bridge.

## Development

`npm run schema:exec -- --check` checks the exec and sharing JSON schemas
against their production zod boundaries. `npm run schema:exec` regenerates
them. `npm run check:reference` checks the sharing command reference;
`node scripts/gen-reference.mjs` regenerates it from the same catalog `/help`
reads. Coverage checks retain the full registry; published Help omits dormant
features and their instructions. Changelog items marked
`<!-- whats-new: historical -->` retain their release history and are omitted
from the current What’s New page; their original Try it directives are still
validated.

`node scripts/build.mjs --production --webview-only` builds the chat, Help and
What's New browser pages and their metafiles with production options and
stale-chunk cleanup; it omits the Node
bundles so browser tests stay within their default setup deadline.

The generated [feature reference](docs/reference.md) takes its entries from
`src/shared/featureCatalog.ts` and the marked README sections. Run
`node scripts/gen-reference.mjs` after updating an entry, and
`npm run check:reference` to check that it is current.
The legal report and review comment form use the same loading and retry path.
Optional surfaces also load their shared English text on first use; startup
keeps first-paint text and the complete translated-table validation contract.
Surface and keyboard budgets follow the emitted production graph.

After every complete four-channel release, the workflow runs
`scripts/refresh-badges.mjs` to refresh these README badges and purge GitHub's
image-proxy copies. It needs no secret; stale caches or network failures warn
without failing publication. See [release CI](docs/ci.md#release-publication-and-readme-badges)
for propagation bounds and verification limits.

The **downloads** and **GitHub app installs** badges read counters from the
project's own Cloudflare Worker ([`infra/marketplace-hook`](infra/marketplace-hook/README.md)):
total downloads across the VS Code Marketplace, Open VSX, npm, GitHub Release
assets and GitHub app installs, refreshed at most hourly, and current app
installs from the GitHub Marketplace webhook. It stores counters only.

Marketplace/Open VSX and npm package READMEs receive static version badges from
`package.json` during packaging; this GitHub README keeps dynamic versions.
`npm run check:badges` checks all three pages' HTTPS image targets, the pinned
vsce SVG trust policy, exact package versions and public SVG responses (including
error badges). Screenshots remain PNG images. Both packagers also check the
exact staged README. Repository screenshots must exist in the checkout, and
PNG bytes must decode. The check reads public main's file inventory: newly added
screenshots are verified locally until main contains them; existing images still
require successful public HTTPS responses. CI always performs network checks; an offline local run
can set `BADGE_CHECK_SKIP_NETWORK` to a nonempty reason, which is printed and
skips only requests, for example:

```sh
BADGE_CHECK_SKIP_NETWORK='offline local verification' npm run check:badges
```

The replacement MHP 1.6.0 contract for native and companion editor hosts
(PLAN.md D84, D226) is frozen in the generated
[service schema](src/shared/hostApi/mhp-v1.schema.json) and
[panel schema](src/shared/hostApi/mhp-v1.1.schema.json); the
[panel guide](docs/ide-compatibility/host-api-panel-1.1.md) describes the closed
input-shape policy. The editor initiates `initialize` with its metadata,
locale, theme and capabilities; the runtime answers with its capabilities.
Only 1.6 is supported: MHP 1.6 replaces 1.1 and 1.2, and supersedes 1.3, 1.4 and 1.5; both legacy-named snapshots carry the current 1.6 schemas and reuse the
shared panel payload validators, and older peers are refused by the version
handshake. Repeating `--adopt-version=mhp/1.6.0` refuses. The native JVM hosts
share schema-generated MHP error tables.
Regenerate with `node scripts/mhp-schema.mjs`; `npm run check:mhp` verifies
both version locks, both snapshots and the error tables.
**Local maker emulators (M103 X).** Linux-only development tools live in
[`scripts/emulators/`](scripts/emulators/). Installation is explicit and uses
apt plus worktree-local pip, npm, ESP-IDF, Espressif QEMU and Renode caches.
Stop running targets before setup; preparing images restores the pristine
Pi disk. The scripts create owner-private socat UARTs and terminate their
process groups on Stop, exit, or the ten-minute lifetime limit. Child
processes get a minimal environment. No emulator dependency ships in the
extension or ACP package.

```bash
bash scripts/emulators/setup.sh
bash scripts/emulators/esp32.sh start esp32 temp/m103-x/manual-esp32
bash scripts/emulators/esp32.sh status esp32 temp/m103-x/manual-esp32
bash scripts/emulators/esp32.sh stop esp32 temp/m103-x/manual-esp32
```

`setup.sh` uses `prepare.py` for pinned assets and fixture images, and
`build-esp32s3.sh` for the IDF application. `supervisor.py` owns the process
lifetime; `qemu-uart.sh` bridges QEMU's private socket and PTY; `pico.mjs`
runs the RP2040 CPU and USB CDC. These are development helpers.

Pi 3B and 4B extract matching kernels, device trees and modules from the pinned
Raspberry Pi OS image. PL011 uses QEMU's first serial backend and Linux
`ttyAMA0`; the mini-UART's second backend is explicitly discarded. The copied
device trees give PL011 the `serial0` alias, disable its Bluetooth claim and
let Linux initialize it. Both guests boot with one CPU and open a development
root shell through `agetty`; no full desktop or systemd boot is claimed.
S3 download mode uses the documented `0x00` strap and a disposable QEMU state
with USB download disabled, keeping the ROM on UART0. This initializes the
test model; no fuse programming command is run.

Every launcher takes `start|status|stop`, the board name and a private state
directory. ESP32 and AVR launchers also take `boot|download` as the fourth
argument; download starts their programming bootloader. The state record's
`port` is the stable `ttyEMU-<board>-0` alias to a real PTY. Start reports
process/UART readiness; firmware readiness comes from received UART bytes.

| Launcher    | Targets                         |
| ----------- | ------------------------------- |
| `pi.sh`     | `raspi3b`, `raspi4b`, `pi-virt` |
| `esp32.sh`  | `esp32`, `esp32s3`, `esp32c3`   |
| `avr.sh`    | `uno`, `mega`                   |
| `pico.sh`   | `pico`                          |
| `renode.sh` | `stm32`, `nrf52`                |

The e2e suite is opt-in through `MUSE_MAKER_EMULATORS=1`; missing tools fail
when enabled. It uses P's actual serial sessions, host-only single-use
approvals and native cross-process leases. Synthetic USB metadata is test
input. This base lacks G's classifier and the editor adapters, so it does
not certify their physical-safety or installed-editor flows. The Pi 3B/4B
consoles and S3 ROM downloader have dedicated qualification checks, including
an S3 app upload, reboot and Stop during programming. Run instructions, tools,
receipts and remaining hardware checks are in
[`docs/certification/m103-x.md`](docs/certification/m103-x.md).

```bash
git clone https://github.com/RandyNorthrup/muse-spark-code.git
cd muse-spark-code
npm ci          # also installs the pre-commit hook (lint-staged + gitleaks)
```

Press **F5** to launch the Extension Development Host with a fresh build.
[CONTRIBUTING.md](CONTRIBUTING.md) has the rules for a pull request;
[SECURITY.md](SECURITY.md) the way to report a vulnerability.

The real-life run (`npm run real-life -- --list` lists the routes and
scenarios; [docs/testing/real-life.md](docs/testing/real-life.md) is the
full reference) installs the packed product into a new empty folder and
uses it for real, against real providers on their cheapest models. A full
run spends real money: it prints the requests it may make and its dollar
cap before the first one, needs real keys, and writes its record under
`docs/testing/real-life/`. Request and dollar stops govern admission between
scenarios, not in-flight ACP turns: ACP can exceed its declared requests
within a running scenario, which then fails its request-count check.

The macOS screen-recorder implementation can be checked without screen or
microphone access. These commands build the signed, localized screen-helper
bundle and exercise synthetic H.264/AAC media, bounds, sleep events,
signature rejection, native localization and the responsibility relay:

```bash
bash native/darwin/build.sh
bash test/native/darwin/run-screen-record.sh
bash test/native/darwin/check-screen-resources.sh
bash native/darwin/check-disclaim.sh --screen-only
```

A source checkout on a Mac needs that first command before the agent can
start a session (its output is git-ignored). Without it the agent says which
helper is missing and names the command; a packaged product that lacks the
helper says to reinstall.

Recorder entry points and packaging remain under M105 integration; the
certification record lists the outstanding real-capture/editor checks.

**Muse Judge phase-2 assembly (M98).** Offline calibration, sampling and
one-call contrastive techniques, and the authenticated loopback boundary
join the bounded CLI/MCP implementation in the separate `dist/judgeP2.js`
bundle. An explicit judge command loads it through the shared lazy loader;
ordinary ACP commands load no phase-2 judge schema; phase 1 loads only at an eligible approval.
Source selection, paid admission and offline/surface adapters remain required
before those commands can succeed. The production MCP initialization and
tool-list smoke runs without inference; available-source support is pending.
The factory now loads the reviewed lint library and advisory hook adapter as
separate children. Lint keeps strict pinned config, stable rule/cache binding,
complete-state batching and visible extraction omissions; real grammar and
source/admission adapters remain required. Cursor observation rows work
through this adapter. Its blocking rows **preToolUse, beforeShellExecution,
beforeMCPExecution, beforeReadFile and beforeSubmitPrompt are never
registered**: Cursor has no neutral answer for them, and the judge never
grants a permission. This library delivery adds no installed hook/lint command
support claim or automatic hook registration.
The factory also exposes local-source and independently measured use libraries
in `dist/judgeLocal.js` and `dist/judgeUses.js`. The VSIX and ACP archives carry
Windows C# and Linux pidfd helper sources and the universal macOS libproc/kqueue
helper. Explicit helper preparation uses a fixed system compiler with no API
credentials; local inference still requires opt-in, vetted installation/platform
proof, a real token counter and captured wording. Every use stays inactive
without its own paired M75 and borrowed-golden evidence. Identical held review
actions share one dispatch while retaining each approval's caution lifetime.
This adds no local setting, automatic source choice or installed-source support
claim. On macOS, `bash native/darwin/build-local-judge.sh` builds and verifies
both helper architectures for packaging, as recorded in the macOS receipt.
See [the integration contract and outstanding evidence](docs/judge.md).

**Bundled workflow package (M89).** `vendor/high-quality-projects-skill/`
contains the pinned v0.7.0 workflow assets and their MIT licence. To refresh
the pin, run `node scripts/sync-bundled-skills.mjs --tag v0.7.0` (substitute
the reviewed release tag), then `npm run notices`. The sync checks the
release's SHA-256 before replacing the package, rejects unsafe archive paths
and links, rejects case and trailing-dot/space filename collisions, and
records each file's path and SHA-256 in `VENDOR.json`. The vendor tests
check every recorded file hash. Vendored bytes
are excluded from formatting and linting; builds use them offline.
The delivery helpers require Python 3.12 or newer. See the
[vendor lane record](docs/certification/m89-vendor.md) for packaging checks.

**Prerequisites.**

- Node 22 or newer (`.npmrc` enforces `engine-strict`).
- [gitleaks](https://github.com/gitleaks/gitleaks) on `PATH` for the hook and
  `npm run security:secrets`.
- semgrep for `npm run security:sast`, at CI's version:
  `pip install -r .github/semgrep/requirements.txt`.
- Google Chrome (or `CHROME_PATH`) for `test:a11y`, `ui:look` and
  `images`.
- On Windows, PSScriptAnalyzer 1.25.0 for `npm run lint`
  (`Install-Module PSScriptAnalyzer -RequiredVersion 1.25.0 -Scope CurrentUser`).

**Stack.** TypeScript 6.0.3 (pinned: `typescript-eslint` does not yet
support TS 7); the extension host bundled with esbuild to CommonJS, with the
Model API backend as a second bundle (`dist/modelApi.js`) that loads when
that backend first starts, the plan reader (the panel's Markdown
parser) as a third (`dist/planMarkdown.js`) that loads on the first plan
action. The review (git's material for `/review`, its turn text, the
Plan-mode hold and edit review) loads from `dist/review.js` on first use.
The conversation's Git adapter and the window's git and pull request
features (VS Code's git extension adapter, the GitHub client and sign-in,
the checkout) load from `dist/conversationGit.js` with the first
conversation or "Open a pull request in a conversation…" command.
The importer loads its UI adapter only on the first import. Node bundles
require the shared English fallback (`dist/uiText.js`), and each keeps
its own installed-language state. The webview is React 19 bundled to one IIFE with
its stylesheet; `zod/mini` validates every host ⇄ webview message; the voice
helpers are Windows PowerShell and Swift with no dependencies.

Hardware shell policy and approval handling load on first use from
`dist/hardwareShell.js` and `dist/hardwareGuard.js`; both ship in VSIX and ACP.
The macOS helper also serves the internal, read-only `proc-identity <pid…>`
mode. Resource-tree launchers use its exact kernel start microseconds, parent,
group and exited state before authorizing process actions; this mode runs
before any audio or privacy setup. Native tests build and sign the production
helper in private fixtures, so they work in a clean checkout.
The home node serves from the lazy `dist/node.js` (75 KiB cap), with
`serve` in `dist/nodeServe.js` (75 KiB cap): it boots the service, loads
the passkey verifier and the pinned TLS leaf, and listens on the interface
setup chose, printing the full certificate fingerprint; `stop` shuts it
down. Its HTTPS listener requires an explicitly
selected private/loopback address, a pinned non-CA certificate and A1's real
memory-session verifier; unbound privileged routes refuse. HTTP and terminal
WebSocket operations use the shared method port in every editor, with strict
same-origin guards, request limits and an action-bound step-up for each
physical/maker action. Authenticated Stop requires no step-up. Locking and
unlocking from the command line still wait on the control transport, and
writes, repository Git, maker actions and vault reads answer unavailable
until their peers land, as listed in
[the node certification](docs/certification/m110-n-node-service.md#named-listener-handoffs).

The passkey verifier and certificate issuance ship in the lazy
`dist/nodeAuth.js` (550 KiB cap), built by the production build and loaded
only when serve starts. The browser-pairing page still builds separately
with `npm run build:node-auth`, under its unchanged 350 KiB cap (the page
cap includes CSS). Challenges are stateless authenticated tokens,
so abandoned sign-ins cannot fill an issuance table. Successful proofs alone
retain one-use nonces until expiry; proof-work limits apply per source.
Console recovery still requires a fresh setup code, and refused recovery
preserves healthy sessions. TLS issuance
publishes the key and certificate together under `node-tls/`; retry after
a crash discards private uncommitted staging or recovers the same complete
leaf and fingerprint without overwriting it. Auth audit records distinguish
`verified` proofs from `allowed` issued access, and record refusal when
persistence outlasts proof freshness. The page still requires its
[A1 integration bindings](docs/certification/m110-a1-passkeys-and-the-pinned-certificate.md#integration-bindings).

The session board and best-of-N implementation loads on its first action
from `dist/sessionBoard.js`. Paid Auto reviewer execution loads only after
consent from `dist/reviewer.js`, also shipped with the ACP agent. Ordinary
activation and an ordinary Model API turn load neither implementation.
Both receive the current display language. These bundles each have a 75 KiB
cap; the activation and Model API caps are 600/475 KiB. Code intelligence's

answers for Muse Code's `ide` tools load on the first call from
`dist/codeIntel.js` (100 KiB cap), both voice engines' drivers on the
first recording from `dist/voice.js` (50 KiB cap), and the window's web
fetch (each hop's checks and pins, the transport, the decoders) on the
first fetch from `dist/webFetch.js` (75 KiB cap); the tool lists and the
microphone's availability stay at activation. The Auto reviewer on Muse
Code (its side session, what follows a review, and the Model API reviewer's
core it reuses) loads on the first review from `dist/museCodeReviewer.js`
(75 KiB cap). After the M78b split the Model API bundle measured 402.8 KiB
and its cap was revisited to 475 KiB; the measurements and decision are
recorded in [the M78 certification](docs/certification/m78.md).

| Command                                   | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `node scripts/build-linux-dictation.mjs`  | Build the pinned offline Linux helper on Linux x64/arm64 with cmake, g++ (14 or newer on arm64) and libpulse-dev; CI ships the result and users never compile it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run build:dev`                       | Dev bundles for the extension, the Model API backend, the review, the search worker, web fetch's page converter worker, the webview and the integration tests, with source maps                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run watch`                           | Rebuild the extension, the Model API backend, the search worker, the page converter worker and the webview on change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run ui:look -- <scene>`              | Renders one webview scene from the built webview into `temp/ui-look/` for a person to look at after a UI change; no baseline, no comparison, no CI. `--theme=light` or `dark` renders one theme (both by default); needs `build:dev`.row`uses a true 320 px viewport. The README's screenshots refresh with`npm run readme:shots`(the mapping in`scripts/readme-shots.json`), captured at the mapped viewport size after the harness readiness scan into `media/readme/`: `tools-open`(as`turn.png`), `agents`, `slash-palette`(as`palette.png`), `slash-commands`, `approval`, `question`, `quote-menu`(as`quote.png`), `rewind`, `modes`, `history`, `usage`, `dictation`(as`voice.png`), `paid`and`paid-always`, the Languages section's is `usage --lang=de`(as`languages.png`), `readme-open-question`(as`open-question.png`), `readme-help`(as`help.png`) and `resources-throttle`(as`resources.png`); the walkthrough's are the harness scenes `empty`, `tools`, `slash-palette`and`signin`, captured at 690 by 760 in the light theme after the harness readiness scan and encoded lossless WebP with `cwebp -lossless -m 6`(as`open.webp`, `welcome.webp`, `chat.webp`and`sign-in.webp`in`resources/walkthrough/`); `--lang=<id>`renders them in a table from`l10n/` (`--lang=pseudo` in the pseudo-locale) |
| `npm run desktop:harness -- <command>`    | The Muse Desktop test rig (M111 lane QA): `check` the machine, list and `shot` the desktop scenes, `bus` round-trip the private D-Bus test services, `electron` drive a real Electron app, `session` run headless Hyprland on llvmpipe, `verify-config` the generated config. `npm run readme:shots -- --desktop` captures the review screenshots per mode and language (never compared). See `test/desktop/harness/README.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `npm run desktop:qemu -- --help`          | The QEMU desktop boot/install runner: a two-output virtio-gpu machine with an swtpm TPM and UEFI firmware, serial marker, QMP keys and screenshots, and a `result.json` verdict, on amd64 and arm64.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run build:tokens`                    | Regenerate shared CSS and native/desktop/TUI token inputs from `design/tokens/muse.tokens.json`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run build:tokens:desktop`            | Regenerate the desktop theme from the resolved tokens: the QML module, per-mode palette CSS, Rust constants, Hyprland Lua, xterm.js and CodeMirror themes, pointer/icon palettes, wallpapers and boot values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `npm run check:tokens`                    | Reject stale generated outputs, missing contrast coverage and pairs below AA in all four Muse palettes, including the desktop theme pairs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run harness:pseudo`                  | Write the pseudo-locale (`test/harness/l10n/ui.pseudo.json`): every string accented, bracketed and lengthened by about a third, with its slots kept, so English left outside the table and text that overflows stand out in `ui:look -- <scene> --lang=pseudo`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `npm run test:a11y`                       | The accessibility gate: axe-core checks every harness scenario in VS Code's four default themes against WCAG 2.2 AA and fails on any violation, on anything axe leaves undecided (except the contrast of text it could not see and of glyph-only content, which it counts), and on a page without a result or whose scenario threw; needs a build. `node scripts/capture-themes.mjs` refreshes the theme colours from a real VS Code; `--lang=<id>` checks the scenarios in a table from `l10n/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run images`                          | Render the Marketplace icon, the README banner and the social preview from their SVGs (headless Chrome)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `npm run build`                           | Minified production bundles with chat, Models and What’s New sharing one browser splitting build, then enforces the size budgets in `scripts/check-bundle-size.mjs`, fails if the Model API backend's files, the review's, or web fetch's page converter (parse5 and its parts), are in the activation bundle, or an English fallback is in any Node bundle except its shared `dist/uiText.js` (`scripts/check-bundle-split.mjs`), or a host bundle reads `navigator`, checks `THIRD_PARTY_NOTICES.txt` against the bundled packages, and has the production legal scanner verify every bundle's build record (`scripts/check-legal-build-records.mjs`: each input, generated module and output attributed by its build-captured SHA-256) and scan the repository itself, failing if that scan is incomplete. The provider catalogue keeps its exact JSON values in a CommonJS data module, staged through the existing verified Brotli runtime loader                                                                                                                                                                                                                                                                                                                                                               |
| `npm run notices`                         | Regenerates `THIRD_PARTY_NOTICES.txt` from the production bundles                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run format` / `npm run format:check` | Prettier write / check                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `npm run lint`                            | `eslint --max-warnings=0` (type-aware), `stylelint --max-warnings=0`, and PSScriptAnalyzer 1.25.0 over `native/windows` (Windows only; a reported skip elsewhere)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run typecheck`                       | `tsc --noEmit` for the host, webview, unit-test (checked in sequential memory-bounded projects), e2e-test and integration-test projects                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `npm run typecheck:unit`                  | Check every configured unit-project file with the same strict options in sequential compiler processes; generated configs are removed after checking.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run deadcode`                        | `knip`: unused files, exports (including namespace values and types), dependencies (no `--strict`; see `knip.jsonc`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run cycles`                          | `dpdm` circular-import check (`scripts/cycles.mjs` over the roots in `scripts/cycles.json`) covering every build entry, runtime lazy import target, entry-named module and knip entry                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run duplication`                     | `jscpd` copy-paste detection (threshold 0)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run test:unit`                       | vitest with no coverage gate (the number measured tests of fake code; removed with the 2026-10-14 test overhaul); includes `test/e2e/`, whose live drills skip unless their opt-in variable is set                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run test:e2e:live`                   | Two real turns on the installed Muse Code CLI (a reply-only turn and M70's review turn held in Plan mode), opt-in with `MUSE_LIVE_E2E=1`; bills the signed-in subscription (25 to 45 model attempts measured for a reply-only turn: one for the answer, the rest for Muse Code's bundled reminder agents, which loop a varying number of times; budget 60 per turn, counted from the CLI's trace log); never in CI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `npm run test:e2e:live:eval`              | The M75 paired efficiency evaluation: the twelve fixture tasks (seven accept, five held-out; two with a tool output long enough to pack) on the baseline and the observation packing arm (M73), on the extension's own Model API harness against Meta's real API, each in an empty temporary workspace, judged by a verifier that runs the fixed code; attempts counted from the requests sent, tokens, cost and pass rate per task, and the capability floors (0.75 per split); a packing run also fails unless it packed on every long-output task, and its report says so. Opt-in with `MUSE_LIVE_MODEL_API=1` and a key already stored by `muse-spark-code-acp auth set` in the OS credential store; key environment variables are rejected, the model's shell commands get no credential variable, the arms take turns going first, contributor model only; `MUSE_EVAL_TASKS` picks tasks, `MUSE_EVAL_REPORT=<path>` writes `<path>.json` and `.md`; run `npm run build:dev` first. Bills the key (the ten-task baseline measured 39 model calls and $0.0041; both arms on all twelve tasks measured 111 model calls and $0.0156 for M73; it stops sending past $0.50 or when a sent call has unknown usage); never in CI                                                                                       |
| `npm run test:integration`                | Builds, downloads VS Code stable and the `engines.vscode` floor into `.vscode-test/`, runs `test/integration/**` in each; after `npm run build:dev`, `npm run test:integration:run -- --label stable` (or `minimum`) runs one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `npm run test`                            | Unit then integration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run security:audit`                  | `scripts/audit.mjs`: fails on a high or critical advisory without a dated, reviewed entry in `.github/audit-exceptions.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run security:sast`                   | `semgrep scan --config auto --error` through `scripts/sast.mjs`, which also finds a semgrep that pip put in Python's user Scripts folder when that folder is not on the shell's PATH                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run security:secrets`                | `gitleaks git` over the repository history                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `npm run check:l10n`                      | The localization gate: every table in `l10n/` has every key of the English one (`src/shared/l10n/en.ts`) with the same `{slots}`, code spans and bold markers, exactly the plural forms its language uses, and nothing left in English but the names `l10n/untranslated.json` allows; every string `package.json` shows is a `%key%` of `package.nls.json`; and nothing reads `UI_TEXT` while its module loads. After packaging, `npm run check:l10n -- --packaged dist/vsix-package` applies the same strict checks to the shipped bytes and requires values identical to source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run check:host-api`                  | The host API gate (PLAN.md D60): checks `docs/ide-compatibility/host-api.md`, the record of every VS Code API the extension uses and where, the files that import `vscode`, the Node built-ins and what the webview needs from its host, against the source; fails when it is stale (`-- --write` regenerates it) and when the engine, the protocol, the webview or a portable host module reaches `vscode`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `npm run check:workflow-scripts`          | The workflow script gate: every repository file `node` loads in a `.github/workflows/` step that runs before its job's `npm ci` or `npm install` (`node <file>`, or a relative import in inline `node -e` code) may import Node's built-in modules only, followed through every relative import (read from esbuild's metafile), and inline code may import no package; one that does fails, naming the workflow, job, step, file, package and importing file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run quality:gates`                   | `format:check`, `lint`, `typecheck`, `check:l10n`, `check:host-api`, `deadcode`, `cycles`, `duplication`, `test:unit`, `build`, `security:audit`: what CI runs on all three platforms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `npm run quality`                         | `quality:gates`, then `test:a11y`, `security:secrets` and `security:sast`; **exits non-zero on any finding**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `npm run quality:ci`                      | `quality:gates`, `test:a11y`, then `test:integration` (no secrets or SAST); CI itself runs these as separate steps, see Releases                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `npm run package`                         | `npm run build`, then `scripts/package-vsix.mjs` stages allowlisted files, minifies JSON, solid-compresses runtime tables and lazy Node bundles with checksum verification, checks the shipped translations and native import/require exports against the unpacked build, and packs `.vsix` (or `-- --target <platform>-<arch>` for one platform's package, PLAN.md D209) with a concise marketplace README and the newest two releases plus Unreleased (complete documentation stays linked). The compressed-size gate (4800 KiB) runs on the result; it carries the macOS helper only if `bash native/darwin/build.sh` built it first, on a Mac                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `npm run package:acp`                     | Production build, the committed exec schemas checked against `execProtocol.ts` (`scripts/exec-schema.mjs --check`), then `scripts/package-acp.mjs` → `dist/muse-spark-code-acp-<version>.tgz` (or `-<target>.tgz` with `-- --target <platform>-<arch>`, PLAN.md D210), the ACP agent's npm package (landing page: `docs/npm-readme.md`; guide: `docs/acp.md`), with the same bounded runtime archive, checked translations, native import/require checks of every Node module in the actual tarball, and its own third-party notices                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `npm run clean`                           | Remove `dist/` and `coverage/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

The portable maker engine/surface contract is in `src/shared/makerProtocol.ts`.
The runtime lane adds host-owned hardware grants, machine registration and
independent Stop. These are integration commands; the installed shared maker
page and package assembly remain with lanes U/W. The runtime host, loopback
transport and fake-CLI receipts are in [M103R certification](docs/certification/m103-r.md).

```text
muse-spark-code-acp hardware enable --reason "supervised bench" --trust-workspace
muse-spark-code-acp hardware status
muse-spark-code-acp hardware disable
muse-spark-code-acp machines add --registration <secretless-JSON> --trust-workspace
muse-spark-code-acp machines list
muse-spark-code-acp machines remove <id> --trust-workspace
muse-spark-code-acp stop-machine [id|--all]
muse-spark-code-acp machines panel [--trust-workspace]
```

`hardware enable`, `machines add`, opening the panel, and every motion, heater,
power, connect or flash approval require **OS user presence for that exact
action**. The OS prompt names the machine, action and a short payload digest.
After authentication the runtime issues a five-second, single-use grant bound
to the approval id, complete digest and target. An ACP Allow once answer alone
cannot approve hardware. No terminal ancestry, SSH peer, TTY or multiplexer
authenticates the person. tmux/screen work under the same presence rule.

- **Linux:** a graphical session polkit agent asks for your account password
  through the system `pkcheck`, with `auth_self`, without cached approval. An
  administrator must install the shipped
  `native/linux/org.muse-spark-code.maker.policy` in
  `/usr/share/polkit-1/actions/`, replacing `@UID@` with your numeric account
  id (shown by `id -u`). The root-owned policy must match the shipped file
  apart from that substitution and be unwritable by other accounts. The
  owner declaration permits the runtime to pass the action details; it grants
  no action. Authentication itself runs as your ordinary user. Without the
  policy, active session or session agent the action refuses. This rig's real
  approved/denied password paths still await supervised qualification.
- **macOS:** M109's signed helper uses LocalAuthentication
  `deviceOwnerAuthentication`, with Touch ID or your account password.
- **Windows:** M109's helper uses Windows Hello `UserConsentVerifier`, with
  biometric authentication or a PIN.

This branch has neither native helper yet, so macOS and Windows report presence
unavailable and refuse. They never fall back to a terminal or editor click.
If no presence source is available, enable/install the source for your OS and
retry; **Stop stays available** without it.

Agent-marked shells (including subagent and unattended shell children) refuse
`hardware enable`, `machines add` and `machines panel` before asking for OS presence.
These commands belong in the person's terminal. Stop remains available there
and in agent shells.

The runtime opens the OS browser with a public loopback URL. After OS presence,
the opened page receives its single-use launch code through a one-shot,
same-origin loopback exchange. No process argument, URL fragment, stdout,
stderr or log carries the code. That capability opens a session;
every physical approval still needs a separate OS presence check. Companion
ports 47830–47839 are reserved and cannot be allowed by the browser tool.

`--cwd <path>` selects the workspace. Registration JSON contains `machine`
(`id`, `name`, `kind`, `category`, `endpoint`, `limits`) and `allowPlainHttp`;
the engine generates the registration identity. Add `--key-stdin` only when
registering a credential, and provide it privately on standard input. No
credential belongs in JSON, an argument, the environment or a file.

ACP requires the explicit `--hardware` flag plus a workspace hardware grant.
The editor offers `/hardware enable <reason>`, `/hardware disable`,
`/hardware status`, `/machines list`, `/machines add <makerAddMachine JSON>`,
`/machines remove <id>` and `/stop-machine [id|--all]`. Every physical action
still requires its own target-bound Allow once or Reject once answer; Plan,
Bypass and unattended contexts cannot widen that permission. Stop remains
available when hardware is disabled, trust is absent or an ACP turn is busy,
including a command with leading whitespace. CLI Stop works from home, root,
a parent of the data folder, and through a data-folder symlink/junction; it
reads only user-level registries, without workspace grants, logs or storage.
All reachable lease owners and HTTP machines are attempted independently.
A failed Stop names the machine and tells you to use its physical emergency
stop immediately. PrusaLink has no emergency-stop API; serial controllers
without a live leased owner also require the physical stop. These are named
warnings rather than missing-factory errors. Cancelling a turn while a send
only awaits approval revokes it without sending an emergency stop.
A software stop does not replace the physical emergency stop.

Exactly one active ACP session per canonical workspace may request physical
approval. An automatic ACP permission answer still needs the exact action’s
OS authentication; it cannot mint a presence grant. Model API
workers retain no physical tools. On this base Muse Code's MCP transport has
no captured, authenticated caller-turn identity, so `machine_send` and
`device_serial` are withheld from every MCP caller, including the parent turn.
Restoring them requires the provenance capture and worker-denial test owned
by G4/W; observe and Stop remain available during the eligible parent session.

Browser checks refuse published maker companion ports before browser preparation
and before every connection, including aliases, redirects and tunnels. The
companion announces its public ports in a shared runtime registry; no credential
is stored there. An unreadable registry refuses the check. Crash records keep
their ports blocked conservatively. Reserved companion ports stay refused even
if that registry is deleted. Workspace settings cannot admit private origins;
user settings require the separate address confirmation and never admit known
machine interfaces. A page session supplies no physical approval authority.

The panel binds only a loopback literal. Its launch code is delivered over
loopback and consumed once; only a successful exchange mints the session cookie.
Each physical action requires a separate OS presence grant. The host-only HttpOnly
cookie is bound to its random instance and port,
so two panels can coexist. Request credentials cannot answer approvals:
answers require a separate per-approval capability held only in the person's
page, absent from event streams and tool channels, and consumed once.
The Thonny v2 transport accepts context and explicit port handover, never
device payloads or approval answers; its token uses constant-time comparison.
The legacy stdout startup handoff is withdrawn. A private, person-launched
Thonny/editor handoff remains T/W integration work; the CLI panel delivers provider connection details only in the single-use
private page bootstrap, never through ordinary requests or events. The current native handover is an approved,
bounded read session; serial writes await G4's classifier, persistent serial
machine sessions await P/W, and PrusaLink digest transport awaits integration.

`node scripts/maker-schema.mjs` regenerates its committed
[host](docs/schemas/maker-host-v1.schema.json) and
[surface](docs/schemas/maker-surface-v1.schema.json) JSON Schemas;
`node scripts/maker-schema.mjs --check` checks for drift. The schemas describe
the contract for the shared maker surfaces; they do not enable hardware.
The adapter handoff and remaining qualification are in
[the integration record](docs/certification/m103-int.md).

The shared maker UI in `src/webview/maker/` is loaded only after a maker host
message. It provides exact Send once / Reject approvals, device and serial
controls, a machine wizard and the local device log. Stop controls remain
available inside every dialog and when hardware, trust or attended admission
is off. Machine keys are entered through the host's credential UI, never
through the shared panel. These views await the V/R adapters and W's final
command/tool wiring; this lane does not claim installed-editor qualification.
VS Code uses its native approval modal; ACP uses its editor's permission
prompt; clients without one and native plugins use the same shared dialog
through the companion page or their HostBridge. All use the same engine's
single-use target binding.

The person approves this exact outgoing payload by its SHA-256 digest, after
seeing a faithful canonical rendering and structured summary. Control pictures
expose CR, LF, TAB, NUL and ESC; byte escapes expose invalid or hidden text.
The fixed-width rendering wraps to the measured container and mounts only
visible rows. At most 200 rendered rows require scrolling the real payload
container to its end once. Larger payloads require summary/digest confirmation;
highlighted dangers always need an additional acknowledgement. Search and
Next highlight reach unmounted material. UTF-8 BOMs are escaped wherever they
occur; safety-sensitive commands including every M302 spelling need additional
acknowledgement. Approval does not prove that the person
looked at every byte. Reject and Send once have equal styling and sizing.

Completed review posts `makerPayloadReviewed {id, digest, isComplete}`. The
portable host independently rehashes the exact frozen outgoing bytes and
refuses a mismatch. Read-only/native preview paint cannot authorize a send;
V/R still own installed-editor routing. Stop all occupies a bounded viewport
region with an internally scrolling per-machine list, including short panes
and serial-only sessions. Stop uses its own event path and terminates the search Web Worker. Long
queries stay outside React state and show a bounded prefix with a character
count and Clear control; search retains the entire query. Unparseable heater values and unknown
commands/macros need danger acknowledgement, including serial text and hex
payloads without host analysis.
Retry saves chat UI position and a maker-open marker, then reloads the document,
refetching static dependencies too; Close restores chat. Every new approval-panel document
posts `makerReady` when its listener is installed. Hosts replay current admission,
previews and pending approvals through `MakerApproval.reopen`, which revokes
previous review readiness. The static shell shows Stop before storage access
and keeps it functional immediately after reload, before replay even when
storage is denied. Payloads and consent never live in browser storage. The review, English
fallback and validation load in their own second maker chunk.

The [maker review Help reference](docs/reference.md) describes summaries,
unknown firmware metadata and adapter qualification. Its source entry is in
`src/shared/featureCatalog.ts`; `node scripts/gen-reference.mjs` regenerates
it and `npm run check:reference` verifies it.

The separate `dist/webview/makerPreview.js` / `.css` page has a 25 KiB script
cap. Its host-rendered HTML supplies localized buttons with `data-maker-view`
values `left`, `right`, `in`, `out` and `reset`, a labelled `#maker-canvas`,
an initially hidden localized `#maker-preview-unavailable` alert, and the
host-owned artifact UUID in `body.dataset.artifactId`. After `makerReady`,
the host sends `makerMesh` with that UUID and bounded triangle positions
from an inspected STL. No URL, path, key or hardware command reaches the
viewer. Runtime/native hosts can supply their own HostBridge to
`wireMakerPreview`; the VS Code page entry supplies its standard bridge.
While machines are registered, the host also renders Stop buttons with
`data-maker-stop="<machine id>"` (an empty value stops all). These work before
geometry arrives and after a WebGL failure, without approval or admission.
Stop all stays in a bounded fixed viewport region; individual Stop buttons
scroll inside that region with separate hit areas. Stop all posts the intent for every registered machine.
Invalid matching geometry clears
the old view and shows the unavailable alert. Array size is checked before
validation; accepted geometry is validated in bounded chunks with a deadline,
and Stop cancels pending validation.
The shared-view receipts and editor equivalence matrix are in
[the UI certification](docs/certification/m103-u.md).
The package localization check also runs directly as
`node scripts/check-l10n.mjs --packaged-acp dist/acp-package`; it compares every
decoded ACP language against the source JSON with the strict localization rules.
Manifest translations remain ordinary JSON for VS Code.
The VSIX package step uses Python's standard-library `zipfile` to apply maximum
DEFLATE compression after `vsce` creates the archive. Python 3 (`python3`,
`python` or `py`) is required, as for the semgrep toolchain. Unavailable launchers
are skipped, including Windows' Microsoft Store aliases. The step preserves
entry paths, metadata, every UI JSON value and all other uncompressed bytes.
Only packaged translation JSON whitespace is compacted; source tables stay
unchanged and malformed JSON refuses publication. Each platform package meets the same 4800 KiB VSIX budget (PLAN.md D6, one package per platform: D209); individual bundle caps follow their recorded measurements.
The legal scanner's pinned data is embedded in its lazy bundle, with separate
notice/provenance files in both packages.

The dev build takes integration-test discovery from
`scripts/lib/integrationTests.mjs`.

**Tests.** The rule is that tests run real code only: no stand-in, no
invented data and no test that only checks that some text, key or file
exists (owner, 2026-10-17; what the deleted ones covered is in
[`docs/real-life/unproven.md`](docs/real-life/unproven.md)). Some stand-ins
remain and are being removed: the test-driven clock
(`test/unit/helpers/manualClock.ts`), hand-written function stand-ins in
`test/unit/teamPreview.test.ts` and `test/unit/modelApiLegalScan.test.ts`,
the `vscode` stand-in in `test/harness/reporting/verify.mjs`, the
`vi.stubEnv` environment in `test/unit/eval/evalTasks.test.ts`, the WinRT
stand-ins in `test/unit/helpers/vault/*.cs` and the pending-operation
stand-in in `test/unit/helpers/windowsScreenRecorderChecks.cs`. Unit tests
(`test/unit/**`) run under vitest, webview components under jsdom; no
`vscode` module exists there, so code that needs the editor API is tested
inside VS Code. The e2e drills (`test/e2e/**`) run the real Muse Code CLI or
Meta's real API when their opt-in variable is set. Integration tests (`test/integration/**`) run under mocha inside a
real VS Code launched by `@vscode/test-cli` (on Linux under `xvfb-run -a`),
against `test/fixtures/workspace/`. The host checks (`test/hosts/`, CI's
Hosts workflow) run development-extension integration tests in VSCodium,
and the packaged ACP agent's help, trust refusal and key round trip through
each platform's credential store. The Forks workflow installs the VSIX in the latest Cursor,
Devin Desktop, Kiro and Positron, then runs development-extension
integration tests there. Each script in `test/hosts/` runs locally with the
arguments its header gives.

**Quality gates.** Every gate fails the build rather than printing, and each
was seen to fail on a deliberate break before being trusted; the records are
in [`docs/certification/`](docs/certification/), one file per milestone.
The [M98-2j local judge spike](docs/certification/m98-2j-spike.md) contains
test-only transport/provenance prototypes and free-loopback measurements.
It adds no local judge setting or runtime selection to the product.
The [macOS native receipt](docs/certification/m98p2-j.md#macos-native)
adds libproc/kqueue process binding, APFS/HFS volume checks and signed Ollama
installation anchors. On a Mac, `bash native/darwin/build-local-judge.sh`
builds and checks the universal helper; assembly must include that artifact
before enabling this source in a shipped package. Its captured 812 MB
`tev1:0.8b-q8_0` smoke model requires explicit selection and calibration
before automatic use. `tev1:4b` remains the recommendation.
Accessibility is a gate too: every screen the harness shows passes axe-core's
WCAG 2.2 AA rules in Light Modern, Dark Modern and both High Contrast themes
(PLAN.md D32); CI's full tier runs it once, on Linux. So is localization
(PLAN.md D33): text the user reads goes in the English table
`src/shared/l10n/en.ts`, read as `UI_TEXT.key` when the code runs. A
sentence around a value is a `{slot}` template filled with `fill`, and a
count is `forms({ one, other })` read with `plural`. Numbers and times go
through the `Intl` helpers beside them. Text for the model is `MODEL_TEXT`
and stays English. Escape hatches
(`eslint-disable`, `@ts-expect-error`, casts) need an inline reason and a row
in `PLAN.md` §8. Bundle budgets: 600 KiB for the extension, 475 KiB for the
Model API backend's own bundle, 225 KiB for the checkpoint store, 150 KiB for
the conversation's Git bundle, 125 KiB for
the shared English fallback (`dist/uiText.js`, also in the ACP package), 50 KiB for
the search worker, 300 KiB for
web fetch's page converter worker, 900 KiB for the webview's entry and all
static JavaScript imports, and 850 KiB for
the ACP agent (`dist/acp.js`).

The webview's Git panel loads when it has state to show; Account & usage
loads when opened. Both share React and the installed display language
with the main panel. Every generated browser chunk ships in the extension
and loads under its existing nonce-only script policy.

After a production build and an offline install of the ACP tarball,
`node scripts/check-ui-text.mjs <installed-package-root>` checks runtime
loading in the extension, Model API bundle and installed agent without
starting an editor or making a model call. It validates the complete installed
table and compares compact ACP help exactly in English and every shipped
translation. See the
[build record](docs/certification/shared-ui-text.md).

**Environment variables.** Credentials live in SecretStorage, never in
files. `.env.example` documents `META_API_KEY`, which the Muse Code CLI
inherits untouched if you export it yourself (and prefers over its sign-in,
as Meta documents); the extension never sets it. The tooling also reads
`MUSE_LIVE_E2E`, `MUSE_LIVE_MODEL_API`, `MUSE_EVAL_TASKS`,
`MUSE_EVAL_REPORT` and `CHROME_PATH`, as described above. `MUSE_TEST_REAL_CLI=1`
asks the unit suites to start the real Muse Code CLI they find and to run Meta's
installer; without it they do neither, whatever the machine holds.

**Deferred-bundle drills.** `test/unit/deferredBundles.test.ts` builds its
checked Node entries once in memory. It shares the production plugins,
bundle declarations and callable split guard in
`scripts/lib/deferredBundles.mjs`; every injected split violation must be
rejected, then restored byte-exact and accepted. See the
[timing and gate-fire record](docs/certification/deflake4.md).

**Lazy-bundle registry.** `src/shared/lazyBundles.generated.ts` names every
dist bundle loaded by file name, the function or constant that names it,
which process loads it and which package carries it.
`npm run lazy-registry:generate` writes it from the production build;
`node scripts/gen-lazy-registry.mjs --check` runs in `npm run build` and
fails when the file is stale, when a source loads a file the build does not
emit, when a package lacks a bundle its side can load, when a load's file
name is worked out at run time and is not listed with its reason
(`scripts/lib/lazyRegistry.mjs`), and when the build's metafiles are
missing. The command is tested as a child process over a real production
build (`test/unit/packagedBundles.test.mjs`).

**Project structure.**

```
src/extension.ts            activation: the view, the panel, the commands, the output and file openers
src/host/                   VS Code-facing code: views and webview wiring, conversation, backend managers, the Model API bundle's entry, the search worker and web fetch's page converter worker (started for each page), commands, auth, settings, mentions, editor tracking, usage trace logs, voice, the diagnostics MCP server, the MCP servers' spawner, the network posture, the paid features' host side and the ide image tools, the bundled skills' Muse Code installer (its own bundle, loaded on first use), git and pull requests through VS Code's Git extension and GitHub sign-in
src/core/                   backend-agnostic logic, no `vscode` import: MSP host, Model API client and tools, the MCP client, rules/skills/memory, export, worktrees and held pull request worktrees, git and GitHub, usage insights, dictation driver, PDF and text attachments, the paid gate, Muse Voice, network failures
src/shared/                 constants + zod message protocol shared with the webview
src/shared/l10n/            the English table (en.ts), the fill, plural and Intl helpers, and the table checks
l10n/                       the translated tables (ui.<language>.json) and the gate's list of names left in English
package.nls.json            the manifest's text: commands, settings, the walkthrough
src/webview/                React app (own tsconfig, browser libs)
native/windows/             dictate.ps1 (dictation, System.Speech) and capture.ps1 (Muse Voice's recorder); MuseSparkJob.cs, MuseSparkMcpLauncher.cs, MuseSparkMcpJob.cs: the Windows job helpers' C#, compiled on first use
native/darwin/              Dictation.swift, Info.plist, build.sh, check-disclaim.sh: the macOS helper (built and checked in CI)
resources/walkthrough/      the Get Started walkthrough
test/unit/                  vitest tests; the rule is real code only (no mocks, fakes, stand-ins or screenshot comparisons), and the stand-ins still left, named under Tests above, are being removed
test/e2e/                   the live drills, kept listed for the real-life run
test/integration/           @vscode/test-cli suites
test/fixtures/workspace/    the workspace the integration tests open
test/harness/               the webview behind a scripted host, for the local look, the README pictures and the accessibility gate; themes/ holds four captured VS Code themes
test/hosts/                 the extension's integration tests in VSCodium and the VS Code forks, and the installed ACP agent's help, trust refusal and key round trip, one script per check
scripts/                    esbuild build; bundle-size, bundle-split, host-globals, notices, audit, PSScriptAnalyzer, accessibility, localization and host API gates; the pseudo-locale; theme capture, the local UI look, image rendering; CHANGELOG notes and VS Code versions for the workflows; the ACP agent's package; the rule-2 merge/release gate (rule2-gate.mjs)
docs/                       PRIVACY.md, and certification/: per-milestone gate-fire records
media/                      icons, banner, social preview, README screenshots
.github/                    workflows (ci, build, release, hosts, forks, action-live), issue and pull-request templates, audit exceptions, pinned semgrep, CODEOWNERS, Dependabot, FUNDING
```

**Releases.** CI (`ci.yml`: pull requests, merge-queue groups and optional
manual branch dispatches) calls `build.yml`. Once the merge queue is on, a
pull request runs its fast tier: the static gates of `quality:gates`, the
production build and every unit/e2e test on Ubuntu, with gitleaks and
semgrep. Everything else (the merge queue, manual runs, the release build,
and every pull request until the queue is on) runs the full tier:

- the static gates of `quality:gates` on Ubuntu, Windows and macOS;
- the unit/e2e tests in four shards per platform, merged before the coverage
  thresholds apply;
- the accessibility gate once on Ubuntu, and the integration tests (VS Code
  stable and the `engines.vscode` floor) on Ubuntu and Windows;
- gitleaks and semgrep, as jobs of their own;
- a job that compiles the macOS helper and checks its disclaim;
- a packaging job (Ubuntu) that packs one `.vsix` per platform
  (`muse-spark-code-<target>-<version>.vsix`) plus the Linux-helpers
  fallback (`muse-spark-code-<version>.vsix`) as the
  `muse-spark-code-vsix` artifact, checks each against the same compressed
  size budget, and
  packages the ACP agent with every locale table, and writes both CycloneDX
  inventories (the `muse-spark-code-sboms` artifact).

The ACP inventory and third-party notices follow the package's staged shared/lazy bundles and usage
browser assets, including code kept in the runtime archive. It excludes
extension-only outputs and retains the locked optional native dependencies.
`node scripts/release-sbom.mjs` requires the ACP package stage produced by
`node scripts/package-acp.mjs`.

The seven required checks keep their names on both tiers (CONTRIBUTING.md,
"CI tiers and required checks").

Rule 2 holds mechanically at both doors (`docs/certification/rule2-gate.md`):
`build.yml`'s `first attempt, every run green (rule 2)` job refuses any
attempt after the run's first execution and refuses unless every other run on
the same head is complete and green on its own first attempt
(`node scripts/rule2-gate.mjs run`); `release.yml`'s first job stops the
release unless every run on the tagged commit and on the merged pull request's
head is (`node scripts/rule2-gate.mjs release`).

A tag `v1.2.3` runs `release.yml`. It checks that the tag matches the
manifest and is on `main`, reuses successful own-repository CI artifacts only
when their recorded checkout tree equals the tag tree and all package versions
and SHA-256 hashes match, or runs the same full build on any miss. CI retains
the packages, inventories and source-tree receipt for 30 days;
`scripts/release-reuse.mjs` records, finds and verifies these release inputs.
The owner can force a rebuild with Actions variable `RELEASE_FORCE_REBUILD=true`.
Successful pull-request, merge-queue (`merge_group`) and main-push CI runs qualify
by their recorded checkout tree. Manual recovery on a version tag keeps
`artifacts_run_id`: the earlier Release run, one that built its packages or
one that reused verified CI artifacts (it keeps their receipt), is validated,
and its original bytes pass through the same verification/staging job. Before
publishing, the release checks every VSIX's Linux helper pins against the
staged helper files, reading each package's voice bundle from its runtime
archive with `node scripts/runtime-archive-member.mjs
<runtime.bundles.json.br> voiceLinux.js`. Invalid recovery stops;
cancelled runs cannot publish. Older builds without a receipt retain inventory,
manifest and download-integrity checks; see the recovery guide for that limit.
An M80 `v0` tag update blocked by the release-tags ruleset is reported separately
as **admin move required**, preserving the release channels' outcomes. The
[release guide](docs/RELEASING.md#signing-and-the-prepared-m80-hooks) documents
the administrator's fast-forward recovery; the ruleset stays in place.
The workflow creates a GitHub Release with
those seven `.vsix` files, the ACP tarball, both inventories, the exec schemas from `docs/schemas/` and `SHA256SUMS`, with the
CHANGELOG section as its notes and package provenance attestations. Each
target's VSIX goes to the Marketplace (publisher `RandyNorthrup`) and Open VSX,
which serve each person their platform's package, and the Linux-helpers
fallback goes with them for platforms without their own package; the same
ACP tarball goes to npm with provenance by npm trusted publishing: npm
trusts `release.yml` in the tag-only `marketplace` environment, so the npm
job reads no npm token. Marketplace and Open VSX use their tokens from that
environment (`VSCE_PAT`, `OVSX_PAT`); a missing token is reported as a
skip. Every artifact is published before any visibility poll runs, all share
one poll deadline, and unfinished targets are re-checked in the same job;
network errors get bounded retries;
already-published versions require matching artifact hashes/integrity. A final
summary reports every channel and fails if any channel failed. A `.vsix` packed
locally has no macOS helper, so only CI's six platform artifacts are published.
See [the release and recovery guide](docs/RELEASING.md) for half-published
states, npm EOTP, signing decisions and the M80 hooks (the schemas as
release assets and the Action's `v0` tag). A manual run of `release.yml` on
the tag with an earlier run's id publishes that run's tested packages
without rebuilding.

**Build troubleshooting.**

- **`npm ci` fails with an engine error** — Node 22+ is required.
- **Pre-commit hook says `gitleaks: command not found`** — install gitleaks
  (Windows: `winget install Gitleaks.Gitleaks`).
- **Type-aware lint rules stop reporting** — `npm ls typescript` must show
  6.0.x; TypeScript 7 is outside `typescript-eslint`'s peer range.
- **`npm run test:integration` cannot download VS Code** — the download goes
  to `.vscode-test/`; on a restricted network pre-populate the folder from
  another machine.
- **Webview is blank after a change** — run `npm run build:dev` (F5 does this
  via the pre-launch task) and reload the window.

#### M106 wire captures

`node scripts/m101-e.mjs --plan` prints lane E's live capture plan and call
estimate: 147 calls per arm, 588 total from independent measured task
allowances, about $0.078 at the first run's token mix, with a $0.50 spend
stop. Local overruns fail their task and continue; narrowed selections and
global stops remain incomplete. `node scripts/m101-e.mjs --fake` runs request goldens, the fake
M75 pair and automatic-compaction/overflow checks in bounded batches. The
binding run passed on 2026-10-12 (274 of 588 ceiling calls, $0.06285, all
four arms above both 0.75 floors with packing and compaction engaged;
receipts in `docs/certification/m101-binding-report.json` and
`docs/certification/m101-binding-report.md`); production automatic
compaction is evaluated and on by default under the paid-use consent. The launcher's live
M75 mode uses the existing OS-stored key and bills that key. It checks the
certified freeze before opening credentials. The `--smoke-m75` mode is also
paid and live; it defaults to one task and succeeds only with an incomplete
narrowed-selection receipt whose selected task passed. Offline fake tests
validate that contract. Re-freeze reviewed harness changes with the offline
`--freeze` mode; it generates `src/core/eval/frozen.json`. Offline
`--check-freeze` verifies that pin using the same before-call guard. Receipts
include ledger reservations/settlements and sanitized request hashes with
package module-fact visibility; they contain no prompt or file contents.
The freeze includes runner configuration and setup/alias dependencies,
compiler/package inputs, launch flags and the named environment allow-list.
The live entry freshly bundles and freezes its search worker before credentials;
it uses that snapshot rather than an existing `dist/searchWorker.js`.
Returned tool names are recorded only when offered on that request; unknown
names become counted `other` entries without their text.
Every verifier must finish its declared assertions and return a fresh private
completion token; a clean process exit alone cannot pass a task.
`node scripts/capture-m106-meta.mjs --help` explains the developer capture
tool; `node scripts/capture-m106-meta.mjs --plan` prints its six requests
without network access. Live collection requires an explicit paid-capture
opt-in and a key on standard input. It runs two status GETs and four
contributor-model POST attempts without retries, including a request with
the recommended 131,072-token output cap. It writes counted, scrubbed
receipts into a new directory and exits unsuccessfully if a required wire
contract is refused or missing. The lead supplies the key and reviews the
receipts before installing fixtures or enabling a capability.

The [C-M106-1 capture record](docs/certification/m106-completion-captures.md)
contains Muse Code 1.4.4's observed effort, feedback and lifecycle frames,
the missing credential or local runtime for every provider, and the remaining
live checks. The collector is a developer tool shared across Windows,
macOS and Linux; editor bindings belong to the later completion lanes.

PNG/JPEG images are resized before entering Model API replay when the selected
model record supplies vision support and documented pixel limits. The portable
worker preserves aspect ratio, never upscales, and bounds bytes, pixels, memory,
queue depth and runtime. Records without documented limits retain existing
image handling. Strict tool schemas follow the selected model record; named
Meta models use the owner's confirmed strict capability. Unknown or explicitly
false records keep strict mode off.

## How this extension is built

The portable Linux resource-tree launcher pins its private cgroup before
starting the workload. Stop reports a removed or replaced cgroup explicitly.
If the harness has been moved into the workload's tree, Stop moves it home
and retries up to three times; exhaustion keeps ownership and returns a
localized status row asking the caller to retry Stop. Empty trees retire
automatically after their root exits. The governor's all-spawn/editor wiring
remains an M107 integration task; these are the launch port's guarantees.

The conversation implementation loads when the first chat surface needs it. The
first opening includes that local load; commands and backend restart handling
remain registered at activation.
Node bundles share a core English fallback and generated runtime, hooks/import
and optional-surface regions. English regions load when a value is read; full
translation validation or webview table serialization reads every region.
The ACP agent loads the shared recorder before session initialization or reading
a report, retaining the same journal policy without embedding another copy.
Report and share dialogs load when opened, using the panel's loading/cancel
controls; the report returns focus to its opener even after its first load.

The package includes a short landing guide and recent release notes with links
to the complete docs. Translations and manifests are compacted in an isolated
build stage and checked against the original values before packaging.

Node bundles share the mini-validation runtime; each message keeps its original
schema. Account & usage loads its dialog when opened. Its loading modal can be
closed before the local script finishes loading.

The M95 integration build emits provider codecs and core as `dist/providers.js`,
the Models panel host as `dist/modelsPanel.js`, and its browser script and
stylesheet as `dist/webview/models.js` and `dist/webview/models.css`. The
production build checks their measured budgets and keeps provider code outside
activation and the Meta backend. Provider transport and final panel wiring
remain pending until the remaining M95 lanes are integrated. The host now
has an injected provider-registry seam: verified model output and effort limits,
priced/local/plan/unpriced accounting, provider-aware hooks and reasoning
replay filtering. Unverified model prices remain unknown; a dollar cap refuses
them. Auto review quotes the selected provider's card. These offline host
checks do not certify the pending production provider transport.
The accessibility gate uses Playwright to read real Chrome's axe results
across all four themes, with explicit standard and narrow viewports.
The conversation implementation loads when the first chat surface needs it. The
first opening includes that local load; commands and backend restart handling
remain registered at activation.
Node bundles share a core English fallback and generated runtime, hooks/import
and optional-surface regions. English regions load when a value is read; full
translation validation or webview table serialization reads every region.
The ACP agent loads the shared recorder before session initialization or reading
a report, retaining the same journal policy without embedding another copy.
Report and share dialogs load when opened, using the panel's loading/cancel
controls; the report returns focus to its opener even after its first load.

The extension is developed by a small team of AI agents under one human
owner. The process below has been in use since 2026-09-28. Each milestone's
record in `docs/certification/` says what was actually run for it; the
records of milestones before that date describe their own checks, which
sometimes differed (for example, M7 was certified against a fake server and
M44 took a response shape from Meta's documentation).

- **The owner** sets the plan (`PLAN.md`), makes the product decisions, and
  approves anything that spends money, signs in or publishes.
- **Claude Code** is the lead engineer: it turns the plan into briefs,
  builds the harder milestones itself (security-sensitive and stateful
  work), verifies every review finding in the code, and merges.
- **Muse Code, the product's own backend, builds too.** Up to four
  headless `muse exec` instances draft well-scoped milestones in their own
  git worktrees, on the Muse Spark contributor model; a Claude Code agent
  checks and finishes each draft, and it goes through the same review and
  gates.
- **Reviewers.** A change is reviewed before it is pushed, one defect class
  at a time (concurrency and lifecycle; wire evidence, validation and
  security; failure paths, honesty and docs), by **Grok Build** on a test
  machine (reading files and inspecting git only) or by Claude Code review
  agents. On the pull request, **Codex** reviews again. A finding is fixed
  with every sibling of its class in one commit, and a change that reaches
  a third review round is redesigned instead of patched.
- **Gates.** AGENTS.md requires `npm run quality` to exit 0 before a
  commit is proposed. Every commit is gated before it is pushed: one
  complete `npm run quality` run (formatting, lint, types, tests with
  coverage, the accessibility suite, the secret scan and semgrep) on one of
  three dedicated test machines (a Windows 11 virtual machine, a Kubuntu
  virtual machine and a Mac mini), so it never competes with the owner's
  workstation. The PowerShell lint runs only on Windows, so a change to a
  PowerShell script gets its run there. CI then runs `quality:gates` on
  Ubuntu, Windows and macOS, and the other gates as the jobs listed above.
  A milestone's new guards get red drills: each guard is broken on purpose,
  its test must fail, and the file is restored byte for byte; the record
  lists the drills and anything not drilled.
- **Evidence.** Under AGENTS.md rule 13, a shape parsed from Muse Code or
  the Model API is written from a live capture, and the record names it or
  says it did not have one. Live checks run on the contributor model in
  throwaway workspaces and record their model-call counts.

## Support this project

If Muse Spark Code saves you time, you can
[buy me a coffee](https://www.paypal.com/donate/?hosted_button_id=Q9VC7B42R7K82)
via PayPal. Thank you!

## More

- [CHANGELOG.md](CHANGELOG.md): what shipped, version by version.
- [PLAN.md](PLAN.md): decisions, research, milestones and their certification.
- [docs/PRIVACY.md](docs/PRIVACY.md): what leaves your machine.
- [SECURITY.md](SECURITY.md) and [CONTRIBUTING.md](CONTRIBUTING.md).
- [Issues](https://github.com/RandyNorthrup/muse-spark-code/issues).

Production packages store UI translation tables with Brotli compression and
read them with a bounded decoder; source tables remain readable JSON. The
packaged localization check compares every decoded value with its source.
The shared production Node English fallback uses the same built-in compression.

The conversation implementation loads when the first chat surface needs it. The
first opening includes that local load; commands and backend restart handling
remain registered at activation.

Linux builds compile the resource cleanup helper from the reviewed native source
with `/usr/bin/cc` and OpenSSL development headers/static archive. Released VSIX
and ACP packaging requires both x64 and arm64 helpers from the CI build matrix;
users need no compiler or OpenSSL installation. A local build compiles its
current architecture; packaging also needs the other architecture's build
artifact. Linux runtime compatibility still depends on the builder's libc
baseline. Transport failures and OS pressure stalls also reduce admission.
The real ACP packager keeps all native-file requirements.
Per-job tree limits stop an offending job at more than 128 observed processes
or 64 observed births in 15 seconds; unrelated jobs keep their own leases.

### Agent loop guarantees

Model API strict tool declarations and safe parallel reads are on by default.
`museSpark.modelApiStrictTools` and `museSpark.modelApiParallelReads` are
machine-scoped switches; each conversation snapshots the choice. Strict
schemas require the selected model's known support. Turning strict schemas
off preserves the previous declarations. Safe reads run at most four at a
time; writes and other tools retain their order. A reply cut at the output
limit keeps going for as long as the model is mid-answer, saying so with its
part count each round. A cut-short reply containing
tool calls runs none of them and fails the turn; replay retains their error
results. A repeated unchanged tool result never stops the turn: the panel,
terminal and ACP say which call is repeating with its count, the call runs
again, and only Stop ends it.

`museSpark.webSearchMaxPerRequest` sends no search bound of ours unless you
set one (0, the default, leaves the count to the provider; a set number is
honoured as set) where the selected model supports hosted search. The first paid use presents the
existing Allow once / Always in this workspace / Deny choices, its price and
`museSpark.paidDailyBudgetUsd`. Allow once covers hosted search in this window;
Always remains revocable. Unknown prices cannot spend under a dollar cap.
Charges and durable claims use exact decimal USD, and uncertain dispatches
retain liability.

Argument previews use a separate lazy chunk and are available only with
recorded streaming-argument support. Structured side calls prefer a captured
schema format, repair until the answer validates (saying so each round) and retain the text fallback. Git commit and
pull-request drafts apply this contract to the user's own turn, with repairs
under the session's hooks and budget. Judge uses the selected model's captured
format. Compaction applies its own summary contract even when a headless final
answer schema is active. Retry waits follow each provider's documented bounds
(Anthropic 2, OpenAI 2, Gemini 4, Azure 10, xAI 4, Meta 4), or `museSpark.modelApiMaxRetries`
when you set it; a provider that documents no maximum retries twice, the
official SDK default. Idle deadlines and fan-out pacing are
bounded and Stop aborts the wait.

The SDK is pinned to 1.4.4. Its effort catalogue and note-only feedback
receipt are bound from the recorded 1.4.4 frames: the served variants and
default drive the effort dots, keyboard stepping, the palette and ACP
admission, with unfamiliar tiers shown and disabled. A reply's actions menu
offers Send feedback to Muse Code: a note with its classification, previewed
scrubbed before consent and uploaded without files or session record.
Permanent deletion has no recorded frame, so it refuses before dispatch;
a receipt that reports a session record attached is never shown as a
verified upload. History stays archive-only. This release is unofficial.

### Models and providers

The Models & Agents panel and Start with my own model command are supplied by
the provider lane. Provider capability records and captured transport bindings
remain required before an agent-loop enhancement is enabled for a non-Meta
model. A single-model setup retains its current selection and controls.

### Editor chat

Opt chosen priced or local models into VS Code chat; calls appear in Usage
& cost. Requires VS Code 1.104+ and a trusted, non-confidential workspace.
Offering a model asks first and names its rates; all installed extensions
can then call it on the stored key.

### Headless runs

The headless parser accepts `--output-schema <file>` and the explicit
`--output-schema-outside` opt-in. The bounded strict-subset compiler and final
answer validator preserve accounting, withhold an invalid answer and record
only the schema digest. The captured Meta contributor model uses its strict schema format; unknown
models use the explicitly reported local validator. Provider formats can be
bound through the selected-record port. Schema mismatches exit with code 10. See
[the ACP guide](docs/acp.md) and [the CI contract](docs/ci.md).
Legal scanner limits: 20,000 directory entries, 1,000,000 UTF-8 bytes per
file, 10,000,000 bytes per scan, 100 findings per rule, and 120
seconds. There is no stop at a file count and no truncation of the whole
report at a finding count; reaching one of the limits above is reported
as incomplete. License title and clause
matching remains heuristic; review the original terms before distribution.

Editor legal scans offer public npm/PyPI metadata lookup by default, after a
one-time notice naming each registry and explaining that only package names
and versions leave over HTTPS. Disable `museSpark.legalRegistryLookups` for
local-only scans; missing dependency licences remain unknown. Private registry
configuration is never contacted. CLI lookup still requires `--registry`.

Containment-helper compilation uses heavy bootstrap admission, a bounded deadline and output, and whole-tree cancellation before its result is used. CLI and ACP process launches share runtime resource admission, including login and browser openers. The credential vault remains unavailable until its broker is installed.

Initial HTTP validation, sign-in, permission and quota refusals before any output
settle at zero. Interrupted processing (including HTTP 408/499), server errors
and stream loss keep unresolved liability separately from money spent. Final
provider usage settles even when the response is incomplete. Stopping a stream
without final usage cannot prove a smaller bill: a provider can charge unseen
generated tokens after disconnect. The retained amount is a possible charge,
never a confirmed spend. `--max-output-tokens` lowers the actual request cap;
startup no longer prices the model's full context window before building it.

ACP clients receive turn accounting in protocol metadata; see [the ACP guide](docs/acp.md#turn-accounting) for exact USD, token classes and budget availability.

### Companion dictation certification

The M9/M35 browser microphone implementation remains hidden in this build:
its runtime command, ACP slash command, paid flag and Help row are disabled
until Windows/macOS browser/native-helper receipts and the assigned editor
bindings/receipts pass. No companion
dictation command is advertised as supported. Existing editor dictation is
unchanged. [The certification record](docs/certification/m35-companion.md)
tracks the Linux fake-device tests and the remaining platform checks.

Phase-2 integration keeps the repaired SystemOne and BYO adapters behind the
explicit `judgeP2.js` → `judgeSources.js` loader. Every source replacement or
revocation advances the assembly generation; the host still supplies M95's
client and D78's durable claims. Missing captured native codecs refuse a route.
No separate provider is auto-selected or certified by this merge. The Models
panel keeps its honest unavailable state until a source port is connected.
Account & usage receives the current same-model judge status through the shared
validated bridge; unavailable accounting amounts remain unknown. The shared
React rows also apply to hosts using that bridge; ACP/headless expose the
portable assembly but have no Models panel. Installed-editor receipts remain
required before claiming those source routes are supported.

### Team configuration

Roles and Agents in Models & Agents need two usable models: the
conversation's own plus a second model for workers. With one model the
Roles section says how to enable teams instead of saving an unrunnable
team, and team entry points refuse in words. Setting `museSpark.team` to
false turns teams off. The saved workspace document is
`museSpark.team.config`, followed by `TeamHostBinding.reload()`. The per-role
editor loads on first use, with accessible loading and a retry on chunk failure.

For maintainers, `npm run harness:team` runs the standalone
Roles and Agents scenes through axe in six themes, all 14 translations and
320 px layouts. PNGs and the JSON receipts stay under
`temp/cm962-harness/`; only their reviewed hashes and dimensions are tracked
in the certification record. See [the U1 record](docs/certification/m96-u1.md)
for the engine, model-registry and other-editor bindings required before
these sections can be enabled.

The editor keeps pending settings, caps and tool selections across unrelated
host replies. Manual Default concurrency stays within the resolved model's
ceiling. Tool search uses translated labels; pool filters include model
families and fractional price limits, with prices formatted in the display
language.

Hidden team configuration preserves each saved role’s purpose, done criteria and
guidance in the worker charter. Workspace orchestrator overrides apply to new
conversations; Reset to Default and Save restores the composer’s selection.
Backend changes and contributor models retain their confirmations. These
bindings remain behind the team availability gate pending the remaining ports
and certification.

The hidden Roles panel's paid Try sends the current draft to an isolated
planning conversation with at most three attempts, a 4,096-token preflight input
ceiling per attempt and 2,048 output tokens. It asks once before spending, names the model's rates
and shared daily budget, runs no tools or workers, and displays charged cost
and retained liability for uncertain responses. Closing the panel cancels it.

The hidden configuration registry uses configured provider models and their captured
capability records. It offers reasoning effort and output caps where they can be
carried to an actual session. Unsupported saved settings refuse dispatch. Providers
without discovery/capability captures, and Muse Code or external agents without a
worker binding, stay absent. Team lifecycle hooks read ordinary hooks.json sources;
selected-entry switch and Idle hooks read spark-hooks.json. Idle continuation remains
within the task's admission and continuation limits.

Containment-helper compilation uses heavy bootstrap admission, a bounded deadline and output, and whole-tree cancellation before its result is used. CLI and ACP process launches share runtime resource admission, including login and browser openers.

The bundled workflow-skills copy/link installer is shared by editor and node
adapters. It verifies the complete staged copy against the vendored release
hashes before publication and preserves user-owned skill folders. Node image
and first-boot integration remains in progress (see
[the B0 certification record](docs/certification/m110-b0-base-agent-toolset.md)).
