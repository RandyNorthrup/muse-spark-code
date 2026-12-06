# Governance

**Muse Spark Code (Unofficial)** is an independent, MIT-licensed open-source project maintained by Randy Northrup (`@RandyNorthrup`). It is not affiliated with or endorsed by Meta.

## Decision-making model

This project uses a **single-maintainer model**:

- The maintainer (`@RandyNorthrup`) holds final decision authority over project scope, roadmap priorities, architecture, pull-request merges, releases, publishing channels, security responses, and Code of Conduct enforcement.
- Architectural and policy decisions are documented publicly in `PLAN.md` §2 (active rules in force) and archived byte-for-byte in `docs/plan-archive/decisions.md`.
- Milestones and delivery status are tracked in `PLAN.md` §6 and published in plain language in [ROADMAP.md](ROADMAP.md).
- Every change to `main` passes through a pull request with automated CI checks enabled; branch and tag rulesets protect `main` and release tags (`v*`) with `bypass_actors: []` (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Proposing changes

- **Bug reports and feature requests:** open an issue on [GitHub Issues](https://github.com/RandyNorthrup/muse-spark-code/issues).
- **Code and documentation changes:** open a pull request following [CONTRIBUTING.md](CONTRIBUTING.md). Small, self-contained tasks suitable for new contributors are labeled `good first issue` when available.
- **Outside contributions:** pull requests authored outside the maintainer's own workflow follow [docs/contributor-vetting.md](docs/contributor-vetting.md) — source review completes before any CI workflow approval, untrusted code is never checked out where credentials live, and merges require explicit maintainer approval.
- **Security vulnerabilities:** report privately as described in [SECURITY.md](SECURITY.md); never open a public issue for an unpatched vulnerability.

## Dispute resolution

Technical disagreements are discussed in the relevant GitHub issue or pull request with evidence (measurements, primary documentation, or live captures). If participants do not reach agreement, the maintainer resolves the dispute and records the rationale in the thread — and, when the outcome sets an ongoing project rule, in `PLAN.md` §2.

Conduct reports follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Roles and responsibilities

| Role                          | Current holder                                                     | Responsibilities                                                                                                                                                                                                              |
| ----------------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Maintainer**                | Randy Northrup (`@RandyNorthrup`)                                  | Architecture and scope decisions, code review and merges, release cuts, publishing (Visual Studio Marketplace, Open VSX, npm, GitHub Releases), vulnerability triage and advisory publication, Code of Conduct enforcement.   |
| **Contributors**              | Community issue/PR authors                                         | Reporting bugs, proposing enhancements, submitting focused pull requests with tests and documentation matching [CONTRIBUTING.md](CONTRIBUTING.md).                                                                            |
| **Security reporters**        | Any finder                                                         | Privately reporting vulnerabilities via GitHub Security Advisories under [SECURITY.md](SECURITY.md) for coordinated disclosure.                                                                                               |
| **Backup / emergency access** | _Designated trusted offline contact (owner-attested `2026-12-05`)_ | Emergency account continuity for repository and release-channel access (GitHub, npm, Visual Studio Marketplace, Open VSX) if the primary maintainer becomes unavailable; no secrets or personal identities are stored in git. |

## Continuity

No credentials, recovery codes, personal contact details, or tokens are stored in this repository. Repository and publishing-channel continuity covers:

- **Offline emergency access (owner-attested `2026-12-05`):** a designated trusted contact outside the repository holds emergency access to the maintainer's account credentials for GitHub (`@RandyNorthrup`), npm (`muse-spark-code-acp`), the Visual Studio Marketplace publisher (`RandyNorthrup`), and the Open VSX namespace (`RandyNorthrup`) so the project can continue or transfer cleanly if the maintainer becomes incapacitated or unreachable.
- **Additional safeguards:** designating an active co-maintainer and GitHub Account Successor remains optional future hardening tracked under `Q-SECPOSTURE` in `PLAN.md` §3.
