# SPDX-FileCopyrightText: 2023-2026 RuneTree, LLC, Will Rudolph
# SPDX-License-Identifier: Apache-2.0
[CmdletBinding()]
param([Parameter(Mandatory = $true)][string]$ArtifactZip)

# Verification only: never extracts files, tags, pushes, or publishes.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zipPath = (Resolve-Path -LiteralPath $ArtifactZip).Path
$zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
try {
    foreach ($name in @('identity.json', 'package.tgz', 'qualification.json')) {
        if (@($zip.Entries | Where-Object FullName -eq $name).Count -ne 1) {
            throw "Expected exactly one $name at the ZIP root. Download the package artifact, not diagnostics."
        }
    }
    $reader = New-Object System.IO.StreamReader($zip.GetEntry('identity.json').Open())
    try { $identity = $reader.ReadToEnd() | ConvertFrom-Json } finally { $reader.Dispose() }
    if ($identity.name -ne 'runetree' -or $identity.version -ne '0.9.4-alpha.1' -or
        $identity.commit -notmatch '^(?:[a-f0-9]{40}|[a-f0-9]{64})$' -or
        $identity.sha256 -notmatch '^[a-f0-9]{64}$' -or -not $identity.integrity) {
        throw 'Missing or unexpected package identity'
    }
    foreach ($algorithm in @('SHA256', 'SHA512')) {
        $hasher = [System.Security.Cryptography.HashAlgorithm]::Create($algorithm)
        $stream = $zip.GetEntry('package.tgz').Open()
        try { $hash = $hasher.ComputeHash($stream) } finally { $stream.Dispose(); $hasher.Dispose() }
        if ($algorithm -eq 'SHA256') {
            $actual = ([BitConverter]::ToString($hash)).Replace('-', '').ToLowerInvariant()
            if ($actual -ne $identity.sha256) { throw 'Archive SHA-256 mismatch' }
        } elseif ('sha512-' + [Convert]::ToBase64String($hash) -ne $identity.integrity) {
            throw 'Archive SHA-512 integrity mismatch'
        }
    }
} finally { $zip.Dispose() }

$repo = Split-Path -Parent $PSScriptRoot
$headCommit = & git -C $repo rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Cannot read repository HEAD' }
if ($headCommit.Trim() -ne $identity.commit) { throw 'ZIP belongs to a different commit. Download the artifact for the current qualified commit.' }

$uri = 'https://api.github.com/repos/runetree/runetree-ts/actions/workflows/release.yml/runs?head_sha=' + $identity.commit + '&status=success&per_page=100'
$runs = Invoke-RestMethod -Uri $uri -Headers @{ 'User-Agent' = 'RuneTree-release-verification' }
if (@($runs.workflow_runs | Where-Object { $_.head_sha -eq $identity.commit -and $_.conclusion -eq 'success' }).Count -eq 0) {
    throw 'No successful npm alpha release workflow exists for this commit. Do not publish this artifact yet.'
}
$tag = & git -C $repo tag --list v0.9.4-alpha.1
if ($LASTEXITCODE -ne 0) { throw 'Cannot inspect release tag' }
if ($tag) {
    $tagCommit = & git -C $repo rev-parse 'v0.9.4-alpha.1^{commit}'
    if ($LASTEXITCODE -ne 0) { throw 'Cannot resolve release tag' }
    if ($tagCommit.Trim() -ne $identity.commit) {
        throw 'Existing release tag points to another commit. Stop and resolve the tag separately; this script will not change it.'
    }
}
[pscustomobject]@{ Result = 'PASS'; Zip = $zipPath; Package = 'runetree@0.9.4-alpha.1';
    Commit = $identity.commit; SHA256 = $identity.sha256; Tag = $(if ($tag) {'matches'} else {'not created'});
    Published = $false }
