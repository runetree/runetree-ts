// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

/*
  Adds the Linux native binaries pinned in pnpm-lock.yaml to an existing hoisted node_modules,
  alongside the host platform's binaries, so one checkout can run Vitest/Rollup on Windows
  and on a Linux VM (for example an assistant's sandbox mounted on this folder).

  pnpm installs only the current platform's optional native packages. This script downloads
  the matching Linux packages at their exact locked versions, verifies each tarball against the
  lockfile's integrity hash, and extracts it beside the package that depends on it. It changes
  neither package.json nor pnpm-lock.yaml. pnpm treats these packages as extraneous, so a later
  `pnpm install` may remove them: run it again afterward.

  Requires the hoisted node linker (pnpm-workspace.yaml: `nodeLinker: hoisted`). pnpm's default
  isolated layout links packages with Windows junctions/symlinks that a Linux VM cannot read
  through the shared folder, so binaries alone cannot make that layout usable there.

  Usage: npm run deps:linux [-- --dry-run] [-- --arch=x64|arm64] [-- --libc=glibc|musl] [-- --force]
  Requires registry access (run it where `pnpm install` works). Development tooling only;
  not part of the published package.
*/

import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join, relative, resolve, sep} from "node:path";
import {fileURLToPath} from "node:url";
import {gunzipSync} from "node:zlib";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export function parseArgs(argv) {
  const options = {arch: "x64", libc: "glibc", dryRun: false, force: false};
  for (const arg of argv) {
    if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--force") {
      options.force = true;
    } else if (arg.startsWith("--arch=")) {
      options.arch = arg.slice(7);
    } else if (arg.startsWith("--libc=")) {
      options.libc = arg.slice(7);
    } else {
      throw new Error(`Unknown option '${arg}'`);
    }
  }
  if (!["x64", "arm64"].includes(options.arch)) {
    throw new Error(`Unsupported --arch '${options.arch}'`);
  }
  if (!["glibc", "musl"].includes(options.libc)) {
    throw new Error(`Unsupported --libc '${options.libc}'`);
  }
  return options;
}

