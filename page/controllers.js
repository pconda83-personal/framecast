// page/controllers.js: your controllers, drawn in VR so you always see where your hands are.
// One part of the page script: page/index.js joins the parts, in order, into one function.

  // ---------- Controllers ----------
  // Chrome doesn't draw controllers in VR; the page has to. This is a simple model made of shaded
  // boxes: a body along the pointing direction, a handle under it, a thumbstick on top and a trigger
  // underneath, in the app's colours. It follows each controller's pointing pose (targetRaySpace),
  // whose -Z axis points where the beam goes, so the body lies behind the beam's start, in your hand.
  // Shown all the time (not in Passthrough, where you see the real ones); the pinned labels
  // (Help → Pin on controllers) float just above it.

  // Each part: where it sits (metres, in the pointing pose: x right, y up, -z forward), its size, colour.
  const CONTROLLER_PARTS = [
    { at: [0, -0.012, 0.055], size: [0.038, 0.03, 0.12], color: [0.17, 0.18, 0.21, 1] },    // body
    { at: [0, -0.06, 0.1], size: [0.034, 0.08, 0.036], color: [0.13, 0.14, 0.16, 1] },      // handle
    { at: [0, 0.006, 0.035], size: [0.017, 0.008, 0.017], color: [0.15, 0.39, 0.92, 1] },   // thumbstick (the app's blue)
    { at: [0, -0.033, 0.018], size: [0.012, 0.018, 0.02], color: [0.35, 0.37, 0.42, 1] },   // trigger
  ];

  // The parts to draw for one controller, from its pointing pose matrix: [{ m, color }].
  function controllerModels(pose) {
    return CONTROLLER_PARTS.map(p => ({ m: mul(pose, trs(...p.at, ...p.size)), color: p.color }));
  }
