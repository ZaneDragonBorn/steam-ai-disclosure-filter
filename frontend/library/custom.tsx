import { Focusable, DialogCheckbox, usePluginConfig } from 'millennium';
import { LibraryTextField } from './controls';
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { libraryModel, nativeSelectedChips, nativeChipClasses } from './runtime';
import { AI_FILTER_GROUP, type NativeFilter } from './model';
import { phraseSuggestions } from './phrases';
import { normalizePhrases } from '../../shared/settings';

export function LibraryCustomPhrases({
    filter,
    classes,
}: {
    filter: NativeFilter;
    classes: Record<string, string>;
}) {
    useSyncExternalStore(libraryModel.subscribe, libraryModel.snapshot);
    const [stored, setStored] = usePluginConfig<string[]>('phrases');
    const persisted = normalizePhrases(stored ?? libraryModel.settings.phrases);
    const [selected, setSelected] = useState(persisted);
    const [draft, setDraft] = useState('');
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const pending = useRef(false);
    const [focused, setFocused] = useState(false);
    const [active, setActive] = useState(0);
    const listId = useId();
    useEffect(() => {
        if (!pending.current) setSelected(persisted);
    }, [JSON.stringify(persisted)]);
    const suggestions = phraseSuggestions(draft, selected);
    const open = focused && suggestions.length > 0;
    const save = async (phrase: string, remove = false) => {
        if (pending.current) return;
        const exists = selected.some(
            (value) => value.toLocaleLowerCase() === phrase.toLocaleLowerCase(),
        );
        if (!remove && exists) {
            setDraft('');
            return;
        }
        if (!remove && selected.length >= 30) {
            setError('Remove a phrase before adding another (30 maximum).');
            return;
        }
        const next = remove ? selected.filter((value) => value !== phrase) : [...selected, phrase];
        pending.current = true;
        setSaving(true);
        setError('');
        setSelected(next);
        try {
            await setStored(next);
            if (!remove) setDraft('');
        } catch {
            setSelected(selected);
            setError('Could not save the phrases. Please retry.');
        } finally {
            pending.current = false;
            setSaving(false);
        }
    };
    if (libraryModel.mode(filter) !== 'custom') return null;
    return (
        <div style={{ width: '100%', minWidth: 0, marginTop: 6 }}>
            <div style={{ fontSize: 11, color: '#b8bfc9', fontWeight: 500, marginBottom: 4 }}>
                Disclosure phrases to block
            </div>
            <div
                style={{ position: 'relative' }}
                onFocusCapture={() => setFocused(true)}
                onBlurCapture={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                        setFocused(false);
                }}
            >
                <LibraryTextField
                    placeholder="enter a disclosure phrase"
                    aria-label="Disclosure phrases to block"
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-activedescendant={open ? `${listId}-${active}` : undefined}
                    bShowClearAction
                    style={{ width: '100%', minWidth: 0, boxSizing: 'border-box' }}
                    value={draft}
                    onChange={(event) => {
                        setDraft(event.currentTarget.value.slice(0, 120));
                        setActive(0);
                        setFocused(true);
                    }}
                    onKeyDown={(event) => {
                        if (event.nativeEvent.isComposing) return;
                        if (event.key === 'Escape') {
                            setFocused(false);
                            event.stopPropagation();
                        } else if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                            event.preventDefault();
                            event.stopPropagation();
                            setActive(
                                (value) =>
                                    (value +
                                        (event.key === 'ArrowDown' ? 1 : suggestions.length - 1)) %
                                    suggestions.length,
                            );
                        } else if (event.key === 'Enter' && draft.trim()) {
                            event.preventDefault();
                            event.stopPropagation();
                            void save(suggestions[active] ?? draft.trim());
                        }
                    }}
                />
                {open && (
                    <div
                        id={listId}
                        role="listbox"
                        aria-label="Phrase suggestions"
                        className={classes.FilterBucketBoxes}
                        style={{
                            position: 'absolute',
                            top: '100%',
                            left: 0,
                            minWidth: '100%',
                            width: 'max-content',
                            maxWidth: 280,
                            boxSizing: 'border-box',
                            zIndex: 10,
                            background: '#636874',
                            padding: '4px 8px',
                            borderRadius: 3,
                            boxShadow: '0 2px 8px #000',
                            fontSize: 13,
                        }}
                    >
                        {suggestions.map((phrase, index) => (
                            <div
                                key={phrase}
                                id={`${listId}-${index}`}
                                role="option"
                                className={[classes.Row, classes.NotMoving].join(' ')}
                                aria-selected={index === active}
                                style={{
                                    background: index === active ? '#ffffff14' : undefined,
                                    overflowWrap: 'anywhere',
                                }}
                            >
                                <DialogCheckbox
                                    className={classes.Checkbox}
                                    label={phrase}
                                    controlled
                                    checked={selected.some(
                                        (value) =>
                                            value.toLocaleLowerCase() ===
                                            phrase.toLocaleLowerCase(),
                                    )}
                                    disabled={saving}
                                    bottomSeparator="none"
                                    onChange={() => void save(phrase)}
                                />
                            </div>
                        ))}
                    </div>
                )}
            </div>
            <div
                className={nativeChipClasses?.SearchFilterInput}
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 4,
                    marginTop: selected.length ? 6 : 0,
                    padding: 0,
                    fontSize: 14,
                }}
            >
                {nativeSelectedChips
                    ? nativeSelectedChips(
                          {
                              GetAllSelectedOptions: () =>
                                  selected.map((phrase) => ({
                                      eGroup: AI_FILTER_GROUP,
                                      option: phrase,
                                      name: phrase,
                                  })),
                          },
                          AI_FILTER_GROUP,
                          (_filter, _group, phrase) => {
                              if (!saving) void save(String(phrase), true);
                          },
                      )
                    : selected.map((phrase) => (
                          <Focusable
                              key={phrase}
                              role="button"
                              aria-disabled={saving}
                              className={[classes.FilterStoreTag, classes.Selected].join(' ')}
                              aria-label={`Remove phrase ${phrase}`}
                              title={`Remove phrase ${phrase}`}
                              onActivate={() => {
                                  if (!saving) void save(phrase, true);
                              }}
                              style={{
                                  width: 'auto',
                                  maxWidth: '100%',
                                  minWidth: 0,
                                  boxSizing: 'border-box',
                                  alignItems: 'center',
                                  gap: 6,
                                  height: 22,
                                  lineHeight: '18px',
                                  padding: '2px 6px',
                                  fontSize: 14,
                              }}
                          >
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {phrase}
                              </span>
                              <svg
                                  aria-hidden="true"
                                  width="12"
                                  height="12"
                                  viewBox="0 0 12 12"
                                  style={{ opacity: 0.55, flexShrink: 0 }}
                              >
                                  <path
                                      d="M2 2L10 10M10 2L2 10"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                  />
                              </svg>
                          </Focusable>
                      ))}
            </div>
            {error && (
                <div role="alert" style={{ fontSize: 12, marginTop: 4 }}>
                    {error}
                </div>
            )}
        </div>
    );
}
