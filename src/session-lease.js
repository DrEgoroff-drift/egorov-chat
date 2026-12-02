const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const busy = () => Object.assign(Error('Этот диалог уже открыт на запись в другом процессе Egorov Chat.'), { code: 'SESSION_LEASE_BUSY' });

function sharedSessionLease(sessionsRoot) {
  const folder = path.join(sessionsRoot, '.egorov-writers-v1');
  function acquire(id) {
    if (!id || id === 'new') return () => {};
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const target = path.join(folder, createHash('sha256').update(id).digest('hex'));
    const owner = `${process.pid}-${randomUUID()}`;
    const staging = fs.mkdtempSync(path.join(folder, '.claim-'));
    try {
      fs.writeFileSync(path.join(staging, owner), '', { flag: 'wx', mode: 0o600 });
      // Rename can replace an empty directory, but cannot replace an occupied one.
      const publish = () => {
        try { fs.renameSync(staging, target); return true; }
        catch (e) { if (e.code !== 'EEXIST' && e.code !== 'ENOTEMPTY') throw e; return false; }
      };
      if (!publish()) {
        let names;
        try { names = fs.readdirSync(target); }
        catch (e) { if (e.code !== 'ENOENT') throw e; names = []; }
        if (names.length > 1 || (names.length === 1 && !/^[1-9]\d*-[\da-f-]{36}$/.test(names[0]))) throw busy();
        if (names.length === 1) {
          const pid = Number(names[0].split('-')[0]);
          let dead = false;
          try { process.kill(pid, 0); }
          catch (e) { if (e.code === 'ESRCH') dead = true; }
          if (!dead) throw busy();
          // Unique owner names prevent two stale-recovery callers from removing a successor.
          try { fs.unlinkSync(path.join(target, names[0])); }
          catch (e) { if (e.code !== 'ENOENT') throw e; }
        }
        if (!publish()) throw busy();
      }
    } finally { fs.rmSync(staging, { recursive: true, force: true }); }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      try {
        fs.unlinkSync(path.join(target, owner));
        fs.rmdirSync(target);
      } catch (e) {
        if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(e.code)) throw e;
      }
    };
  }
  return acquire;
}
module.exports = { sharedSessionLease };
