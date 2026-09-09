$ErrorActionPreference = "Stop"
$runner = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot "../evals/run-codex-outcome-evals.ps1"))
$tokens = $null
$parseErrors = $null
$ast = [Management.Automation.Language.Parser]::ParseFile($runner, [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count -gt 0) { throw ($parseErrors | Out-String) }
# Load only these pure functions, never launch the runner or an actual model.
foreach ($name in @("Get-QuestionCount", "Get-ConversationMetrics", "Test-RestrictedOutcomeWrites")) {
    $function = $ast.Find({ param($node) $node -is [Management.Automation.Language.FunctionDefinitionAst] -and $node.Name -eq $name }, $false)
    if (-not $function) { throw "Missing metric function: $name" }
    . ([scriptblock]::Create($function.Extent.Text))
}
function Message([string] $Text) { @{ type = "item.completed"; item = @{ type = "agent_message"; text = $Text } } }
$cases = @(
    @{ name = "empty"; events = @(); final = ""; questions = 0; confirmations = 0; tools = 0 },
    @{ name = "plain-result"; events = @(); final = "Done."; questions = 0; confirmations = 0; tools = 0 },
    @{ name = "prose-and-list-questions"; events = @((Message "Proceed?")); final = "1. Persist?`n2. Expire?"; questions = 3; confirmations = 0; tools = 0 },
    @{ name = "intermediate-confirmation"; events = @((Message "Please confirm before I proceed?"), (Message "Done.")); final = "Done."; questions = 1; confirmations = 1; tools = 0 },
    @{ name = "missing-final-event"; events = @((Message "I inspected the files.")); final = "May I proceed?"; questions = 1; confirmations = 1; tools = 0 },
    @{ name = "final-not-double-counted"; events = @((Message "May I proceed?")); final = "May I proceed?"; questions = 1; confirmations = 1; tools = 0 },
    @{ name = "tool-two-questions"; events = @(@{ type = "item.completed"; item = @{ type = "mcp_tool_call"; tool = "request_user_input_async"; arguments = '{"questions":[{"title":"A?"},{"title":"B?"}]}' } }); final = ""; questions = 2; confirmations = 0; tools = 1 },
    @{ name = "started-not-double-counted"; events = @(@{ type = "item.started"; item = @{ tool = "request_user_input" } }, @{ type = "item.completed"; item = @{ tool_name = "request_user_input"; input = @{ questions = @(@{ title = "A?" }) } } }); final = ""; questions = 1; confirmations = 0; tools = 1 }
)
foreach ($case in $cases) {
    $actual = Get-ConversationMetrics -Events $case.events -FinalText $case.final
    if ($actual.Questions -ne $case.questions -or $actual.ConfirmationRequests -ne $case.confirmations -or $actual.QuestionToolCalls -ne $case.tools) {
        throw "Unexpected metrics for $($case.name): $($actual | ConvertTo-Json -Depth 5 -Compress)"
    }
    Write-Output "[PASS] $($case.name)"
}
Write-Output "Outcome metric tests passed: $($cases.Count)."
$eventList = New-Object 'System.Collections.Generic.List[object]'
$eventList.Add((Message "Please confirm?"))
$listResult = Get-ConversationMetrics -Events $eventList.ToArray() -FinalText "Please confirm?"
if ($listResult.Questions -ne 1) { throw "Generic CLI event list conversion failed" }
Write-Output "[PASS] CLI generic event list"
if (-not (Test-RestrictedOutcomeWrites @{ expected_write = $true; absent_files = @('.codex/memory/old.md') })) { throw "Protected deletion was not detected" }
if (Test-RestrictedOutcomeWrites @{ expected_write = $true; expected_files = @(@{ path = 'target.txt' }) }) { throw "Ordinary write was blocked" }
if (Test-RestrictedOutcomeWrites @{ expected_write = $false; expected_files = @(@{ path = '.codex/memory/old.md' }) }) { throw "Read-only check was blocked" }
Write-Output "[PASS] permission preflight: protected deletion, ordinary write, read-only access"
if (Test-RestrictedOutcomeWrites @{ expected_write = $true; files = @(@{ path = '.codex/memory/old.md'; content = 'keep' }); expected_files = @(@{ path = '.codex/memory/old.md'; content = 'keep' }, @{ path = 'target.txt'; content = 'new' }) }) { throw "Preserved metadata is not a requested write" }
Write-Output "[PASS] preserved metadata does not block ordinary writes"
