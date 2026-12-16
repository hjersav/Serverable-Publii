'use strict';

const http = require('http');
const { apiAuth } = require('./auth.js');

/**
 * Publii's preview server is intentionally loopback-only (it has a strict
 * Host-header check). This proxy lets authenticated remote users reach it
 * through /preview on the public origin without exposing it directly.
 */
function install (app, getPreviewPort) {
    app.all('/preview', (req, res) => res.redirect(301, req.originalUrl + '/'));
    app.all('/preview/*', apiAuth, (req, res) => {
        const port = getPreviewPort();
        if (!port) return res.status(503).send('Preview server is disabled');
        const pathPrefix = '/preview';
        const targetPath = req.originalUrl.slice(pathPrefix.length) || '/';

        const headers = Object.assign({}, req.headers, {
            host: '127.0.0.1:' + port,
            connection: 'close'
        });
        delete headers['x-forwarded-for'];
        delete headers['x-forwarded-host'];
        delete headers['x-forwarded-proto'];

        const proxy = http.request({
            hostname: '127.0.0.1',
            port,
            path: targetPath,
            method: req.method,
            headers
        }, upstream => {
            res.status(upstream.statusCode || 502);
            for (const [name, value] of Object.entries(upstream.headers)) {
                if (['transfer-encoding', 'connection', 'content-length'].includes(name)) continue;
                res.setHeader(name, value);
            }
            upstream.pipe(res);
        });

        proxy.on('error', error => {
            console.error('[preview-proxy]', error.message);
            if (!res.headersSent) res.status(502).send('Preview server is not running');
            else res.end();
        });

        if (req.body && Buffer.isBuffer(req.body) && req.body.length) proxy.end(req.body);
        else req.pipe(proxy);
    });
}

module.exports = { install };
