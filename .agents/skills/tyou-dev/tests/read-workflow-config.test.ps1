$ErrorActionPreference = "Stop"
$checker = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../scripts/read-workflow-config.ps1"))
$testRoot = Join-Path ([IO.Path]::GetTempPath()) ("tyou-config-test-" + [guid]::NewGuid().ToString("N"))
$utf8 = New-Object Text.UTF8Encoding($false)
$baseConfig = "model = 'gpt-6-astra'`nmodel_reasoning_effort = 'high'`nplan_mode_reasoning_effort = 'high'`n"
$cases = @(
    @{ name = "valid-defaults"; config = $baseConfig; valid = $true },
    @{ name = "valid-comments"; config = $baseConfig.Replace("'high'", "'high' # baseline"); valid = $true },
    @{ name = "duplicate-model"; config = $baseConfig + "model = 'other'`n"; valid = $false },
    @{ name = "missing-model"; config = $baseConfig.Replace("model = 'gpt-6-astra'`n", ""); valid = $false },
    @{ name = "mismatched-quote"; config = $baseConfig.Replace("'gpt-6-astra'", "'gpt-6-astra`""); valid = $false },
    @{ name = "nested-is-not-root"; config = "[profiles.test]`n" + $baseConfig; valid = $false },
    @{ name = "none-not-supported"; config = $baseConfig.Replace("'high'", "'none'"); valid = $false },
    @{ name = "minimal-not-supported"; config = $baseConfig.Replace("'high'", "'minimal'"); valid = $false },
    @{ name = "plan-separate"; config = $baseConfig.Replace("plan_mode_reasoning_effort = 'high'", "plan_mode_reasoning_effort = 'low'"); valid = $true }
)
foreach ($effort in @("low", "medium", "high", "xhigh", "max")) {
    $cases += @{ name = "effort-$effort"; config = $baseConfig.Replace("'high'", "'$effort'"); valid = $true }
}
try {
    New-Item -ItemType Directory -Path (Join-Path $testRoot ".codex") -Force | Out-Null
    New-Item -ItemType Directory -Path (Join-Path $testRoot ".agents/skills/tyou-dev/evals") -Force | Out-Null
    [IO.File]::WriteAllText((Join-Path $testRoot ".agents/skills/tyou-dev/evals/evals.json"), '{"reasoning_efforts":["low","medium","high","xhigh","max"]}', $utf8)
    foreach ($case in $cases) {
        [IO.File]::WriteAllText((Join-Path $testRoot ".codex/config.toml"), $case.config, $utf8)
        $before = (Get-FileHash (Join-Path $testRoot ".codex/config.toml")).Hash
        $succeeded = $true
        try { $result = & $checker -Root $testRoot } catch { $succeeded = $false }
        if ($succeeded -ne $case.valid) { throw "Unexpected result: $($case.name)" }
        if ($succeeded -and ($result.Model -ne "gpt-6-astra" -or $result.SupportedEfforts.Count -ne 5)) { throw "Wrong defaults: $($case.name)" }
        if ($succeeded -and $case.name -eq "plan-separate" -and ($result.Reasoning -ne "high" -or $result.PlanReasoning -ne "low")) { throw "Plan effort is not independent" }
        if ((Get-FileHash (Join-Path $testRoot ".codex/config.toml")).Hash -ne $before) { throw "Config reader wrote a file" }
        Write-Output "[PASS] $($case.name)"
    }
    Write-Output "Workflow config reader tests passed: $($cases.Count)."
} finally {
    $resolved = [IO.Path]::GetFullPath($testRoot)
    $prefix = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd("\", "/") + [IO.Path]::DirectorySeparatorChar
    if (-not $resolved.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -or (Split-Path $resolved -Leaf) -notmatch '^tyou-config-test-[a-f0-9]{32}$') { throw "Unsafe cleanup target" }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
