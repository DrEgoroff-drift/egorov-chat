const assert = require('node:assert/strict');
const { test } = require('node:test');

const luminance = rgb => rgb.split(' ').map(Number).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((n,c,i)=>n+c*[.2126,.7152,.0722][i],0);
const contrast = (a,b) => { const x=luminance(a), y=luminance(b); return (Math.max(x,y)+.05)/(Math.min(x,y)+.05); };

test('accent preferences normalize HEX and never share a choice across tones', async () => {
  const {normalizeHex, readAccentChoices, accentPalette, accentTone} = await import('../ui/src/accents.js');
  const {skins} = await import('../ui/src/skins.js');
  assert.equal(normalizeHex(' #A9F '), '#aa99ff');
  assert.equal(normalizeHex('red'), null);
  assert.equal(normalizeHex('123456;'), null);
  assert.deepEqual(readAccentChoices({getItem:()=>'{'}), {dark:'theme', light:'theme'});
  const choices = readAccentChoices({getItem:()=>JSON.stringify({dark:'lilac',light:'#ce9'})});
  assert.deepEqual(choices,{dark:'lilac',light:'#ccee99'});
  const [dark, light] = ['black','white'].map(id=>skins.find(skin=>skin.id===id));
  assert.equal(accentPalette(dark,choices[accentTone(dark)]).color,'#c9adff');
  assert.equal(accentPalette(light,choices[accentTone(light)]).color,'#ccee99');
});

test('highlighting and action labels stay readable even with low-contrast custom colors', async () => {
  const {accentPalette, accentPresets} = await import('../ui/src/accents.js');
  const {skins} = await import('../ui/src/skins.js');
  for (const skin of skins) for (const choice of ['theme','#000000','#ffffff','#777777',...accentPresets.map(p=>p.id)]) {
    const {vars} = accentPalette(skin,choice);
    for (const [key, value] of Object.entries(vars).filter(([key])=>key.startsWith('--pi-syntax-'))) {
      assert(contrast(value,skin.vars['--surface-code-body']) >= 4.5, `${skin.id} ${choice} ${key}`);
    }
    assert(contrast(vars['--pi-accent-fill'],vars['--pi-accent-ink']) >= 4.5, `${skin.id} ${choice} button`);
    for (const surface of ['--surface-code-body','--surface-code','--surface-user-message']) {
      assert(contrast(vars['--link'],skin.vars[surface]) >= 4.5, `${skin.id} ${choice} ${surface}`);
    }
  }
});
