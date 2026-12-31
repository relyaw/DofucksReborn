const { BrowserWindow } = require('electron');

function createAuthWindow(parent, attempt) {
    return new BrowserWindow({
        parent,
        modal: true,
        title: 'Ankama Connect',
        width: 1000,
        height: 760,
        autoHideMenuBar: true,

        webPreferences: {
            partition: `game-auth-page-${attempt}`,
            preload: undefined,
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true,
            webSecurity: true,
            webviewTag: false
        }
    });
}

module.exports = { createAuthWindow };