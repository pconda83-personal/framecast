// The VR renderer copies each video frame into the headset's picture. Chrome allows that for a video
// from another site only if that site sends a permission header (CORS), which most video hosts
// don't. So the app adds it, narrowly: only to video downloads (not pages, scripts or data), and only
// when the page you opened yourself asked for them (not ads or other sites embedded in it).
async function allowVideoReading(browser) {
  const tops = new Set();
  const originOf = u => {
    try {
      const x = new URL(u);
      return x.protocol === 'file:' ? 'null' : x.origin;
    } catch {
      return '';
    }
  };
  const refresh = async () => {
    const pages = await browser.pages().catch(() => []);
    tops.clear();
    for (const p of pages) tops.add(originOf(p.url()));
  };
  browser.on('targetchanged', refresh);
  browser.on('targetcreated', refresh);
  browser.on('targetdestroyed', refresh);
  await refresh();
  const cdp = await browser.target().createCDPSession();
  const pass = id =>
    cdp
      .send('Fetch.continueResponse', { requestId: id })
      .catch(() => cdp.send('Fetch.continueRequest', { requestId: id }).catch(() => {}));
  cdp.on('Fetch.requestPaused', e => {
    const headers = (e.request && e.request.headers) || {};
    const origin = Object.keys(headers)
      .filter(k => k.toLowerCase() === 'origin')
      .map(k => headers[k])[0];
    if (!origin || !tops.has(origin) || !e.responseStatusCode) return pass(e.requestId);
    const h = (e.responseHeaders || [])
      .filter(x => !/^access-control-allow-(origin|credentials)$/i.test(x.name))
      .concat([
        { name: 'Access-Control-Allow-Origin', value: origin },
        { name: 'Access-Control-Allow-Credentials', value: 'true' },
      ]);
    cdp
      .send('Fetch.continueResponse', {
        requestId: e.requestId,
        responseCode: e.responseStatusCode,
        responseHeaders: h,
      })
      .catch(() => pass(e.requestId));
  });
  await cdp.send('Fetch.enable', { patterns: [{ resourceType: 'Media', requestStage: 'Response' }] });
}

module.exports = { allowVideoReading };
