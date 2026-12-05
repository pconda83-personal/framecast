# app/vr-input/buttons.ps1: reads the Steam Frame buttons that Chrome doesn't pass to web pages
# (X, Y, Menu, View, D-pad) straight from SteamVR, and prints one line per press for app/buttons.js:
#   ready <app key>   connected
#   down like         an action's button went down (actions.json beside this file)
#   up like           ... and up again
#   error <text>      can't run (no SteamVR, ...); it then exits
# It registers with SteamVR as the app "Framecast", so SteamVR's Controller Bindings screen lists
# Framecast with these defaults (bindings_frame_controller.json) and anyone can change them there.
# Talks to SteamVR's own openvr_api.dll (its plain-C function tables) through a little C#.
param([string]$Dll, [string]$AppManifest, [string]$ActionManifest, [int]$ParentPid)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

public static class FramecastButtons {
  [DllImport("kernel32", CharSet = CharSet.Unicode)] static extern IntPtr LoadLibrary(string path);
  [DllImport("kernel32", CharSet = CharSet.Ansi)] static extern IntPtr GetProcAddress(IntPtr lib, string name);

  // OpenVR's start, stop and "give me an interface" functions.
  delegate uint InitFn(ref int error, int appType, IntPtr startupInfo);
  delegate IntPtr GetInterfaceFn([MarshalAs(UnmanagedType.LPStr)] string version, ref int error);
  delegate void ShutdownFn();
  // IVRApplications_007, entries 0 (AddApplicationManifest), 5 (GetApplicationKeyByProcessId), 11 (IdentifyApplication).
  delegate int AddManifestFn([MarshalAs(UnmanagedType.LPStr)] string path, [MarshalAs(UnmanagedType.I1)] bool temporary);
  delegate int KeyByPidFn(uint pid, StringBuilder key, uint size);
  delegate int IdentifyFn(uint pid, [MarshalAs(UnmanagedType.LPStr)] string key);
  // IVRInput_010, entries 0 to 5.
  delegate int SetManifestFn([MarshalAs(UnmanagedType.LPStr)] string path);
  delegate int GetHandleFn([MarshalAs(UnmanagedType.LPStr)] string name, ref ulong handle);
  delegate int UpdateFn(ref ActiveSet sets, uint size, uint count);
  delegate int DigitalFn(ulong action, ref Digital data, uint size, ulong onlyDevice);

  [StructLayout(LayoutKind.Sequential)] struct Digital {
    [MarshalAs(UnmanagedType.I1)] public bool active; public ulong origin;
    [MarshalAs(UnmanagedType.I1)] public bool state; [MarshalAs(UnmanagedType.I1)] public bool changed; public float updateTime; }
  [StructLayout(LayoutKind.Sequential)] struct ActiveSet {
    public ulong set; public ulong onlyDevice; public ulong secondSet; public uint padding; public int priority; }

  static T Fn<T>(IntPtr p) { return (T)(object)Marshal.GetDelegateForFunctionPointer(p, typeof(T)); }
  static T Entry<T>(IntPtr table, int i) { return Fn<T>(Marshal.ReadIntPtr(table, i * IntPtr.Size)); }
  static void Say(string line) { Console.Out.WriteLine(line); Console.Out.Flush(); }

  const int OVERLAY_APP = 2;
  // Above other apps' priority, so these buttons come to us while Chrome shows the VR picture.
  const int GLOBAL_PRIORITY = 0x01000000;
  const string APP_KEY = "framecast.player";

  public static void Run(string dll, string appManifest, string actionManifest, string[] actions, int parentPid) {
    IntPtr lib = LoadLibrary(dll);
    if (lib == IntPtr.Zero) { Say("error can't load " + dll); return; }
    var init = Fn<InitFn>(GetProcAddress(lib, "VR_InitInternal2"));
    var shutdown = Fn<ShutdownFn>(GetProcAddress(lib, "VR_ShutdownInternal"));
    var getInterface = Fn<GetInterfaceFn>(GetProcAddress(lib, "VR_GetGenericInterface"));
    uint pid = (uint)Process.GetCurrentProcess().Id;
    int err = 0;
    // First connection: tell SteamVR this process is "Framecast" (for its Controller Bindings screen),
    // then reconnect, since SteamVR picks the app's name for input when it connects.
    // Kept until SteamVR restarts. If any of this fails, buttons still work under a generic name.
    init(ref err, OVERLAY_APP, IntPtr.Zero);
    if (err != 0) { Say("error SteamVR not running (" + err + ")"); return; }
    IntPtr apps = getInterface("FnTable:IVRApplications_007", ref err);
    if (apps != IntPtr.Zero) {
      int added = Entry<AddManifestFn>(apps, 0)(appManifest, true);
      int named = Entry<IdentifyFn>(apps, 11)(pid, APP_KEY);
      if (added != 0 || named != 0) Say("note couldn't register as Framecast (manifest " + added + ", identify " + named + ")");
    }
    shutdown();
    init(ref err, OVERLAY_APP, IntPtr.Zero);
    if (err != 0) { Say("error SteamVR not running (" + err + ")"); return; }
    try {
      apps = getInterface("FnTable:IVRApplications_007", ref err);
      if (apps != IntPtr.Zero) {
        var key = new StringBuilder(128);
        Entry<KeyByPidFn>(apps, 5)(pid, key, 128);
        Say("app " + key);
      }
      IntPtr input = getInterface("FnTable:IVRInput_010", ref err);
      if (input == IntPtr.Zero) { Say("error no IVRInput_010 (" + err + ")"); return; }
      int e = Entry<SetManifestFn>(input, 0)(actionManifest);
      if (e != 0) { Say("error action manifest " + e); return; }
      var getHandle = Entry<GetHandleFn>(input, 2);
      ulong set = 0; Entry<GetHandleFn>(input, 1)("/actions/player", ref set);
      var handles = new ulong[actions.Length];
      for (int i = 0; i < actions.Length; i++) getHandle("/actions/player/in/" + actions[i], ref handles[i]);
      var update = Entry<UpdateFn>(input, 4);
      var digital = Entry<DigitalFn>(input, 5);
      var active = new ActiveSet { set = set, priority = GLOBAL_PRIORITY };
      var data = new Digital();
      Say("ready");
      for (long n = 0; ; n++) {
        // Stop with the app (checked about once a second).
        if (n % 100 == 0) { try { if (Process.GetProcessById(parentPid).HasExited) return; } catch { return; } }
        if (update(ref active, (uint)Marshal.SizeOf(typeof(ActiveSet)), 1) == 0) {
          for (int i = 0; i < actions.Length; i++)
            if (digital(handles[i], ref data, (uint)Marshal.SizeOf(typeof(Digital)), 0) == 0 && data.changed)
              Say((data.state ? "down " : "up ") + actions[i]);
        }
        Thread.Sleep(10);
      }
    } finally {
      shutdown();
    }
  }
}
'@

$names = (Get-Content -Raw -Encoding UTF8 $ActionManifest | ConvertFrom-Json).actions | ForEach-Object { $_.name.Split('/')[-1] }
[FramecastButtons]::Run($Dll, $AppManifest, $ActionManifest, [string[]]$names, $ParentPid)
