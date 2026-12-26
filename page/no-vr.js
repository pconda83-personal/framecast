// page/no-vr.js: why VR didn't start, in words for the panel.
// One part of the page script: page/index.js joins the parts, in order, into one function.

// e: what starting VR threw. castHere: this is your Computer Browser, not Framecast's own.
// allowedBefore: VR has started on this site before. Answers { problem, lostLink, words }:
//   problem   its name in the counts (countProblem)     lostLink   this browser can't reach SteamVR any more
function whyNoVR(e, castHere, allowedBefore) {
  if (e.name === 'InvalidStateError' && /already an active/i.test(e.message))
    return {
      problem: 'sitevr',
      lostLink: false,
      words: "The site's own VR mode is already running. Leave it first (or keep watching in it).",
    };
  // NotSupportedError: Chrome found no VR to start, after SteamVR cut it off (restarting SteamVR
  // doesn't mend it; restarting the browser does).
  const noVR = e.name === 'NotSupportedError';
  if (!noVR && !e.lostSteamVR) return { problem: 'other', lostLink: false, words: e.message || String(e) };
  if (!castHere)
    return {
      problem: 'lostlinkapp',
      lostLink: true,
      words: 'Framecast’s window lost its link to SteamVR. Close Framecast and open it again, then press Cast in VR.',
    };
  return {
    problem: 'lostlink',
    lostLink: true,
    words:
      noVR && !allowedBefore
        ? // VR never started on this site: maybe Block was chosen on Chrome's question (it gives a block the same
          // error, and doesn't ask again), so how to undo that first.
          'Chrome didn’t start VR. If you chose Block on its question: click the icon left of the address, set Virtual reality and Augmented reality to Allow, then press Cast in VR. Otherwise turn on your headset, or restart your browser (keep SteamVR running).'
        : // Chrome connects to SteamVR when it starts, so a browser left open across a SteamVR restart keeps a
          // broken link; restarting the browser fixed it (headset test, 2026-12-06). A headset that's off or
          // asleep looks the same to the page, so that comes first.
          'Your browser doesn’t see the headset. Turn it on (it may be asleep), then press Cast in VR. Still not working? Restart your browser (keep SteamVR running).',
  };
}

// In your Computer Browser: what the panel says when your next click on the video can start VR; '' if it can't.
function wordsForNextClick(e) {
  if (e.noHeadset)
    return 'Turn on your headset (it may be asleep). Once SteamVR shows it, click the video to watch it in VR.';
  if (e.needsClick) return e.message;
  if (/^Starting SteamVR/.test(e.message))
    return 'SteamVR is starting. Once it shows in your headset, click the video to watch it in VR.';
  return '';
}
