// Cast here: carries the questions of Framecast's player (player.js, in this page) to the extension
// and the answers back. It runs beside the page (an isolated world), so the page's own scripts can't
// change it. Restarting the browser asks you first: a site's script could ask for it too.
// The extension then asks the app, which answers only a short list (app/instance.js CAST_HERE_ACTIONS).
addEventListener('message', async e => {
  const d = e.data;
  if (e.source !== window || !d || d.source !== 'framecast-player') return;
  if (
    d.action === 'restartbrowser' &&
    !confirm('Restart your browser? Your tabs open again, but anything you typed and haven’t sent is lost.')
  )
    return answer(d.id, null);
  let result = null;
  try {
    result = await chrome.runtime.sendMessage({ type: 'ask', action: String(d.action), arg: d.arg });
  } catch {
    /* the extension was reloaded */
  }
  answer(d.id, result);
});
// The extension asks whether this page can still reach it (after an extension update, an open page can't).
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m && m.type === 'there') reply(true);
});
function answer(id, result) {
  postMessage({ source: 'framecast-relay', id, result }, location.origin);
}
