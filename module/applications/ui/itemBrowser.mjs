import { getDocFromElement, sortBy } from '../../helpers/utils.mjs';
import { RefreshType, socketEvent } from '../../systemRegistration/socket.mjs';

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/**
 * A UI element which displays the Users defined for this world.
 * Currently active users are always displayed, while inactive users can be displayed on toggle.
 * 
 * The actual items are configured in itemBrowserConfig.mjs
 *
 * @extends ApplicationV2
 * @mixes HandlebarsApplication
 */
export class ItemBrowser extends HandlebarsApplicationMixin(ApplicationV2) {
    constructor(options = {}) {
        super(options);
        this.items = [];
        this.sources = new Set();
        this.fieldFilter = [];
        this.selectedMenu = { path: [], data: null };
        this.config = CONFIG.DH.ITEMBROWSER.compendiumConfig;
        this.presets = {};
        this.compendiumBrowserTypeKey = 'compendiumBrowserDefault';

        this.setupHooks = Hooks.on(socketEvent.Refresh, ({ refreshType }) => {
            if (refreshType === RefreshType.CompendiumBrowser) {
                if (this.rendered) {
                    this.render();
                    this.loadItems();
                }
            }
        });
    }

    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        id: 'itemBrowser',
        classes: ['daggerheart', 'dh-style', 'dialog', 'compendium-browser', 'daggerheart-loader'],
        tag: 'div',
        window: {
            frame: true,
            title: 'DAGGERHEART.UI.ItemBrowser.windowTitle',
            icon: 'fa-solid fa-book-atlas',
            positioned: true,
            resizable: true,
        },
        actions: {
            selectFolder: this.selectFolder,
            expandContent: this.expandContent,
            resetFilters: this.resetFilters,
            sortList: this.sortList,
            openSettings: this.#onOpenSettings,
            viewSheet: this.#onViewSheet,
        },
        position: {
            left: 100,
            width: 850,
            height: 600,
        },
    };

    /** @override */
    static PARTS = {
        sidebar: {
            template: 'systems/daggerheart/templates/ui/itemBrowser/sidebar.hbs',
        },
        list: {
            template: 'systems/daggerheart/templates/ui/itemBrowser/itemBrowser.hbs',
        },
    };

    /* -------------------------------------------- */
    /*  Filter Tracking                             */
    /* -------------------------------------------- */

    /**
     * The currently active search filter.
     * @type {foundry.applications.ux.SearchFilter}
     */
    #search = {};

    #input = {};

    /**
     * Tracks which item IDs are currently displayed, organized by filter type and section.
     * @type {{
     *   inventory: {
     *     search: Set<string>,
     *     input: Set<string>
     *   }
     * }}
     */
    #filteredItems = {
        browser: {
            search: new Set(),
            input: new Set(),
        },
    };

    /** @inheritDoc */
    async _preRender(context, options) {
        this.presets = options.presets ?? {};
        const noFolder = this.presets?.render?.noFolder;
        if (noFolder === true) {
            this.compendiumBrowserTypeKey = 'compendiumBrowserNoFolder';
        }
        const lite = this.presets?.render?.lite;
        if (lite === true) {
            this.compendiumBrowserTypeKey = 'compendiumBrowserLite';
        }
        const userPresetPosition = game.user.getFlag(
            CONFIG.DH.id,
            CONFIG.DH.FLAGS[`${this.compendiumBrowserTypeKey}`].position,
        );
        options.position = userPresetPosition ?? ItemBrowser.DEFAULT_OPTIONS.position;
        delete options.position.zIndex;

        if (!userPresetPosition) {
            const width = noFolder === true || lite === true ? 600 : 850;
            if (this.rendered) this.setPosition({ width });
            else options.position.width = width;
        }

        await super._preRender(context, options);
    }

    /** @inheritDoc */
    async _onRender(context, options) {
        await super._onRender(context, options);

        this.element
            .querySelectorAll('[data-action="selectFolder"]')
            .forEach(element =>
                element.classList.toggle('is-selected', element.dataset.folderId === this.selectedMenu.path.join('.')),
            );

        this._createSearchFilter();

        this.element.classList.toggle('lite', this.presets?.render?.lite === true);
        this.element.classList.toggle('no-folder', this.presets?.render?.noFolder === true);
        this.element.classList.toggle('no-filter', this.presets?.render?.noFilter === true);
        this.element.querySelectorAll('.folder-list > [data-action="selectFolder"]').forEach(element => {
            element.hidden =
                this.presets.render?.folders?.length && !this.presets.render.folders.includes(element.dataset.folderId);
        });
    }

    _onPosition(position) {
        game.user.setFlag(CONFIG.DH.id, CONFIG.DH.FLAGS[`${this.compendiumBrowserTypeKey}`].position, position);
    }

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        htmlElement.querySelectorAll('[data-action="selectFolder"]').forEach(element =>
            element.addEventListener('contextmenu', event => {
                event.target.classList.toggle('expanded');
            }),
        );
    }

    /* -------------------------------------------- */
    /*  Rendering                                   */
    /* -------------------------------------------- */

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.compendiums = this.getCompendiumFolders(foundry.utils.deepClone(this.config));
        context.menu = this.selectedMenu;
        context.formatLabel = this.formatLabel;
        context.formatChoices = this.formatChoices;
        context.items = this.items;
        context.presets = this.presets;
        context.isGM = game.user.isGM;

        return context;
    }

    open(presets = {}) {
        this.presets = presets;
        ItemBrowser.selectFolder.call(this);
    }

    getCompendiumFolders(config, parent = null, depth = 0) {
        let folders = [];
        for (const c of Object.values(config)) {
            const folder = {
                id: c.id,
                label: game.i18n.localize(c.label),
                selected: (!parent || parent.selected) && this.selectedMenu.path[depth] === c.id,
            };
            folder.folders = c.folders
                ? ItemBrowser.sortBy(this.getCompendiumFolders(c.folders, folder, depth + 2), 'label')
                : [];
            folders.push(folder);
        }
        folders.sort((a, b) => a.label.localeCompare(b.label));

        return folders;
    }

    static async selectFolder(_, target) {
        const folderId = target?.dataset?.folderId ?? this.presets.folder,
            folderData = foundry.utils.getProperty(this.config, folderId) ?? {};

        const columns = ItemBrowser.getFolderConfig(folderData).map(col => ({
            ...col,
            label: game.i18n.localize(col.label),
        }));

        const splitPath = folderId?.split('.') ?? [];
        const { pathLabels } = splitPath.reduce(
            (acc, curr) => {
                acc.currentPath = !acc.currentPath ? curr : [acc.currentPath, curr].join('.');
                if (curr === 'folder') return acc;

                const label = foundry.utils.getProperty(this.config, acc.currentPath)?.label;
                if (label) acc.pathLabels.push(game.i18n.localize(label));

                return acc;
            },
            { pathLabels: [], currentPath: '' },
        );

        this.selectedMenu = {
            path: splitPath,
            pathLabels: pathLabels,
            data: {
                ...folderData,
                columns: columns,
            },
        };

        await this.render({ force: true, presets: this.presets });

        if (this.selectedMenu?.data?.type?.length) this.loadItems();
    }

    _replaceHTML(result, content, options) {
        if (!options.isFirstRender) delete result.sidebar;
        super._replaceHTML(result, content, options);
    }

    loadItems() {
        let loadTimeout = this.toggleLoader(true);

        const browserSettings = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.CompendiumBrowserSettings,
        );
        const promises = game.packs.map(pack => pack.getDocuments({ type__in: this.selectedMenu?.data?.type }));

        Promise.all(promises).then(async result => {
            this.items = ItemBrowser.sortBy(
                result.flatMap(r => r).filter(r => !browserSettings.isEntryExcluded.bind(browserSettings)(r)),
                'name',
            );

            // Build Item Sources. We skip for features, as feature attribution isn't generally useful and may be sometimes missed
            this.sources = new Set();
            for (const item of this.items) {
                const source = item.system?.attribution?.source;
                if (source && item.type !== 'feature') {
                    this.sources.add(source);
                }
            }

            /* If any noticeable slowdown occurs, consider replacing with enriching description on clicking to expand descriptions */
            for (const item of this.items) {
                if (['weapon', 'armor'].includes(item.type)) {
                    item.system.enrichedTags = await foundry.applications.handlebars.renderTemplate(
                        'systems/daggerheart/templates/ui/itemBrowser/item-tags.hbs',
                        { item: item.system },
                    );
                }
                item.system.enrichedDescription =
                    (await item.system.getEnrichedDescription?.()) ??
                    (await foundry.applications.ux.TextEditor.implementation.enrichHTML(item.description));
            }

            this.fieldFilter = await this._createFieldFilter();

            if (this.presets?.filter) {
                Object.entries(this.presets.filter).forEach(([k, v]) => {
                    const filter = this.fieldFilter.find(c => c.name === k);
                    if (filter) filter.value = v.value;
                });
                // await this._onInputFilterBrowser();
            }

            const filterList = await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/itemBrowser/filterContainer.hbs',
                {
                    fieldFilter: this.fieldFilter,
                    presets: this.presets,
                    formatChoices: this.formatChoices,
                },
            );

            this.element.querySelector('.filter-content .wrapper').innerHTML = filterList;
            const filterContainer = this.element.querySelector('.filter-header > [data-action="expandContent"]');
            if (this.fieldFilter.length === 0) filterContainer.setAttribute('disabled', '');
            else filterContainer.removeAttribute('disabled');

            const itemList = await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/itemBrowser/itemContainer.hbs',
                {
                    items: this.items,
                    tooltipType: this.items[0] instanceof Item ? 'item' : ['environment', 'adversary'].includes(this.items[0]?.type) ? 'actor' : null,
                    menu: this.selectedMenu,
                    formatLabel: this.formatLabel,
                    viewSheet: this.items[0] instanceof Actor,
                },
            );

            this.element.querySelector('.item-list').innerHTML = itemList;

            this._createFilterInputs();
            await this._onInputFilterBrowser();
            this._createDragProcess();

            clearTimeout(loadTimeout);
            this.toggleLoader(false);
        });
    }

    toggleLoader(state) {
        const container = this.element.querySelector('.item-list');
        return setTimeout(() => {
            container.classList.toggle('daggerheart-loader', state);
        }, 100);
    }

    static expandContent(_, target) {
        const parent = target.parentElement;
        parent.classList.toggle('expanded');
    }

    static sortBy(data, property) {
        return data.sort((a, b) => (a[property] > b[property] ? 1 : -1));
    }

    formatLabel(item, field) {
        const property = foundry.utils.getProperty(item, field.key);
        if (Array.isArray(property)) property.join(', ');
        if (typeof field.format !== 'function') return property ?? '-';
        return _loc(field.format(property, item) ?? '-');
    }

    formatChoices(data) {
        if (!data.field.choices) return null;
        const config = {
            choices: data.field.choices,
        };
        foundry.data.fields.StringField._prepareChoiceConfig(config);
        return config.options.filter(
            c => data.filtered.includes(c.value) || data.filtered.includes(c.label.toLowerCase()),
        );
    }

    async _createFieldFilter() {
        const filters = foundry.utils.deepClone(ItemBrowser.getFolderConfig(this.selectedMenu.data, 'filters'));
        for (const f of filters) {
            if (typeof f.field === 'string') f.field = foundry.utils.getProperty(game, f.field);
            else if (typeof f.choices === 'function') {
                f.choices = await f.choices(this.items);
            }

            // Clear field label so template uses our custom label parameter
            if (f.field && f.label) {
                f.field.label = undefined;
            }

            // Set defaults for name and value. undefined value means match all. null matches strictly null.
            f.name ??= f.key;
            f.value = this.presets?.filter?.[f.name]?.value;
        }

        // Inject attribution if any exist and it hasn't already been added
        if (this.sources.size) {
            const other = _loc('DAGGERHEART.APPLICATIONS.Attribution.other');
            const groupByValue = Object.values(CONFIG.DH.GENERAL.attributionSources).reduce((r, g) => {
                for (const value of g.values) {
                    r[value.label] ??= g.label;
                }
                return r;
            }, {});

            filters.push({
                key: 'system.attribution.source',
                name: 'source',
                label: 'DAGGERHEART.ITEMS.FIELDS.attribution.source.label',
                choices: sortBy(
                    [...this.sources].sort().map(s => ({ group: groupByValue[s] ?? other, value: s, label: s })),
                    v => v.group === 'Daggerheart' ? 0 : v.group,
                ),
            });
        }

        // Assign index value to choices, so that the filter can match the exact value rather than trying to guess types
        for (const f of filters.filter(f => Array.isArray(f.choices))) {
            for (const [index, entry] of f.choices.entries()) {
                entry.index = index;
            }
        }

        return filters;
    }

    /* -------------------------------------------- */
    /*  Search Inputs                               */
    /* -------------------------------------------- */

    /**
     * Create and initialize search filter instance.
     *
     * @private
     */
    _createSearchFilter() {
        //Filters could be a application option if needed
        const filters = [
            {
                key: 'browser',
                input: 'input[type="search"].search-input',
                content: '[data-application-part="list"] .item-list',
                callback: this._onSearchFilterBrowser.bind(this),
            },
        ];

        for (const { key, input, content, callback } of filters) {
            const filter = new foundry.applications.ux.SearchFilter({
                inputSelector: input,
                contentSelector: content,
                callback,
            });
            filter.bind(this.element);
            this.#search[key] = filter;
        }
    }

    /* -------------------------------------------- */
    /*  Filter Inputs                                */
    /* -------------------------------------------- */

    _createFilterInputs() {
        const inputs = [
            {
                key: 'browser',
                container: '[data-application-part="list"] .filter-content .wrapper',
                content: '[data-application-part="list"] .item-list',
                callback: this._onInputFilterBrowser.bind(this),
            },
        ];

        inputs.forEach(m => {
            const container = this.element.querySelector(m.container);
            if (!container) return (this.#input[m.key] = {});
            const inputs = container.querySelectorAll('input, select');
            inputs.forEach(input => {
                input.addEventListener('change', this._onInputFilterBrowser.bind(this));
            });
            this.#filteredItems[m.key].input = new Set(this.items.map(i => i.id));
            this.#input[m.key] = inputs;
        });
    }

    /**
     * Handle invetory items search and filtering.
     * @param {KeyboardEvent} event  The keyboard input event.
     * @param {string} query         The input search string.
     * @param {RegExp} rgx           The regular expression query that should be matched against.
     * @param {HTMLElement} html     The container to filter items from.
     * @protected
     */
    async _onSearchFilterBrowser(event, query, rgx, html) {
        this.#filteredItems.browser.search.clear();

        for (const li of html.querySelectorAll('.item-container')) {
            const itemUUID = li.dataset.itemUuid,
                item = this.items.find(i => i.uuid === itemUUID);
            if (!item) continue;
            const matchesSearch = !query || foundry.applications.ux.SearchFilter.testQuery(rgx, item.name);
            if (matchesSearch) this.#filteredItems.browser.search.add(item.id);
            const { input } = this.#filteredItems.browser;
            li.hidden = !(input.has(item.id) && matchesSearch);
        }
    }

    /**
     * Callback when filters change
     * @param {PointerEvent} event
     * @param {HTMLElement} html
     */
    async _onInputFilterBrowser(event) {
        this.#filteredItems.browser.input.clear();

        if (event) {
            // Set the value in the filter. Those with choices use the index value and pull from the data there
            // Null is a valid value, but undefined matches everything
            const filter = this.fieldFilter.find(f => f.name === event.target.name);
            const value = event.target.value;
            filter.value = filter.choices
                ? filter.choices[value ? Number(value) : null]?.value
                : value || undefined;
        }

        for (const li of this.element.querySelectorAll('.item-container')) {
            const itemUUID = li.dataset.itemUuid;
            const item = this.items.find(i => i.uuid === itemUUID);

            if (!item) continue;

            const matchesMenu =
                this.fieldFilter.length === 0 ||
                this.fieldFilter.every(
                    f => f.value === undefined || ItemBrowser.evaluateFilter(item, this.createFilterData(f)),
                );
            if (matchesMenu) this.#filteredItems.browser.input.add(item.id);

            const { search } = this.#filteredItems.browser;
            li.hidden = !((this.#search.browser.query.length === 0 || search.has(item.id)) && matchesMenu);
        }
    }

    /**
     * Foundry evaluateFilter doesn't allow you to match if filter values are included into item data
     * @param {*} obj
     * @param {*} filter
     */
    static evaluateFilter(obj, filter) {
        let docValue = foundry.utils.getProperty(obj, filter.field);
        let filterValue = filter.value;
        switch (filter.operator) {
            case 'contains2':
                filterValue = Array.isArray(filterValue) ? filterValue : [filterValue];
                docValue = Array.isArray(docValue) ? docValue : [docValue];
                return docValue.some(dv => filterValue.includes(dv));
            case 'contains3':
                return Object.values(docValue ?? {}).some(f => f.value === filterValue);
            default:
                return foundry.applications.ux.SearchFilter.evaluateFilter(obj, filter);
        }
    }

    createFilterData(filter) {
        return {
            field: filter.key,
            value: filter.value === null || typeof filter.value === 'boolean' || !Number.isNumeric(filter.value)
                ? ['true', 'false'].includes(filter.value)
                    ? filter.value === 'true'
                    : filter.value
                : Number(filter.value),
            operator: filter.operator,
            negate: filter.negate,
        };
    }

    static resetFilters() {
        this.render({ force: true });
        this.loadItems();
    }

    static getFolderConfig(folder, property = 'columns') {
        if (!folder) return [];
        return folder[property] ?? CONFIG.DH.ITEMBROWSER.typeConfig[folder.listType]?.[property] ?? [];
    }

    /** @this {ItemBrowser} */
    static sortList(_, target) {
        const key = target.dataset.sortKey,
            type = !target.dataset.sortType || target.dataset.sortType === 'DESC' ? 'ASC' : 'DESC',
            itemListContainer = target.closest('.compendium-results').querySelector('.item-list'),
            itemList = itemListContainer.querySelectorAll('.item-container');

        target
            .closest('.item-list-header')
            .querySelectorAll('[data-sort-key]')
            .forEach(b => (b.dataset.sortType = ''));
        target.dataset.sortType = type;

        const sortBy = this.selectedMenu?.data?.columns?.find(f => f.key === key)?.sortBy
            ?? (v => isNaN(v) ? v : Number(v));
        const newOrder = [...itemList].reverse().sort((a, b) => {
            const aProp = a.querySelector(`[data-item-key="${key}"]`);
            const bProp = b.querySelector(`[data-item-key="${key}"]`);
            const aValue = sortBy(aProp.innerText);
            const bValue = sortBy(bProp.innerText);
            if (type === 'DESC') {
                return aValue < bValue ? 1 : -1;
            } else {
                return aValue > bValue ? 1 : -1;
            }
        });

        itemListContainer.replaceChildren(...newOrder);
    }

    /** @this {ItemBrowser} */
    static async #onOpenSettings() {
        const settingsUpdated = await game.system.api.applications.dialogs.CompendiumBrowserSettingsDialog.configure();
        if (settingsUpdated) {
            if (this.rendered) {
                this.render();
                this.loadItems();
            }
            await game.socket.emit(`system.${CONFIG.DH.id}`, {
                action: socketEvent.Refresh,
                data: {
                    refreshType: RefreshType.CompendiumBrowser,
                },
            });
        }
    }

    static async #onViewSheet(_, target) {
        const document = await getDocFromElement(target);
        document?.sheet?.render(true);
    }

    _createDragProcess() {
        new foundry.applications.ux.DragDrop.implementation({
            dragSelector: '.item-container',
            permissions: {
                dragstart: this._canDragStart.bind(this),
            },
            callbacks: {
                dragstart: this._onDragStart.bind(this),
            },
        }).bind(this.element);
    }

    async _onDragStart(event) {
        const { itemUuid } = event.target.closest('[data-item-uuid]').dataset;
        const item = await foundry.utils.fromUuid(itemUuid);
        const dragData = item.toDragData();

        const img = event.target.querySelector('img') ?? event.target.closest('img');
        const { width, height } = img.getBoundingClientRect();
        const preview = foundry.applications.ux.DragDrop.implementation.createDragImage(img, width, height);
        event.dataTransfer.setData('text/plain', JSON.stringify(dragData));
        event.dataTransfer.setDragImage(preview, width / 2, height / 2);
    }

    _canDragStart() {
        return true;
    }

    static injectSidebarButton(html) {
        const config = CONFIG.DH.ITEMBROWSER.compendiumConfig;
        const actorFolders = Object.values(config).filter(c => c.documentName === 'Actor').map(c => c.id);
        const itemFolders = Object.values(config).filter(c => c.documentName === 'Item').map(c => c.id);

        const sectionId = html.dataset.tab;
        const menus = {
            actors: game.user.isGM ? {
                folder: 'adversaries',
                render: {
                    folders: actorFolders,
                },
            } : null,
            items: {
                folder: 'equipments',
                render: {
                    folders: itemFolders.filter(i => i !== 'features'),
                },
            },
            compendium: {
                render: {
                    folders: game.user.isGM ? null : itemFolders,
                },
            },
        };

        if (menus[sectionId]) {
            const headerActions = html.querySelector('.header-actions');

            const button = document.createElement('button');
            button.type = 'button';
            button.classList.add('open-compendium-browser');
            button.innerHTML = `
                <i class="fa-solid fa-book-atlas"></i>
                ${game.i18n.localize('DAGGERHEART.UI.Tooltip.compendiumBrowser')}
            `;
            button.addEventListener('click', event => {
                ui.compendiumBrowser.open(menus[sectionId]);
            });

            headerActions.append(button);
        }
    }

    async close(options = {}) {
        Hooks.off(socketEvent.Refresh, this.setupHooks);
        await super.close(options);
    }
}
