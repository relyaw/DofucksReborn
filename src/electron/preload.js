const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dofucksStartup', {
    onProgress(callback) {
        ipcRenderer.on('loadingData', (_event, data) => callback(data));
    },
    onError(callback) {
        ipcRenderer.on('error', (_event, message) => callback(message));
    }
});

contextBridge.exposeInMainWorld('dofucksAuth', {
    openRegistration(profile) {
        return ipcRenderer.invoke('open-registration', profile);
    },
    openWebAuth(url) {
        return ipcRenderer.invoke('open-web-auth', url);
    },
    onStatus(callback) {
        const listener = (_event, status) => callback(status);
        ipcRenderer.on('auth-status', listener);
        return () => {
            ipcRenderer.removeListener('auth-status', listener);
        };
    }
});
