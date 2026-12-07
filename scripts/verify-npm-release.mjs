// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0

// Read-only release gate. Never builds, tags or publishes.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {validateRuntimeEvidence} from "./ci-release.mjs";

export function validateRelease({identity, bytes, evidence, manifest, version, commit, repositoryPrivate}) {
  assert.equal(repositoryPrivate, "false", "Release requires a public GitHub repository");
  assert.ok(commit, "Release requires a source commit");
  assert.equal(identity.commit, commit, "Wrong release commit");
  assert.equal(identity.name, "runetree");
  assert.match(version ?? "", /^0\.9\.4-alpha\.[1-9]\d*$/, "Expected an explicit 0.9.4 alpha version");
  assert.equal(identity.version, version, "Wrong release version");
  assert.equal(identity.archive, "package.tgz");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), identity.sha256, "Archive digest mismatch");
  assert.equal("sha512-" + createHash("sha512").update(bytes).digest("base64"), identity.integrity, "Archive integrity mismatch");
  assert.deepEqual(evidence.identity, identity, "Evidence belongs to a different artifact");
  validateRuntimeEvidence(evidence.reports, identity);
  assert.equal(manifest.name, identity.name);
  assert.equal(manifest.version, version);
  // Package managers may normalize the source shorthand into a repository object.
  const repositoryUrl = typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
  assert.equal(repositoryUrl, "https://github.com/runetree/runetree-ts", "Wrong package repository");
  assert.equal(manifest.publishConfig?.tag, "alpha");
  assert.equal(manifest.publishConfig?.access, "public");
  assert.equal(manifest.publishConfig?.registry, "https://registry.npmjs.org/");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [artifact, reports] = process.argv.slice(2);
  assert.ok(artifact && reports, "Usage: verify-npm-release.mjs ARTIFACT EVIDENCE");
  const json = async file => JSON.parse(await readFile(file, "utf8"));
  const bytes = await readFile(path.join(artifact, "package.tgz"));
  const identity = await json(path.join(artifact, "identity.json"));
  const evidence = await json(path.join(reports, "evidence.json"));
  const packed = spawnSync("tar", ["-xOf", path.resolve(artifact, "package.tgz"), "package/package.json"],
    {encoding: "utf8", timeout: 30_000, windowsHide: true});
  assert.ifError(packed.error);
  assert.equal(packed.status, 0, packed.stderr);
  const manifest = JSON.parse(packed.stdout);
  validateRelease({identity, bytes, evidence, manifest, version: process.env.RELEASE_VERSION,
    commit: process.env.GITHUB_SHA, repositoryPrivate: process.env.REPOSITORY_PRIVATE});
  console.log(JSON.stringify({name: identity.name, version: identity.version, sha256: identity.sha256,
    commit: identity.commit, tag: "alpha", published: false}, null, 2));
}
