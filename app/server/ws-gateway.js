'use strict';

const { WebSocketServer } = require('ws');
const bus = require('./ipc-bus.js');
const auth = require('./auth.js');
const { WebSession, VirtualWindow } = require('./web-session.js');
const { createSiteMutex } = require('./site-mutex.js');

let nextId = 1;
const SITE_SERIAL_CHANNELS = new Set([
    'app-preview-render', 'app-deploy-render', 'app-deploy-upload',
    'app-site-regenerate-thumbnails', 'app-backup-create', 'app-backup-restore'
]);

function siteFromArgs (args) {
    if (Array.isArray(args) && args.length && args[0] && typeof args[0] === 'object') {
        return typeof args[0].site === 'string' ? args[0].site : null;
    }
    if (Array.isArray(args) && typeof args[0] === 'string') return args[0];
    return null;
}

function install (httpServer, appInstance, getInitialAppData) {
    const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 * 1024 });

    const broadcast = (channel, payload) => {
        for (const client of wss.clients) {
            if (client.readyState === 1) {
                client.send(JSON.stringify({ t: 'push', ch: channel, args: [payload] }));
            }
        }
    };
    const mutex = createSiteMutex(broadcast);

    httpServer.on('upgrade', (request, socket, head) => {
        let pathname;
        try {
            pathname = new URL(request.url, 'http://localhost').pathname;
        } catch (error) {
            socket.destroy();
            return;
        }
        if (pathname !== '/ws') {
            socket.destroy();
            return;
        }
        const session = auth.sessionFromRequest(request);
        if (!session) {
            socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
            socket.destroy();
            return;
        }
        wss.handleUpgrade(request, socket, head, ws => {
            ws.publiiUser = session.username;
            wss.emit('connection', ws, request);
        });
    });

    wss.on('connection', socket => {
        const session = new WebSession(nextId++, socket);
        session.username = socket.publiiUser;

        const originalSend = session.send.bind(session);
        session.send = (channel, ...args) => {
            mutex.noteEvent(session, channel);
            originalSend(channel, ...args);
        };

        let ready = false;
        const queue = [];

        console.log('[ws] client connected:', session.id, session.username);

        socket.on('message', raw => {
            let message;
            try {
                message = JSON.parse(raw.toString());
            } catch (error) {
                console.warn('[ws] invalid message from', session.id);
                return;
            }

            if (message.t === 'hello') {
                if (ready) return;
                ready = true;
                appInstance.windowManager.registerWindow(new VirtualWindow(session));
                session.safeSend({
                    t: 'push',
                    ch: 'app-data-loaded',
                    args: [getInitialAppData(session)]
                });
                for (const pending of queue) handle(session, pending, mutex);
                queue.length = 0;
                return;
            }

            if (!ready) {
                queue.push(message);
                return;
            }
            handle(session, message, mutex);
        });

        socket.on('close', () => {
            mutex.onDisconnect(session);
            console.log('[ws] client disconnected:', session.id);
        });
    });

    // Let other modules broadcast through the same transport.
    wss.sendToAll = (channel, payload) => {
        for (const client of wss.clients) {
            if (client.readyState === 1) client.send(JSON.stringify({ t: 'push', ch: channel, args: [payload] }));
        }
    };

    return wss;
}

async function handle (session, message, mutex) {
    if (message.t === 'send') {
        if (typeof message.ch !== 'string') return;
        const args = Array.isArray(message.args) ? message.args : [];
        if (SITE_SERIAL_CHANNELS.has(message.ch)) {
            mutex.acquire(session, siteFromArgs(args), message.ch, () => bus.dispatchSend(session, message.ch, args));
        } else {
            bus.dispatchSend(session, message.ch, args);
        }
        return;
    }

    if (message.t === 'invoke') {
        let ok = true;
        let data;
        try {
            data = await bus.dispatchInvoke(session, message.cmd, Array.isArray(message.args) ? message.args : []);
        } catch (error) {
            ok = false;
            data = error && error.message ? error.message : String(error);
        }
        session.safeSend({ t: 'invoke-res', id: message.id, ok, data });
    }
}

module.exports = { install };
