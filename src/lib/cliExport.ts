import type { ChallengeSettings, CommunityChallengeSetting } from "../types/challenges.ts";
import { CHALLENGE_PACKAGE_MAP, isBuiltinChallenge } from "./knownChallenges.ts";
import { stringifyJson } from "./jsonc.ts";

export interface CliExportOptions {
  address: string;
  jsonPath?: string;
}

export interface InstallTarget {
  name: string;
  package: string;
  /** true when we don't have a confident package mapping and fell back to a placeholder. */
  guessed: boolean;
}

const DEFAULT_ADDRESS_PLACEHOLDER = "<your-community.bso>";
const DEFAULT_JSON_PATH = "./community-edit.json";
const UNKNOWN_PACKAGE_PLACEHOLDER = "<npm-package-name>";
const REGISTRY_SPECIFIER = /^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?:@([a-z0-9.*^~<>=+| -]+))?$/i;
const LOCAL_FILE_SUFFIX = /\.(?:[cm]?[jt]s|json|tgz|tar(?:\.gz)?|zip)$/i;

function registeredPackageFor({ name, path }: CommunityChallengeSetting): { name: string; specifier: string } | undefined {
  if (!path && name && Object.hasOwn(CHALLENGE_PACKAGE_MAP, name)) {
    const packageName = CHALLENGE_PACKAGE_MAP[name]!;
    return { name: packageName, specifier: packageName };
  }
  const match = REGISTRY_SPECIFIER.exec(path || name || "");
  if (!match) return undefined;
  const [specifier, packageName, selector] = match;
  if (!packageName) return undefined;
  if (!selector && !packageName.startsWith("@") && (!path || LOCAL_FILE_SUFFIX.test(packageName))) return undefined;
  return { name: packageName, specifier };
}

function quoteInstallSpecifier(specifier: string): string {
  if (!REGISTRY_SPECIFIER.test(specifier) || /^[a-z0-9@_./:+-]+$/i.test(specifier)) return specifier;
  return `'${specifier}'`;
}

export function collectInstallTargets(settings: ChallengeSettings): InstallTarget[] {
  const seen = new Map<string, InstallTarget>();
  for (const c of settings) {
    const pkg = registeredPackageFor(c);
    if (pkg) {
      if (!seen.has(pkg.specifier)) {
        seen.set(pkg.specifier, { name: c.name ?? pkg.name, package: pkg.specifier, guessed: false });
      }
      continue;
    }
    if (c.path) {
      // Keep custom paths and install specifiers as entered.
      const key = `path:${c.path}`;
      if (!seen.has(key)) seen.set(key, { name: c.name ?? c.path, package: c.path, guessed: false });
      continue;
    }
    if (!c.name || isBuiltinChallenge(c.name)) continue;
    const key = `name:${c.name}`;
    if (!seen.has(key)) seen.set(key, { name: c.name, package: UNKNOWN_PACKAGE_PLACEHOLDER, guessed: true });
  }
  return [...seen.values()];
}

function buildEditPayload(settings: ChallengeSettings): unknown {
  const challenges = settings.map((setting) => {
    const pkg = registeredPackageFor(setting);
    if (!pkg) return setting;
    // The CLI registers installed packages by name. pkc-js treats path as a local file.
    const { path: _path, ...rest } = setting;
    return { ...rest, name: pkg.name };
  });
  return { settings: { challenges } };
}

export interface CliExportResult {
  script: string;
  installTargets: InstallTarget[];
  jsonPath: string;
  address: string;
}

export function buildCliExport(
  settings: ChallengeSettings,
  options: CliExportOptions = { address: DEFAULT_ADDRESS_PLACEHOLDER }
): CliExportResult {
  const address = options.address?.trim() || DEFAULT_ADDRESS_PLACEHOLDER;
  const jsonPath = options.jsonPath?.trim() || DEFAULT_JSON_PATH;
  const installTargets = collectInstallTargets(settings);
  const payload = buildEditPayload(settings);
  const jsonBody = stringifyJson(payload).trimEnd();

  const lines: string[] = [];
  lines.push("#!/usr/bin/env bash");
  lines.push("set -euo pipefail");
  lines.push("");

  if (installTargets.length) {
    lines.push("# 1. Install challenge packages referenced by these settings");
    for (const t of installTargets) {
      const comment = t.guessed ? `  # TODO: replace with the package that provides "${t.name}"` : "";
      const specifier = quoteInstallSpecifier(t.package);
      lines.push(`bitsocial challenge install ${specifier}${comment}`);
    }
    lines.push("");
  }

  const stepNum = installTargets.length ? 2 : 1;
  lines.push(`# ${stepNum}. Write the challenge settings to ${jsonPath}`);
  lines.push(`cat > ${jsonPath} <<'JSON'`);
  lines.push(jsonBody);
  lines.push("JSON");
  lines.push("");

  lines.push(`# ${stepNum + 1}. Apply the settings to your community`);
  lines.push(`bitsocial community edit ${address} --jsonFile ${jsonPath}`);
  lines.push("");

  return {
    script: lines.join("\n"),
    installTargets,
    jsonPath,
    address
  };
}
