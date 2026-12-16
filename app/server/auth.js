'use strict';

const crypto = require('crypto');
const fs = require('fs-extra');
const path = require('path');
const bcrypt = require('bcryptjs');
const { CONFIG_DIR, SESSION_SECRET, PUBLIC_ORIGIN } = require('./config.js');

const USERS_FILE = path.join(CONFIG_DIR, 'users.json');
const COOKIE_NAME = 'publii_sess';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const sessions = new Map(); // sessionId -> { username, expires }
const attempts = new Map(); // username|ip -> { count, resetAt }
const MAX_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

function loadUsers () {
    try {
        const data = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
        return Array.isArray(data.users) ? data.users : [];
    } catch (error) {
        return [];
    }
}

function saveUsers (users) {
    fs.ensureDirSync(path.dirname(USERS_FILE));
    fs.writeFileSync(USERS_FILE, JSON.stringify({ users }, null, 4), { mode: 0o600 });
}

function addUser (username, password, role = 'user') {
    const users = loadUsers();
    if (!/^[a-zA-Z0-9._-]{2,64}$/.test(username)) {
        throw new Error('Invalid username (allowed: letters, digits, dot, underscore, dash; 2-64 chars)');
    }
    if (typeof password !== 'string' || password.length < 8) {
        throw new Error('Password must be at least 8 characters');
    }
    if (users.some(user => user.username === username)) {
        throw new Error('User already exists: ' + username);
    }
    users.push({ username, hash: bcrypt.hashSync(password, 12), role });
    saveUsers(users);
    return users.length;
}

function hasUsers () {
    return loadUsers().length > 0;
}

function createFirstUser (username, password) {
    if (hasUsers()) {
        throw new Error('The first account already exists');
    }
    return addUser(username, password);
}

function sign (sessionId) {
    return crypto.createHmac('sha256', SESSION_SECRET).update(sessionId).digest('hex');
}

function createSession (username) {
    const id = crypto.randomBytes(24).toString('hex');
    sessions.set(id, { username, expires: Date.now() + SESSION_TTL_MS });
    return id + '.' + sign(id);
}

function parseCookies (header) {
    const output = {};
    if (!header) return output;
    for (const part of header.split(';')) {
        const index = part.indexOf('=');
        if (index < 0) continue;
        const key = part.slice(0, index).trim();
        const value = part.slice(index + 1).trim();
        output[key] = decodeURIComponent(value);
    }
    return output;
}

function sessionFromRequest (req) {
    const cookie = parseCookies(req.headers && req.headers.cookie)[COOKIE_NAME];
    if (!cookie || cookie.indexOf('.') < 0) return null;
    const [id, signature] = cookie.split('.');
    const expected = sign(id);
    const a = Buffer.from(signature);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const session = sessions.get(id);
    if (!session) return null;
    if (session.expires < Date.now()) {
        sessions.delete(id);
        return null;
    }
    return { id, ...session };
}

function isSecure () {
    return /^https:/i.test(PUBLIC_ORIGIN);
}

function cookieOptions () {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: isSecure(),
        path: '/',
        maxAge: SESSION_TTL_MS
    };
}

function rateLimited (key) {
    const record = attempts.get(key);
    if (!record) return false;
    if (record.resetAt < Date.now()) {
        attempts.delete(key);
        return false;
    }
    return record.count >= MAX_ATTEMPTS;
}

function recordFailure (key) {
    const record = attempts.get(key) || { count: 0, resetAt: Date.now() + ATTEMPT_WINDOW_MS };
    record.count += 1;
    attempts.set(key, record);
}

function clearFailures (key) {
    attempts.delete(key);
}

function checkCredentials (username, password) {
    const user = loadUsers().find(item => item.username === username);
    if (!user) return false;
    return bcrypt.compareSync(String(password || ''), user.hash);
}

function install (app) {
    app.get('/auth.css', (req, res) => {
        res.sendFile(path.join(__dirname, 'auth.css'));
    });

    app.get('/login', (req, res) => {
        if (sessionFromRequest(req)) return res.redirect('/');
        if (!hasUsers()) return res.redirect('/setup');
        res.sendFile(path.join(__dirname, 'login.html'));
    });

    app.get('/setup', (req, res) => {
        if (sessionFromRequest(req)) return res.redirect('/');
        if (hasUsers()) return res.redirect('/login');
        res.sendFile(path.join(__dirname, 'setup.html'));
    });

    app.post('/setup', (req, res) => {
        if (hasUsers()) {
            return res.status(409).json({ error: 'The first account already exists. Sign in instead.' });
        }

        const username = String((req.body && req.body.username) || '');
        const password = String((req.body && req.body.password) || '');

        try {
            createFirstUser(username, password);
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }

        clearFailures(username + '|' + (req.ip || req.socket.remoteAddress || 'unknown'));
        res.cookie(COOKIE_NAME, createSession(username), cookieOptions());
        res.json({ ok: true, redirect: '/' });
    });

    app.post('/login', (req, res) => {
        const username = String((req.body && req.body.username) || '');
        const password = String((req.body && req.body.password) || '');
        const key = username + '|' + (req.ip || req.socket.remoteAddress || 'unknown');

        if (!hasUsers()) {
            return res.status(409).json({ error: 'Create the first account before signing in.' });
        }
        if (rateLimited(key)) {
            return res.status(429).json({ error: 'Too many failed attempts. Try again in 15 minutes.' });
        }
        if (!checkCredentials(username, password)) {
            recordFailure(key);
            return res.status(401).json({ error: 'Invalid username or password.' });
        }
        clearFailures(key);
        res.cookie(COOKIE_NAME, createSession(username), cookieOptions());
        res.json({ ok: true, redirect: '/' });
    });

    app.post('/logout', (req, res) => {
        const session = sessionFromRequest(req);
        if (session) sessions.delete(session.id);
        res.clearCookie(COOKIE_NAME, { path: '/', sameSite: 'lax', secure: isSecure(), httpOnly: true });
        res.json({ ok: true });
    });
}

function pageAuth (req, res, next) {
    const session = sessionFromRequest(req);
    if (!session) return res.redirect(hasUsers() ? '/login' : '/setup');
    req.publiiSession = session;
    next();
}

function apiAuth (req, res, next) {
    const session = sessionFromRequest(req);
    if (!session) return res.status(401).json({ error: 'Not authenticated' });
    req.publiiSession = session;
    next();
}

module.exports = {
    install,
    pageAuth,
    apiAuth,
    sessionFromRequest,
    addUser,
    loadUsers,
    hasUsers,
    createFirstUser,
    COOKIE_NAME,
    SESSION_TTL_MS
};
