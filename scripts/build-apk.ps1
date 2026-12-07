$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$AndroidDir = Join-Path $RootDir "android"
$OutApk = Join-Path $RootDir "SacredSpace-AR.apk"
$AssetModelDir = Join-Path $AndroidDir "app\src\main\assets\models"
$SourceGlb = Join-Path $RootDir "public\models\krishna.glb"

$SdkDir = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { "D:\AndroidSdk" }
$env:ANDROID_HOME = $SdkDir
$env:ANDROID_SDK_ROOT = $SdkDir

$JavaHome = if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\javac.exe")) {
  $env:JAVA_HOME
} else {
  "C:\Program Files\Microsoft\jdk-17.0.21.21-hotspot"
}
$env:JAVA_HOME = $JavaHome
$env:PATH = "$JavaHome\bin;$env:PATH"

$GradleBat = Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists\gradle-9.4.1-bin" -Recurse -Filter "gradle.bat" | Select-Object -First 1 -ExpandProperty FullName
if (-not $GradleBat) {
  throw "gradle-9.4.1 not found in $env:USERPROFILE\.gradle\wrapper\dists"
}

Write-Host "1. Staging krishna.glb into Android assets..."
New-Item -ItemType Directory -Force -Path $AssetModelDir | Out-Null
if (Test-Path $SourceGlb) {
  Copy-Item $SourceGlb (Join-Path $AssetModelDir "krishna.glb") -Force
}

Write-Host "2. Building Google ARCore APK with Gradle 9.4.1..."
Push-Location $AndroidDir
& $GradleBat assembleDebug --no-daemon
if ($LASTEXITCODE -ne 0) { throw "Gradle assembleDebug failed" }
Pop-Location

$DebugApk = Join-Path $AndroidDir "app\build\outputs\apk\debug\app-debug.apk"
if (-not (Test-Path $DebugApk)) { throw "Expected debug APK not found at $DebugApk" }

Copy-Item $DebugApk $OutApk -Force
$ApkInfo = Get-Item $OutApk
Write-Host "Google ARCore APK ready: $($ApkInfo.FullName) ($([math]::Round($ApkInfo.Length / 1MB, 2)) MB)"
