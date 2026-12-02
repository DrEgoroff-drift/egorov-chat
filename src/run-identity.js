/** Match a run to new entries on its active branch, never by prompt text.
 * Pi's message_end has no entry ID; entry_appended is for extension metadata.
 * Capture this boundary before prompt, then resolve from get_entries after persistence.
 */
function createRunIdentity({ entries = [] } = {}) {
  const previous = new Set(entries.map(entry => entry.id));
  function freshEntries({ entries = [], leafId } = {}) {
      const indexed = new Map(entries.filter(entry => entry.id && entry.type !== 'session').map(entry => [entry.id, entry]));
      const visited = new Set();
      let current = leafId === undefined ? entries.at(-1)?.id : leafId;
      const ids = [];
      while (current && indexed.has(current) && !previous.has(current) && !visited.has(current)) {
        visited.add(current);
        const entry = indexed.get(current);
        ids.push(entry);
        current = entry.parentId;
      }
      return ids.reverse();
  }
  const users = data => freshEntries(data).filter(e=>e.type==='message'&&e.message?.role==='user').map(e=>e.id);
  return {
    freshEntries,
    resolve(data, newest = false) { return users(data).at(newest ? -1 : 0) || null; },
    userAt(data, turn) { return users(data)[turn - 1] || null; },
  };
}
module.exports = { createRunIdentity };
