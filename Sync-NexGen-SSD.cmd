@echo off
pushd "%~dp0research-app" || exit /b 1
node --experimental-strip-types server/sync.ts %*
set "NEXGEN_EXIT=%ERRORLEVEL%"
popd
exit /b %NEXGEN_EXIT%
