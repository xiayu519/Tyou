param([string] $Root = "")

$ErrorActionPreference = "Stop"
if (-not $Root) { $Root = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../../../..")) }
$config = Get-Content -LiteralPath (Join-Path $Root ".codex/config.toml") -Encoding UTF8 -Raw
$evalConfig = Get-Content -LiteralPath (Join-Path $Root ".agents/skills/tyou-dev/evals/evals.json") -Encoding UTF8 -Raw | ConvertFrom-Json
$efforts = @($evalConfig.reasoning_efforts)
# Only root-table keys are defaults; a nested table must not satisfy them.
$rootConfig = ($config -split "(?m)^\s*\[", 2)[0]
$values = @{}
foreach ($key in @("model", "model_reasoning_effort", "plan_mode_reasoning_effort")) {
    $matchesForKey = [regex]::Matches($rootConfig, ('(?m)^[ \t]*' + $key + '[ \t]*=[ \t]*(?<quote>["''])(?<value>[^"''\r\n]+)\k<quote>[ \t]*(?:#[^\r\n]*)?\r?$'))
    if ($matchesForKey.Count -ne 1) { throw "Expected exactly one root config value for $key" }
    $values[$key] = $matchesForKey[0].Groups['value'].Value
}
foreach ($key in @("model_reasoning_effort", "plan_mode_reasoning_effort")) {
    if ($values[$key] -notin $efforts) { throw "Unsupported $key : $($values[$key])" }
}
[pscustomobject]@{
    Model = $values.model
    Reasoning = $values.model_reasoning_effort
    PlanReasoning = $values.plan_mode_reasoning_effort
    SupportedEfforts = $efforts
}
