const fs = require('node:fs');
const path = require('node:path');
const source = process.argv[2];
if (!source) throw new Error('Pass installed Pi docs/settings.md');
let group = '';
const fields = [];
for (const line of fs.readFileSync(source, 'utf8').split('\n')) {
  if (line.startsWith('## ')) group = line.slice(3);
  if (!line.startsWith('| `')) continue;
  const cells = line.replace(/\\\|/g, '∣').split('|').slice(1, -1).map(cell => cell.trim().replace(/∣/g, '|'));
  const [name, type, defaultValue, description] = cells.map(cell => cell.replace(/`/g, ''));
  if (!name || !type || !description) continue;
  const options = [...type.matchAll(/"([^"]+)"/g)].map(match => match[1]);
  fields.push({ name, group, type, defaultValue, description, options });
}
fs.writeFileSync(path.join(__dirname, 'pi-settings-schema.json'), JSON.stringify(fields, null, 2) + '\n');
console.log(`Generated ${fields.length} documented Pi settings`);
