// See back.html. The address after # is the page to go back to.
chrome.runtime.sendMessage({ type: 'back', url: decodeURIComponent(location.hash.slice(1)) });
