'use strict';

/**
 * A browser WebSocket connection is the web equivalent of an Electron
 * BrowserWindow/webContents pair. It implements the tiny interface the
 * backend expects from a renderer (createSafeSender in helpers/ipc.helper.js):
 *   { id, isDestroyed(), send(channel, ...args) }
 */
const EventEmitter = require('events');

class WebSession extends EventEmitter {
    constructor (id, socket) {
        super();
        this.id = id;
        this.socket = socket;
        this.closed = false;
        this.username = null;
        this.buffer = [];

        // webContents-like aliases used by PubliiWindowManager
        this.webContents = this;
        this.session = {
            availableSpellCheckerLanguages: ['en-US', 'en-GB', 'pl-PL', 'de-DE', 'fr-FR', 'es-ES'],
            setSpellCheckerLanguages () {}
        };

        socket.on('close', () => {
            this.closed = true;
            this.emit('destroyed');
        });
        socket.on('error', () => {});
    }

    isDestroyed () {
        return this.closed;
    }

    send (channel, ...args) {
        if (this.closed || !this.socket || this.socket.readyState !== 1) {
            return;
        }
        this.safeSend({ t: 'push', ch: channel, args });
    }

    safeSend (payload) {
        try {
            this.socket.send(JSON.stringify(payload));
        } catch (error) {
            console.error('[session] failed to send to client', error.message);
        }
    }

    flushBuffer () {
        if (this.socket.readyState !== 1) return;
        for (const message of this.buffer) this.safeSend(message);
        this.buffer.length = 0;
    }
}

/**
 * Adapts a WebSession to the parts of the BrowserWindow API used by
 * PubliiWindowManager (registerWindow / broadcast / _focusWindow).
 */
class VirtualWindow {
    constructor (session) {
        this.webContents = session;
        this.session = session;
    }

    on (eventName, listener) {
        this.session.on(eventName, listener);
        return this;
    }

    off (eventName, listener) {
        this.session.off(eventName, listener);
        return this;
    }

    isDestroyed () { return this.session.isDestroyed(); }
    isMinimized () { return false; }
    restore () {}
    focus () { this.session.emit('focus'); }
    close () { this.session.closed = true; this.session.emit('destroyed'); }
    setProgressBar () {}
}

module.exports = { WebSession, VirtualWindow };
