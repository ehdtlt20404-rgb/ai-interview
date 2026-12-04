<#
.SYNOPSIS
    면접 1회 전체 흐름 실행: 면접 생성 → 질문마다 답변(꼬리질문 포함) → 평가 → total/pass 출력.

.DESCRIPTION
    기본은 대화형: 회사 유형, 경력, 기술 스택, 회사명, 이력 파일을 입력받고 질문마다 답변을 직접 입력한다.
    -Auto: 샘플 파일(StartFile, AnswersFile)로 자동 진행 (회귀 테스트용).

    Windows PowerShell 5.1 기준 한글 깨짐 대비:
      - 요청 본문은 UTF-8 바이트로 전송
      - 응답은 서버가 charset 없이 application/json을 주면 5.1이 ISO-8859-1로 해석해 한글이 깨지므로,
        Invoke-WebRequest의 원본 바이트를 UTF-8로 직접 디코딩한 뒤 ConvertFrom-Json
      - 이 파일은 UTF-8 BOM으로 저장 (BOM이 없으면 5.1이 CP949로 읽어 스크립트 안의 한글이 깨짐)
    ⚠ 실제 ANTHROPIC_API_KEY로 띄운 서버에 실행하면 호출마다 비용이 발생한다.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File docs/scripts/run-interview.ps1
    powershell -ExecutionPolicy Bypass -File docs/scripts/run-interview.ps1 -Auto
    powershell -ExecutionPolicy Bypass -File docs/scripts/run-interview.ps1 -Auto -StartFile docs/samples/start-sme.json -AnswersFile docs/samples/answers-garbage.json
