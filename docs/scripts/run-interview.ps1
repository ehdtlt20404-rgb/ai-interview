<#
.SYNOPSIS
    면접 1회 전체 흐름 실행: 면접 생성 → 질문마다 답변(꼬리질문 오면 꼬리 답변) → 평가 → total/pass 출력.

.DESCRIPTION
    Windows PowerShell 5.1 기준. 한글 깨짐 대비:
      - 요청 본문은 UTF-8 바이트로 전송
      - 응답은 서버가 charset 없이 application/json을 주면 5.1이 ISO-8859-1로 해석해 한글이 깨지므로,
        Invoke-WebRequest의 원본 바이트를 UTF-8로 직접 디코딩한 뒤 ConvertFrom-Json
    ⚠ 실제 ANTHROPIC_API_KEY로 띄운 서버에 실행하면 호출마다 비용이 발생한다.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File docs/scripts/run-interview.ps1
    powershell -ExecutionPolicy Bypass -File docs/scripts/run-interview.ps1 -AnswersFile docs/samples/answers-injection.json
#>
param(
    [string]$BaseUrl = "http://localhost:8080",
    [string]$StartFile = "docs/samples/start.json",
    [string]$AnswersFile = "docs/samples/answers-normal.json"
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$Utf8 = New-Object System.Text.UTF8Encoding($false)

function Resolve-ProjectPath([string]$Path) {
    if ([System.IO.Path]::IsPathRooted($Path)) { return $Path }
    return Join-Path $ProjectRoot $Path
}

function Read-Utf8File([string]$Path) {
    return [System.IO.File]::ReadAllText((Resolve-ProjectPath $Path), $Utf8)
}

function Read-ErrorBody($Exception) {
    $response = $Exception.Response
    if ($null -eq $response) { return $Exception.Message }
    $reader = New-Object System.IO.StreamReader($response.GetResponseStream(), $Utf8)
    try { return $reader.ReadToEnd() } finally { $reader.Close() }
}

function Invoke-InterviewApi([string]$Path, [string]$Json) {
    $params = @{ Method = "Post"; Uri = "$BaseUrl$Path"; UseBasicParsing = $true }
    if ($Json) {
        $params.ContentType = "application/json; charset=utf-8"
        $params.Body = $Utf8.GetBytes($Json)
    }
    try {
        $response = Invoke-WebRequest @params
    } catch [System.Net.WebException] {
        $status = if ($_.Exception.Response) { [int]$_.Exception.Response.StatusCode } else { "-" }
        Write-Host "요청 실패: POST $Path -> HTTP $status" -ForegroundColor Red
        Write-Host (Read-ErrorBody $_.Exception) -ForegroundColor Red
        exit 1
    }
    $text = $Utf8.GetString($response.RawContentStream.ToArray())
    return $text | ConvertFrom-Json
}

function Submit-Answer([string]$InterviewId, [string]$QuestionId, [string]$Answer) {
    $body = @{ questionId = $QuestionId; answer = $Answer } | ConvertTo-Json -Compress
    return Invoke-InterviewApi "/api/interviews/$InterviewId/answers" $body
}

# 1) 면접 생성
$created = Invoke-InterviewApi "/api/interviews" (Read-Utf8File $StartFile)
$interviewId = $created.interviewId
Write-Host "interviewId=$interviewId (질문 $($created.questions.Count)개)"

# 2) 질문마다 답변. 꼬리질문이 오면 꼬리 답변도 바로 제출
$set = (Read-Utf8File $AnswersFile) | ConvertFrom-Json
$answers = @($set.answers)
$followUpAnswers = @($set.followUpAnswers)
$i = 0
$f = 0
foreach ($q in $created.questions) {
    $answer = $answers[$i % $answers.Count]
    $i++
    Write-Host ""
    Write-Host "[$($q.id)] ($($q.category)) $($q.question)"
    $res = Submit-Answer $interviewId $q.id $answer
    if ($null -ne $res.followUp) {
        $followAnswer = $followUpAnswers[$f % $followUpAnswers.Count]
        $f++
        Write-Host "  └ 꼬리질문 [$($res.followUp.id)] $($res.followUp.question)"
        Submit-Answer $interviewId $res.followUp.id $followAnswer | Out-Null
    }
}

# 3) 평가 (DB에 저장된 질문/답변만 사용)
Write-Host ""
Write-Host "평가 요청 중..."
$result = Invoke-InterviewApi "/api/interviews/$interviewId/finish" $null
Write-Host "total=$($result.total) pass=$($result.pass) (꼬리질문 $f개)"
