param(
    [Parameter(Mandatory = $true)][string]$InputPath
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$speechAssembly = [System.Speech.Synthesis.SpeechSynthesizer].Assembly.Location
Add-Type -Path (Join-Path $PSScriptRoot 'LocalNarrator.cs') -ReferencedAssemblies $speechAssembly
$spec = Get-Content -LiteralPath $InputPath -Raw -Encoding UTF8 | ConvertFrom-Json
$marks = [TeachSceneLocalNarrator]::Synthesize($spec.text, $spec.audioPath)
ConvertTo-Json -InputObject @($marks) -Compress
