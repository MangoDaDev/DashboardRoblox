'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = new Set(['projects:all', 'project:update', 'scan:state', 'log:update', 'autosync:status', 'rojo:projects', 'rojo:serve', 'rojo:log', 'places:update', 'config:update', 'create:progress', 'icons:custom', 'update:status', 'tasks:update', 'ui:closeEverything']);

contextBridge.exposeInMainWorld('hub', {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, fn) => {
    if (!EVENTS.has(channel)) throw new Error('Unknown event ' + channel);
    const h = (_e, data) => fn(data);
    ipcRenderer.on(channel, h);
    return () => ipcRenderer.removeListener(channel, h);
  },
});
