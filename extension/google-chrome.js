// Framecast supports Google Chrome only. Edge, Brave and others can install the extension too, but nobody has tested
// them with a headset, so there the button opens the welcome page, which says so (background.js, welcome.js).
// eslint-disable-next-line no-unused-vars
const inGoogleChrome = () => !!navigator.userAgentData?.brands.some(b => b.brand.startsWith('Google Chrome'));
