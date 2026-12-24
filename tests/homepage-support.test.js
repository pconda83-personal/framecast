// Getting help must not need a GitHub account: the homepage's contact section is email first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'site', 'index.html'), 'utf8');
const contact = html.split('<section id="contact">')[1].split('</section>')[0];
const MAIL = 'support@framecastvr.com';

test('support is by email: a button, the address in plain sight, and GitHub only as a choice', () => {
  const links = [...contact.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  assert.ok(links[0].startsWith('mailto:' + MAIL + '?'), links[0]);
  assert.ok(contact.includes(`id="supportmail">${MAIL}<`));
  assert.equal(links.filter(l => l.includes('github.com')).length, 1);
  assert.doesNotMatch(contact, /GitHub account is all you need/);
  assert.match(
    contact,
    /public to-do list on GitHub[^<]*without your name, email address/,
    'people are told what may be made public',
  );
  assert.match(contact, /Error details from the app may be included/);
});

test('on phones the support card is one column', () => {
  const phone = html.slice(html.indexOf('/* phones */')).split('@media (prefers-reduced-motion')[0];
  assert.match(phone, /\.support[^{\n]*\{ grid-template-columns: 1fr; \}/);
});

// Runs the page's own Copy address code on stand-in buttons.
function pressCopy(clipboard) {
  const code = html.slice(html.indexOf("document.getElementById('copymail')"), html.lastIndexOf('</script>'));
  const button = {
      textContent: 'Copy address',
      addEventListener(t, fn) {
        this.click = fn;
      },
    },
    mail = { textContent: MAIL },
    selected = [];
  vm.runInNewContext(code, {
    document: { getElementById: id => (id === 'copymail' ? button : mail) },
    navigator: { clipboard },
    setTimeout() {},
    getSelection: () => ({ selectAllChildren: el => selected.push(el) }),
  });
  return button.click({ currentTarget: button }).then(() => ({ button, mail, selected }));
}

test('Copy address copies it, or selects it when the browser refuses', async () => {
  const copied = [];
  assert.equal(
    (
      await pressCopy({
        writeText: async t => {
          copied.push(t);
        },
      })
    ).button.textContent,
    'Copied',
  );
  assert.deepEqual(copied, [MAIL]);
  const refused = await pressCopy({
    writeText: async () => {
      throw new Error('no');
    },
  });
  assert.deepEqual(refused.selected, [refused.mail]);
  assert.equal(refused.button.textContent, 'Press Ctrl+C');
});
