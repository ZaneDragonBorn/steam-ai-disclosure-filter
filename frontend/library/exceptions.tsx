import { DialogBodyText, DialogButton, DialogHeader, usePluginConfig } from 'millennium';
import { chunkedFilterClasses, LibraryTextField, LibraryMenuStyles } from './controls';
import { categoryHelp } from '../ui';
import {
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
    type HTMLAttributes,
} from 'react';
import { normalizeSettings, parseExceptionAppId } from '../../shared/settings';
import { libraryAppName, libraryModel } from './runtime';
import type { NativeFilter } from './model';

/** Replace only the panel contents; keep Steam's existing popup and shared scrollbar. */
export function LibraryMenu({
    filter,
    classes,
    children,
    style,
    ...props
}: HTMLAttributes<HTMLDivElement> & {
    filter: NativeFilter;
    classes: Record<string, string>;
}) {
    useSyncExternalStore(libraryModel.subscribe, libraryModel.snapshot);
    const open = libraryModel.exceptionsOpen(filter);
    const container = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        if (open) {
            container.current?.scrollTo(0, 0);
        }
    }, [open]);
    return (
        <div
            {...props}
            data-aif-library-menu="true"
            ref={container}
            style={{
                ...style,
                ...(open
                    ? {
                          width: libraryModel.menuWidth(filter),
                          minWidth: libraryModel.menuWidth(filter),
                          maxWidth: 'calc(100vw - 48px)',
                          minHeight: 360,
                      }
                    : {}),
            }}
        >
            <LibraryMenuStyles />
            {open ? (
                <>
                    <DialogHeader className={classes.Header}>
                        <nav
                            aria-label="Library filter navigation"
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                            }}
                        >
                            <DialogButton
                                type="button"
                                className="aif-library-breadcrumb"
                                onClick={() => libraryModel.toggleExceptions(filter)}
                            >
                                Library Filters
                            </DialogButton>
                            <span aria-hidden="true" style={{ color: '#8f98a0' }}>
                                ›
                            </span>
                            <span aria-current="page">Generative AI</span>
                        </nav>
                    </DialogHeader>
                    <LibraryExceptions
                        filter={filter}
                        classes={{ ...chunkedFilterClasses, ...classes }}
                    />
                </>
            ) : (
                children
            )}
        </div>
    );
}

function LibraryExceptions({
    filter,
    classes,
}: {
    filter: NativeFilter;
    classes: Record<string, string>;
}) {
    useSyncExternalStore(libraryModel.subscribe, libraryModel.snapshot);
    const [stored, setStored] = usePluginConfig<number[]>('allowedApps');
    const [input, setInput] = useState('');
    const [error, setError] = useState('');
    const [pending, setPending] = useState(false);
    const allowed =
        normalizeSettings({ allowedApps: stored ?? libraryModel.settings.allowedApps })
            .allowedApps ?? [];
    const blocked = libraryModel.blockedAppIds(filter);
    const save = async (id: number, exempt: boolean) => {
        if (pending) return;
        if (exempt && !allowed.includes(id) && allowed.length >= 500) {
            setError('Remove an exception before adding another.');
            return;
        }
        setPending(true);
        setError('');
        try {
            await setStored(
                exempt ? [...new Set([...allowed, id])] : allowed.filter((value) => value !== id),
            );
            setInput('');
        } catch {
            setError('Could not save the exception. Please retry.');
        } finally {
            setPending(false);
        }
    };
    return (
        <div
            className={classes.FilterBucket}
            style={{ display: 'grid', gap: 8, minWidth: 0, fontSize: 13 }}
        >
            <div className={classes.FilterBucketLabel}>Exceptions</div>
            <DialogBodyText style={{ fontSize: 12, margin: '0 0 4px', lineHeight: 1.4 }}>
                {libraryModel.mode(filter) === 'only'
                    ? 'Exceptions bypass blocking filters. They do not add games outside your selected AI types.'
                    : 'Exceptions stay visible across all AI blocking filters.'}
            </DialogBodyText>
            <div className={classes.FilterBucketLabel}>Add by Steam App ID</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <LibraryTextField
                        placeholder="e.g. 1808500"
                        aria-label="Steam App ID"
                        tooltip="Steam App ID"
                        style={{ width: '100%', minWidth: 0, boxSizing: 'border-box' }}
                        value={input}
                        onChange={(event) => setInput(event.currentTarget.value)}
                    />
                </div>
                <DialogButton
                    className="aif-library-button"
                    style={{
                        width: 'auto',
                        minWidth: 0,
                        padding: '4px 10px',
                        fontSize: 12,
                        flexShrink: 0,
                    }}
                    disabled={pending}
                    onClick={() => {
                        const id = parseExceptionAppId(input);
                        if (id === null) setError('Enter a valid numeric Steam App ID.');
                        else void save(id, true);
                    }}
                >
                    Add exception
                </DialogButton>
            </div>
            {error && <div role="alert">{error}</div>}
            {!allowed.length && <DialogBodyText>No exceptions yet.</DialogBodyText>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {allowed.map((id) => (
                    <DialogButton
                        key={id}
                        className="aif-library-chip"
                        aria-label={`Remove exception for ${libraryAppName(id)}`}
                        title={`Remove exception for ${libraryAppName(id)}`}
                        style={{
                            width: 'auto',
                            minWidth: 0,
                            flexShrink: 0,
                            padding: '3px 10px',
                            fontSize: 12,
                            borderRadius: 2,
                        }}
                        disabled={pending}
                        onClick={() => void save(id, false)}
                    >
                        {libraryAppName(id)}{' '}
                        <span aria-hidden="true" style={{ marginLeft: 6 }}>
                            ×
                        </span>
                    </DialogButton>
                ))}
            </div>
            <div className={classes.FilterBucketLabel} style={{ marginTop: 12 }}>
                Blocked in this Library view
            </div>
            {blocked.map((id) => {
                const entry = libraryModel.get(id);
                const tier = entry?.classification;
                if (!tier) return null;
                return (
                    <div
                        key={id}
                        style={{
                            padding: '10px 0',
                            borderTop: '1px solid #ffffff16',
                            minWidth: 0,
                        }}
                    >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <strong style={{ flex: 1, minWidth: 0 }}>{libraryAppName(id)}</strong>
                            <DialogButton
                                className="aif-library-button"
                                style={{
                                    width: 'auto',
                                    minWidth: 0,
                                    flexShrink: 0,
                                    padding: '3px 10px',
                                    fontSize: 12,
                                }}
                                disabled={pending}
                                onClick={() => void save(id, true)}
                            >
                                Always show
                            </DialogButton>
                        </div>
                        <div style={{ fontSize: 12, color: '#b8cbdc', margin: '4px 0' }}>
                            {tier.label} · {categoryHelp[tier.key]}
                        </div>
                        <details style={{ fontSize: 12, lineHeight: 1.5, color: '#b8bfc9' }}>
                            <summary style={{ cursor: 'pointer' }}>Read AI disclosure</summary>
                            <div style={{ whiteSpace: 'pre-wrap', marginTop: 6 }}>
                                {entry.notes || 'Disclosure text is unavailable.'}
                            </div>
                        </details>
                    </div>
                );
            })}
            {!blocked.length && (
                <DialogBodyText style={{ fontSize: 12, margin: 0 }}>
                    {libraryModel.mode(filter) === 'only'
                        ? 'Showing only your selected AI types.'
                        : 'No blocked games in the loaded Library results.'}
                </DialogBodyText>
            )}
        </div>
    );
}
