#!/usr/bin/env node

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export const GITHUB_PACKAGES_REGISTRY = "https://npm.pkg.github.com/";

export function parseArgs(argv) {
  let distTag = "";
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--dist-tag") {
      if (i + 1 >= argv.length) {
        throw new Error("Missing value for --dist-tag");
      }
      distTag = argv[i + 1].trim();
      i += 1;
    } else if (arg.startsWith("--dist-tag=")) {
      distTag = arg.slice("--dist-tag=".length).trim();
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { distTag, dryRun };
}

export function buildNpmEnv(baseEnv, npmrcPath) {
  const env = {};
  for (const [key, value] of Object.entries(baseEnv)) {
    const lower = key.toLowerCase();
    if (
      lower === "npm_config_provenance" ||
      lower === "npm_config_userconfig" ||
      lower === "npm_config_registry"
    ) {
      continue;
    }
    if (value !== undefined) {
      env[key] = value;
    }
  }
  env.NPM_CONFIG_USERCONFIG = npmrcPath;
  env.npm_config_provenance = "false";
  return env;
}

export function isNotFoundOutput(output) {
  return /\bE404\b|\b404\b|Not Found|No match found/i.test(output);
}

export function isConflictOutput(output) {
  return (
    /\bE409\b|\bEPUBLISHCONFLICT\b|409\s+Conflict/i.test(output) ||
    /cannot publish over.*previously published/i.test(output) ||
    /cannot publish over existing version/i.test(output)
  );
}

export function isWritePermissionDenied(output) {
  return /permission_denied:\s*write_package|\bE403\b.*npm\.pkg\.github\.com/i.test(
    output
  );
}

function formatPackageSettingsHint(pkgName) {
  const match = /^@([^/]+)\/(.+)$/.exec(pkgName);
  if (!match) return "";
  const [, org, unscoped] = match;
  return `Grant repository Actions Write access in https://github.com/orgs/${org}/packages/npm/${unscoped}/settings (Connect repository + Manage Actions access -> Write).`;
}

function defaultRunNpm(args, options) {
  const res = spawnSync("npm", args, {
    ...options,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.error) {
    throw res.error;
  }
  return {
    status: res.status ?? 1,
    stdout: String(res.stdout || ""),
    stderr: String(res.stderr || ""),
  };
}

export function isVersionPublished(pkgName, pkgVersion, env, runNpm = defaultRunNpm) {
  const spec = `${pkgName}@${pkgVersion}`;
  const res = runNpm(
    ["view", spec, "version", `--registry=${GITHUB_PACKAGES_REGISTRY}`],
    { env }
  );

  if (res.status === 0) {
    const resolved = res.stdout.trim().replace(/^['"]|['"]$/g, "");
    return resolved === pkgVersion;
  }

  const combined = `${res.stdout}\n${res.stderr}`;
  if (isNotFoundOutput(combined)) {
    return false;
  }

  if (res.stdout) process.stdout.write(res.stdout);
  if (res.stderr) process.stderr.write(res.stderr);
  throw new Error(
    `Failed checking GitHub Packages version for ${spec} (exit code ${res.status})`
  );
}

export function publishGitHubPackages({
  rootDir = process.cwd(),
  distTag = "",
  dryRun = false,
  env = process.env,
  runNpm = defaultRunNpm,
  logger = console,
} = {}) {
  const token = String(env.GITHUB_TOKEN || "").trim();
  if (!token && !dryRun) {
    throw new Error("GITHUB_TOKEN is required to publish packages to GitHub Packages.");
  }

  const packagesDir = path.join(rootDir, "packages");
  if (!fs.existsSync(packagesDir)) {
    throw new Error(`Packages directory not found: ${packagesDir}`);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gh-packages-npmrc-"));
  const npmrcPath = path.join(tmpDir, ".npmrc");

  try {
    const npmrcContent = [
      `@selfidhq:registry=${GITHUB_PACKAGES_REGISTRY}`,
      `//npm.pkg.github.com/:_authToken=${token || "dry-run-token"}`,
      "",
    ].join("\n");
    fs.writeFileSync(npmrcPath, npmrcContent, { encoding: "utf8", mode: 0o600 });

    const npmEnv = buildNpmEnv(env, npmrcPath);
    const entries = fs.readdirSync(packagesDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();

    const failures = [];

    for (const dir of entries) {
      const pkgDir = path.join(packagesDir, dir);
      const pkgJsonPath = path.join(pkgDir, "package.json");
      if (!fs.existsSync(pkgJsonPath)) {
        continue;
      }

      const originalBytes = fs.readFileSync(pkgJsonPath);
      const pkg = JSON.parse(originalBytes.toString("utf8"));
      if (pkg.private || !pkg.name || !pkg.version) {
        continue;
      }

      const spec = `${pkg.name}@${pkg.version}`;

      if (token) {
        if (isVersionPublished(pkg.name, pkg.version, npmEnv, runNpm)) {
          logger.log(`Already published on GitHub Packages: ${spec}`);
          continue;
        }
      } else {
        logger.log(`[dry-run] Skipping remote version check for ${spec} (no GITHUB_TOKEN set)`);
      }

      try {
        const rewrittenPkg = {
          ...pkg,
          publishConfig: {
            ...pkg.publishConfig,
            registry: GITHUB_PACKAGES_REGISTRY,
          },
        };
        fs.writeFileSync(pkgJsonPath, `${JSON.stringify(rewrittenPkg, null, 2)}\n`, "utf8");

        const publishArgs = ["publish", `--registry=${GITHUB_PACKAGES_REGISTRY}`];
        if (distTag && distTag !== "latest") {
          publishArgs.push("--tag", distTag);
        }
        if (dryRun) {
          publishArgs.push("--dry-run");
        }

        logger.log(
          `Publishing ${spec} to ${GITHUB_PACKAGES_REGISTRY}${
            distTag && distTag !== "latest" ? ` (dist-tag: ${distTag})` : ""
          }${dryRun ? " [dry-run]" : ""}...`
        );

        const res = runNpm(publishArgs, { cwd: pkgDir, env: npmEnv });
        const combined = `${res.stdout}\n${res.stderr}`;

        if (res.status !== 0) {
          if (isConflictOutput(combined)) {
            logger.warn(
              `::warning::Already published on GitHub Packages (409 conflict): ${spec}; skipping.`
            );
            continue;
          }
          if (res.stdout) process.stdout.write(res.stdout);
          if (res.stderr) process.stderr.write(res.stderr);
          const hint = isWritePermissionDenied(combined)
            ? ` ${formatPackageSettingsHint(pkg.name)}`
            : "";
          failures.push(`${spec} (exit code ${res.status}).${hint}`);
          continue;
        }

        if (res.stderr) process.stderr.write(res.stderr);
        if (res.stdout) process.stdout.write(res.stdout);
      } finally {
        fs.writeFileSync(pkgJsonPath, originalBytes);
      }
    }

    if (failures.length > 0) {
      throw new Error(
        `Failed publishing to GitHub Packages: ${failures.join(" | ")}`
      );
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

const isMain =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const { distTag, dryRun } = parseArgs(process.argv.slice(2));
    publishGitHubPackages({ distTag, dryRun });
  } catch (err) {
    console.error(`::error::${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
