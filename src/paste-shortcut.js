// macOS normally maps Control-V to a text navigation command. Route both
// paste chords through Chromium so selection, undo and ClipboardEvent stay native.
function installPasteShortcut(contents, platform = process.platform) {
  if (platform !== 'darwin') return;
  contents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.code !== 'KeyV' || input.shift || input.alt || input.isComposing || input.control === input.meta) return;
    event.preventDefault();
    if (!input.isAutoRepeat) contents.paste();
  });
}

module.exports = { installPasteShortcut };
