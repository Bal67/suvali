# AWS Agent Toolkit installation and usage evidence

Suvali — v0.17.1, December 23, 2026. Competition category: Social Good.

## Installation

The official AWS CLI installer was downloaded and its detached PGP signature validated against the documented signing key. The installed CLI reported:

```text
aws-cli/2.44.8 Python/3.14.10 Linux/6.18.64 exe/x86_64.debian.13
$ aws agent-toolkit add-skill --skill-name aws-amplify --agent codex
Installed aws-amplify (v3) to Codex — ~/.agents/skills/.
```

The installed skill's version metadata was independently read and returned `{"version":"v3"}`. The skill and its deployment, environment configuration and row-level-security references were read and applied in the coding-agent session.

## Build and deployment

Using the Amplify skill guidance, Suvali's release was made reproducible without committing account-specific live configuration. The build accepts the public backend URL and publishable key at build time, plus optional stable auth origin and Nova endpoint. Existing SQL migrations were preserved. See [build configuration](../amplify.jsonc), [build script](../scripts/build-cloud.mjs), and [database migrations](../migrations).

Validation recorded during the release:

```text
npm run build — passed
npm test — 27 passed, 0 failed
python3 -m unittest discover -s tests -p test_nova_handler.py — 27 passed, OK
```

The release was deployed to the existing Amplify Gen 3 preview environment through authenticated AWS deployment APIs. The build, migration and deployment phases succeeded; all three already-applied migrations were skipped. The preview alias routed 100% to the release. The stable [public application](https://preview-c6aq--allerlens.amplify.app/) was checked again on December 23, 2026 and returned HTTP 200.

The coding-agent process was not restarted after installation, and the final deployment was performed with the authenticated AWS connector rather than a local CLI session. The installed skill was read and used directly in the session for build and deployment work. This record describes the observed process, not a claim of independently certified competition eligibility.

For reproducibility, see the [AWS Amplify Agent Toolkit guide](https://docs.aws.amazon.com/amplify/latest/userguide/deploy-with-ai-agents.html) and the root [README](../README.md).

This public record deliberately excludes account identifiers, credentials, emails, private deployment configuration, and credit balances.
