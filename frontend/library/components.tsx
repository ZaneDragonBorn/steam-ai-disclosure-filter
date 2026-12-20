import {
    DialogButton,
    DialogCheckbox,
    Dropdown,
    ConfirmModal,
    showModal,
    Focusable,
} from 'millennium';
import { useEffect, useLayoutEffect, useRef, useId, useState, useSyncExternalStore } from 'react';
import { LibraryCustomPhrases } from './custom';
import { chunkedFilterClasses } from './controls';
import { availablePresets } from '../../shared/settings';
import { AI_CATEGORIES } from '../../shared/classification';
import { categoryHelp } from '../ui';
import { libraryModel, filterByAICategory } from './runtime';
import type { NativeFilter } from './model';

function openDisclosure(notes: string, parent: Window) {
    showModal(
        <ConfirmModal
            strTitle="Generative AI disclosure"
            strDescription={notes}
            strOKButtonText="Close"
            bAlertDialog
        />,
        parent,
        { bNeverPopOut: true, strTitle: 'Generative AI disclosure' },
    );
}

function useLibrary(appId?: number) {
    useSyncExternalStore(libraryModel.subscribe, libraryModel.snapshot);
    useEffect(() => {
        if (appId) void libraryModel.request(appId);
    }, [appId]);
    return { settings: libraryModel.settings, entry: appId ? libraryModel.get(appId) : undefined };
}
export function LibraryFilters({
    filter,
    onChange,
    classes = chunkedFilterClasses,
}: {
    filter: NativeFilter;
    onChange?: () => void;
    classes?: Record<string, string>;
}) {
    const { settings } = useLibrary();
    const heading = useId();
    const dropdown = useRef<HTMLDivElement>(null);
    const [controlHeight, setControlHeight] = useState(30);
    useLayoutEffect(() => {
        const control = dropdown.current;
        if (!control) return;
        const measure = () => {
            const height = control.getBoundingClientRect().height;
            if (height >= 24) setControlHeight(height);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(control);
        return () => observer.disconnect();
    }, []);
    useEffect(() => {
        libraryModel.track(filter);
    }, [filter]);
    if (!filter?.m_filterSpec) return null;
    return (
        <Focusable
            className={classes.FilterBucket}
            style={{ minWidth: 0 }}
            aria-labelledby={heading}
            flow-children="column"
        >
            <div id={heading} className={classes.FilterBucketLabel}>
                Generative AI
            </div>
            <div
                ref={dropdown}
                className={[
                    classes.CompatDropDown,
                    libraryModel.mode(filter) !== 'off' && classes.ValueSelected,
                ]
                    .filter(Boolean)
                    .join(' ')}
            >
                <Dropdown
                    {...{
                        strDropDownClassName: classes.DropDownContainer,
                        strDropDownItemClassName: classes.DropDownItems,
                    }}
                    strDefaultLabel="Show All"
                    rgOptions={[
                        ...availablePresets(settings).map((preset) => ({
                            data: preset.mode,
                            label: preset.label,
                        })),
                        { data: 'only', label: 'Show AI types' },
                    ]}
                    selectedOption={
                        libraryModel.mode(filter) === 'off' ? undefined : libraryModel.mode(filter)
                    }
                    onChange={(option) => {
                        libraryModel.select(filter, option.data);
                        onChange?.();
                    }}
                />
            </div>
            {libraryModel.mode(filter) === 'only' && (
                <div className={classes.FilterBucketBoxes}>
                    {AI_CATEGORIES.map((category) => (
                        <div
                            key={category.key}
                            className={[classes.Row, classes.NotMoving].join(' ')}
                        >
                            <DialogCheckbox
                                className={classes.Checkbox}
                                controlled
                                checked={libraryModel.categories(filter).includes(category.key)}
                                label={category.label}
                                tooltip={categoryHelp[category.key]}
                                bottomSeparator="none"
                                onChange={() => {
                                    libraryModel.toggleCategory(filter, category.key);
                                    onChange?.();
                                }}
                            />
                        </div>
                    ))}
                </div>
            )}
            <LibraryCustomPhrases filter={filter} classes={classes} />
            <DialogButton
                className="aif-library-button"
                style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    minWidth: 0,
                    padding: '4px 8px',
                    marginTop: 6,
                    fontSize: 12,
                    height: controlHeight,
                    minHeight: 0,
                    lineHeight: '18px',
                }}
                onClick={(event) =>
                    libraryModel.toggleExceptions(
                        filter,
                        event.currentTarget
                            .closest('[data-aif-library-menu]')
                            ?.getBoundingClientRect().width,
                    )
                }
                aria-haspopup="true"
                aria-label="Exceptions: open Generative AI submenu"
                title="Open the Generative AI exceptions submenu"
            >
                <span
                    style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                    }}
                >
                    Exceptions menu
                    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
                        <path
                            d="M6 3L11 8L6 13"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                        />
                    </svg>
                </span>
            </DialogButton>
        </Focusable>
    );
}