const unquote = (text) => text.trim().replace(/^(['"])(.*)\1$/, "$2");

/** `name@version` (also `@scope/name@version`, with any peer suffix removed). */
export function splitPackageKey(key) {
  const bare = unquote(key).replace(/\(.*$/, ""), at = bare.lastIndexOf("@");
  if (at <= 0) {
    throw new Error(`Unexpected lockfile package key '${key}'`);
  }
  return {name: bare.slice(0, at), version: bare.slice(at + 1)};
}

function flowList(text) {
  const inner = text.trim().replace(/^\[|\]$/g, "");
  return inner ? inner.split(",").map(unquote) : [];
}

/**
 * Minimal reader for the parts of a pnpm v9 lockfile used here: `packages` entries (resolution
 * integrity, os, cpu, libc) and `snapshots` optionalDependencies. pnpm writes these as two-space
 * indented maps with flow-style lists; block-style lists are accepted too.
 */
export function parsePnpmLock(text) {
  const packages = new Map(), optionalParents = new Map(), lines = text.split(/\r?\n/);
  let section, current, field, list;
  for (const line of lines) {
    if (!line.trim() || line.trimStart().startsWith("#")) {
      continue;
    }
    const indent = line.length - line.trimStart().length, body = line.trim();
    if (indent === 0) {
      section = body.replace(/:$/, "");
      current = undefined;
      continue;
    }
    if (section !== "packages" && section !== "snapshots") {
      continue;
    }
    if (indent === 2) {
      current = splitPackageKey(body.replace(/:$/, ""));
      if (section === "packages") {
        packages.set(`${current.name}@${current.version}`, {...current});
      }
      field = list = undefined;
      continue;
    }
    if (!current) {
      continue;
    }
    if (indent === 4) {
      const colon = body.indexOf(":"), key = body.slice(0, colon), value = body.slice(colon + 1).trim();
      field = key;
      list = undefined;
      if (section === "packages") {
        const entry = packages.get(`${current.name}@${current.version}`);
        if (key === "resolution") {
          entry.integrity = /integrity:\s*([^,}\s]+)/.exec(value)?.[1];
        } else if (["os", "cpu", "libc"].includes(key)) {
          entry[key] = list = value ? flowList(value) : [];
        }
      }
      continue;
    }
    if (indent >= 6) {
      if (list && body.startsWith("- ")) {
        list.push(unquote(body.slice(2)));
      } else if (section === "snapshots" && field === "optionalDependencies") {
        const colon = body.lastIndexOf(":"), child = unquote(body.slice(0, colon)),
          version = unquote(body.slice(colon + 1)).replace(/\(.*$/, ""), key = `${child}@${version}`;
        if (!optionalParents.has(key)) {
          optionalParents.set(key, []);
        }
        optionalParents.get(key).push(current);
      }
    }
  }
  return {packages, optionalParents};
}

/** Locked optional packages that only install on Linux for the requested arch/libc. */
export function selectLinuxPackages(lock, {arch, libc}) {
  const selected = [];
  for (const [key, entry] of lock.packages) {
    if (!entry.os?.includes("linux") || entry.os.includes("!linux")) {
      continue;
    }
    if (entry.cpu && !entry.cpu.includes(arch)) {
      continue;
    }
    // Lockfiles sometimes omit libc; the package name carries it (...-gnu / ...-musl).
    const libcs = entry.libc ?? (/musl/.test(entry.name) ? ["musl"] : /gnu/.test(entry.name) ? ["glibc"] : null);
    if (libcs && !libcs.includes(libc)) {
      continue;
    }
    if (!entry.integrity) {
      throw new Error(`Lockfile entry '${key}' lacks an integrity hash`);
    }
    selected.push({name: entry.name, version: entry.version, integrity: entry.integrity,
      parents: lock.optionalParents.get(key) ?? []});
  }
  return selected;
}

/** Every installed copy of each package in a hoisted node_modules tree: "name@version" -> [dirs]. */
export function indexInstalled(nodeModules, depth = 0, index = new Map()) {
  let entries;
  try {
    entries = readdirSync(nodeModules, {withFileTypes: true});
  } catch {
    return index;
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) {
      continue;
    }
    const dirs = entry.name.startsWith("@")
      ? readdirSync(join(nodeModules, entry.name), {withFileTypes: true})
        .filter((child) => child.isDirectory()).map((child) => join(nodeModules, entry.name, child.name))
      : [join(nodeModules, entry.name)];
    for (const dir of dirs) {
      try {
        const {name, version} = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")), key = `${name}@${version}`;
        index.set(key, [...(index.get(key) ?? []), dir]);
      } catch {
        // Not a package directory.
      }
      if (depth < 8) {
        indexInstalled(join(dir, "node_modules"), depth + 1, index);
      }
    }
  }
  return index;
}

/** Install a native package beside each installed copy of a package that optionally depends on it. */
export function installTargets(pkg, installed, nodeModules) {
  const targets = new Set();
  for (const parent of pkg.parents) {
    for (const dir of installed.get(`${parent.name}@${parent.version}`) ?? []) {
      const container = parent.name.startsWith("@") ? dirname(dirname(dir)) : dirname(dir);
      targets.add(join(container, ...pkg.name.split("/")));
    }
  }
  if (!targets.size && !pkg.parents.length) {
    targets.add(join(nodeModules, ...pkg.name.split("/")));
  }
  return [...targets];
}

export function assertHoistedLayout(nodeModules) {
  if (!existsSync(nodeModules)) {
    throw new Error("node_modules is missing: run `pnpm install` first.");
  }
  let linker = "isolated";
  try {
    linker = /"nodeLinker":\s*"([^"]+)"/.exec(readFileSync(join(nodeModules, ".modules.yaml"), "utf8"))?.[1] ?? linker;
  } catch {
    // npm-style trees have no .modules.yaml and are already flat.
    linker = "hoisted";
  }
  if (linker !== "hoisted") {
    throw new Error(`node_modules uses pnpm's '${linker}' linker. Set \`nodeLinker: hoisted\` in`
      + " pnpm-workspace.yaml and run `pnpm install` on the host first.");
  }
}

export function installedVersion(dir) {
  try {
    return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).version;
  } catch {
    return undefined;
  }
}

export function verifyIntegrity(buffer, integrity) {
  // SRI may list several algorithms; accept a match on any listed sha512/sha384/sha256/sha1.
  return integrity.split(/\s+/).filter(Boolean).some((token) => {
    const dash = token.indexOf("-");
    const algorithm = token.slice(0, dash), expected = token.slice(dash + 1);
    return ["sha512", "sha384", "sha256", "sha1"].includes(algorithm)
      && createHash(algorithm).update(buffer).digest("base64") === expected;
  });
}

function tarString(block, start, length) {
  const raw = block.subarray(start, start + length);
  const end = raw.indexOf(0);
  return raw.subarray(0, end === -1 ? raw.length : end).toString("utf8");
}

