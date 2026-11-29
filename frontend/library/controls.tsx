import { TextField } from 'millennium';
import type { ComponentType, ComponentProps, InputHTMLAttributes } from 'react';

// Steam forwards remaining TextField props to its input. The SDK omits placeholder's type.
export const LibraryTextField = TextField as ComponentType<
    ComponentProps<typeof TextField> & Pick<InputHTMLAttributes<HTMLInputElement>, 'placeholder'>
>;

export function LibraryMenuStyles() {
    return (
        <style>{`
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
