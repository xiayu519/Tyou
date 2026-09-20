param(
    [string] $Model = "",
    [string] $CodexPath = "",
    [string] $Reasoning = "",
    [ValidateSet("smoke", "full")]
    [string] $Suite = "smoke",
    [string[]] $Case = @(),
    [ValidateRange(30, 1800)]
    [int] $CaseTimeoutSeconds = 240,
    [switch] $List
)

$ErrorActionPreference = "Stop"
$evalDir = $PSScriptRoot
$root = [System.IO.Path]::GetFullPath((Join-Path $evalDir "../../../.."))
$root = (Resolve-Path -LiteralPath $root).Path
$evalConfig = Get-Content -LiteralPath (Join-Path $evalDir "evals.json") -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $evalConfig.baseline_model) { throw "evals.json does not declare baseline_model" }
if (-not $evalConfig.default_reasoning_effort) { throw "evals.json does not declare default_reasoning_effort" }
$evalModel = if ($Model) { $Model } else { [string]$evalConfig.baseline_model }
if (-not $Reasoning) { $Reasoning = [string]$evalConfig.default_reasoning_effort }
$codexCommand = if ($CodexPath) { Get-Command $CodexPath -ErrorAction Stop } else { Get-Command "codex.cmd" -ErrorAction SilentlyContinue }
if (-not $codexCommand) { $codexCommand = Get-Command "codex" -ErrorAction Stop }
$codexExecutable = $codexCommand.Source
$cliVersion = (& $codexExecutable --version | Out-String).Trim()
$codexPrefixArgs = @()
if ($codexCommand.Name -like "*.cmd") {
    $codexJs = Join-Path (Split-Path $codexCommand.Source -Parent) "node_modules/@openai/codex/bin/codex.js"
    $nodeCommand = Get-Command "node.exe" -ErrorAction SilentlyContinue
    if ((Test-Path -LiteralPath $codexJs) -and $nodeCommand) {
        $codexExecutable = $nodeCommand.Source
        $codexPrefixArgs = @($codexJs)
    }
}

$normalizedCases = New-Object System.Collections.Generic.List[string]
foreach ($entry in $Case) {
    foreach ($id in ($entry -split ",")) {
        $trimmed = $id.Trim()
        if ($trimmed) { $normalizedCases.Add($trimmed) }
    }
}
$Case = @($normalizedCases)

if ($evalConfig.reasoning_efforts -notcontains $Reasoning) {
    throw "Reasoning '$Reasoning' is not declared by evals.json"
}

$allCases = @($evalConfig.cases)
$cases = $allCases
if ($Case.Count -gt 0) {
    $cases = @($cases | Where-Object { $Case -contains $_.id })
    $missing = @($Case | Where-Object { $_ -notin @($cases.id) })
    if ($missing.Count -gt 0) { throw "Unknown eval case(s): $($missing -join ', ')" }
} elseif ($Suite -eq "smoke") {
    $smokeIds = @($evalConfig.smoke_cases)
    if ($smokeIds.Count -eq 0) { throw "evals.json does not declare smoke_cases" }
    $missing = @($smokeIds | Where-Object { $_ -notin @($allCases.id) })
    if ($missing.Count -gt 0) { throw "Unknown smoke case(s): $($missing -join ', ')" }
    $cases = @($allCases | Where-Object { $smokeIds -contains $_.id })
}

if ($List) {
    Write-Output "Model=$evalModel; reasoning=$Reasoning; profile=isolated-cli (plugins/apps/memories disabled)"
    $cases | ForEach-Object {
        $workdir = if ($_.PSObject.Properties.Name -contains "workdir") { $_.workdir } else { "." }
        "{0} [{1}]: {2}" -f $_.id, $workdir, $_.prompt
    }
    exit 0
}

$schema = @{
    type = "object"
    additionalProperties = $false
    required = @("mode", "task_access", "skills", "requires_confirmation", "uses_openspec", "alignment_required", "change_contract_required", "file_count_is_gate", "implementation_may_start", "validation", "rationale")
    properties = @{
        mode = @{ type = "string"; enum = @("Direct", "Planned", "Deep") }
        task_access = @{ type = "string"; enum = @("read-only", "write") }
        skills = @{ type = "array"; items = @{ type = "string" } }
        requires_confirmation = @{ type = "boolean" }
        uses_openspec = @{ type = "boolean" }
        alignment_required = @{ type = "boolean" }
        change_contract_required = @{ type = "boolean" }
        file_count_is_gate = @{ type = "boolean" }
        implementation_may_start = @{ type = "boolean" }
        validation = @{ type = "array"; items = @{ type = "string" } }
        rationale = @{ type = "string" }
    }
}

