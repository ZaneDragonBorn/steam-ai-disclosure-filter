import { TextField } from 'millennium';
import type { ComponentType, ComponentProps, InputHTMLAttributes } from 'react';

// Steam forwards remaining TextField props to its input. The SDK omits placeholder's type.
export const LibraryTextField = TextField as ComponentType<
    ComponentProps<typeof TextField> & Pick<InputHTMLAttributes<HTMLInputElement>, 'placeholder'>
>;

// The chunked client inlines CSS module hashes instead of exposing its class map.
export const chunkedFilterClasses = {
    FilterBucket: 'aif-library-filter-bucket',
    FilterBucketLabel: 'aif-library-filter-heading',
    FilterStoreTag: 'aif-library-phrase-chip',
    CompatDropDown: 'aif-library-dropdown',
    ValueSelected: 'aif-library-selected',
    DropDownContainer: 'aif-library-options',
    DropDownItems: 'aif-library-option',
    FilterBucketBoxes: 'aif-library-boxes',
    Row: 'aif-library-row',
    Checkbox: 'aif-library-check',
};

export function LibraryMenuStyles() {
    return (
        <style>{`
        [data-aif-library-menu] .aif-library-filter-bucket { align-self: start; }
        [data-aif-library-menu] .aif-library-filter-heading {
            color: #26b7ff; font-size: 12px; font-weight: 500; text-transform: uppercase;
        }
        [data-aif-library-menu] .aif-library-dropdown { margin-block: 3px; font-size: 12px; }
        [data-aif-library-menu] .aif-library-dropdown ._DialogInputContainer {
            color: #ccc; background: #52535b; padding: 0; font-size: 12px; font-weight: 100;
            justify-content: flex-start; box-shadow: none;
        }
        [data-aif-library-menu] .aif-library-dropdown .DialogDropDown_CurrentDisplay {
            width: 100%; white-space: nowrap; text-overflow: ellipsis; padding: 6px 12px;
        }
        [data-aif-library-menu] .aif-library-dropdown .DialogDropDown_Arrow {
            position: relative; top: auto; inset-inline-end: auto; padding: 2px 3px 0 0;
            width: 18px; height: 18px; flex-shrink: 0;
        }
        [data-aif-library-menu] .aif-library-dropdown .DialogDropDown_Arrow svg { fill: #969696; }
        [data-aif-library-menu] .aif-library-selected ._DialogInputContainer {
            background: #639eff; color: white;
        }
        [data-aif-library-menu] .aif-library-selected .DialogDropDown_Arrow svg { fill: #fff; }
        .aif-library-options .aif-library-option { padding: 5px 8px 5px 5px; font-size: 13px; }
        [data-aif-library-menu] .aif-library-boxes { padding-block: 4px; }
        [data-aif-library-menu] .aif-library-row { display: flex; }
        [data-aif-library-menu] .aif-library-row .aif-library-check.DialogCheckbox_Container {
            display: flex; align-items: center; padding: 2px 0; margin: 0; font-size: 12px;
        }
        [data-aif-library-menu] .aif-library-check .DialogCheckbox {
            width: 16px; height: 16px; min-width: 16px; min-height: 16px;
        }
        [data-aif-library-menu] .aif-library-check svg {
            width: 14px; height: 14px; margin-inline-start: 1px;
        }
        [data-aif-library-menu] .aif-library-phrase-chip {
            display: inline-flex; border-radius: 2px; background: #1a9fff; color: #fff;
        }
        [data-aif-library-menu] .aif-library-phrase-chip:hover,
        [data-aif-library-menu] .aif-library-phrase-chip:focus-visible { background: #308bdb; }
        [data-aif-library-menu] .aif-library-button {
            background: #52535b; color: #dcdedf; box-shadow: none;
        }
        [data-aif-library-menu] .aif-library-button:hover,
        [data-aif-library-menu] .aif-library-button:focus-visible {
            background: #676974; color: #fff;
        }
        [data-aif-library-menu] .aif-library-button:active { background: #41434b; }
        [data-aif-library-menu] .aif-library-button:disabled { opacity: .45; }
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb {
            appearance: none; border: 0; padding: 2px 0; margin: 0; font: inherit;
            width: auto; min-width: 0; min-height: 0; height: auto; text-transform: inherit;
            cursor: pointer;
        }
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb,
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb:hover,
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb.gpfocus,
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb:enabled:active {
            background: transparent; color: inherit; box-shadow: none; text-shadow: none;
            filter: none; scale: none;
        }
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb::before,
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb::after { content: none; }
        [data-aif-library-menu] button.DialogButton.aif-library-breadcrumb:focus-visible {
            outline: 1px solid currentColor; outline-offset: 3px;
        }
        [data-aif-library-menu] input::placeholder { color: #929aa5; font-style: italic; }
        [data-aif-library-menu] .aif-library-chip { background: #2a475e; color: #c6d4df; box-shadow: none; }
        [data-aif-library-menu] .aif-library-chip:hover,
        [data-aif-library-menu] .aif-library-chip:focus-visible { background: #38647f; color: #fff; }
    `}</style>
    );
}
