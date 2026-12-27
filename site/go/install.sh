#!/usr/bin/env bash
# Installs Framecast Go on a Steam Frame, or updates it. This is framecastvr.com/go/install.sh:
#   curl -fsSL https://framecastvr.com/go/install.sh | bash
# Needs no password. It downloads Framecast Go, checks the download arrived whole, and runs its install.sh.
set -eu
FROM="${GO_FROM:-https://framecastvr.com/go}"
main() {   # a function, so a download of this script that breaks off halfway runs nothing
  echo "Framecast Go: downloading..."
  work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
  curl -fsSL -o "$work/framecast-go.tar.gz" "$FROM/framecast-go.tar.gz" && sum="$(curl -fsSL "$FROM/framecast-go.tar.gz.sha256")" ||
    { echo "The download didn't work. Check the headset's internet connection and try again."; exit 1; }
  echo "$sum  $work/framecast-go.tar.gz" | sha256sum -c --quiet || { echo "The download arrived damaged, so nothing was installed. Try again."; exit 1; }
  tar -xzf "$work/framecast-go.tar.gz" -C "$work"
  rm "$work/framecast-go.tar.gz"
  bash "$work/framecast-go/install.sh"
}
main
