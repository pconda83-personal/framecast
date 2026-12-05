// page/end.js: the closing: exports for tests, then shows the panel.
// One part of the page script: page/index.js joins the parts, in order, into one function.
  Object.assign(window.__xrvp, { loadInter, MODES, guessMode, youTubeFormat, createRenderer, mul, trs, hitPanel, panelMatrix, beamMatrix, drawMenu, menuTarget, MENU_W, MENU_H, drawHelp, helpPanel, helpTarget, drawSheet, sheetTarget, SHEETS, drawLabel, LABEL_W, LABEL_H, controllerLines, HELP_W, HELP_H, HELP_ROWS, lookAtFrame, sampleLooks, pictureLayout, formatOrder, makeReadable, makeVRLog, makeCaptions, captionText, captionMatrix, bestQuality, keepBestQuality, watchPlayer, mayRecover, makeSteadyStart, controllerModels, CONTROLLER_PARTS, fromAim, loadController, BUTTONS, sheetItems, enterVR, vrActive: () => active });
  if (!window.__xrvpNoPanel) buildPanel();
  skipAds();
})();
