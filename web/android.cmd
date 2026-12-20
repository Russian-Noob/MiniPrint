@echo off
setlocal
set "adb=adb.exe"
if exist "%ANDROID_HOME%\platform-tools\adb.exe" set "adb=%ANDROID_HOME%\platform-tools\adb.exe"
if exist "%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe" set "adb=%LOCALAPPDATA%\Android\Sdk\platform-tools\adb.exe"
"%adb%" -d reverse tcp:8765 tcp:8765 || goto failed
"%adb%" -d shell am start -a android.intent.action.VIEW -d http://127.0.0.1:8765/ com.android.chrome
:failed
pause
