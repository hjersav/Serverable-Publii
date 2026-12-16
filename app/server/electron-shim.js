'use strict';

/**
 * Minimal Electron API substitute for the Publii backend.
 * Everything the backend actually uses in server mode is covered here.
 */
const fs = require('fs-extra');
const IpcBus = require('./ipc-bus.js');
const { electronApp } = require('./config.js');

function noopWindow () {
    // events/site.js calls setProgressBar() in a progress helper; everything
    // else is defensive so unexpected calls never take the server down.
    return new Proxy({}, {
        get (target, prop) {
            if (prop === 'id') return 0;
            if (prop === 'webContents') return noopWindow();
            if (prop === 'isDestroyed') return () => false;
            if (prop === 'isMinimized') return () => false;
            if (prop === 'bounds') return { x: 0, y: 0, width: 0, height: 0 };
            return () => {};
        }
    });
}

class MenuStub {
    static buildFromTemplate () { return new MenuStub(); }
    static setApplicationMenu () {}
    popup () {}
    closePopup () {}
    append () { return new MenuItemStub(); }
    insert () { return new MenuItemStub(); }
}

class MenuItemStub {
    constructor (options = {}) { Object.assign(this, options); }
}

module.exports = {
    app: electronApp,
    ipcMain: IpcBus,

    shell: {
        async trashItem (target) {
            await fs.remove(target);
        },
        async openExternal () {},
        async openPath () { return ''; },
        showItemInFolder () {}
    },

    dialog: {
        showErrorBox (title, message) {
            console.error('[Publii dialog] ' + title + ' — ' + String(message).replace(/\n/g, ' | '));
        }
    },

    screen: {
        getAllDisplays () {
            return [{
                bounds: { x: 0, y: 0, width: 1920, height: 1080 },
                workArea: { x: 0, y: 0, width: 1920, height: 1080 },
                workAreaSize: { width: 1920, height: 1080 },
                scaleFactor: 1
            }];
        },
        getPrimaryDisplay () {
            return this.getAllDisplays()[0];
        }
    },

    nativeTheme: {
        shouldUseDarkColors: false,
        themeSource: 'system',
        on () {},
        off () {},
        removeListener () {}
    },

    BrowserWindow: {
        getAllWindows: () => [],
        fromWebContents: () => noopWindow(),
        fromBrowserView: () => noopWindow()
    },

    webContents: {
        getAllWebContents: () => []
    },

    Menu: MenuStub,
    MenuItem: MenuItemStub,

    session: {
        defaultSession: {
            availableSpellCheckerLanguages: ['en-US'],
            setSpellCheckerLanguages () {}
        }
    },

    net: {
        request () {
            throw new Error('Electron net is unavailable in web mode');
        }
    },

    clipboard: {
        readText: () => '',
        writeText () {}
    }
};
