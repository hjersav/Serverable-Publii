'use strict';

/**
 * The subset of handlers originally registered by Electron's app/main.js
 * that still make sense in a browser. Native dialogs/window controls are
 * replaced in the browser shim or by HTTP upload routes.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const normalizePath = require('normalize-path');
const bus = require('./ipc-bus.js');
const createSlug = require('../back-end/helpers/slug.js');
const { DATA_DIR } = require('./config.js');

function install (appInstance) {
    bus.handle('publii-native-exists-sync', (event, pathToCheck) => fs.existsSync(pathToCheck));
    bus.handle('publii-native-md5', (event, value) => crypto.createHash('md5').update(String(value)).digest('hex'));
    bus.handle('publii-native-normalize-path', (event, value) => normalizePath(String(value)));
    bus.handle('app-main-process-create-slug', (event, input) => createSlug(String(input || '')));
    bus.handle('app-main-process-is-osx11-or-higher', () => false);
    bus.handle('publii-get-spellchecker-language', () => 'en-US');
    bus.handle('app-main-get-spellchecker-languages', () => ['en-US']);
    bus.on('publii-set-spellchecker-language', () => {});
    bus.on('app-menu-state', () => {});

    bus.handle('app-main-load-language', (event, lang, type) => {
        if (typeof lang !== 'string' || lang.length === 0 || lang === '.' || lang === '..' ||
            lang.startsWith('.') || !/^[a-zA-Z0-9\-_.]+$/.test(lang)) {
            return false;
        }
        if (type !== 'default' && type !== 'installed') return false;

        try {
            appInstance.loadLanguage(lang, type);
            let languageChanged = false;

            if (!appInstance.languageLoadingError) {
                languageChanged = appInstance.setLanguage(lang, type);
            }

            const result = {
                languageChanged,
                lang: appInstance.currentLanguageName,
                type: appInstance.currentLanguageType,
                translations: appInstance.currentLanguageTranslations,
                momentLocale: appInstance.currentLanguageMomentLocale,
                wysiwygTranslation: appInstance.currentWysiwygTranslation,
                languageLoadingError: appInstance.languageLoadingError
            };

            if (languageChanged) {
                appInstance.windowManager.broadcast('app-language-updated', result, event.sender.id);
            }

            return result;
        } catch (error) {
            console.error('[main-handlers] load language failed:', error);
            return false;
        }
    });

    // Themes and UI zoom are handled by CSS in the browser.
    bus.handle('app-theme-mode:set-light', () => {});
    bus.handle('app-theme-mode:set-dark', () => {});
    bus.handle('app-theme-mode:set-system', () => {});
    bus.handle('app-theme-mode:get-theme', () => 'default');
    bus.handle('app-main-webview-search-find-in-page', () => {});
    bus.handle('app-main-webview-search-stop-find-in-page', () => {});
    bus.handle('app-window:minimize', () => {});
    bus.handle('app-window:maximize', () => {});
    bus.handle('app-window:unmaximize', () => {});
    bus.handle('app-window:close', () => {});

    // Browser folder picker backing DirSelect.vue: list directories only.
    // The shim renders the list and pushes `app-directory-selected` on confirm.
    bus.handle('app-web-browse-dirs', (event, request) => {
        let target = typeof request === 'string' ? request : (request && request.path);
        if (!target) target = DATA_DIR;
        try {
            target = decodeURIComponent(String(target));
        } catch (error) {
            // Value was already decoded by the transport.
        }

        const resolved = path.resolve(target);
        try {
            if (!fs.statSync(resolved).isDirectory()) return { error: 'Not a directory' };
            const dirs = fs.readdirSync(resolved, { withFileTypes: true })
                .filter(entry => entry.isDirectory() && !entry.name.startsWith('.'))
                .map(entry => entry.name)
                .sort((a, b) => a.localeCompare(b));
            return { path: resolved, parent: path.dirname(resolved), dirs };
        } catch (error) {
            return { error: error.message };
        }
    });

    // Replaced by browser file inputs + POST /api/upload (Phase 3).
    bus.handle('app-main-process-select-directory', () => undefined);
    bus.handle('app-main-process-select-file', () => undefined);
    bus.handle('app-main-process-select-files', () => undefined);
}

module.exports = { install };
