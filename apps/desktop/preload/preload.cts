// The sandboxed Electron preload exposes a limited CommonJS require.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const electron: typeof import("electron") = require("electron");
const { contextBridge, ipcRenderer } = electron;
import type {
  Progress,
  RuntimeBridge,
} from "../../../packages/runtime/src/contracts.js";

const bridge: RuntimeBridge = {
  invoke: (request) => ipcRenderer.invoke("runtime:request", request),
  subscribe: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, event: Progress) =>
      callback(event);
    ipcRenderer.on("runtime:progress", listener);
    return () => ipcRenderer.removeListener("runtime:progress", listener);
  },
};
contextBridge.exposeInMainWorld("unchud", bridge);

const career: import("../../../packages/career/src/contracts.js").CareerBridge =
  {
    invoke: (request) => ipcRenderer.invoke("career:request", request),
  };
contextBridge.exposeInMainWorld("unchudCareer", career);
