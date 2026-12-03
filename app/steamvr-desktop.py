"""Opens the SteamVR menu (dashboard) on the desktop view, as if you pressed the Steam button.

Usage:  python -I app/steamvr-desktop.py          open the desktop view
        python -I app/steamvr-desktop.py --probe  list which desktop views SteamVR has (changes nothing)
Exit code 0: done. 2: SteamVR is not running.
"""
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'py'))
import openvr  # Valve's OpenVR bindings, installed into the app folder's py\

# Names SteamVR has used for its desktop view, most likely first.
CANDIDATES = ['system.desktop.1', 'system.desktop.0', 'system.desktop', 'valve.steam.desktop']


def main():
    try:
        openvr.init(openvr.VRApplication_Overlay)
    except openvr.OpenVRError as e:
        print('SteamVR is not running:', e)
        return 2
    try:
        overlay = openvr.VROverlay()
        found = []
        for key in CANDIDATES:
            try:
                overlay.findOverlay(key)
                found.append(key)
            except openvr.OpenVRError:
                pass
        if '--probe' in sys.argv:
            print('desktop views found:', found or 'none')
            return 0
        key = found[0] if found else ''
        overlay.showDashboard(key)   # '' still opens the menu, on its last page
        print('opened SteamVR menu on', key or '(last page)')
        time.sleep(0.5)
        return 0
    finally:
        openvr.shutdown()


if __name__ == '__main__':
    sys.exit(main())
