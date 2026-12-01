Set objShell = CreateObject("WScript.Shell")
Set objFso = CreateObject("Scripting.FileSystemObject")
strDir = objFso.GetParentFolderName(WScript.ScriptFullName)
strScript = strDir & "\scripts\serveDesktop.mjs"
objShell.CurrentDirectory = strDir
objShell.Run "node """ & strScript & """", 0, False
