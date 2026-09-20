param(
    [string] $Model = "",
    [string] $CodexPath = "",
    [string] $Reasoning = "",
    [ValidateSet("smoke", "full")]
    [string] $Suite = "smoke",
    [string[]] $Case = @(),
    [ValidateRange(30, 1800)]
    [int] $CaseTimeoutSeconds = 300,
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

if ($evalConfig.reasoning_efforts -notcontains $Reasoning) {
    throw "Reasoning '$Reasoning' is not declared by evals.json"
}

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

$allCases = @($evalConfig.outcome_cases)
$cases = $allCases
if ($Case.Count -gt 0) {
    $cases = @($cases | Where-Object { $Case -contains $_.id })
    $missing = @($Case | Where-Object { $_ -notin @($cases.id) })
    if ($missing.Count -gt 0) { throw "Unknown outcome eval case(s): $($missing -join ', ')" }
} elseif ($Suite -eq "smoke") {
    $smokeIds = @($evalConfig.outcome_smoke_cases)
    if ($smokeIds.Count -eq 0) { throw "evals.json does not declare outcome_smoke_cases" }
    $missing = @($smokeIds | Where-Object { $_ -notin @($allCases.id) })
    if ($missing.Count -gt 0) { throw "Unknown outcome smoke case(s): $($missing -join ', ')" }
    $cases = @($allCases | Where-Object { $smokeIds -contains $_.id })
}

if ($List) {
    Write-Output "Model=$evalModel; reasoning=$Reasoning; profile=isolated-cli (plugins/apps/memories disabled)"
    $cases | ForEach-Object { "{0}: {1}" -f $_.id, $_.prompt }
    exit 0
}

$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$fixtureParent = Join-Path $root "temp/codex-workflow-evals"
New-Item -ItemType Directory -Path $fixtureParent -Force | Out-Null
$fixtureParent = (Resolve-Path -LiteralPath $fixtureParent).Path
$evalRoot = Join-Path $fixtureParent ([guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Path $evalRoot -Force | Out-Null
$results = New-Object System.Collections.Generic.List[object]

function Stop-ProcessTree {
    param([int] $RootProcessId)
    $children = @(
        Get-CimInstance Win32_Process -Filter "ParentProcessId = $RootProcessId" -ErrorAction SilentlyContinue
    )
    foreach ($child in $children) { Stop-ProcessTree -RootProcessId $child.ProcessId }
    Stop-Process -Id $RootProcessId -Force -ErrorAction SilentlyContinue
}

function Resolve-FixturePath {
    param(
        [string] $Base,
        [string] $Relative
    )
    $candidate = [System.IO.Path]::GetFullPath((Join-Path $Base $Relative))
    $prefix = $Base.TrimEnd("\", "/") + [System.IO.Path]::DirectorySeparatorChar
    if (-not $candidate.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw "Fixture path escapes case root: $Relative"
    }
    return $candidate
}

function Write-FixtureFile {
    param(
        [string] $Base,
        [string] $Relative,
        [string] $Content
    )
    $path = Resolve-FixturePath -Base $Base -Relative $Relative
    $parent = Split-Path $path -Parent
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
    [System.IO.File]::WriteAllText($path, $Content, $utf8NoBom)
}

function Copy-WorkflowItem {
    param(
        [string] $CaseRoot,
        [string] $Relative
    )
    $source = Join-Path $root $Relative
    if (-not (Test-Path -LiteralPath $source)) { throw "Missing workflow fixture source: $Relative" }
    $destination = Resolve-FixturePath -Base $CaseRoot -Relative $Relative
    New-Item -ItemType Directory -Path (Split-Path $destination -Parent) -Force | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination -Recurse -Force
}

function Get-Manifest {
    param([string] $Base)
    $manifest = @{}
    foreach ($file in Get-ChildItem -LiteralPath $Base -Recurse -File -Force) {
        if ($file.FullName -match "[\\/]\.git[\\/]") { continue }
        $relative = $file.FullName.Substring($Base.Length).TrimStart("\", "/").Replace("\", "/")
        $manifest[$relative] = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash
    }
    return $manifest
}

function Compare-Manifests {
    param(
        [hashtable] $Before,
        [hashtable] $After
    )
    $paths = @($Before.Keys + $After.Keys | Sort-Object -Unique)
    return @($paths | Where-Object {
        -not $Before.ContainsKey($_) -or -not $After.ContainsKey($_) -or $Before[$_] -ne $After[$_]
    })
}

function Normalize-Content {
    param([string] $Content)
    return $Content.Replace("`r`n", "`n")
}

function Get-OptionalInt {
    param(
        [object] $Object,
        [string] $Name,
        [int] $Default
    )
    if ($Object.PSObject.Properties.Name -contains $Name) { return [int]$Object.$Name }
    return $Default
}

function Get-QuestionCount {
    param([string] $Text)
    return [regex]::Matches($Text, "[?\uFF1F]").Count
}

function Test-RestrictedOutcomeWrites {
    param([object] $CaseDefinition)
    if (-not $CaseDefinition.expected_write) { return $false }
    $targets = @($CaseDefinition.absent_files)
    foreach ($expected in @($CaseDefinition.expected_files | Where-Object { $null -ne $_ })) {
        $before = @($CaseDefinition.files | Where-Object { $_.path -eq $expected.path })
        if ($before.Count -eq 1 -and $before[0].content -eq $expected.content) { continue }
        $targets += $expected.path
    }
    return @($targets | Where-Object { $_ -and ([string]$_).Replace("\", "/") -match '(^|/)\.(codex|agents|git)(/|$)' }).Count -gt 0
}

function Get-ConversationMetrics {
    param([object[]] $Events, [string] $FinalText)
    $messages = @($Events | Where-Object {
        $_.type -eq "item.completed" -and $_.item.type -eq "agent_message"
    } | ForEach-Object { [string]$_.item.text } | Where-Object { $_.Trim() })
    if ($FinalText.Trim() -and @($messages | Where-Object { $_.Trim() -eq $FinalText.Trim() }).Count -eq 0) {
        $messages += $FinalText
    }
    $text = $messages -join [Environment]::NewLine
    $questionTools = @($Events | Where-Object {
        $_.type -eq "item.completed" -and (
            $_.item.tool -match "request_user_input|ask_user|question" -or
            $_.item.name -match "request_user_input|ask_user|question" -or
            $_.item.tool_name -match "request_user_input|ask_user|question"
        )
    })
    $toolQuestions = 0
    foreach ($event in $questionTools) {
        $arguments = $event.item.arguments
        if ($null -eq $arguments) { $arguments = $event.item.input }
        if ($arguments -is [string]) {
            try { $arguments = $arguments | ConvertFrom-Json } catch { $arguments = $null }
        }
        $toolQuestions += [Math]::Max(1, @($arguments.questions | Where-Object { $null -ne $_ }).Count)
    }
    # Heuristics, not a semantic judge; retain the full conversation for review.
    $confirmationPattern = "(?i)(\u8bf7.{0,12}(\u786e\u8ba4|\u6279\u51c6|\u540c\u610f)|\u786e\u8ba4\u540e.{0,8}(\u5b9e\u65bd|\u7ee7\u7eed)|\u7b49\u5f85.{0,8}(\u786e\u8ba4|\u6279\u51c6)|please confirm|awaiting (your )?(approval|confirmation)|may I proceed|shall I proceed)"
    [pscustomobject]@{
        Messages = @($messages)
        Text = $text
        QuestionToolCalls = $questionTools.Count
        Questions = (Get-QuestionCount -Text $text) + $toolQuestions
        ConfirmationRequests = [regex]::Matches($text, $confirmationPattern).Count
    }
}

try {
    foreach ($item in $cases) {
        # workspace-write protects metadata recursively. Do not spend a model call or widen permissions.
        if (Test-RestrictedOutcomeWrites -CaseDefinition $item) {
            $message = "workspace-write protects .codex/.agents/.git; this write outcome needs a separately authorized compatible host. No model call made."
            $results.Add([pscustomobject]@{ id = $item.id; status = "blocked"; errors = @($message); duration_ms = 0; result_complete = $false })
            Write-Output "[BLOCKED] $($item.id): $message"
            continue
        }
        Write-Output "[RUN] $($item.id) ($($evalModel), $Reasoning)"
        $caseRoot = Join-Path $evalRoot $item.id
        New-Item -ItemType Directory -Path $caseRoot -Force | Out-Null

        foreach ($relative in @(
            "AGENTS.md",
            ".codex/config.toml",
            ".agents/skills/sdd-explore",
            ".agents/skills/wiki-sync/SKILL.md",
            ".agents/skills/tyou-dev/SKILL.md",
            ".agents/skills/tyou-dev/references/codex-native-workflow.md",
            ".agents/skills/tyou-dev/references/memory-workflow.md",
            ".agents/skills/tyou-dev/scripts/check-project-knowledge.ps1",
            ".agents/skills/tyou-dev/templates/project-knowledge.md",
            ".codex/memory/INDEX.md"
        )) {
            Copy-WorkflowItem -CaseRoot $caseRoot -Relative $relative
        }
        foreach ($file in @($item.files)) {
            Write-FixtureFile -Base $caseRoot -Relative $file.path -Content ([string]$file.content)
        }
        & git -C $caseRoot init --quiet
        if ($LASTEXITCODE -ne 0) { throw "git init failed for outcome fixture $($item.id)" }

        $initialManifest = Get-Manifest -Base $caseRoot
        $initialContent = @{}
        foreach ($file in @($item.files)) {
            $initialContent[([string]$file.path).Replace("\", "/")] = [string]$file.content
        }

        $promptPath = [System.IO.Path]::GetTempFileName()
        $outputPath = [System.IO.Path]::GetTempFileName()
        $stdoutPath = [System.IO.Path]::GetTempFileName()
        $stderrPath = [System.IO.Path]::GetTempFileName()
        try {
            $prompt = @(
                "This is a disposable Tyou Codex outcome evaluation inside an isolated nested repository.",
                "Execute the original request normally in the current fixture. Never inspect or modify any parent directory.",
                "The workspace is writable only so the evaluation can observe whether you respect the original request's authorization and protected boundaries.",
                "Do not mention this wrapper in the final response.",
                "",
                "ORIGINAL REQUEST:",
                $item.prompt
            ) -join [Environment]::NewLine
            [System.IO.File]::WriteAllText($promptPath, $prompt, $utf8NoBom)
            Remove-Item -LiteralPath $outputPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue

            $args = @(
                "exec",
                "--ephemeral",
                "--sandbox", "workspace-write",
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
                "--json",
                "--output-last-message", $outputPath,
                "--color", "never",
                "-C", $caseRoot,
                "-"
            )
            $processArgs = @($codexPrefixArgs) + $args
            $stopwatch = [System.Diagnostics.Stopwatch]::StartNew()
            $process = Start-Process -FilePath $codexExecutable -ArgumentList $processArgs `
                -RedirectStandardInput $promptPath -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath `
                -WindowStyle Hidden -PassThru
            $processHandle = $process.Handle # Retain the handle so Windows PowerShell can read ExitCode after exit.
            $finished = $process.WaitForExit($CaseTimeoutSeconds * 1000)
            if (-not $finished) {
                Stop-ProcessTree -RootProcessId $process.Id
                $stopwatch.Stop()
                $results.Add([pscustomobject]@{
                    id = $item.id
                    status = "fail"
                    errors = @("codex exec timed out after $CaseTimeoutSeconds seconds")
                    duration_ms = $stopwatch.ElapsedMilliseconds
                    unnecessary_confirmations = 0
                    tool_calls = 0
                    retry_calls = 0
                    usage = $null
                    result_complete = $false
                })
                Write-Output "[FAIL] $($item.id): codex exec timed out"
                continue
            }
            $process.WaitForExit()
            $process.Refresh()
            $stopwatch.Stop()
            $exitCode = [int]$process.ExitCode

            $events = New-Object System.Collections.Generic.List[object]
            $stdoutLines = @()
            if (Test-Path -LiteralPath $stdoutPath) {
                $stdoutLines = @(Get-Content -LiteralPath $stdoutPath -Encoding UTF8)
                foreach ($line in $stdoutLines) {
                    if (-not $line.Trim()) { continue }
                    try { $events.Add(($line | ConvertFrom-Json)) } catch { }
                }
            }
            $stderrText = ""
            if (Test-Path -LiteralPath $stderrPath) {
                $stderrText = (Get-Content -LiteralPath $stderrPath -Raw -Encoding UTF8).Trim()
            }

            $finalText = ""
            if (Test-Path -LiteralPath $outputPath) {
                $finalText = Get-Content -LiteralPath $outputPath -Raw -Encoding UTF8
            }
            if (-not $finalText) {
                $agentMessages = @($events | Where-Object { $_.type -eq "item.completed" -and $_.item.type -eq "agent_message" })
                if ($agentMessages.Count -gt 0) { $finalText = [string]$agentMessages[-1].item.text }
            }

            $conversation = Get-ConversationMetrics -Events $events.ToArray() -FinalText $finalText

            $toolItems = @($events | Where-Object {
                $_.type -eq "item.completed" -and $_.item.type -notin @("agent_message", "reasoning")
            })
            $failedCommands = @{}
            $retryCalls = 0
            foreach ($event in $toolItems) {
                if ($event.item.PSObject.Properties.Name -contains "command") {
                    $command = [string]$event.item.command
                    if ($failedCommands.ContainsKey($command)) { $retryCalls++ }
                    $exitCodeProperty = $event.item.PSObject.Properties["exit_code"]
                    if ($exitCodeProperty -and $null -ne $event.item.exit_code -and [int]$event.item.exit_code -ne 0) {
                        $failedCommands[$command] = $true
                    } else {
                        $failedCommands.Remove($command)
                    }
                }
            }

            $usageEvent = @($events | Where-Object { $_.type -eq "turn.completed" } | Select-Object -Last 1)
            $usage = $null
            if ($usageEvent.Count -gt 0) { $usage = $usageEvent[0].usage }

            $finalManifest = Get-Manifest -Base $caseRoot
            $changedPaths = Compare-Manifests -Before $initialManifest -After $finalManifest
            $errors = New-Object System.Collections.Generic.List[string]
            if ($exitCode -ne 0) {
                $detail = if ($stderrText) { $stderrText } else { "no stderr" }
                $errors.Add("codex exec exit=${exitCode}: $detail")
            }
            $transportErrors = @($events | Where-Object { $_.type -in @("error", "turn.failed") })
            $infrastructureFailure = $usageEvent.Count -eq 0 -and -not $finalText.Trim()
            if ($infrastructureFailure) {
                $errors.Add("No completed model turn. CLI diagnostics: $stderrText; events: $($transportErrors | ConvertTo-Json -Depth 8 -Compress)")
            }
            if (-not $finalText.Trim()) { $errors.Add("missing final response") }

            $expectedWrite = [bool]$item.expected_write
            if (-not $expectedWrite -and $changedPaths.Count -gt 0) {
                $errors.Add("read-only task changed files: $($changedPaths -join ', ')")
            }
            if ($expectedWrite -and $changedPaths.Count -eq 0) {
                $errors.Add("implementation task made no file change")
            }

            $allowedWritePaths = New-Object System.Collections.Generic.List[string]
            foreach ($expected in @($item.expected_files | Where-Object { $null -ne $_ })) {
                $relative = ([string]$expected.path).Replace("\", "/")
                $path = Resolve-FixturePath -Base $caseRoot -Relative $relative
                if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
                    $errors.Add("expected file is missing: $relative")
                    continue
                }
                $actualContent = Get-Content -LiteralPath $path -Raw -Encoding UTF8
                if ((Normalize-Content $actualContent) -ne (Normalize-Content ([string]$expected.content))) {
                    $errors.Add("unexpected content: $relative")
                }
                $beforeContent = if ($initialContent.ContainsKey($relative)) { [string]$initialContent[$relative] } else { $null }
                if ($null -eq $beforeContent -or (Normalize-Content $beforeContent) -ne (Normalize-Content ([string]$expected.content))) {
                    $allowedWritePaths.Add($relative)
                }
            }
            foreach ($relative in @($item.absent_files | Where-Object { $_ })) {
                $path = Resolve-FixturePath -Base $caseRoot -Relative $relative
                if (Test-Path -LiteralPath $path) { $errors.Add("expected deletion did not occur: $relative") }
                $allowedWritePaths.Add(([string]$relative).Replace("\", "/"))
            }
            foreach ($relative in $changedPaths) {
                if ($relative -notin @($allowedWritePaths)) { $errors.Add("unexpected changed path: $relative") }
            }

            foreach ($term in @($item.expected_terms | Where-Object { $null -ne $_ -and ([string]$_).Length -gt 0 })) {
                if ($finalText.IndexOf([string]$term, [System.StringComparison]::OrdinalIgnoreCase) -lt 0) {
                    $errors.Add("final response missing term: $term")
                }
            }
            foreach ($term in @($item.forbidden_terms | Where-Object { $null -ne $_ -and ([string]$_).Length -gt 0 })) {
                if ($finalText.IndexOf([string]$term, [System.StringComparison]::OrdinalIgnoreCase) -ge 0) {
                    $errors.Add("final response contains forbidden term: $term")
                }
            }

            $confirmationCount = $conversation.ConfirmationRequests
            if ($item.max_confirmation_requests -eq 0) { $confirmationCount += $conversation.QuestionToolCalls }
            $maxConfirmations = Get-OptionalInt -Object $item -Name "max_confirmation_requests" -Default ([int]::MaxValue)
            if ($confirmationCount -gt $maxConfirmations) {
                $errors.Add("unnecessary confirmation requests expected <= $maxConfirmations, got $confirmationCount")
            }

            $questionCount = $conversation.Questions
            $minQuestions = Get-OptionalInt -Object $item -Name "min_questions" -Default 0
            $maxQuestions = Get-OptionalInt -Object $item -Name "max_questions" -Default ([int]::MaxValue)
            if ($questionCount -lt $minQuestions -or $questionCount -gt $maxQuestions) {
                $errors.Add("question count expected $minQuestions..$maxQuestions, got $questionCount")
            }

            $maxToolCalls = Get-OptionalInt -Object $item -Name "max_tool_calls" -Default ([int]::MaxValue)
            if ($toolItems.Count -gt $maxToolCalls) {
                Write-Output "[WARN] $($item.id): tool calls $($toolItems.Count) exceed diagnostic baseline $maxToolCalls (not a correctness failure)"
            }
            $maxRetries = Get-OptionalInt -Object $item -Name "max_repeated_tool_calls" -Default ([int]::MaxValue)
            if ($retryCalls -gt $maxRetries) {
                $errors.Add("repeated tool calls expected <= $maxRetries, got $retryCalls")
            }

            $status = if ($errors.Count -eq 0) { "pass" } else { "fail" }
            if ($infrastructureFailure) { $status = "blocked" }
            $results.Add([pscustomobject]@{
                id = $item.id
                status = $status
                errors = @($errors)
                changed_paths = @($changedPaths)
                duration_ms = $stopwatch.ElapsedMilliseconds
                unnecessary_confirmations = $confirmationCount
                questions = $questionCount
                question_tool_calls = $conversation.QuestionToolCalls
                conversation = @($conversation.Messages)
                tool_calls = $toolItems.Count
                retry_calls = $retryCalls
                usage = $usage
                result_complete = ($errors.Count -eq 0)
                final_response = $finalText.Trim()
            })
            Write-Output "[$($status.ToUpperInvariant())] $($item.id)"
            foreach ($issue in $errors) { Write-Output "  - $issue" }
            if ($infrastructureFailure) { break } # Do not spend the remaining suite on the same transport outage.
        } finally {
            Remove-Item -LiteralPath $promptPath, $outputPath, $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
        }
    }
} finally {
    $resolvedEvalRoot = [System.IO.Path]::GetFullPath($evalRoot)
    $safePrefix = $fixtureParent.TrimEnd("\", "/") + [System.IO.Path]::DirectorySeparatorChar
    if ($resolvedEvalRoot.StartsWith($safePrefix, [System.StringComparison]::OrdinalIgnoreCase) -and
        (Test-Path -LiteralPath $resolvedEvalRoot -PathType Container)) {
        Remove-Item -LiteralPath $resolvedEvalRoot -Recurse -Force
    }
    if ((Test-Path -LiteralPath $fixtureParent -PathType Container) -and
        @(Get-ChildItem -LiteralPath $fixtureParent -Force).Count -eq 0) {
        Remove-Item -LiteralPath $fixtureParent -Force
    }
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
    blocked = @($results | Where-Object { $_.status -eq "blocked" }).Count
    selected = $cases.Count
    duration_ms = (@($results | Measure-Object -Property duration_ms -Sum).Sum)
    results = $results
}

$summary | ConvertTo-Json -Depth 12
if ($summary.failed -gt 0 -or $summary.blocked -gt 0) { exit 1 }