/** Minimal ustar/pax reader for npm tarballs; strips the leading `package/` component. */
export function extractTgz(buffer, destination) {
  const tar = gunzipSync(buffer), base = resolve(destination);
  let offset = 0, longName, written = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) {
      break;
    }
    const size = parseInt(tarString(header, 124, 12).trim() || "0", 8);
    const type = String.fromCharCode(header[156] || 48);
    const body = tar.subarray(offset + 512, offset + 512 + size);
    offset += 512 + Math.ceil(size / 512) * 512;

    if (type === "x" || type === "L") {
      // pax extended header (path=...) or GNU long name for the next entry
      longName = type === "L" ? tarString(body, 0, body.length)
        : /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"))?.[1];
      continue;
    }
    if (type === "g") {
      continue;
    }
    const prefix = tarString(header, 345, 155);
    let name = longName ?? (prefix ? `${prefix}/${tarString(header, 0, 100)}` : tarString(header, 0, 100));
    longName = undefined;
    if (type !== "0" && type !== "5") {
      continue; // npm tarballs hold files/dirs only; ignore links and specials
    }
    name = name.replace(/^[^/]+\//, ""); // drop "package/"
    const target = resolve(base, name);
    if (!name || (target !== base && !target.startsWith(base + sep))) {
      throw new Error(`Refusing tar entry outside destination: '${name}'`);
    }
    if (type === "5") {
      mkdirSync(target, {recursive: true});
    } else {
      mkdirSync(dirname(target), {recursive: true});
      writeFileSync(target, body, {mode: parseInt(tarString(header, 100, 8).trim() || "644", 8) & 0o755 | 0o644});
      written += 1;
    }
  }
  return written;
}

function npmPack(spec, destination) {
  const result = spawnSync("npm", ["pack", spec, "--pack-destination", destination, "--json", "--silent"], {
    cwd: root, encoding: "utf8", shell: process.platform === "win32"
  });
  if (result.status !== 0) {
    throw new Error(`npm pack ${spec} failed:\n${result.stderr || result.stdout}`);
  }
  const [info] = JSON.parse(result.stdout.slice(result.stdout.indexOf("[")));
  return join(destination, info.filename);
}

function main() {
  const options = parseArgs(process.argv.slice(2)), nodeModules = join(root, "node_modules");
  assertHoistedLayout(nodeModules);
  const lock = parsePnpmLock(readFileSync(join(root, "pnpm-lock.yaml"), "utf8"));
  const packages = selectLinuxPackages(lock, options);
  if (!packages.length) {
    console.log(`No Linux ${options.arch}/${options.libc} native packages in pnpm-lock.yaml.`);
    return;
  }
  const installed = indexInstalled(nodeModules);
  const work = options.dryRun ? undefined : mkdtempSync(join(tmpdir(), "runetree-linux-binaries-"));
  let added = 0, current = 0, skipped = 0;
  try {
    for (const pkg of packages) {
      const spec = `${pkg.name}@${pkg.version}`, targets = installTargets(pkg, installed, nodeModules);
      if (!targets.length) {
        console.log(`  skipped   ${spec} (its dependent package is not installed)`);
        skipped += 1;
        continue;
      }
      let buffer;
      for (const target of targets) {
        const where = relative(root, target).split(sep).join("/");
        if (!options.force && installedVersion(target) === pkg.version) {
          console.log(`  current   ${spec}`);
          current += 1;
          continue;
        }
        if (options.dryRun) {
          console.log(`  would add ${spec} -> ${where}`);
          continue;
        }
        if (!buffer) {
          buffer = readFileSync(npmPack(spec, work));
          if (!verifyIntegrity(buffer, pkg.integrity)) {
            throw new Error(`Integrity mismatch for ${spec}; not installed`);
          }
        }
        const staging = `${target}.rt-staging`;
        rmSync(staging, {recursive: true, force: true});
        extractTgz(buffer, staging);
        if (installedVersion(staging) !== pkg.version) {
          throw new Error(`Extracted ${spec} has an unexpected package.json`);
        }
        rmSync(target, {recursive: true, force: true});
        renameSync(staging, target);
        console.log(`  added     ${spec} -> ${where}`);
        added += 1;
      }
    }
  } finally {
    if (work) {
      rmSync(work, {recursive: true, force: true});
    }
  }
  console.log(options.dryRun ? "Dry run only; nothing changed."
    : `Linux ${options.arch}/${options.libc} binaries: ${added} added, ${current} already current, ${skipped} skipped.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(`deps:linux: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
