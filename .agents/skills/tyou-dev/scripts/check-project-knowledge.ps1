param(
    [string] $Root = "",
    [switch] $Json
)

$ErrorActionPreference = "Stop"
if (-not $Root) { $Root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../../../..")) }
$Root = (Resolve-Path -LiteralPath $Root).Path
$knowledgeRoot = Join-Path $Root ".codex/memory"
$indexPath = Join-Path $knowledgeRoot "INDEX.md"
$errors = New-Object System.Collections.Generic.List[string]
$indexText = ""
if (Test-Path -LiteralPath $indexPath -PathType Leaf) {
    $indexText = Get-Content -LiteralPath $indexPath -Raw -Encoding UTF8
} else {
    $errors.Add("missing Project Knowledge index")
}

$entries = @()
if (Test-Path -LiteralPath $knowledgeRoot) {
    $entries = @(Get-ChildItem -LiteralPath $knowledgeRoot -Recurse -Filter "*.md" -File |
        Where-Object { $_.FullName -ne $indexPath })
}
$entryNames = New-Object System.Collections.Generic.List[string]
foreach ($file in $entries) {
    $relative = $file.FullName.Substring($knowledgeRoot.Length + 1).Replace("\", "/")
    if ($relative -cnotmatch "^[a-z0-9][a-z0-9-]*\.md$" -or
        ($file.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) {
        $errors.Add("entry must be a regular top-level topic file: $relative")
        continue
    }
    $entryNames.Add($relative)
    $text = Get-Content -LiteralPath $file.FullName -Raw -Encoding UTF8
    $frontmatter = [regex]::Match($text, "(?s)\A---\r?\n(.*?)\r?\n---(?:\r?\n|$)")
    if (-not $frontmatter.Success) {
        $errors.Add("missing frontmatter: $relative")
        continue
    }
    $fields = @{}
    foreach ($line in ($frontmatter.Groups[1].Value -split "\r?\n")) {
        if (-not $line.Trim()) { continue }
        $field = [regex]::Match($line, "^([a-z_]+):[ \t]*(.+?)\r?$")
        if (-not $field.Success) { $errors.Add("invalid metadata line: $relative"); continue }
        $key = $field.Groups[1].Value
        if ($key -notin @("description", "source", "last_verified")) {
            $errors.Add("unsupported or legacy field '$key': $relative")
        }
        if ($fields.ContainsKey($key)) { $errors.Add("duplicate field '$key': $relative") }
        $fields[$key] = $field.Groups[2].Value.Trim().Trim('"', "'")
    }
    foreach ($required in @("description", "source", "last_verified")) {
        if (-not $fields[$required]) { $errors.Add("missing $required : $relative") }
    }
    $date = [datetime]::MinValue
    if ($fields.last_verified -and -not [datetime]::TryParseExact(
        $fields.last_verified, "yyyy-MM-dd", [Globalization.CultureInfo]::InvariantCulture,
        [Globalization.DateTimeStyles]::None, [ref]$date)) {
        $errors.Add("invalid last_verified: $relative")
    }
    if (-not $text.Substring($frontmatter.Length).Trim()) {
        $errors.Add("missing knowledge body: $relative")
    }
}

$indexed = New-Object System.Collections.Generic.List[string]
foreach ($link in [regex]::Matches($indexText, "\]\(([^)]+)\)")) {
    $relative = $link.Groups[1].Value
    # Validate the name before resolving or reading any target.
    if ($relative -cnotmatch "^[a-z0-9][a-z0-9-]*\.md$") {
        $errors.Add("unsafe or non-topic index target: $relative")
        continue
    }
    if ($indexed.Contains($relative)) { $errors.Add("duplicate index target: $relative") }
    $indexed.Add($relative)
    if ($relative -notin @($entryNames)) { $errors.Add("index target missing: $relative") }
}
foreach ($relative in $entryNames) {
    if (-not $indexed.Contains($relative)) { $errors.Add("entry missing from INDEX.md: $relative") }
}

$summary = [pscustomobject]@{ entries = $entries.Count; errors = @($errors) }
if ($Json) {
    $summary | ConvertTo-Json -Depth 5
} else {
    "Project Knowledge check: entries=$($entries.Count)"
    foreach ($issue in $errors) { "[FAIL] $issue" }
    if ($errors.Count -eq 0) { "[PASS] Metadata, index, and paths are valid; content truth and authorization are not evaluated." }
}
if ($errors.Count -gt 0) { exit 1 }
