// SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
// SPDX-License-Identifier: Apache-2.0
import {expect, test} from "vitest";
import {createHash} from "node:crypto";
import {releaseChannel, validateDistTags, validateRelease} from "../../scripts/verify-npm-release.mjs";
import {NODE_SMOKE_ENTRIES} from "../runtime-smoke/report.mjs";

function release() {
  const bytes = Buffer.from("qualified archive"), version = "0.9.5-beta.1", commit = "release-commit";
  const identity = {name: "runetree", version, commit, archive: "package.tgz",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    integrity: "sha512-" + createHash("sha512").update(bytes).digest("base64")};
  const reports = [["linux-x64", "v22.13.0"], ["linux-x64", "v24.16.0"], ["win32-x64", "v24.16.0"]]
    .map(([platform, hostNode]) => ({platform, hostNode, packageVersion: version, artifactSha256: identity.sha256, commit,
      results: NODE_SMOKE_ENTRIES.map(target => ({target, ok: true, passed: 9, total: 9}))}));
  return {identity, bytes, evidence: {identity: structuredClone(identity), reports}, version, commit,
    repositoryPrivate: "false", manifest: {name: "runetree", version, repository: "https://github.com/runetree/runetree-ts",
      publishConfig: {tag: "beta", access: "public", registry: "https://registry.npmjs.org/"}}};
}

test("accepts one digest-qualified public beta with complete runtime evidence", () => {
  expect(() => validateRelease(release())).not.toThrow();
});

test.each(["private", "commit", "version", "bytes", "evidence", "runtime", "tag", "alphaTag", "registry", "packedVersion"])
("rejects a release with invalid %s", fault => {
  const data = release();
  if (fault === "private") data.repositoryPrivate = "true";
  if (fault === "commit") data.commit = "different";
  if (fault === "version") data.version = "0.9.4";
  if (fault === "bytes") data.bytes = Buffer.from("tampered");
  if (fault === "evidence") data.evidence.identity.sha256 = "different";
  if (fault === "runtime") data.evidence.reports.pop();
  if (fault === "tag") data.manifest.publishConfig.tag = "latest";
  if (fault === "alphaTag") data.manifest.publishConfig.tag = "alpha";
  if (fault === "registry") data.manifest.publishConfig.registry = "https://example.invalid/";
  if (fault === "packedVersion") data.manifest.version = "0.9.5-beta.2";
  expect(() => validateRelease(data)).toThrow();
});

// pnpm pack normalizes the source repository string into this object in the hosted archive.
test("accepts the packed Git repository object without weakening URL validation", () => {
  const data = release();
  data.manifest.repository = {type: "git", url: "https://github.com/runetree/runetree-ts"};
  expect(() => validateRelease(data)).not.toThrow();
});

test.each([undefined, {}, {type: "git", url: "https://github.com/other/runetree-ts"},
  "https://github.com/runetree/runetree-ts-fork"])("rejects a missing or different packed repository: %j", repository => {
  const data = release();
  data.manifest.repository = repository;
  expect(() => validateRelease(data)).toThrow();
});

test("derives the dist-tag from the prerelease channel", () => {
  expect(releaseChannel("0.9.5-beta.1")).toBe("beta");
  expect(releaseChannel("0.9.4-alpha.2")).toBe("alpha");
  expect(releaseChannel("0.9.5-beta.1", "beta")).toBe("beta");
  expect(() => releaseChannel("0.9.5-beta.1", "alpha")).toThrow(/does not match/);
  for (const version of ["0.9.5-beta.0", "0.9.5-beta", "0.9.5-next.1", "0.9", undefined]) {
    expect(() => releaseChannel(version)).toThrow();
  }
});

test("a release without a prerelease suffix needs an explicit channel", () => {
  expect(releaseChannel("0.9.6", "beta")).toBe("beta");
  expect(() => releaseChannel("0.9.6")).toThrow(/explicit channel/);
  expect(() => releaseChannel("0.9.6", "latest")).toThrow(/explicit channel/);
});

test("accepts 0.9.6 published on the beta channel, and beta and latest must follow it", () => {
  const data = release();
  for (const target of [data.identity, data.evidence.identity, data.manifest]) {
    target.version = "0.9.6";
  }
  data.version = "0.9.6";
  for (const report of data.evidence.reports) {
    report.packageVersion = "0.9.6";
  }
  expect(() => validateRelease(data)).not.toThrow();
  const tags = {latest: "0.9.6", beta: "0.9.6", alpha: "0.9.4-alpha.1"};
  expect(() => validateDistTags(tags, "0.9.6", {alpha: "0.9.4-alpha.1"}, "beta")).not.toThrow();
  expect(() => validateDistTags({...tags, latest: "0.9.5-beta.3"}, "0.9.6", {}, "beta")).toThrow(/latest/);
  expect(() => validateDistTags(tags, "0.9.6")).toThrow(/explicit channel/);
});

test("after publishing, beta and latest point at the beta and alpha keeps its version", () => {
  const tags = {latest: "0.9.5-beta.1", beta: "0.9.5-beta.1", alpha: "0.9.4-alpha.1"};
  expect(() => validateDistTags(tags, "0.9.5-beta.1", {alpha: "0.9.4-alpha.1"})).not.toThrow();
  expect(() => validateDistTags({...tags, latest: "0.9.4-alpha.1"}, "0.9.5-beta.1")).toThrow(/latest/);
  expect(() => validateDistTags({...tags, beta: "0.9.5-beta.0"}, "0.9.5-beta.1")).toThrow(/beta/);
  expect(() => validateDistTags({...tags, alpha: "0.9.5-beta.1"}, "0.9.5-beta.1", {alpha: "0.9.4-alpha.1"})).toThrow(/alpha/);
});
