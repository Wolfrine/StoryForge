Option Explicit
' One Windows Startup launch for the existing portable installation.
' The launcher reuses a running service and never requests a browser panel.
Dim shell, files, env, root, app, exe, scratch
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
Set env = shell.Environment("Process")
root = "H:\Workspace\Runtimes\PoB2"
app = root & "\PoB AI"
exe = app & "\runtime\node\node.exe"
scratch = "H:\Workspace\Runtimes\LumioForge\exile\temp"
If Not files.FileExists(exe) Or Not files.FileExists(app & "\launcher.mjs") Then WScript.Quit 2
If Not files.FolderExists(root & "\State") Or Not files.FolderExists(root & "\Community") Then WScript.Quit 3
If Not files.FolderExists(scratch) Then files.CreateFolder scratch
env("TEMP") = scratch
env("TMP") = scratch
env("POB_AI_HOME") = root & "\State"
env("POB_PATH") = root & "\Community"
shell.CurrentDirectory = app
shell.Run Chr(34) & exe & Chr(34) & " launcher.mjs --quiet --open --no-browser", 0, False
