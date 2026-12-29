@echo off
pushd "%~dp0research-app"
call npm.cmd run editor:build
if errorlevel 1 goto :done
node --experimental-strip-types server/local.ts --open
:done
popd
pause
