// report.html: the filled-in email to support. A file of its own, because Chrome runs no scripts written inside an extension's pages.
const $ = id => document.getElementById(id),
  to = $('address').textContent;
const sent = new URLSearchParams(location.hash.slice(1));
const subject = sent.get('subject') || 'Framecast';
$('message').value = sent.get('body') || '';
if (sent.get('kind') === 'question') $('title').textContent = 'Ask or suggest';
if (sent.get('attach')) {
  $('attachname').textContent = sent.get('attach');
  $('attach').hidden = false;
}
history.replaceState(null, '', location.pathname); // the message doesn't stay in the address bar

// Long addresses don't open (Windows stops at about 2,000 characters, Gmail at about 8,000): cut the end, and say so.
const CUT = '\n(cut to fit)';
function fit(make, max) {
  const text = $('message').value;
  if (make(text).length <= max) return { url: make(text), cut: false };
  let low = 0,
    high = text.length;
  while (low < high) {
    const n = Math.ceil((low + high) / 2);
    if (make([...text].slice(0, n).join('') + CUT).length <= max) low = n;
    else high = n - 1;
  }
  return { url: make([...text].slice(0, low).join('') + CUT), cut: true };
}
const e = encodeURIComponent;
const LINKS = {
  gmail: [text => `https://mail.google.com/mail/?view=cm&fs=1&to=${e(to)}&su=${e(subject)}&body=${e(text)}`, 7000],
  mailapp: [text => `mailto:${to}?subject=${e(subject)}&body=${e(text.replace(/\n/g, '\r\n'))}`, 1900],
};
for (const id of Object.keys(LINKS))
  $(id).addEventListener('click', () => {
    const { url, cut } = fit(...LINKS[id]);
    $(id).href = url;
    $('said').textContent =
      'Now press Send in your email. Thank you!' +
      (cut ? ' The end was cut to fit: use Copy message to send all of it.' : '');
  });
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('message').value);
    $('said').textContent = `Copied. Paste it into an email to ${to}.`;
  } catch {
    $('message').select();
    $('said').textContent = `Press Ctrl+C to copy, then paste it into an email to ${to}.`;
  }
});
