import { LibraryFilters, LibraryLabel, LibraryDisclosure } from './components';
import { libraryModel, removeLibraryPhrase } from './runtime';
import { LibraryMenu } from './exceptions';
export { startLibrary } from './runtime';

/** Components are rendered by Steam's existing React tree through Millennium source hooks. */
export const library = {
    restoreSpec: libraryModel.restore.bind(libraryModel),
    storedSpec: libraryModel.storedSpec.bind(libraryModel),
    matches: libraryModel.matches.bind(libraryModel),
    isEmpty: libraryModel.isEmpty.bind(libraryModel),
    isEmptyDraft: libraryModel.isEmptyDraft.bind(libraryModel),
    reset: libraryModel.reset.bind(libraryModel),
    toggleCategory: libraryModel.toggleCategory.bind(libraryModel),
    removePhrase: removeLibraryPhrase,
    selectedOptions: libraryModel.selectedOptions.bind(libraryModel),
    tooltip: libraryModel.tooltip.bind(libraryModel),
    sortOptions: libraryModel.sortOptions.bind(libraryModel),
    sortComparator: libraryModel.sortComparator.bind(libraryModel),
    sortSection: libraryModel.sortSection.bind(libraryModel),
    Filters: (props: Parameters<typeof LibraryFilters>[0]) => (
        <LibraryFilters key="aif-library-filter" {...props} />
    ),
    Menu: LibraryMenu,
    Tag: ({ appId, collectionClass }: { appId: number; collectionClass?: string }) => (
        <LibraryLabel
            key="aif-library-tag"
            appId={appId}
            placement="tag"
            collectionClass={collectionClass}
        />
    ),
    Flyout: ({ appId }: { appId: number }) => (
        <LibraryLabel key="aif-library-flyout" appId={appId} placement="flyout" />
    ),
    // The neighboring Steam play bar already uses the raw App ID as its key.
    Banner: ({ appId }: { appId: number }) => (
        <LibraryDisclosure key={`aif-library-banner-${appId}`} appId={appId} />
    ),
    GameDetails: ({ appId }: { appId: number }) => (
        <LibraryLabel key="aif-library-details" appId={appId} placement="details" />
    ),
};
