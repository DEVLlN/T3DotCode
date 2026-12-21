@echo off
setlocal
cd /d "%~dp0"
set "ARCH=x64"
set "SHA=3a86e25cddbf8d669289f91130c59ba6b0d4a0f4726a5a1d85f26ea50806920c"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" (
  set "ARCH=arm64"
  set "SHA=0ac064b041fe012ca8f95ee97f021f1d9538bb01b891d069a26a1874d1a17c20"
)
set "BASE=%USERPROFILE%\.t3dotcode"
set "RUNTIME=node-v26.14.0-win-%ARCH%"
if exist "%BASE%\%RUNTIME%\node.exe" goto run
echo Downloading the local Node runtime...
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; $tmp=Join-Path $env:BASE ([guid]::NewGuid().ToString()); New-Item -ItemType Directory -Force -Path $tmp | Out-Null; try { $file=Join-Path $tmp 'node.zip'; Invoke-WebRequest -UseBasicParsing ('https://nodejs.org/dist/v26.14.0/'+$env:RUNTIME+'.zip') -OutFile $file; if ((Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash -ne $env:SHA) { throw 'Runtime checksum failed' }; Expand-Archive -LiteralPath $file -DestinationPath $tmp; Move-Item -LiteralPath (Join-Path $tmp $env:RUNTIME) -Destination $env:BASE } finally { Remove-Item -LiteralPath $tmp -Force -Recurse }"
if errorlevel 1 goto failed
:run
set "PATH=%BASE%\%RUNTIME%;%PATH%"
"%BASE%\%RUNTIME%\node.exe" scripts\setup.mjs %*
if errorlevel 1 goto failed
if "%~1"=="" pause
exit /b 0
:failed
echo T3DotCode could not start. Review the error above.
if "%~1"=="--native" exit /b 1
if "%~1"=="--native-list" exit /b 1
pause
exit /b 1
