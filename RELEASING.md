# Package Release & Publishing Guide

This repository uses a manual, on-demand release workflow modeled after [KeychainMDIP/kc](https://github.com/KeychainMDIP/kc), combined with automatic canary releases on pull requests.

---

## Overview of the Release Flow

1. **Feature PRs merge to `main` without publishing:**  
   Merging code into `main` does **not** trigger an npm publish. Commit messages and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/) (enforced by `commitlint` and `pr-name-linter`), which Lerna later uses to detect changed packages and compute semantic version bumps automatically.
2. **Canary releases run on Pull Requests:**  
   Every feature pull request automatically builds and dual-publishes a canary version tagged with the PR branch name to both `registry.npmjs.org` and GitHub Packages (`https://npm.pkg.github.com`) so partners and internal developers can test changes immediately.
3. **Official releases run on-demand from a release branch:**  
   When ready to publish, an authorized team member runs the GitHub Actions workflow from a dedicated `release-*` branch. Changed packages and version bumps are detected automatically, dual-published to `registry.npmjs.org` and GitHub Packages (`https://npm.pkg.github.com`), and synced back to `main` via an automatically opened pull request.

---

## How to Cut an Official Release

### Step 1: Create a Release Branch
Ensure any previous `release-*` sync pull request has already been merged into `main`, update your local `main` branch, then branch off and push:

```bash
git checkout main
git pull origin main
git checkout -b release-$(date +%Y-%m-%d)
git push -u origin HEAD
```

> **Note:** Branch names matching `release-*`, `release/*`, `beta-*`, `*-beta`, `*-release`, or `hotfix/*` are permitted by `lerna.json` for versioning.

---

### Step 2: Trigger the Workflow in GitHub Actions

1. Navigate to **Actions** → [**Publish Packages**](https://github.com/selfidhq/siwys-js/actions/workflows/publish.yml).
2. Click **Run workflow**.
3. Select **Use workflow from**: Choose your release branch (e.g., `release-2026-12-21`).
4. Configure the release options (for standard releases, keep the defaults):

| Input | Options | Description |
|---|---|---|
| **Release mode (`release_type`)** | `auto` (default), `prerelease`, `graduate`, `retry` | Controls how Lerna versions and publishes changed packages. See [Release Mode Breakdown](#release-mode-breakdown) below. |
| **Pre-release identifier (`preid`)** | `beta` (default), `alpha`, `rc` | Pre-release tag and npm `dist-tag` used **only** when `release_type` is `prerelease`. |

5. Click **Run workflow**.

---

### Step 3: What the Workflow Does

1. **Build & Test:** Installs dependencies, builds all packages, and runs unit tests (`yarn lerna run test --sort --concurrency=1`).
2. **Verify NPM Sync & Re-anchor Tags:** Verifies that no `packages/*/package.json` version is behind npm's `latest` version (failing early if a previous `release-*` branch was not merged back into `main`), and re-anchors release tags onto `main`'s squash-merged history so Lerna accurately detects only packages changed since their last synced release.
3. **Version:** Runs `lerna version` (skipped when `release_type` is `retry`) in independent mode with Conventional Commits to bump only changed packages, update `CHANGELOG.md` files, push git tags, and create GitHub Releases.
4. **Publish:** Dual-publishes updated `@selfidhq/*` packages to the public npm registry (`registry.npmjs.org`) using **npm OIDC Trusted Publishing** (provenance enabled) and mirrors them to **GitHub Packages** (`https://npm.pkg.github.com`) so internal `@selfidhq:registry=https://npm.pkg.github.com` consumers stay in sync automatically.
5. **Open Sync PR:** Automatically opens a pull request (`chore(release): sync published packages from <branch>`) from the `release-*` branch back into `main` if one isn't already open.
   > **Repository Setting:** Ensure **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests** is enabled so `GITHUB_TOKEN` can open the sync PR automatically.

---

### Step 4: Merge the Sync Pull Request into `main`

Once the workflow finishes:
1. Review the automatically opened `chore(release): sync published packages from <branch>` pull request against `main`.
2. Merge (squash-merge) the PR into `main` so the bumped `package.json` versions and `CHANGELOG.md` updates are recorded on `main` before the next release branch is cut.

---

## Release Mode Breakdown

### Standard Releases (`auto` — Default)
* Automatically detects which packages under `packages/*` changed since their last release and calculates each package's independent semver bump from Conventional Commits:
  * `fix(...)`: `patch` bump (e.g. `0.37.0` → `0.37.1`, `1.2.0` → `1.2.1`)
  * `feat(...)`: `minor` bump (e.g. `0.37.0` → `0.38.0`, `1.2.0` → `1.3.0`)
  * `BREAKING CHANGE:` or `<type>!:` : `major` bump for `>=1.0.0` packages (`1.2.0` → `2.0.0`), or `minor` bump while pre-`1.0` (`0.x` per Lerna semver rules)
* Unchanged packages are skipped automatically.

### Pre-Releases & Graduation
* **`prerelease`:** Versions changed packages as pre-releases using `preid` (`beta`, `alpha`, or `rc`, e.g. `0.37.0` → `0.38.0-beta.0` or `0.38.0-beta.0` → `0.38.0-beta.1`) and publishes to npm under `--dist-tag <preid>` without changing `latest`.
* **`graduate`:** Promotes pre-released packages to stable releases by stripping the pre-release tag (e.g. `0.38.0-beta.1` → `0.38.0`) and publishing to `latest`.

### Retrying Failed Publishes
* **`retry`:** Skips tag re-anchoring and `lerna version`, publishing already-versioned packages on the release branch directly to `registry.npmjs.org` (`lerna publish from-package`) and mirroring any missing versions to GitHub Packages (`https://npm.pkg.github.com`). Use this if a previous run succeeded at versioning/tagging on `release-*` but failed during publishing to either registry.

---

## Canary Releases (Pull Requests)

Every pull request opened against `main` automatically runs the canary step:
* Package versions are tagged with `<safe-branch-name>.<run-number>` (e.g., `0.36.1-my-feature.42`).
* Dual-published to both `registry.npmjs.org` and GitHub Packages (`https://npm.pkg.github.com`) with the dist-tag set to the branch name (`@selfidhq/siwys-api-js@my-feature`).
* Canary releases never modify git tags or push commits to the branch.

---

## Registry Authentication

* **Public npm (`registry.npmjs.org`):** Authenticates via **OIDC Trusted Publishing** (`id-token: write`, provenance enabled) with no static npm tokens stored in GitHub Secrets. New `@selfidhq/*` packages must be published once manually and configured for OIDC Trusted Publishing (`publish.yml`, allow publish + dist-tag) before PR canary CI runs.
* **GitHub Packages (`https://npm.pkg.github.com`):** Authenticates via the workflow `GITHUB_TOKEN` (`packages: write`) using `.github/scripts/publish-github-packages.mjs`. During mirroring, the helper temporarily rewrites each package's `publishConfig.registry` to `https://npm.pkg.github.com/` (restoring exact `package.json` bytes afterward) and disables npmjs Sigstore provenance so internal repositories and developer `.npmrc` configurations setting `@selfidhq:registry=https://npm.pkg.github.com` stay in sync automatically. New packages first published from GitHub Actions automatically link to `selfidhq/siwys-js`; any legacy package originally published manually with a PAT must grant `selfidhq/siwys-js` **Write** access under **Package Settings → Manage Actions access**.
