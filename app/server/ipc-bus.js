'use strict';

/**
 * Drop-in substitute for Electron's ipcMain singleton.
 * The backend's event classes register handlers with `ipcMain.on()` and
 * `ipcMain.handle()`; the WebSocket gateway dispatches into this bus.
 */
const EventEmitter = require('events');

class IpcBus extends EventEmitter {
    on (channel, handler) {
        if (typeof channel !== 'string' || typeof handler !== 'function') {
            throw new TypeError('ipcMain.on requires a channel and a handler');
        }
        return super.on('on:' + channel, handler);
    }

    handle (channel, handler) {
        if (typeof channel !== 'string' || typeof handler !== 'function') {
            throw new TypeError('ipcMain.handle requires a channel and a handler');
        }
        return super.on('handle:' + channel, handler);
    }

    hasOnHandler (channel) {
        return this.listenerCount('on:' + channel) > 0;
    }

    hasHandleHandler (channel) {
        return this.listenerCount('handle:' + channel) > 0;
    }

    dispatchSend (session, channel, args) {
        const handlers = this.listeners('on:' + channel);
        if (!handlers.length) {
            console.warn('[ipc-bus] no handler for send channel:', channel);
            return;
        }
        const event = makeEvent(session, channel);
        for (const handler of handlers) {
            try {
                handler(event, ...args);
            } catch (error) {
                console.error('[ipc-bus] handler error on', channel, error);
            }
        }
    }

    async dispatchInvoke (session, channel, args) {
        const handlers = this.listeners('handle:' + channel);
        if (!handlers.length) {
            throw new Error('No ipcMain.handle registered for: ' + channel);
        }
        const event = makeEvent(session, channel);
        // Electron invokes the first registered handler for a channel.
        return handlers[0](event, ...args);
    }
}

function makeEvent (session, channel) {
    return {
        sender: session,
        reply: (...args) => session.send(channel, ...args)
    };
}

module.exports = new IpcBus();
