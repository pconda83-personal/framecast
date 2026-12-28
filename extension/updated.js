// See updated.html. The folder's own manifest.json says whether there is anything new to read.
fetch(chrome.runtime.getURL('manifest.json'))
  .then(r => r.json())
  .then(({ version }) => (version === chrome.runtime.getManifest().version ? window.close() : chrome.runtime.reload()));
