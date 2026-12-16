'use strict';

const path = require('path');
const fs = require('fs-extra');
const express = require('express');
const { DATA_DIR, DIST_DIR, ROOT } = require('./config.js');
const { pageAuth } = require('./auth.js');

const SITE_NAME_RE = /^[a-zA-Z0-9_-]+$/;
const ALLOWED_FILE_PREFIXES = ['input/media', 'input/themes', 'input/root-files', 'input/config/plugins', 'preview', 'output'];

function safeRelative (value) {
    if (typeof value !== 'string' || value.indexOf('\0') !== -1) return null;
    const decoded = decodeURIComponent(value);
    const parts = decoded.split(/[\\/]+/).filter(part => part && part !== '.');
    if (parts.some(part => part === '..' || part.startsWith('.'))) return null;
    return parts.join('/');
}

function serveWithin (req, res, root, relative, fallbackRoots = []) {
    const target = path.resolve(root, relative);
    const rootResolved = path.resolve(root) + path.sep;
    if (target !== path.resolve(root) && !target.startsWith(rootResolved)) {
        return res.status(403).end();
    }
    let filePath = target;
    if (!fs.existsSync(filePath)) {
        for (const candidateRoot of fallbackRoots) {
            const candidate = path.resolve(candidateRoot, relative);
            if (candidate.startsWith(path.resolve(candidateRoot) + path.sep) && fs.existsSync(candidate)) {
                filePath = candidate;
                break;
            }
        }
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        return res.status(404).end();
    }
    res.sendFile(filePath, { dotfiles: 'deny' }, error => {
        if (error && !res.headersSent) res.status(404).end();
    });
}

function install (app) {
    app.get('/api/health', (req, res) => res.json({ ok: true }));
    app.get('/favicon.ico', (req, res) => res.redirect('/src/assets/svg/publii-app-icon-512.svg'));

    // Everything below requires an authenticated session. API routes install
    // their own 401-returning apiAuth middleware instead of page redirects.
    app.use((req, res, next) => {
        if (req.path.startsWith('/api/')) return next();
        return pageAuth(req, res, next);
    });

    app.use(express.static(DIST_DIR, { index: 'index.html', dotfiles: 'deny' }));

    // Site media/themes/root-files/plugin assets.
    app.get('/files/:site/*', (req, res) => {
        const site = req.params.site;
        if (!SITE_NAME_RE.test(site)) return res.status(400).end();
        const relative = safeRelative(req.params[0] || '');
        if (!relative) return res.status(400).end();
        if (!ALLOWED_FILE_PREFIXES.some(prefix => relative === prefix || relative.startsWith(prefix + '/'))) {
            return res.status(403).end();
        }
        serveWithin(req, res, path.join(DATA_DIR, 'Publii', 'sites', site), relative);
    });

    // Editor vendor assets (jquery/hugerte in dist, plus bundled vendor files).
    app.get('/vendor-files/*', (req, res) => {
        const relative = safeRelative(req.params[0] || '');
        if (!relative) return res.status(400).end();
        serveWithin(req, res, path.join(DIST_DIR, 'vendor'), relative, [path.join(ROOT, 'default-files', 'vendor')]);
    });

    // Icon sprite references are authored as ../src/assets/svg/<map>.svg and
    // resolve to /src/assets/svg/* in the browser.
    app.get('/src/assets/svg/*', (req, res) => {
        const relative = safeRelative(req.params[0] || '');
        if (!relative) return res.status(400).end();
        serveWithin(req, res, path.join(ROOT, 'src', 'assets', 'svg'), relative);
    });

    // Large license pages opened from the Credits screen.
    app.get('/license-files/*', (req, res) => {
        const relative = safeRelative(req.params[0] || '');
        if (!relative) return res.status(400).end();
        serveWithin(req, res, ROOT, relative);
    });

    // Plugin settings iframes: <site>/input/config/plugins/<plugin>/options/index.html
    app.get('/plugin-options/:site/:plugin/*', (req, res) => {
        const { site, plugin } = req.params;
        if (!SITE_NAME_RE.test(site) || !/^[a-zA-Z0-9_.-]+$/.test(plugin)) return res.status(400).end();
        const relative = safeRelative(req.params[0] || '');
        if (!relative) return res.status(400).end();
        const root = path.join(DATA_DIR, 'Publii', 'sites', site, 'input', 'config', 'plugins', plugin);
        const prefixes = ['options/', 'input/options/'];
        const adjusted = prefixes.some(prefix => relative.startsWith(prefix))
            ? relative
            : 'options/' + relative;
        serveWithin(req, res, root, adjusted);
    });
}

module.exports = { install };
