$ErrorActionPreference = "Stop"
$root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../../../.."))
$checker = Join-Path $root ".agents/skills/tyou-dev/scripts/check-project-knowledge.ps1"
$fixtureRoot = Join-Path ([System.IO.Path]::GetTempPath()) ("tyou-project-knowledge-" + [guid]::NewGuid().ToString("N"))
$knowledgeRoot = Join-Path $fixtureRoot ".codex/memory"
$entryDirectory = Join-Path $knowledgeRoot "decisions"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

try {
    New-Item -ItemType Directory -Path $entryDirectory -Force | Out-Null
    $index = @(
        "# Tyou Project Knowledge Index",
        "",
        "This is Tyou Project Knowledge, not official Codex Memories.",
        "",
        "- [CRLF fixture](decisions/crlf-fixture.md)"
    ) -join "`r`n"
    $entry = @(
        "---",
        "type: decision",
        "description: CRLF frontmatter fixture",
        "status: active",
        "last_verified: 2026-08-31",
        "source: codex-observed",
        "---",
        "",
        "# CRLF fixture"
    ) -join "`r`n"
    [System.IO.File]::WriteAllText((Join-Path $knowledgeRoot "INDEX.md"), $index, $utf8NoBom)
    [System.IO.File]::WriteAllText((Join-Path $entryDirectory "crlf-fixture.md"), $entry, $utf8NoBom)

    $output = & powershell -NoProfile -ExecutionPolicy Bypass -File $checker -Root $fixtureRoot 2>&1
    if ($LASTEXITCODE -ne 0) {
        throw "CRLF fixture failed:`n$($output | Out-String)"
    }
    if (($output | Out-String).IndexOf("[PASS]", [System.StringComparison]::Ordinal) -lt 0) {
        throw "CRLF fixture did not report PASS"
    }
    Write-Output "Project Knowledge CRLF test passed"
} finally {
    if (Test-Path -LiteralPath $fixtureRoot) {
        $resolvedFixture = [System.IO.Path]::GetFullPath($fixtureRoot)
        $tempPrefix = [System.IO.Path]::GetFullPath([System.IO.Path]::GetTempPath()).TrimEnd("\", "/") + [System.IO.Path]::DirectorySeparatorChar
        if (-not $resolvedFixture.StartsWith($tempPrefix, [System.StringComparison]::OrdinalIgnoreCase)) {
            throw "Refusing to remove fixture outside temp: $resolvedFixture"
        }
        Remove-Item -LiteralPath $resolvedFixture -Recurse -Force
    }
}