#>
param(
    [string]$BaseUrl = "http://localhost:8080",
    [switch]$Auto,
    [string]$StartFile = "docs/samples/start.json",
    [string]$AnswersFile = "docs/samples/answers-normal.json",
    # 대화형 모드 기본값
    [string]$Role = "Java/Spring 백엔드 개발자",
    [ValidateSet("MIX", "TECH", "PERSONA")][string]$Type = "MIX",
    [ValidateSet("NORMAL", "STRICT", "PRESSURE")][string]$Level = "NORMAL",
    [ValidateRange(3, 10)][int]$Count = 5,
    [switch]$NoAiQuestion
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

# 번호 메뉴에서 하나 선택. 빈 입력이면 기본값
function Select-Option([string]$Title, [object[]]$Options, [int]$DefaultIndex) {
    Write-Host ""
    Write-Host $Title
    for ($n = 0; $n -lt $Options.Count; $n++) {
        $mark = if ($n -eq $DefaultIndex) { " (기본)" } else { "" }
        Write-Host ("  {0}) {1}{2}" -f ($n + 1), $Options[$n].Label, $mark)
    }
    while ($true) {
        $raw = Read-Host "번호"
        if ([string]::IsNullOrWhiteSpace($raw)) { return $Options[$DefaultIndex].Value }
        $num = 0
        if ([int]::TryParse($raw, [ref]$num) -and $num -ge 1 -and $num -le $Options.Count) {
            return $Options[$num - 1].Value
        }
        Write-Host "1~$($Options.Count) 중에서 고르세요." -ForegroundColor Yellow
    }
}

function Read-Answer([string]$Prompt) {
    while ($true) {
        $text = Read-Host $Prompt
        if (-not [string]::IsNullOrWhiteSpace($text)) { return $text }
        Write-Host "답변을 입력하세요 (빈 답변은 저장되지 않습니다)." -ForegroundColor Yellow
    }
}

function New-InteractiveStartJson {
    $tier = Select-Option "지원 회사 유형" @(
        @{ Label = "스타트업"; Value = "STARTUP" },
        @{ Label = "중소기업"; Value = "SME" },
        @{ Label = "SI/SM"; Value = "SI" },
        @{ Label = "중견기업"; Value = "MID" },
        @{ Label = "대기업·IT대기업"; Value = "LARGE" }) 1
    $career = Select-Option "경력" @(
        @{ Label = "신입"; Value = "NEW" },
        @{ Label = "1~3년차"; Value = "Y1_3" },
        @{ Label = "3~5년차"; Value = "Y3_5" },
        @{ Label = "5~10년차"; Value = "Y5_10" },
        @{ Label = "10년차 이상"; Value = "Y10_PLUS" }) 1

    Write-Host ""
    $skills = @()
    while ($skills.Count -lt 1 -or $skills.Count -gt 10) {
        $raw = Read-Host "기술 스택 (쉼표 구분, 1~10개, 예: Java, Spring MVC, JSP, MyBatis, Oracle)"
        $skills = @($raw -split "," | ForEach-Object { $_.Trim() } | Where-Object { $_ -ne "" })
        if ($skills.Count -lt 1 -or $skills.Count -gt 10) { Write-Host "1~10개를 입력하세요." -ForegroundColor Yellow }
    }
    $companyName = Read-Host "지원 회사명 (선택, Enter로 생략)"
    $resumePath = Read-Host "이력 파일 경로 (선택, UTF-8 텍스트, Enter로 생략)"
    $resume = $null
    if (-not [string]::IsNullOrWhiteSpace($resumePath)) {
        $resume = [System.IO.File]::ReadAllText((Resolve-ProjectPath $resumePath.Trim('"')), $Utf8)
    }

    $ctx = [ordered]@{
        role              = $Role
        jobFamily         = "IT"
        companyTier       = $tier
        career            = $career
        type              = $Type
        level             = $Level
        count             = $Count
        skills            = $skills
        companyName       = if ([string]::IsNullOrWhiteSpace($companyName)) { $null } else { $companyName.Trim() }
        includeAiQuestion = -not $NoAiQuestion
        resume            = $resume
    }
    return $ctx | ConvertTo-Json -Depth 3
}

# 1) 면접 생성
$startJson = if ($Auto) { Read-Utf8File $StartFile } else { New-InteractiveStartJson }
Write-Host ""
Write-Host "질문 생성 중..."
$created = Invoke-InterviewApi "/api/interviews" $startJson
$interviewId = $created.interviewId
Write-Host "interviewId=$interviewId (질문 $($created.questions.Count)개)"

# 2) 질문마다 답변. 꼬리질문이 오면 꼬리 답변도 바로 제출
if ($Auto) {
    $set = (Read-Utf8File $AnswersFile) | ConvertFrom-Json
    $answers = @($set.answers)
    $followUpAnswers = @($set.followUpAnswers)
}
$i = 0
$f = 0
foreach ($q in $created.questions) {
    Write-Host ""
    Write-Host "[$($q.id)] ($($q.category)) $($q.question)" -ForegroundColor Cyan
    if ($Auto) {
        $answer = $answers[$i % $answers.Count]
        Write-Host "  답변: $answer"
    } else {
        $answer = Read-Answer "  답변"
    }
    $i++
    $res = Submit-Answer $interviewId $q.id $answer
    if ($null -ne $res.followUp) {
        Write-Host "  └ 꼬리질문 [$($res.followUp.id)] $($res.followUp.question)" -ForegroundColor Cyan
        if ($Auto) {
            $followAnswer = $followUpAnswers[$f % $followUpAnswers.Count]
            Write-Host "    답변: $followAnswer"
        } else {
            $followAnswer = Read-Answer "    꼬리 답변"
        }
        $f++
        Submit-Answer $interviewId $res.followUp.id $followAnswer | Out-Null
    }
}

# 3) 평가 (DB에 저장된 질문/답변만 사용)
Write-Host ""
Write-Host "평가 요청 중..."
$result = Invoke-InterviewApi "/api/interviews/$interviewId/finish" $null
Write-Host ""
Write-Host "total=$($result.total) pass=$($result.pass) (꼬리질문 $f개)" -ForegroundColor Green
Write-Host "요약: $($result.summary)"
Write-Host "interviewId=$interviewId (local 프로필이면 /api/dev/interviews/$interviewId/re-evaluate 로 재평가 가능)"
