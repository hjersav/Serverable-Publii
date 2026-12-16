'use strict';

// Must run before any backend module requires('electron').
require('./module-override.js');

const path = require('path');
const fs = require('fs-extra');
const http = require('http');
const express = require('express');
const { PORT, PUBLIC_ORIGIN, APP_DIR, electronApp } = require('./config.js');
const auth = require('./auth.js');
const App = require('../back-end/app.js');
const mainHandlers = require('./main-handlers.js');
const staticRoutes = require('./routes-static.js');
const uploadRoutes = require('./routes-upload.js');
const downloadRoutes = require('./routes-download.js');
const previewProxy = require('./preview-proxy.js');
const wsGateway = require('./ws-gateway.js');

console.log('[publii-web] data dir:', APP_DIR);
console.log('[publii-web] public origin:', PUBLIC_ORIGIN);

// Publii's checkDirs() only creates these when the app dir is brand new.
// The user CLI may have created config/ first, so make boot idempotent.
for (const name of ['sites', 'config', 'themes', 'languages', 'plugins', 'backups']) {
    fs.ensureDirSync(path.join(APP_DIR, name));
}

const appInstance = new App({
    app: electronApp,
    basedir: path.join(__dirname, '..'),
    isOnlyInstance: true,
    webMode: true
});

if (!appInstance.appConfig) {
    console.error('[publii-web] FATAL: could not load application config');
    process.exit(1);
}

appInstance.previewServer.setPublicOrigin(PUBLIC_ORIGIN);
mainHandlers.install(appInstance);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

auth.install(app);
staticRoutes.install(app);
uploadRoutes.install(app);
downloadRoutes.install(app);

const getPreviewPort = () => {
    const configured = parseInt(appInstance.appConfig.previewServerPort, 10);
    if (!configured || configured < 1) return 3000;
    return configured;
};
previewProxy.install(app, getPreviewPort);

app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
    res.status(404).send('Not found');
});

app.use((error, req, res, next) => {
    console.error('[http]', error);
    if (res.headersSent) return next(error);
    res.status(500).json({ error: 'Internal server error' });
});

const server = http.createServer(app);
wsGateway.install(server, appInstance, session => appInstance.getInitialAppData(session));

server.listen(PORT, () => {
    console.log('[publii-web] listening on http://0.0.0.0:' + PORT);
});

function shutdown () {
    console.log('[publii-web] shutting down');
    try {
        appInstance.previewServer.stop().catch(() => {});
    } catch (error) {
        // ignore
    }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
