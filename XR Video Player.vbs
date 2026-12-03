' Starts XR Video Player without a console window.
' An optional first argument (an xrplayer:// link or a web address) is passed on to the app.
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
Set sh = CreateObject("WScript.Shell")
sh.CurrentDirectory = dir
arg = ""
If WScript.Arguments.Count > 0 Then
  ' Quotes would break out of the argument; web links never need them.
  arg = " """ & Replace(WScript.Arguments(0), """", "%22") & """"
End If
' Which Node.js: the one that comes with the download (node\node.exe), else the one the app
' found on its first run (node-path.txt), else whatever is on the PATH.
node = "node"
If fso.FileExists(dir & "\node\node.exe") Then
  node = """" & dir & "\node\node.exe"""
ElseIf fso.FileExists(dir & "\node-path.txt") Then
  p = Trim(fso.OpenTextFile(dir & "\node-path.txt").ReadAll)
  If fso.FileExists(p) Then node = """" & p & """"
End If
On Error Resume Next
sh.Run node & " """ & dir & "\launcher.js""" & arg, 0, False
If Err.Number <> 0 Then
  MsgBox "XR Video Player could not start: Node.js was not found." & vbCrLf & vbCrLf & _
    "Download the ready-to-run version (it includes everything) from the project's Releases page on GitHub," & _
    " or install Node.js from https://nodejs.org.", vbExclamation, "XR Video Player"
End If
