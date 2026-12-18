const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "mymailDesktop",
  Object.freeze({
    getPreferences: () => ipcRenderer.invoke("desktop:get-preferences"),
    setPreferences: (patch) =>
      ipcRenderer.invoke("desktop:set-preferences", patch),
    showReminder(reminder) {
      ipcRenderer.send("desktop:reminder", reminder);
    },
    onCompose(callback) {
      const listener = () => callback();
      ipcRenderer.on("desktop:compose", listener);
      return () => ipcRenderer.removeListener("desktop:compose", listener);
    },
  }),
);