export function LibraryLabel({
    appId,
    placement,
    collectionClass,
}: {
    appId: number;
    placement: 'tag' | 'flyout' | 'details';
    collectionClass?: string;
}) {
    const { settings, entry } = useLibrary(appId);
    if (
        !settings.showAITags ||
        !entry?.classification ||
        (placement !== 'flyout' && settings.libraryPageDisplay !== placement) ||
        (placement === 'flyout' && !settings.libraryFlyoutTags)
    )
        return null;
    const tier = entry.classification;
    const activate = (target: EventTarget | null) => {
        if (!filterByAICategory(tier.key)) {
            const owner = (target as HTMLElement | null)?.ownerDocument?.defaultView;
            openDisclosure(entry.notes, owner ?? window);
        }
    };
    if (placement === 'tag' && collectionClass) {
        return (
            <Focusable
                role="button"
                tabIndex={0}
                className={collectionClass}
                title={`Show only ${tier.label} games`}
                onClick={(event) => {
                    event.stopPropagation();
                    activate(event.currentTarget);
                }}
                onKeyDown={(event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    event.stopPropagation();
                    if (!event.repeat) activate(event.currentTarget);
                }}
                onActivate={(event) => {
                    event.stopPropagation();
                    activate(event.currentTarget ?? event.target);
                }}
            >
                {tier.label}
            </Focusable>
        );
    }
    const label = (
        <DialogButton
            title={`Show only ${tier.label} games\n\n${entry.notes}`}
            style={{
                padding: '3px 8px',
                minWidth: 0,
                width: 'auto',
                fontSize: 12,
                lineHeight: 1.4,
                border: '1px solid rgba(160,190,210,.45)',
                background: 'rgba(20,30,40,.7)',
                color: '#c6e3f2',
            }}
            onClick={(event) => {
                event.stopPropagation();
                activate(event.currentTarget);
            }}
        >
            {tier.label}
        </DialogButton>
    );
    return placement === 'flyout' ? (
        <div style={{ padding: '8px 12px' }}>{label}</div>
    ) : placement === 'details' ? (
        <div style={{ margin: '10px 0' }}>{label}</div>
    ) : (
        label
    );
}

export function LibraryDisclosure({ appId }: { appId: number }) {
    const { settings, entry } = useLibrary(appId);
    const [expanded, setExpanded] = useState(false);
    const disclosureId = useId();
    if (settings.libraryPageDisplay !== 'banner' || !entry?.classification) return null;
    const tier = entry.classification;
    const color = {
        light: '#8fc6ae',
        audio: '#9ebce1',
        visual: '#d5b67c',
        interactive: '#b9a6d9',
        heavy: '#df9a91',
        unclassified: '#aeb9c4',
    }[tier.key];
    return (
        <section
            aria-label="Generative AI disclosure"
            style={{
                margin: '10px 24px',
                position: 'relative',
                zIndex: 1,
                background: 'rgba(0,0,0,.22)',
                borderLeft: `3px solid ${color}`,
                padding: '6px 14px 8px',
                minWidth: 0,
            }}
        >
            <DialogButton
                aria-expanded={expanded}
                aria-controls={disclosureId}
                onClick={() => setExpanded(!expanded)}
                style={{
                    display: 'block',
                    width: '100%',
                    margin: 0,
                    padding: 0,
                    background: 'transparent',
                    lineHeight: '26px',
                    textAlign: 'start',
                }}
            >
                <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <svg
                        aria-hidden="true"
                        width="26"
                        height="26"
                        viewBox="0 0 30 30"
                        style={{ flexShrink: 0, color }}
                    >
                        <circle cx="15" cy="15" r="14" fill="currentColor" opacity=".18" />
                        <path
                            d="M15 6L18 12L24 15L18 18L15 24L12 18L6 15L12 12Z"
                            fill="currentColor"
                        />
                    </svg>
                    <span style={{ flex: 1, fontSize: 13, fontWeight: 700, color: '#c7d5e0' }}>
                        Generative AI disclosure
                    </span>
                    <span aria-hidden="true" style={{ color, fontSize: 12 }}>
                        {expanded ? '▾' : '▸'}
                    </span>
                </span>
            </DialogButton>
            <div style={{ marginInlineStart: 36 }}>
                {settings.showAITags !== false && (
                    <DialogButton
                        title={`Show only ${tier.label} games`}
                        onClick={(event) => {
                            event.stopPropagation();
                            filterByAICategory(tier.key);
                        }}
                        style={{
                            fontSize: 11,
                            color,
                            border: `1px solid ${color}`,
                            borderRadius: 2,
                            padding: '0 4px',
                            width: 'auto',
                            minWidth: 0,
                            minHeight: 0,
                            lineHeight: '16px',
                            background: 'transparent',
                        }}
                    >
                        {tier.label}
                    </DialogButton>
                )}
                <div
                    id={disclosureId}
                    style={{
                        fontSize: 12,
                        lineHeight: 1.5,
                        color: '#a7b4bf',
                        marginTop: 4,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        overflowWrap: 'anywhere',
                        whiteSpace: expanded ? 'pre-wrap' : 'nowrap',
                    }}
                >
                    {entry.notes || 'Disclosure text is unavailable.'}
                </div>
            </div>
        </section>
    );
}
