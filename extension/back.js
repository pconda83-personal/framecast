// See back.html. The page to go back to is after #; why it came back is ?why=.
chrome.runtime.sendMessage({
  type: 'back',
  url: decodeURIComponent(location.hash.slice(1)),
  why: new URLSearchParams(location.search).get('why') || 'robot',
  ref: new URLSearchParams(location.search).get('ref') || undefined,
}); // the app's click reference, for the logs
