$ErrorActionPreference = "Stop"
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../../../.."))
$checker = Join-Path $root ".agents/skills/tyou-dev/scripts/check-project-knowledge.ps1"
$fixtureRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("tyou-project-knowledge-" + [guid]::NewGuid().ToString("N"))
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$valid = "---\ndescription: Relevant project decision\nsource: user-confirmed:2026-09-09\nlast_verified: 2026-09-09\n---\n\nA verified project-specific tradeoff.\n".Replace("\n", "`n")
$validIndex = "# Project Knowledge`n`n- [Decision](decision.md)`n"

function Run-Case {
    param([string] $Name, [string] $Entry, [string] $Index, [bool] $ShouldPass, [string] $EntryPath = "decision.md")
    $caseRoot = Join-Path $fixtureRoot $Name
    $knowledge = Join-Path $caseRoot ".codex/memory"
    New-Item -ItemType Directory -Path $knowledge -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path $knowledge "INDEX.md"), $Index, $utf8NoBom)
    if ($null -ne $Entry -and $Entry.Length -gt 0) {
        $entryFile = Join-Path $knowledge $EntryPath
        New-Item -ItemType Directory -Path (Split-Path $entryFile -Parent) -Force | Out-Null
        [System.IO.File]::WriteAllText($entryFile, $Entry, $utf8NoBom)
    }
    $before = @(Get-ChildItem -LiteralPath $knowledge -File -Recurse | Get-FileHash | Select-Object Path,Hash | ConvertTo-Json -Compress)
    $output = & powershell -NoProfile -ExecutionPolicy Bypass -File $checker -Root $caseRoot 2>&1
    $actualPass = $LASTEXITCODE -eq 0
    $after = @(Get-ChildItem -LiteralPath $knowledge -File -Recurse | Get-FileHash | Select-Object Path,Hash | ConvertTo-Json -Compress)
    if (($before -join "") -ne ($after -join "")) { throw "$Name changed knowledge while validating" }
    if ($actualPass -ne $ShouldPass) { throw "$Name expected pass=$ShouldPass : $($output | Out-String)" }
    Write-Output "[PASS] $Name"
}

try {
    Run-Case "empty" "" "# Project Knowledge`n" $true
    Run-Case "lf" $valid $validIndex $true
    Run-Case "crlf" ($valid.Replace("`n", "`r`n")) ($validIndex.Replace("`n", "`r`n")) $true
    Run-Case "invalid-date" ($valid.Replace("last_verified: 2026-09-09", "last_verified: 2026-02-30")) $validIndex $false
    Run-Case "legacy-state" ($valid.Replace("description:", "type: decision`nstatus: active`ndescription:")) $validIndex $false
    Run-Case "duplicate-field" ($valid.Replace("description:", "description: Duplicate`ndescription:")) $validIndex $false
    Run-Case "missing-source" ($valid.Replace("source: user-confirmed:2026-09-09`n", "")) $validIndex $false
    Run-Case "unindexed-entry" $valid "# Project Knowledge`n" $false
    Run-Case "missing-target" "" $validIndex $false
    Run-Case "parent-traversal" $valid "- [Outside](../outside.md)`n" $false
    Run-Case "absolute-target" $valid "- [Outside](C:/outside.md)`n" $false
    Run-Case "duplicate-index" $valid ($validIndex + "- [Again](decision.md)`n") $false
    Run-Case "legacy-directory" $valid "- [Old](decisions/decision.md)`n" $false "decisions/decision.md"
    Write-Output "Project Knowledge tests passed; every case also verified checker read-only behavior."
} finally {
    $resolvedFixture = [System.IO.Path]::GetFullPath($fixtureRoot)
    $tempPrefix = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd("\", "/") + [System.IO.Path]::DirectorySeparatorChar
    if (-not $resolvedFixture.StartsWith($tempPrefix, [System.StringComparison]::OrdinalIgnoreCase)) { throw "Unsafe fixture cleanup: $resolvedFixture" }
    if (Test-Path -LiteralPath $resolvedFixture) { Remove-Item -LiteralPath $resolvedFixture -Recurse -Force }
}
