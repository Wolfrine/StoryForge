Option Explicit
Dim folder, shell, script, quote
If WScript.Arguments.Count <> 1 Then WScript.Quit 2
Set shell = CreateObject("WScript.Shell")
Set folder = CreateObject("Scripting.FileSystemObject")
script = folder.BuildPath(folder.GetParentFolderName(WScript.ScriptFullName), "start-worker.ps1")
quote = Chr(34)
If InStr(WScript.Arguments(0),quote) > 0 Then WScript.Quit 2
shell.Run "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File " & quote & script & quote & " -Runtime " & quote & WScript.Arguments(0) & quote, 0, False