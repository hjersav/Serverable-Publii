/*
 * Wrapper for @napi-rs/keyring which exposes the password storage API used across the app
 *
 * The native binding is loaded on first use - when it cannot be loaded (e.g. the .node file
 * was blocked or removed by security software), the app still starts and the reason is reported.
 */

const crypto = require('crypto');
const osNode = require('os');
const fsNode = require('fs');
const pathNode = require('path');

const LOAD_ERROR_CODE = 'PASSWORD_STORAGE_UNAVAILABLE';
let keyring = null;
let loadError = null;
let fileStoreReady = false;
let fileStoreKey = null;
let fileStoreData = null;

/**
 * Headless Linux servers have no OS keychain. Fall back to an encrypted
 * JSON file stored next to the app config with 0600/0700 permissions.
 */
function initFileStore () {
    if (fileStoreReady) return;

    const base = process.env.PUBLII_DATA_DIR
        ? pathNode.join(process.env.PUBLII_DATA_DIR, 'Publii', 'config')
        : pathNode.join(osNode.homedir(), 'Documents', 'Publii', 'config');

    fsNode.mkdirSync(base, { recursive: true, mode: 0o700 });

    const keyPath = pathNode.join(base, 'secret.key');
    if (!fsNode.existsSync(keyPath)) {
        fsNode.writeFileSync(keyPath, crypto.randomBytes(32), { mode: 0o600 });
    }
    fileStoreKey = fsNode.readFileSync(keyPath);

    const storePath = pathNode.join(base, 'secrets.json');
    try {
        fileStoreData = JSON.parse(fsNode.readFileSync(storePath, 'utf8'));
    } catch (error) {
        fileStoreData = {};
    }

    fileStoreReady = true;
}

function fileStorePath () {
    const base = process.env.PUBLII_DATA_DIR
        ? pathNode.join(process.env.PUBLII_DATA_DIR, 'Publii', 'config')
        : pathNode.join(osNode.homedir(), 'Documents', 'Publii', 'config');
    return pathNode.join(base, 'secrets.json');
}

function encryptSecret (value) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', fileStoreKey, iv);
    const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
    return {
        iv: iv.toString('hex'),
        tag: cipher.getAuthTag().toString('hex'),
        data: encrypted.toString('hex')
    };
}

function decryptSecret (entry) {
    const decipher = crypto.createDecipheriv('aes-256-gcm', fileStoreKey, Buffer.from(entry.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(entry.tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(entry.data, 'hex')), decipher.final()]).toString('utf8');
}

class FileAsyncEntry {
    constructor (service, account) {
        this.key = String(service) + '::' + String(account);
    }

    async getPassword () {
        initFileStore();
        const entry = fileStoreData[this.key];
        if (!entry) return null;
        return decryptSecret(entry);
    }

    async setPassword (password) {
        initFileStore();
        fileStoreData[this.key] = encryptSecret(password);
        fsNode.writeFileSync(fileStorePath(), JSON.stringify(fileStoreData, null, 4), { mode: 0o600 });
    }

    async deletePassword () {
        initFileStore();
        delete fileStoreData[this.key];
        fsNode.writeFileSync(fileStorePath(), JSON.stringify(fileStoreData, null, 4), { mode: 0o600 });
        return true;
    }
}

function loadKeyring () {
    if (keyring) {
        return keyring;
    }

    if (loadError) {
        throw loadError;
    }

    try {
        keyring = require('@napi-rs/keyring');
    } catch (error) {
        console.warn('[password-storage] OS keyring unavailable, using encrypted file store');
        initFileStore();
        keyring = { AsyncEntry: FileAsyncEntry };
    }

    return keyring;
}

// napi-rs hides the real reasons in error.cause (an array of errors, one per attempted binding)
function collectCauses (error, output = [], depth = 0) {
    if (error === null || typeof error === 'undefined' || depth > 5) {
        return output;
    }

    if (Array.isArray(error)) {
        error.forEach(item => collectCauses(item, output, depth));
        return output;
    }

    let line = error && error.message ? String(error.message) : String(error);

    if (error && error.code) {
        line = '[' + error.code + '] ' + line;
    }

    output.push(line);

    if (error && error.cause) {
        collectCauses(error.cause, output, depth + 1);
    }

    return output;
}

function describeLoadError (error) {
    let causes = collectCauses(error && error.cause);
    let lines = [
        'Module: @napi-rs/keyring',
        'Platform: ' + process.platform + ' / ' + process.arch,
        'Electron: ' + (process.versions.electron || 'n/a') + ', Node.js: ' + process.versions.node,
        'Location: ' + __dirname,
        '',
        'Error: ' + (error && error.message ? error.message : String(error))
    ];

    if (causes.length) {
        lines.push('', 'Details:');
        causes.forEach((cause, index) => lines.push((index + 1) + '. ' + cause));
    }

    return lines.join('\n');
}

/**
 * Tries to load the native module and returns the report of the failure
 *
 * @returns {string} - empty string when the password storage works
 */
function getLoadErrorReport () {
    try {
        loadKeyring();
    } catch (error) {
        return error.message;
    }

    return '';
}

function fileEntry (service, account) {
    return new FileAsyncEntry(service, account);
}

async function getPassword (service, account) {
    try {
        let { AsyncEntry } = loadKeyring();
        return await new AsyncEntry(service, account).getPassword();
    } catch (error) {
        return fileEntry(service, account).getPassword();
    }
}

async function setPassword (service, account, password) {
    try {
        let { AsyncEntry } = loadKeyring();
        return await new AsyncEntry(service, account).setPassword(password);
    } catch (error) {
        return fileEntry(service, account).setPassword(password);
    }
}

async function deletePassword (service, account) {
    try {
        let { AsyncEntry } = loadKeyring();
        return await new AsyncEntry(service, account).deletePassword();
    } catch (error) {
        return fileEntry(service, account).deletePassword();
    }
}

const SECRET_TYPES = [
    'publii',
    'publii-passphrase',
    'publii-git-password',
    'publii-gh-token',
    'publii-gl-token',
    'publii-netlify-id',
    'publii-netlify-token',
    'publii-s3-id',
    'publii-s3-key'
];

async function deleteAllPasswords (account) {
    for (let type of SECRET_TYPES) {
        try {
            await deletePassword(type, account);
        } catch (e) {
            console.log('(!) Cannot remove keychain entry: ' + type);
        }
    }
}

module.exports = {
    getPassword,
    setPassword,
    deletePassword,
    deleteAllPasswords,
    getLoadErrorReport,
    LOAD_ERROR_CODE,
    SECRET_TYPES
};
