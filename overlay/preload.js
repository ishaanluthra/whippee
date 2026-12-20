const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('whippee', {
  handle: h => ipcRenderer.send('handle', h),
  grab: g => ipcRenderer.send('grab', g),
  cracked: data => ipcRenderer.send('cracked', data),
  log: line => ipcRenderer.send('log', line),
  on: (channel, fn) => ipcRenderer.on(channel, (_e, data) => fn(data)),
})
