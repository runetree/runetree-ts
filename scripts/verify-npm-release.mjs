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

const RELEASE = /^\d+\.\d+\.\d+(?:-(alpha|beta|rc)\.[1-9]\d*)?$/,
  CHANNELS = ["alpha", "beta", "rc"];

/**
 * The npm dist-tag a version publishes under. A prerelease names its channel (`0.9.5-beta.1` -> `beta`);
 * a release without a suffix (`0.9.6`) must be given one explicitly, so a channel is never guessed.
 */
export function releaseChannel(version, channel) {
  const match = RELEASE.exec(version ?? "");
  assert.ok(match, "Expected a release version such as 0.9.6 or 0.9.5-beta.1");
  if (match[1]) {
    assert.ok(channel === undefined || channel === match[1], `Channel ${channel} does not match ${version}`);
    return match[1];
  }
  assert.ok(CHANNELS.includes(channel), `${version} needs an explicit channel: ${CHANNELS.join(", ")}`);
  return channel;
}

/**
 * After publishing: the version holds its channel tag, and `latest` follows the current beta
 * (decided 2026-12-09). `previous` lists tags that must keep their earlier versions, such as `alpha`.
 */
export function validateDistTags(tags, version, previous = {}, requestedChannel = undefined) {
  const channel = releaseChannel(version, requestedChannel);
  assert.equal(tags?.[channel], version, `dist-tag ${channel} must point at ${version}`);
  if (channel === "beta") {
    assert.equal(tags.latest, version, `dist-tag latest must follow the beta ${version}`);
  }
  for (const [tag, expected] of Object.entries(previous)) {
    assert.equal(tags[tag], expected, `dist-tag ${tag} must stay at ${expected}`);
  }
}

export function validateRelease({identity, bytes, evidence, manifest, version, commit, repositoryPrivate}) {
  assert.equal(repositoryPrivate, "false", "Release requires a public GitHub repository");
  assert.ok(commit, "Release requires a source commit");
  assert.equal(identity.commit, commit, "Wrong release commit");
  assert.equal(identity.name, "runetree");
  const channel = releaseChannel(version, manifest.publishConfig?.tag);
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
  assert.equal(manifest.publishConfig?.tag, channel, "publishConfig.tag must match the release channel");
  assert.equal(manifest.publishConfig?.access, "public");
  assert.equal(manifest.publishConfig?.registry, "https://registry.npmjs.org/");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
    && process.argv[2] === "--dist-tags") {
  // Usage: verify-npm-release.mjs --dist-tags [tag=version ...]
  // RELEASE_VERSION names the published version; RELEASE_CHANNEL is required when it has no prerelease suffix.
  const version = process.env.RELEASE_VERSION, previous = Object.fromEntries(process.argv.slice(3).map(pair => pair.split("=")));
  const viewed = spawnSync("npm", ["view", "runetree", "dist-tags", "--json"],
    {encoding: "utf8", timeout: 60_000, windowsHide: true, shell: process.platform === "win32"});
  assert.ifError(viewed.error);
  assert.equal(viewed.status, 0, viewed.stderr);
  const tags = JSON.parse(viewed.stdout);
  validateDistTags(tags, version, previous, process.env.RELEASE_CHANNEL || undefined);
  console.log(JSON.stringify({version, distTags: tags}, null, 2));
} else if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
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
    commit: identity.commit, tag: releaseChannel(identity.version, manifest.publishConfig?.tag), published: false}, null, 2));
}
