// page/end.js: the closing: exports for tests, then shows the panel.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  Object.assign(window.__xrvp, { loadInter, MODES, guessMode, listVideos, pickVideo, findSiteVRButton, youTubeFormat, createRenderer, mul, trs, hitPanel, panelMatrix, beamMatrix, drawMenu, menuTarget, MENU_W, MENU_H, drawSheet, sheetTarget, SHEETS, drawCallout, labelRows, inFront, anchored, followHead, poseMatrix, CALLOUT_W, CALLOUT_H, drawToast, TOAST_W, TOAST_H, pictureFormat, makeTrouble, CONTROLS, controlsOf, CONTROL_PARTS, HELPER_ACTIONS, HELP_SECTIONS, stickRepeat, skipStep, HELP_ROWS, lookAtFrame, sampleLooks, pictureLayout, formatOrder, makeReadable, makeVRLog, makeCaptions, captionText, captionMatrix, bestQuality, keepBestQuality, watchPlayer, reloadInPlace, mayRecover, makeSteadyStart, controllerModels, CONTROLLER_PARTS, fromAim, loadController, BUTTONS, sheetItems, enterVR, vrActive: () => active });
  // Not on the app's own home page: it has no video to cast, and the panel would cover it.
  const appHome = location.protocol === 'file:' && /\/start\.html$/i.test(location.pathname);
  if (!window.__xrvpNoPanel && !appHome) buildPanel();
  skipAds();
})();
