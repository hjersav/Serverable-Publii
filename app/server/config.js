'use strict';

/**
 * Shared runtime configuration for the headless (web) server.
 * No Electron dependency.
 */
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..'); // app/
const PORT = parseInt(process.env.PORT || '8080', 10);
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || ('http://localhost:' + PORT)).replace(/\/+$/, '');
const DATA_DIR = path.resolve(process.env.PUBLII_DATA_DIR || path.join(ROOT, '..', 'data'));
const APP_DIR = path.join(DATA_DIR, 'Publii');
const CONFIG_DIR = path.join(APP_DIR, 'config');
const LOGS_DIR = path.join(APP_DIR, 'logs');
const UPLOADS_DIR = path.join(APP_DIR, 'uploads-tmp');
const SESSION_SECRET = process.env.SESSION_SECRET || 'publii-local-dev-secret-change-me';

if (process.env.NODE_ENV === 'production' && SESSION_SECRET === 'publii-local-dev-secret-change-me') {
    console.warn('[publii-web] WARNING: SESSION_SECRET is not set; using the development default.');
}

/**
 * The fake Electron `app` object expects getPath('documents') to be the
 * parent of the Publii data folder (desktop: ~/Documents + "Publii").
 */
const electronApp = {
    appDir: APP_DIR,
    sitesDir: null,
    getPath (name) {
        if (name === 'documents') {
            return DATA_DIR;
        }
        if (name === 'logs') {
            if (!fs.existsSync(LOGS_DIR)) {
                fs.mkdirSync(LOGS_DIR, { recursive: true });
            }
            return LOGS_DIR;
        }
        if (name === 'userData') {
            return CONFIG_DIR;
        }
        return DATA_DIR;
    },
    getName () { return 'Publii'; },
    getVersion () { return '0.48.4'; },
    isPackaged: true,
    quit () {
        console.log('[publii-web] app.quit() requested (server keeps running)');
    },
    on () {},
    once () {},
    off () {},
    removeListener () {}
};

module.exports = {
    ROOT,
    PORT,
    PUBLIC_ORIGIN,
    DATA_DIR,
    APP_DIR,
    CONFIG_DIR,
    LOGS_DIR,
    UPLOADS_DIR,
    SESSION_SECRET,
    DIST_DIR: path.join(ROOT, 'dist'),
    electronApp
};
