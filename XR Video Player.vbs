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
' Use the Node.js that register.bat found, if it has been run; otherwise the one on the PATH.
node = "node"
If fso.FileExists(dir & "\node-path.txt") Then
  p = Trim(fso.OpenTextFile(dir & "\node-path.txt").ReadAll)
  If fso.FileExists(p) Then node = """" & p & """"
End If
sh.Run node & " """ & dir & "\launcher.js""" & arg, 0, False
