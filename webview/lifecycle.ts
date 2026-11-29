/** A cached Back/Forward restore resumes the old document, not the preload.
 * Dispose page resources while away, then create one fresh session on restore. */
export function managePageLifecycle(win: Window, start: () => () => void): () => void {
    let disposeSession: (() => void) | undefined = start();
    let suspended = false,
        disposed = false;
    const release = () => {
        const cleanup = disposeSession;
        disposeSession = undefined;
        cleanup?.();
    };
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        suspended = false;
        win.removeEventListener('pagehide', hide);
        win.removeEventListener('pageshow', show);
        release();
    };
    const hide = (event: PageTransitionEvent) => {
        if (!event.persisted) {
            dispose();
            return;
        }
        suspended = true;
        release();
    };
    const show = (event: PageTransitionEvent) => {
        if (disposed || !suspended || !event.persisted) return;
        suspended = false;
        disposeSession = start();
    };
    win.addEventListener('pagehide', hide);
    win.addEventListener('pageshow', show);
    return dispose;
}

/** Fail open when the backend is unavailable, then reconnect while the page is open. */
export function monitorStoreBackend(
    read: () => Promise<Record<string, unknown>>,
    start: (snapshot: Record<string, unknown>) => {
        revision: () => number;
        reconcile: (snapshot: Record<string, unknown>) => void;
        stop: () => void;
    },
    interval = 3000,
    deadline = 4000,
): () => void {
    let session: ReturnType<typeof start> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let cancelCheck: (() => void) | undefined;
    let stopped = false;
    let delay = interval;
    const disconnect = () => {
        const previous = session;
        session = undefined;
        previous?.stop();
    };
    const check = async () => {
        const revision = session?.revision();
        try {
            const snapshot = await Promise.race([
                read(),
                new Promise<never>((_, reject) => {
                    cancelCheck = () => reject(new Error('Backend unavailable'));
                    timeout = setTimeout(cancelCheck, deadline);
                }),
            ]);
            if (stopped) return;
            if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))
                throw new Error('Backend unavailable');
            if (!session) session = start(snapshot);
            else if (revision === session.revision()) session.reconcile(snapshot);
            delay = interval;
        } catch {
            disconnect();
            delay = Math.min(delay * 2, 30_000);
        } finally {
            clearTimeout(timeout);
            cancelCheck = undefined;
            if (!stopped) timer = setTimeout(() => void check(), delay);
        }
    };
    void check();
    return () => {
        stopped = true;
        clearTimeout(timer);
        clearTimeout(timeout);
        cancelCheck?.();
        disconnect();
    };
}
