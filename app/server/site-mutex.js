'use strict';

/**
 * Serializes long-running per-site operations started by different browser
 * sessions (render, deploy, thumbnail regeneration, backups). Publii's own
 * locks are in memory and keyed by session id; this adds the equivalent for
 * operations that outlive a single IPC call.
 */
const COMPLETION_CHANNELS = new Set([
    'app-preview-rendered', 'app-preview-render-error',
    'app-deploy-rendered', 'app-deploy-render-error', 'app-deploy-uploaded', 'app-deploy-aborted',
    'app-deploy-test-error', 'app-deploy-test-write-error',
    'app-site-regenerate-thumbnails-success', 'app-site-regenerate-thumbnails-error',
    'app-backup-created', 'app-backup-create-error',
    'app-backup-restored', 'app-backup-restore-error',
    'app-backup-remove'
]);

const TIMEOUT_MS = 15 * 60 * 1000;

function createSiteMutex (broadcast) {
    const active = new Map(); // site -> { sessionId, operation, timer }
    const bySession = new Map(); // sessionId -> site
    const waiters = new Map(); // site -> [{ session, operation, task }]

    function release (site) {
        const state = active.get(site);
        if (state && state.timer) clearTimeout(state.timer);
        active.delete(site);
        bySession.delete(state ? state.sessionId : -1);
        broadcast('app-web-site-busy', { site, busy: false, operation: null, user: null });

        const queue = waiters.get(site) || [];
        while (queue.length) {
            const next = queue.shift();
            if (!next.session.isDestroyed()) {
                start(next.session, next.site, next.operation, next.task);
                break;
            }
        }
        waiters.set(site, queue);
    }

    function start (session, site, operation, task) {
        const timer = setTimeout(() => {
            console.warn('[site-mutex] releasing stale lock for site', site);
            release(site);
        }, TIMEOUT_MS);
        timer.unref();

        active.set(site, { sessionId: session.id, operation, timer });
        bySession.set(session.id, site);
        broadcast('app-web-site-busy', { site, busy: true, operation, user: session.username });
        try {
            task();
        } catch (error) {
            console.error('[site-mutex] task failed:', error);
            release(site);
        }
    }

    return {
        acquire (session, site, operation, task) {
            if (!site) {
                task();
                return true;
            }
            if (active.has(site)) {
                const state = active.get(site);
                session.send('app-web-site-busy', { site, busy: true, operation: state.operation, user: state.user });
                const queue = waiters.get(site) || [];
                queue.push({ session, site, operation, task });
                waiters.set(site, queue);
                return false;
            }
            start(session, site, operation, task);
            return true;
        },

        noteEvent (session, channel) {
            if (!COMPLETION_CHANNELS.has(channel)) return;
            const site = bySession.get(session.id);
            if (site) release(site);
        },

        onDisconnect (session) {
            const site = bySession.get(session.id);
            if (site) release(site);
            for (const [name, queue] of waiters) {
                waiters.set(name, queue.filter(item => item.session.id !== session.id));
            }
        }
    };
}

module.exports = { createSiteMutex };
