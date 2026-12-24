#requires -Version 5.1
[CmdletBinding()]
param([string]$Source = 'D:\HomeNet OS', [switch]$Apply)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
function Get-VerifiedLocalPath {
    param([string]$Base,[string]$Relative)
    $full = $Base
    foreach ($part in ($Relative -split '/')) {
        if ($part -in @('', '.', '..') -or $part -match '[:\\*?]') { throw "Unsafe component: $part" }
        $full = Join-Path -Path $full -ChildPath $part
        $node = Get-Item -LiteralPath $full -Force
        if ($node.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Link skipped: $Relative" }
    }
    if ($node.PSIsContainer) { throw "Expected file: $Relative" }
    return $full
}
$sourceItem = Get-Item -LiteralPath $Source -Force
if (!$sourceItem.PSIsContainer -or $sourceItem.PSProvider.Name -ne 'FileSystem' -or !$sourceItem.Parent) { throw 'Select the original project directory.' }
if ($sourceItem.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Source is a link.' }
$base = $sourceItem.FullName
$items = @(Import-Csv -LiteralPath (Join-Path $PSScriptRoot 'SOURCE_MAP.csv') -Encoding UTF8)
if ($items.Count -ne 146) { throw 'Invalid map length' }
$problems = 0
$files = @()
$seen = @{}
foreach ($entry in $items) {
    $relative = $entry.Destination
    if ($relative -match '[:\\*?]|(^|/)(\.{1,2}|)(/|$)' -or $seen.ContainsKey($relative)) { throw "Invalid target: $relative" }
    $seen[$relative] = $true
    try {
        $origin = $base
        if ($entry.Scope -eq 'package') { $origin = $PSScriptRoot }
        $path = Get-VerifiedLocalPath $origin $entry.Source
        if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $entry.SHA256) { throw "Content differs: $($entry.Source)" }
        if ($entry.Scope -ne 'compare') {
            $files += [pscustomobject]@{Path=$path; Target=$relative; Digest=$entry.SHA256}
        }
    } catch { $problems++; Write-Warning $_.Exception.Message }
}
if ($problems) { throw "Preflight stopped: $problems differences. No copying started." }
Write-Output "Validated $($items.Count) entries. Selected $($files.Count) files."
if (!$Apply) { Write-Output 'Preview only. No changes.'; return }
$out = Join-Path $sourceItem.Parent.FullName ('HomeNet-D5H-' + [guid]::NewGuid().ToString('N').Substring(0,12))
New-Item -ItemType Directory -Path $out -ErrorAction Stop | Out-Null
Write-Output "New directory: $out"
foreach ($one in $files) {
    $target = Join-Path $out $one.Target
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    [IO.File]::Copy($one.Path, $target, $false)
    if ((Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash -ne $one.Digest) { throw "Partial copy. Do not use: $out" }
}
[IO.File]::Copy((Join-Path $PSScriptRoot 'SOURCE_MAP.csv'),(Join-Path $out 'SOURCE_MAP.csv'),$false)
Write-Output "Verified workspace: $out"
