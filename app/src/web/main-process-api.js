/* globals window, document, WebSocket, fetch, navigator */
'use strict';

/**
 * Browser replacement for Electron's app-preload.js.
 * Provides the identical `window.mainProcessAPI` surface over WebSocket.
 * The desktop preload wins when both are present (Electron still works).
 */
(function () {
    if (window.mainProcessAPI) return;

    const SEND_CHANNELS = [
        'app-save-color-theme','app-config-save','app-sites-location-retry','app-backup-set-location',
        'app-theme-upload','app-author-save','app-author-cancel','app-authors-load','app-author-delete',
        'app-backups-list-load','app-backup-remove','app-backup-rename','app-backup-create','app-backup-restore',
        'app-site-reload','app-site-css-load','app-site-css-save','app-site-config-save','app-site-theme-remove',
        'app-site-check-website-to-restore','app-site-check-website-catalog-availability',
        'app-site-restore-from-backup','app-site-remove-temporary-backup-files','app-site-restore-from-backup',
        'app-file-manager-list','app-file-manager-delete','app-file-manager-create','app-file-manager-upload',
        'app-log-files-load','app-log-file-load','app-menu-update','publii-set-spellchecker-language',
        'app-post-load','app-post-save','app-post-cancel','app-page-load','app-page-save','app-page-cancel',
        'app-pages-hierarchy-load','app-pages-hierarchy-save','app-image-upload','app-image-upload-remove',
        'app-post-delete','app-post-duplicate','app-post-status-change','app-page-delete','app-page-duplicate',
        'app-page-status-change','app-site-regenerate-thumbnails','app-site-abort-regenerate-thumbnails',
        'app-preview-render','app-deploy-test','app-site-regenerate-thumbnails-required','app-site-switch',
        'app-site-create','app-site-clone','app-site-delete','app-license-accept','app-deploy-render-abort',
        'app-deploy-abort','app-deploy-continue','app-deploy-render','app-deploy-upload','app-sync-is-done',
        'app-tag-save','app-tag-cancel','app-tags-load','app-tags-status-change','app-tag-delete',
        'app-site-theme-config-save','app-theme-delete','app-notifications-retrieve','app-wxr-check','app-wxr-import',
        'app-language-upload','app-language-delete','app-plugin-upload','app-plugin-delete',
        'app-site-get-plugins-state','app-site-plugin-activate','app-site-plugin-deactivate',
        'app-site-get-plugin-config','app-site-save-plugin-config','app-site-plugin-settings-close','app-close',
        'app-set-ui-zoom-level','app-set-notifications-center-state','app-get-notifications-file',
        'app-pages-hierarchy-update','app-focus-window-with-site','app-focus-window-with-view','app-view-unlock',
        'app-window-close-confirmed','app-menu-state'
    ];

    const RECEIVE_CHANNELS = [
        'app-data-loaded','app-deploy-render-error','app-theme-mode:changed','app-theme-updated','app-files-selected',
        'app-site-regenerate-thumbnails-progress','app-site-regenerate-thumbnails-success',
        'app-site-regenerate-thumbnails-error','app-rendering-progress','app-deploy-rendered',
        'app-connection-in-progress','app-connection-error','app-connection-success','app-uploading-progress',
        'app-wxr-import-progress','app-show-search-form','block-editor-undo','block-editor-redo',
        'app-menu-command','app-sites-updated','app-config-updated','app-extensions-updated',
        'app-language-updated','app-local-preview-updated','app-local-preview-files-changed','no-remote-files',
        'app-web-open-url','app-web-site-busy'
    ];

    const RECEIVE_ONCE_CHANNELS = [
        'app-config-saved','app-sites-location-retried','app-file-selected','app-theme-uploaded','app-author-saved',
        'app-authors-loaded','app-author-deleted','app-backups-list-loaded','app-backup-removed','app-backup-renamed',
        'app-backup-created','app-backup-restored','app-site-reloaded','app-site-css-loaded','app-site-css-saved',
        'app-site-config-saved','app-site-theme-removed','app-site-backup-checked','app-site-restored-from-backup',
        'app-site-website-catalog-availability-checked','app-site-restored-from-backup','app-file-manager-listed',
        'app-file-manager-deleted','app-file-manager-created','app-file-manager-uploaded','app-log-files-loaded',
        'app-log-file-loaded','app-post-loaded','app-post-saved','app-post-deleted','app-post-duplicated',
        'app-post-status-changed','app-page-loaded','app-page-saved','app-page-deleted','app-page-duplicated',
        'app-page-status-changed','app-pages-hierarchy-loaded','app-site-regenerate-thumbnails-error',
        'app-site-regenerate-thumbnails-success','app-preview-rendered','app-preview-render-error',
        'app-deploy-test-success','app-deploy-test-write-error','app-deploy-test-error',
        'app-site-regenerate-thumbnails-required-status','app-site-switched','app-site-creation-error',
        'app-site-creation-duplicate','app-site-creation-db-error','app-site-created','app-site-cloned',
        'app-site-deleted','app-license-accepted','app-deploy-aborted','app-deploy-uploaded',
        'app-sync-is-done-saved','app-tag-saved','app-tags-loaded','app-tags-status-changed','app-tag-deleted',
        'app-site-theme-config-saved','app-theme-deleted','app-notifications-retrieved','app-wxr-imported',
        'app-wxr-checked','app-directory-selected','app-image-uploaded','app-files-selected',
        'app-language-uploaded','app-language-deleted','app-plugin-uploaded','app-plugin-deleted',
        'app-site-plugin-config-saved','app-site-plugins-state-loaded','app-site-plugin-activated',
        'app-site-plugin-deactivated','app-site-get-plugin-config-retrieved'
    ];

    const STOP_RECEIVE_CHANNELS = [
        'app-preview-render-error','app-connection-error','app-wxr-imported','app-wxr-import-progress'
    ];

    const STOP_RECEIVE_ALL_CHANNELS = [
        'app-license-accepted','app-files-selected','app-site-regenerate-thumbnails-error',
        'app-site-regenerate-thumbnails-progress','app-site-regenerate-thumbnails-success',
        'app-preview-render-error','app-rendering-progress','app-site-created','app-site-creation-duplicate',
        'app-site-creation-db-error','app-site-creation-error','app-connection-error','app-show-search-form',
        'block-editor-undo','block-editor-redo','app-menu-command','app-sites-updated','app-config-updated',
        'app-extensions-updated','app-language-updated','app-local-preview-updated','app-local-preview-files-changed'
    ];

    const INVOKE_COMMANDS = [
        'app-theme-mode:set-light','app-theme-mode:set-dark','app-theme-mode:get-theme','app-theme-mode:set-system',
        'app-credits-list:load-license','app-credits-list:open-license','app-main-process-is-osx11-or-higher',
        'app-main-process-select-file','app-main-process-create-slug','app-main-process-select-files',
        'app-site:secrets-status','app-file-manager:list','app-plugin:get-usage','app-site-plugins:get-state',
        'app-site-plugins:set-state','app-site-plugin-settings:open','app-site-plugin-settings:save',
        'app-file-manager:upload','app-image:upload','app-image:convert-gallery-thumbnails','app-file-manager:create',
        'app-file-manager:delete','publii-get-spellchecker-language','app-main-get-spellchecker-languages',
        'app-window:minimize','app-window:maximize','app-window:unmaximize','app-window:close',
        'app-main-process-select-directory','app-main-webview-search-find-in-page',
        'app-main-webview-search-stop-find-in-page','app-main-load-language','app-wxr-report-load',
        'app-plugins-api:save-config-file','app-plugins-api:save-language-file','app-plugins-api:read-config-file',
        'app-plugins-api:read-language-file','app-plugins-api:read-theme-file','app-plugins-api:delete-config-file',
        'app-plugins-api:delete-language-file','app-content-fields-update','app-content-fields-batch-update',
        'app-content-details-read','app-open-new-window','app-view-lock','app-local-preview:get-state',
        'app-local-preview:disable-site','app-local-preview:stop','app-local-preview:set-port',
        'app-local-preview:get-files-overview','app-local-preview:get-size','app-local-preview:clear',
        'app-local-preview:get-mime-types','app-local-preview:set-mime-types','app-site:thumbnails-summary',
        'publii-native-exists-sync','publii-native-normalize-path','publii-native-md5',
        'app-web-browse-dirs'
    ];

    const ALLOWED_EXTERNAL_PROTOCOLS = /^(https?:|mailto:)/i;

    // ---- WebSocket transport ------------------------------------------------
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(protocol + '://' + window.location.host + '/ws');
    const listeners = new Map();
    const pendingInvokes = new Map();
    const outgoing = [];
    let invokeId = 0;
    let opened = false;

    function sendRaw (message) {
        if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify(message));
        } else {
            outgoing.push(message);
        }
    }

    /**
     * Publii's backend still returns file:// URLs (e.g. from image.js:199).
     * The browser cannot load those, so translate any file URL that points
     * inside a site directory into the equivalent /files/<site>/... URL.
     */
    function webify (value) {
        if (typeof value === 'string') {
            if (!value.startsWith('file:')) return value;

            let siteName = '';
            let siteDir = '';
            try {
                if (window.app) {
                    if (window.app.getSiteName) siteName = window.app.getSiteName();
                    if (window.app.getSiteDir) siteDir = window.app.getSiteDir();
                }
            } catch (error) {
                // App not mounted yet - fall through to the path pattern below.
            }

            // Strip the actual site directory first: custom `sitesLocation`
            // values need not contain a `/sites/<name>/` path segment.
            const normalized = value.replace(/^file:\/+/, '/').replace(/\\/g, '/');
            if (siteDir) {
                const dir = String(siteDir).replace(/\\/g, '/').replace(/\/+$/, '');
                if (normalized.startsWith(dir + '/')) {
                    const parts = normalized.slice(dir.length + 1).split('/').filter(Boolean);
                    return '/files/' + encodeURIComponent(siteName) + '/' + parts.map(encodeURIComponent).join('/');
                }
            }

            const match = value.match(/\/sites\/([a-zA-Z0-9_-]+)\/(.+)$/);
            if (!match) return value;
            const parts = match[2].split(/[\\/]+/).filter(Boolean);
            return '/files/' + match[1] + '/' + parts.map(encodeURIComponent).join('/');
        }
        if (Array.isArray(value)) return value.map(webify);
        if (value && typeof value === 'object') {
            for (const key of Object.keys(value)) value[key] = webify(value[key]);
            return value;
        }
        return value;
    }

    let earlyAppData = null;

    function dispatch (channel, args) {
        args = webify(args);
        const entries = listeners.get(channel) || [];

        // On a warm/cached load the WebSocket may handshake before the main
        // bundle registers its boot listener. Keep the initial payload until
        // app/src/main.js subscribes to it.
        if (channel === 'app-data-loaded' && !entries.length) {
            earlyAppData = args;
            return;
        }

        listeners.set(channel, entries.filter(entry => !entry.once));
        for (const entry of entries) {
            try {
                entry.fn.apply(null, args);
            } catch (error) {
                console.error('[mainProcessAPI] listener error on ' + channel, error);
            }
        }
    }

    socket.addEventListener('open', () => {
        opened = true;
        sendRaw({ t: 'hello' });
        while (outgoing.length) socket.send(JSON.stringify(outgoing.shift()));
    });

    socket.addEventListener('message', event => {
        let message;
        try {
            message = JSON.parse(event.data);
        } catch (error) {
            return;
        }
        if (message.t === 'push' && typeof message.ch === 'string') {
            const args = Array.isArray(message.args) ? message.args : [];
            dispatch(message.ch, webify(args));
            return;
        }
        if (message.t === 'invoke-res' && pendingInvokes.has(message.id)) {
            const { resolve, reject } = pendingInvokes.get(message.id);
            pendingInvokes.delete(message.id);
            if (message.ok) resolve(webify(message.data));
            else reject(new Error(String(message.data)));
        }
    });

    socket.addEventListener('close', () => {
        showConnectionLost();
    });

    socket.addEventListener('error', () => {});

    function showConnectionLost () {
        if (document.getElementById('publii-connection-lost')) return;
        const overlay = document.createElement('div');
        overlay.id = 'publii-connection-lost';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:Canvas;color:CanvasText;' +
            'display:flex;align-items:center;justify-content:center;flex-direction:column;gap:18px;' +
            'font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;text-align:center;padding:24px';
        overlay.innerHTML = '<div><strong>Connection to the server was lost.</strong><br>' +
            'Reload to reconnect and continue editing.</div>' +
            '<button style="padding:10px 20px;border:0;border-radius:6px;background:ButtonFace;color:ButtonText;' +
            'font-size:15px;font-weight:600;cursor:pointer">Reload</button>';
        overlay.querySelector('button').addEventListener('click', () => window.location.reload());
        document.body.appendChild(overlay);
    }

    function openDirectoryBrowser (fieldName) {
        if (document.getElementById('publii-dir-browser')) return;

        const overlay = document.createElement('div');
        overlay.id = 'publii-dir-browser';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;' +
            'background:color-mix(in srgb, Canvas 55%, transparent);' +
            'display:flex;align-items:center;justify-content:center;' +
            'font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';

        const dialog = document.createElement('div');
        dialog.style.cssText = 'background:Canvas;color:CanvasText;border-radius:8px;width:min(520px,92vw);' +
            'max-height:82vh;display:flex;flex-direction:column;padding:18px;' +
            'box-shadow:0 10px 40px color-mix(in srgb, CanvasText 35%, transparent)';

        const title = document.createElement('h3');
        title.textContent = 'Select a directory';
        title.style.cssText = 'margin:0 0 12px;font-size:17px';

        const pathRow = document.createElement('div');
        pathRow.style.cssText = 'display:flex;gap:6px;margin-bottom:10px';
        const pathInput = document.createElement('input');
        pathInput.type = 'text';
        pathInput.placeholder = '/path/to/directory';
        pathInput.style.cssText = 'flex:1;min-width:0;padding:6px 8px;border:1px solid CanvasText;border-radius:4px;background:transparent;color:inherit';
        const goButton = document.createElement('button');
        goButton.textContent = 'Go';
        goButton.style.cssText = 'padding:6px 12px;cursor:pointer';
        pathRow.append(pathInput, goButton);

        const list = document.createElement('div');
        list.style.cssText = 'flex:1;min-height:160px;max-height:46vh;overflow:auto;border:1px solid CanvasText;border-radius:4px;padding:4px';
        const status = document.createElement('div');
        status.style.cssText = 'min-height:18px;margin-top:6px;font-size:12px;opacity:.75';

        const actions = document.createElement('div');
        actions.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;margin-top:12px';
        const upButton = document.createElement('button');
        upButton.textContent = 'Up';
        const cancelButton = document.createElement('button');
        cancelButton.textContent = 'Cancel';
        const chooseButton = document.createElement('button');
        chooseButton.textContent = 'Select this folder';
        for (const button of [upButton, cancelButton, chooseButton]) {
            button.style.cssText = 'padding:7px 14px;cursor:pointer';
        }
        actions.append(upButton, cancelButton, chooseButton);

        dialog.append(title, pathRow, list, status, actions);
        overlay.appendChild(dialog);
        document.body.appendChild(overlay);

        let currentPath = '';
        let currentParent = '';
        let closed = false;

        function close (chosen) {
            if (closed) return;
            closed = true;
            overlay.remove();
            document.removeEventListener('keydown', onKey);
            dispatch('app-directory-selected', [{
                path: {
                    filePaths: chosen ? [chosen] : [],
                    canceled: !chosen,
                    fieldName
                }
            }]);
        }

        function onKey (event) {
            if (event.key === 'Escape') close(null);
        }
        document.addEventListener('keydown', onKey);

        function addEntry (label, target) {
            const entry = document.createElement('button');
            entry.textContent = label;
            entry.style.cssText = 'display:block;width:100%;text-align:left;border:0;background:transparent;' +
                'color:inherit;padding:6px 8px;cursor:pointer;border-radius:3px';
            entry.addEventListener('click', () => load(target));
            list.appendChild(entry);
        }

        async function load (target) {
            status.textContent = 'Loading…';
            try {
                const data = await window.mainProcessAPI.invoke('app-web-browse-dirs', { path: target || '' });
                if (!data || data.error) throw new Error(data && data.error || 'Unable to list directories');
                currentPath = data.path;
                currentParent = data.parent;
                pathInput.value = currentPath;
                list.textContent = '';
                addEntry('↑ ..', data.parent);
                for (const name of data.dirs) {
                    addEntry('📁 ' + name, data.path.replace(/\/+$/, '') + '/' + name);
                }
                status.textContent = '';
            } catch (error) {
                status.textContent = String(error.message || error);
            }
        }

        goButton.addEventListener('click', () => load(pathInput.value.trim()));
        pathInput.addEventListener('keydown', event => {
            if (event.key === 'Enter') load(pathInput.value.trim());
        });
        upButton.addEventListener('click', () => load(currentParent || currentPath));
        cancelButton.addEventListener('click', () => close(null));
        chooseButton.addEventListener('click', () => close(currentPath));

        load('');
    }

    function addListener (channel, fn, once) {
        let entries = listeners.get(channel);
        if (!entries) {
            entries = [];
            listeners.set(channel, entries);
        }
        entries.push({ fn, once: once === true });

        if (channel === 'app-data-loaded' && earlyAppData) {
            const payload = earlyAppData;
            earlyAppData = null;
            try {
                fn.apply(null, payload);
            } catch (error) {
                console.error('[mainProcessAPI] boot listener failed', error);
            }
        }
    }

    // ---- mainProcessAPI ------------------------------------------------------
    window.mainProcessAPI = {
        send (channel, ...data) {
            if (channel === 'app-set-ui-zoom-level') {
                const zoom = parseFloat(data[0]);
                if (zoom > 0 && zoom <= 2.5) {
                    document.documentElement.style.setProperty('--ui-zoom-level', String(zoom));
                    try { localStorage.setItem('publii-ui-zoom', String(zoom)); } catch (error) { /* storage disabled */ }
                }
                return;
            }
            if (!SEND_CHANNELS.includes(channel)) {
                console.info('Event: ', channel, ' is not supported in send');
                return;
            }
            sendRaw({ t: 'send', ch: channel, args: data });
        },

        receive (channel, fn) {
            if (!RECEIVE_CHANNELS.includes(channel)) {
                console.info('Event: ', channel, ' is not supported in receive');
                return;
            }
            addListener(channel, fn, false);
        },

        receiveOnce (channel, fn) {
            if (!RECEIVE_ONCE_CHANNELS.includes(channel)) {
                console.info('Event: ', channel, ' is not supported in receiveOnce');
                return;
            }
            addListener(channel, fn, true);
        },

        invoke (command, ...data) {
            if (!INVOKE_COMMANDS.includes(command)) {
                console.info('Event: ', command, ' is not supported in invoke');
                return Promise.resolve(false);
            }
            if (command === 'app-main-process-select-directory') {
                // Electron's dialog is asynchronous: invoke resolves immediately
                // and the chosen path arrives later on `app-directory-selected`.
                setTimeout(() => openDirectoryBrowser(data[0]), 0);
                return Promise.resolve(undefined);
            }
            return new Promise((resolve, reject) => {
                const id = ++invokeId;
                pendingInvokes.set(id, { resolve, reject });
                sendRaw({ t: 'invoke', id, cmd: command, args: data });
            });
        },

        stopReceive (channel, fn) {
            if (!STOP_RECEIVE_CHANNELS.includes(channel)) return;
            const entries = listeners.get(channel);
            if (entries) listeners.set(channel, entries.filter(entry => entry.fn !== fn));
        },

        stopReceiveAll (channel) {
            if (!STOP_RECEIVE_ALL_CHANNELS.includes(channel)) return;
            listeners.delete(channel);
        },

        getEnv: () => Object.assign({
            name: 'production',
            nodeVersion: '22',
            chromeVersion: navigator.userAgent,
            electronVersion: '-',
            platformName: 'linux'
        }, window.__PUBLII_ENV__ || {}),

        existsSync: pathToCheck => window.mainProcessAPI.invoke('publii-native-exists-sync', pathToCheck),
        normalizePath: pathToNormalize => window.mainProcessAPI.invoke('publii-native-normalize-path', pathToNormalize),
        createMD5: value => window.mainProcessAPI.invoke('publii-native-md5', value),

        getPathForFile () {
            throw new Error('getPathForFile is not available in the browser — use window.publiiUploader.upload(file)');
        },

        shellOpenExternal (url) {
            if (typeof url !== 'string' || !ALLOWED_EXTERNAL_PROTOCOLS.test(url)) return Promise.resolve(false);
            window.open(url, '_blank', 'noopener');
            return Promise.resolve(true);
        },
        shellOpenPath () { return Promise.resolve(''); },
        shellShowItemInFolder () { return Promise.resolve(''); }
    };

    try {
        const storedZoom = parseFloat(localStorage.getItem('publii-ui-zoom'));
        if (storedZoom > 0 && storedZoom <= 2.5) {
            document.documentElement.style.setProperty('--ui-zoom-level', String(storedZoom));
        }
    } catch (error) {
        // storage disabled
    }

    // Signal the server that listeners are registered, so it can deliver
    // app-data-loaded safely (no event can be missed).
    if (opened) sendRaw({ t: 'hello' });

    // ---- Web-only helpers ----------------------------------------------------
    window.publiiUploader = {
        async upload (file, dest) {
            const headers = { 'x-filename': encodeURIComponent(file.name || 'upload.bin') };
            if (dest) headers['x-dest'] = dest;
            const response = await fetch('/api/upload', {
                method: 'POST',
                headers,
                body: file,
                credentials: 'same-origin'
            });
            if (!response.ok) throw new Error('Upload failed (' + response.status + ')');
            return response.json();
        }
    };

    window.publiiWeb = {
        fileUrl (siteName, value) {
            let relative = String(value || '');
            try {
                const siteDir = window.app && window.app.getSiteDir && window.app.getSiteDir();
                if (siteDir && relative.startsWith(siteDir)) relative = relative.slice(siteDir.length);
            } catch (error) {
                // window.app is not mounted yet; caller passed a relative path
            }
            relative = relative.replace(/^[/\\]+/, '');
            const parts = relative.split(/[\\/]+/).filter(Boolean);
            const site = encodeURIComponent(siteName || (window.app && window.app.getSiteName ? window.app.getSiteName() : ''));
            return '/files/' + site + '/' + parts.map(part => encodeURIComponent(part)).join('/');
        }
    };
})();
