'use strict';

const path = require('path');
const fs = require('fs-extra');
const { DATA_DIR } = require('./config.js');
const { apiAuth } = require('./auth.js');

function safeName (value) {
    if (typeof value !== 'string' || value.indexOf('/') !== -1 || value.indexOf('\\') !== -1 || value.startsWith('.')) {
        return null;
    }
    return decodeURIComponent(value);
}

function install (app) {
    app.get('/api/download/:category/:site/:filename', apiAuth, (req, res) => {
        const { category, site, filename } = req.params;
        if (!/^[a-zA-Z0-9_-]+$/.test(site)) return res.status(400).end();
        const name = safeName(filename);
        if (!name) return res.status(400).end();

        const appDir = path.join(DATA_DIR, 'Publii');
        let root;
        if (category === 'backup') root = path.join(appDir, 'backups');
        else if (category === 'log') root = path.join(appDir, 'logs');
        else if (category === 'export') root = path.join(appDir, 'sites', site, 'output');
        else return res.status(400).end();

        const filePath = path.join(root, name);
        if (!filePath.startsWith(path.resolve(root) + path.sep)) return res.status(403).end();
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return res.status(404).end();
        res.download(filePath, name, error => {
            if (error && !res.headersSent) res.status(500).end();
        });
    });
}

module.exports = { install };
