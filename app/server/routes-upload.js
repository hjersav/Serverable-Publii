'use strict';

const path = require('path');
const fs = require('fs-extra');
const crypto = require('crypto');
const express = require('express');
const { UPLOADS_DIR } = require('./config.js');
const auth = require('./auth.js');

const MAX_BODY_BYTES = 512 * 1024 * 1024;

function sanitizeFilename (name) {
    const decoded = decodeURIComponent(String(name || 'upload.bin'));
    const base = path.basename(decoded.replace(/[\\/]/g, '/')).replace(/[^a-zA-Z0-9._ -]/g, '_');
    return base.slice(0, 180) || 'upload.bin';
}

function install (app) {
    app.post('/api/upload', auth.apiAuth, express.raw({ type: () => true, limit: MAX_BODY_BYTES }), (req, res) => {
        const name = sanitizeFilename(req.headers['x-filename']);
        const destHint = String(req.headers['x-dest'] || 'temp');
        if (!['temp', 'site-media', 'site-root-files'].includes(destHint)) {
            return res.status(400).json({ error: 'Invalid upload destination' });
        }
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            return res.status(400).json({ error: 'Empty upload' });
        }
        try {
            fs.ensureDirSync(UPLOADS_DIR);
            const unique = crypto.randomBytes(8).toString('hex') + '-' + name;
            const target = path.join(UPLOADS_DIR, unique);
            fs.writeFileSync(target, req.body, { mode: 0o644 });
            res.json({ path: target.replace(/\\/g, '/'), name, size: req.body.length });
        } catch (error) {
            console.error('[upload] failed:', error);
            res.status(500).json({ error: 'Upload failed' });
        }
    });
}

module.exports = { install };