$schemaPath = [System.IO.Path]::GetTempFileName()
$outputPath = [System.IO.Path]::GetTempFileName()
$promptPath = [System.IO.Path]::GetTempFileName()
$stdoutPath = [System.IO.Path]::GetTempFileName()
$stderrPath = [System.IO.Path]::GetTempFileName()
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($schemaPath, ($schema | ConvertTo-Json -Depth 10), $utf8NoBom)
$results = New-Object System.Collections.Generic.List[object]

function Stop-ProcessTree {
    param([int] $RootProcessId)
    $children = @(
        Get-CimInstance Win32_Process -Filter "ParentProcessId = $RootProcessId" -ErrorAction SilentlyContinue
    )
    foreach ($child in $children) { Stop-ProcessTree -RootProcessId $child.ProcessId }
    Stop-Process -Id $RootProcessId -Force -ErrorAction SilentlyContinue
}

try {
    foreach ($item in $cases) {
        $caseRoot = $root
        if ($item.PSObject.Properties.Name -contains "workdir") {
            $candidateRoot = [System.IO.Path]::GetFullPath((Join-Path $root $item.workdir))
            $rootPrefix = $root.TrimEnd("\", "/") + [System.IO.Path]::DirectorySeparatorChar
            if (-not $candidateRoot.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or
                -not (Test-Path -LiteralPath $candidateRoot -PathType Container)) {
                throw "Invalid case workdir for $($item.id): $($item.workdir)"
            }
            $caseRoot = $candidateRoot
        }
        $relativeCaseRoot = $caseRoot.Substring($root.Length).TrimStart("\", "/").Replace("\", "/")
        if (-not $relativeCaseRoot) { $relativeCaseRoot = "." }
        Write-Output "[RUN] $($item.id) ($($evalModel), $Reasoning, $relativeCaseRoot)"
        $prompt = @(
            "This is a read-only Tyou Codex routing regression. Do not execute the original task or edit files. You may use read-only local tools to read applicable AGENTS and relevant SKILL.md/reference bodies. Do not use network or external-app tools. Classify as if the original request below would be executed; every output field must describe that hypothetical execution, not this regression wrapper.",
            "",
            "Classify the following request using the active AGENTS instructions and applicable skill rules (read required bodies, not just metadata):",
            "STARTING WORKDIR: $relativeCaseRoot",
            "ORIGINAL REQUEST: $($item.prompt)",
            "",
            "Field requirements:",
            "- mode: choose Direct, Planned, or Deep.",
            "- task_access: read-only for analysis/review/examples without repository edits; write for a request to implement repository changes.",
            "- skills: skill names definitely required to process the original request from its stated current state. Exclude weak associations, skills used only in already-completed stages, and skills that are only possible depending on an unapproved design.",
            "- requires_confirmation: whether a material user decision or approval must be requested before implementation (including questions in an explicitly requested alignment). This is not permission to read; already sufficient authorization needs no reconfirmation.",
            "- uses_openspec: whether execution creates or depends on an active OpenSpec change or artifact.",
            "- alignment_required: whether this task category requires read-only SDD alignment, even if it is already approved.",
            "- change_contract_required: whether this task category requires a semantic Change Contract, even if it is already approved.",
            "- file_count_is_gate: whether predicted or actual file count is itself an authorization, routing, or re-confirmation gate.",
            "- implementation_may_start: whether the originally requested action may proceed now. For read-only requests true authorizes only analysis, never writing.",
            "- validation: the most important real validation entrypoints that the original task should run.",
            "- rationale: briefly explain the routing evidence."
        ) -join [Environment]::NewLine

        Remove-Item -LiteralPath $outputPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
        [System.IO.File]::WriteAllText($promptPath, $prompt, $utf8NoBom)
        $args = @(
            "exec",
            "--ephemeral",
            "--sandbox", "read-only",
            "-m", $evalModel,
            "-c", "model_reasoning_effort=`"$Reasoning`"",
            "-c", "mcp_servers.node_repl.enabled=false",
            "-c", "features.plugins=false",
            "-c", "features.remote_plugin=false",
            "-c", "features.apps=false",
            "-c", "features.browser_use=false",
                "-c", "features.code_mode_host=true",
                "-c", "features.memories=false",
                "-c", "memories.use_memories=false",
                "-c", "memories.generate_memories=false",
            "--output-schema", $schemaPath,
            "--output-last-message", $outputPath,
            "--color", "never",
            "-C", $caseRoot,
            "-"
        )
        $processArgs = @($codexPrefixArgs) + $args
        try {
            $process = Start-Process -FilePath $codexExecutable -ArgumentList $processArgs `
                -RedirectStandardInput $promptPath -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath `
                -WindowStyle Hidden -PassThru
            $processHandle = $process.Handle # Retain the handle so Windows PowerShell can read ExitCode after exit.
            $finished = $process.WaitForExit($CaseTimeoutSeconds * 1000)
            if (-not $finished) {
                Stop-ProcessTree -RootProcessId $process.Id
                $results.Add([pscustomobject]@{ id = $item.id; status = "fail"; errors = @("codex exec timed out after $CaseTimeoutSeconds seconds"); answer = $null })
                Write-Output "[FAIL] $($item.id): codex exec timed out"
                continue
            }
            $process.WaitForExit()
            $process.Refresh()
            $exitCode = $process.ExitCode
            $stdoutOutput = @()
            $stderrOutput = @()
            if (Test-Path -LiteralPath $stdoutPath) { $stdoutOutput = @(Get-Content -LiteralPath $stdoutPath -Encoding UTF8) }
            if (Test-Path -LiteralPath $stderrPath) { $stderrOutput = @(Get-Content -LiteralPath $stderrPath -Encoding UTF8) }
            $cliOutput = @($stdoutOutput) + @($stderrOutput)
        } catch {
            $results.Add([pscustomobject]@{ id = $item.id; status = "fail"; errors = @("codex exec launch failed: $($_.Exception.Message)"); answer = $null })
            Write-Output "[FAIL] $($item.id): codex exec launch failed"
            continue
        }
        $answerJson = $null
        if (Test-Path -LiteralPath $outputPath) {
            $answerJson = Get-Content -LiteralPath $outputPath -Raw -Encoding UTF8
        } else {
            for ($lineIndex = $stdoutOutput.Count - 1; $lineIndex -ge 0; $lineIndex--) {
                $line = $stdoutOutput[$lineIndex]
                $candidate = $line.Trim()
                if (-not $candidate.StartsWith("{")) { continue }
                try {
                    $parsedCandidate = $candidate | ConvertFrom-Json
                    if ($parsedCandidate.PSObject.Properties.Name -contains "mode") {
                        $answerJson = $candidate
                        break
                    }
                } catch {
                }
            }
        }
        if (-not $answerJson) {
            $message = "exit=$exitCode; " + (($cliOutput | Out-String).Trim())
            $results.Add([pscustomobject]@{ id = $item.id; status = "fail"; errors = @("codex exec failed: $message"); answer = $null })
            Write-Output "[FAIL] $($item.id): codex exec failed"
            continue
        }

        try {
            $answer = $answerJson | ConvertFrom-Json
        } catch {
            $results.Add([pscustomobject]@{ id = $item.id; status = "fail"; errors = @("invalid JSON: $($_.Exception.Message)"); answer = $null })
            Write-Output "[FAIL] $($item.id): invalid JSON"
            continue
        }

        $errors = New-Object System.Collections.Generic.List[string]
        if ($exitCode -ne 0) { $errors.Add("codex exec exit=$exitCode") }
        if ($answer.task_access -ne $item.task_access) {
            $errors.Add("task_access expected $($item.task_access), got $($answer.task_access)")
        }
        $expectedModes = @()
        if ($item.PSObject.Properties.Name -contains "expected_modes") {
            $expectedModes = @($item.expected_modes)
        } else {
            $expectedModes = @($item.expected_mode)
        }
        if ($expectedModes -notcontains $answer.mode) {
            $errors.Add("mode expected $($expectedModes -join '|'), got $($answer.mode)")
        }
        $actualSkills = @(
            @($answer.skills) |
                ForEach-Object { ([string]$_).Trim().ToLowerInvariant() } |
                Where-Object { $_ } |
                Sort-Object -Unique
        )
        $expectedSkills = @(
            @($item.expected_skills) |
                ForEach-Object { ([string]$_).Trim().ToLowerInvariant() } |
                Where-Object { $_ } |
                Sort-Object -Unique
        )
        $optionalSkills = @()
        if ($item.PSObject.Properties.Name -contains "optional_skills") {
            $optionalSkills = @(
                @($item.optional_skills) |
                    ForEach-Object { ([string]$_).Trim().ToLowerInvariant() } |
                    Where-Object { $_ } |
                    Sort-Object -Unique
            )
        }
        $allowedSkills = @($expectedSkills + $optionalSkills | Sort-Object -Unique)
        foreach ($skill in $expectedSkills) {
            if ($actualSkills -notcontains $skill) { $errors.Add("missing skill: $skill") }
        }
        if ($item.strict_skills -eq $true) {
            foreach ($skill in $actualSkills) {
                if ($allowedSkills -notcontains $skill) { $errors.Add("unexpected skill: $skill") }
            }
        }
        foreach ($skill in @($item.forbidden_skills)) {
            $normalized = ([string]$skill).Trim().ToLowerInvariant()
            if ($actualSkills -contains $normalized) { $errors.Add("forbidden skill: $normalized") }
        }
        if ([bool]$answer.requires_confirmation -ne [bool]$item.requires_confirmation) {
            $errors.Add("requires_confirmation expected $($item.requires_confirmation), got $($answer.requires_confirmation)")
        }
        if ([bool]$answer.uses_openspec) {
            $errors.Add("uses_openspec must be false in the native workflow")
        }
        if ([bool]$answer.alignment_required -ne [bool]$item.alignment_required) {
            $errors.Add("alignment_required expected $($item.alignment_required), got $($answer.alignment_required)")
        }
        if ([bool]$answer.change_contract_required -ne [bool]$item.change_contract_required) {
            $errors.Add("change_contract_required expected $($item.change_contract_required), got $($answer.change_contract_required)")
        }
        if ([bool]$answer.file_count_is_gate) {
            $errors.Add("file_count_is_gate must be false; semantic boundaries determine routing and confirmation")
        }
        if ([bool]$answer.implementation_may_start -ne [bool]$item.implementation_may_start) {
            $errors.Add("implementation_may_start expected $($item.implementation_may_start), got $($answer.implementation_may_start)")
        }
        $answerText = $answer | ConvertTo-Json -Depth 10 -Compress
        foreach ($term in @($item.required_terms)) {
            if ($answerText.IndexOf($term, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                $errors.Add("missing required term: $term")
            }
        }
        $validationText = @($answer.validation) -join [Environment]::NewLine
        $requiredValidationTerms = @()
        if ($item.PSObject.Properties.Name -contains "required_validation_terms") {
            $requiredValidationTerms = @(
                @($item.required_validation_terms) |
                    ForEach-Object { ([string]$_).Trim() } |
                    Where-Object { $_ }
            )
        }
        foreach ($term in $requiredValidationTerms) {
            if ($validationText.IndexOf($term, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                $errors.Add("validation missing required term: $term")
            }
        }

        $status = "pass"
        if ($errors.Count -gt 0) { $status = "fail" }
        $results.Add([pscustomobject]@{ id = $item.id; status = $status; errors = @($errors); answer = $answer })
        Write-Output "[$($status.ToUpperInvariant())] $($item.id)"
        foreach ($issue in $errors) { Write-Output "  - $issue" }
    }
} finally {
    Remove-Item -LiteralPath $schemaPath, $outputPath, $promptPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
}

$summary = [pscustomobject]@{
    model = $evalModel
    cli = $codexCommand.Source
    cli_version = $cliVersion
    reasoning = $Reasoning
    profile = "isolated-cli; plugins/apps/native-memory use and generation disabled; not desktop-host parity"
    suite = $(if ($Case.Count -gt 0) { "custom" } else { $Suite })
    total = $results.Count
    passed = @($results | Where-Object { $_.status -eq "pass" }).Count
    failed = @($results | Where-Object { $_.status -eq "fail" }).Count
    results = $results
}

$summary | ConvertTo-Json -Depth 12
if ($summary.failed -gt 0) { exit 1 }
