// Tells the web app it is running as the installed desktop app (see mobile/src/shell.ts).
// Saving files needs no help here: a page's own download lands in the Downloads folder.
const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('wavfwdShell', { platform: 'desktop' });
