'use strict';

/**
 * Map `require('electron')` from the Publii backend to our headless shim.
 * Must be required before app/back-end/app.js (or any events/*.js).
 */
const Module = require('module');
const path = require('path');

const APP_ROOT = path.join(__dirname, '..');
const SHIM = require.resolve('./electron-shim.js');
const originalResolve = Module._resolveFilename;

Module._resolveFilename = function (request, parent, isMain, options) {
    if (request === 'electron' && parent && typeof parent.filename === 'string' && parent.filename.startsWith(APP_ROOT)) {
        return SHIM;
    }
    return originalResolve.call(this, request, parent, isMain, options);
};
