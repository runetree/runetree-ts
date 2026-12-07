// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

import {readFileSync} from "node:fs";
import {describe, expect, test} from "vitest";
import {installTargets, parsePnpmLock, selectLinuxPackages, splitPackageKey} from "../../scripts/install-linux-binaries.mjs";

const SAMPLE = `lockfileVersion: '9.0'

packages:

  '@rollup/rollup-linux-x64-gnu@4.68.2':
    resolution: {integrity: sha512-AAA=}
    cpu: [x64]
    os: [linux]
    libc: [glibc]

  '@rollup/rollup-linux-x64-musl@4.68.2':
    resolution: {integrity: sha512-BBB=}
    cpu: [x64]
    os: [linux]
    libc: [musl]

  '@rollup/rollup-win32-x64-msvc@4.68.2':
    resolution: {integrity: sha512-CCC=}
    cpu: [x64]
    os: [win32]

  block-list-native@1.0.0:
    resolution: {integrity: sha512-DDD=}
    cpu:
      - arm64
    os:
      - linux

snapshots:

  rollup@4.68.2:
    optionalDependencies:
      '@rollup/rollup-linux-x64-gnu': 4.68.2
      '@rollup/rollup-win32-x64-msvc': 4.68.2
`;

describe("install-linux-binaries pnpm lockfile support", () => {
  test("splits scoped keys and drops peer suffixes", () => {
    expect(splitPackageKey("'@scope/pkg@1.2.3'")).toEqual({name: "@scope/pkg", version: "1.2.3"});
    expect(splitPackageKey("vite@8.0.0(@types/node@24.0.0)")).toEqual({name: "vite", version: "8.0.0"});
  });

  test("selects Linux natives for the requested arch and libc, with their dependents", () => {
    const lock = parsePnpmLock(SAMPLE.replaceAll("\n", "\r\n"));
    const gnu = selectLinuxPackages(lock, {arch: "x64", libc: "glibc"});
    expect(gnu.map((pkg) => pkg.name)).toEqual(["@rollup/rollup-linux-x64-gnu"]);
    expect(gnu[0]).toMatchObject({version: "4.68.2", integrity: "sha512-AAA=", parents: [{name: "rollup", version: "4.68.2"}]});
    expect(selectLinuxPackages(lock, {arch: "x64", libc: "musl"}).map((pkg) => pkg.name))
      .toEqual(["@rollup/rollup-linux-x64-musl"]);
    expect(selectLinuxPackages(lock, {arch: "arm64", libc: "glibc"}).map((pkg) => pkg.name)).toEqual(["block-list-native"]);
  });

  test("places a native package beside every installed copy of its dependent", () => {
    const [pkg] = selectLinuxPackages(parsePnpmLock(SAMPLE), {arch: "x64", libc: "glibc"}),
      installed = new Map([["rollup@4.68.2", ["/r/node_modules/rollup", "/r/node_modules/vite/node_modules/rollup"]]]);
    expect(installTargets(pkg, installed, "/r/node_modules").map((dir) => dir.replaceAll("\\", "/"))).toEqual([
      "/r/node_modules/@rollup/rollup-linux-x64-gnu",
      "/r/node_modules/vite/node_modules/@rollup/rollup-linux-x64-gnu"
    ]);
    expect(installTargets(pkg, new Map(), "/r/node_modules")).toEqual([]);
  });

  test("reads the repository lockfile", () => {
    const lock = parsePnpmLock(readFileSync(new URL("../../pnpm-lock.yaml", import.meta.url), "utf8"));
    for (const pkg of selectLinuxPackages(lock, {arch: "x64", libc: "glibc"})) {
      expect(pkg.integrity).toMatch(/^sha512-/);
      expect(pkg.parents.length).toBeGreaterThan(0);
    }
  });
});
