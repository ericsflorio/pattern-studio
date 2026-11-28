@echo off
setlocal
cd /d "%~dp0"

set "PORT=5173"
set "URL=http://localhost:%PORT%"

:: Check if Vite dev server is already listening on port 5173
powershell -NoProfile -Command "try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { exit 1 }"
if %errorlevel% neq 0 (
    echo Starting Pattern Studio local server...
    start "Pattern Studio Server" /min cmd /c "npm.cmd run dev"

    :: Wait up to 15 seconds for server to become ready
    powershell -NoProfile -Command "$deadline = (Get-Date).AddSeconds(15); while ((Get-Date) -lt $deadline) { try { $c = New-Object Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 300 } }"
)

:: Prefer launching in Edge or Chrome --app mode (standalone window without tabs/address bar)
set "EDGE_EXE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE_EXE%" set "EDGE_EXE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
set "CHROME_EXE=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%CHROME_EXE%" set "CHROME_EXE=%LocalAppData%\Google\Chrome\Application\chrome.exe"

if exist "%EDGE_EXE%" (
    start "" "%EDGE_EXE%" --app=%URL%
) else if exist "%CHROME_EXE%" (
    start "" "%CHROME_EXE%" --app=%URL%
) else (
    start "" "%URL%"
)

endlocal
