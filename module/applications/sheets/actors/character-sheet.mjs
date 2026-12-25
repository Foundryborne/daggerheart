import DHBaseActorSheet from '../api/base-actor.mjs';
import DhDeathMove from '../../dialogs/deathMove.mjs';
import { CharacterLevelup, LevelupViewMode } from '../../levelup/_module.mjs';
import DhCharacterCreation from '../../characterCreation/characterCreation.mjs';
import FilterMenu from '../../ux/filter-menu.mjs';
import { getArmorSources, getDocFromElement, getDocFromElementSync, itemAbleRollParse } from '../../../helpers/utils.mjs';
import { sortBy } from '../../../helpers/functional.mjs';

/** 
 * @import DhCharacter from '../../../data/actor/character.mjs';
 */

/**
 * @typedef {import('@client/applications/_types.mjs').ApplicationClickAction} ApplicationClickAction 
 */

/** @extends {DHBaseActorSheet<DhActor<DhCharacter>>} */
export default class CharacterSheet extends DHBaseActorSheet {
    /**@inheritdoc */
    static DEFAULT_OPTIONS = {
        classes: ['character'],
        position: { width: 850, height: 800 },
        actions: {
            toggleVault: CharacterSheet.#onToggleVault,
            rollAttribute: CharacterSheet.#onRollAttribute,
            toggleHitPoints: CharacterSheet.#onToggleHitPoints,
            toggleStress: CharacterSheet.#onToggleStress,
            toggleArmor: CharacterSheet.#onToggleArmor,
            toggleHope: CharacterSheet.#onToggleHope,
            toggleLoadoutView: CharacterSheet.#onToggleLoadoutView,
            openPack: CharacterSheet.#onOpenPack,
            makeDeathMove: CharacterSheet.#onMakeDeathMove,
            levelManagement: CharacterSheet.#levelManagement,
            viewLevelups: CharacterSheet.#onViewLevelups,
            resetCharacter: CharacterSheet.#onResetCharacter,
            toggleEquipItem: CharacterSheet.#onToggleEquipItem,
            toggleVersatileWeapon: CharacterSheet.#onToggleVersatileWeapon,
            toggleResourceDice: CharacterSheet.#onToggleResourceDice,
            handleResourceDice: CharacterSheet.#onHandleResourceDice,
            advanceResourceDie: CharacterSheet.#onAdvanceResourceDie,
            toggleItemReload: CharacterSheet.#onToggleItemReload,
            cancelBeastform: CharacterSheet.#onCancelBeastform,
            toggleResourceManagement: CharacterSheet.#onToggleResourceManagement,
            takeShortrest: this.#onTakeShortrest,
            takeLongrest: this.#onTakeLongrest,
            viewParty: CharacterSheet.#onViewParty,
            toggleArmorMangement: CharacterSheet.#onToggleArmorManagement
        },
        window: {
            resizable: true,
            controls: [
                {
                    icon: 'fa-solid fa-angles-up',
                    label: 'DAGGERHEART.ACTORS.Character.viewLevelups',
                    action: 'viewLevelups'
                },
                {
                    icon: 'fa-solid fa-arrow-rotate-left',
                    label: 'DAGGERHEART.ACTORS.Character.resetCharacter',
                    action: 'resetCharacter'
                }
            ]
        },
        dragDrop: [
            {
                dragSelector: '[data-item-id][draggable="true"], [data-item-id] [draggable="true"]',
                dropSelector: null
            }
        ],
        contextMenus: [
            {
                handler: CharacterSheet.#getCreationMainContextOptions,
                selector: '.character-details [data-action="editDoc"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            },
            {
                handler: DHBaseActorSheet.getBaseAttackContextOptions,
                selector: '[data-item-uuid][data-type="attack"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            },
            {
                handler: CharacterSheet.#getDomainCardContextOptions,
                selector: '[data-item-uuid][data-type="domainCard"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            },
            {
                handler: CharacterSheet.#getEquipmentContextOptions,
                selector: '[data-item-uuid][data-type="armor"], [data-item-uuid][data-type="weapon"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            },
            {
                handler: CharacterSheet.#getItemContextOptions,
                selector: '[data-item-uuid][data-type="consumable"], [data-item-uuid][data-type="loot"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            }
        ]
    };

    /** @inheritDoc */
    _getFrameButtons(options) {
        const buttons = super._getFrameButtons(options);

        const partyButton = !this.document.parties.size ? [] : [
            {
                icon: 'fa-solid fa-fw fa-users ',
                label: 'DAGGERHEART.ACTORS.Character.viewParty',
                action: 'viewParty'
            }
        ];

        return [
            ...partyButton,
            {
                icon: 'fa-solid fa-fw fa-utensils',
                label: 'DAGGERHEART.APPLICATIONS.Downtime.shortRest.title',
                action: 'takeShortrest'
            },
            {
                icon: 'fa-solid fa-fw fa-bed',
                label: 'DAGGERHEART.APPLICATIONS.Downtime.longRest.title',
                action: 'takeLongrest'
            },
            ...buttons
        ];
    }

    /**@override */
    static PARTS = {
        limited: {
            id: 'limited',
            scrollable: ['.limited-container'],
            template: 'systems/daggerheart/templates/sheets/actors/character/limited.hbs'
        },
        sidebar: {
            id: 'sidebar',
            scrollable: ['.shortcut-items-section'],
            template: 'systems/daggerheart/templates/sheets/actors/character/sidebar.hbs'
        },
        header: {
            id: 'header',
            template: 'systems/daggerheart/templates/sheets/actors/character/header.hbs'
        },
        features: {
            id: 'features',
            scrollable: ['.features-sections'],
            template: 'systems/daggerheart/templates/sheets/actors/character/features.hbs'
        },
        loadout: {
            id: 'loadout',
            scrollable: ['.items-section'],
            template: 'systems/daggerheart/templates/sheets/actors/character/loadout.hbs'
        },
        inventory: {
            id: 'inventory',
            scrollable: ['.items-section'],
            template: 'systems/daggerheart/templates/sheets/actors/character/inventory.hbs'
        },
        biography: {
            id: 'biography',
            scrollable: ['.items-section'],
            template: 'systems/daggerheart/templates/sheets/actors/character/biography.hbs'
        },
        effects: {
            id: 'effects',
            scrollable: ['.effects-sections'],
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-effects.hbs'
        }
    };

    /* -------------------------------------------- */

    /** @inheritdoc */
    static TABS = {
        primary: {
            tabs: [{ id: 'features' }, { id: 'loadout' }, { id: 'inventory' }, { id: 'biography' }, { id: 'effects' }],
            initial: 'features',
            labelPrefix: 'DAGGERHEART.GENERAL.Tabs'
        }
    };

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        htmlElement.querySelectorAll('.inventory-item-resource').forEach(element => {
            element.addEventListener('change', this.updateItemResource.bind(this));
            element.addEventListener('click', e => e.stopPropagation());
        });

        // Add listener for armor marks input
        htmlElement.querySelectorAll('.armor-marks-input').forEach(element => {
            element.addEventListener('change', this.updateArmorMarks.bind(this));
        });

        htmlElement.querySelectorAll('.item-resource.die').forEach(element => {
            element.addEventListener('contextmenu', this.lowerResourceDie.bind(this));
        });
    }

    /**  @inheritdoc */
    _initializeApplicationOptions(options) {
        const applicationOptions = super._initializeApplicationOptions(options);

        if (applicationOptions.document.testUserPermission(game.user, 'LIMITED', { exact: true })) {
            applicationOptions.position.width = 360;
            applicationOptions.position.height = 'auto';
        }

        return applicationOptions;
    }

    /** @inheritdoc */
    _toggleDisabled(disabled) {
        // Overriden to only disable text inputs by default.
        // Everything else is done by checking @root.editable in the sheet
        const form = this.form;
        for (const input of form.querySelectorAll('input:not([type=search]), .editor.prosemirror')) {
            input.disabled = disabled;
        }
        for (const element of form.querySelectorAll('.input[contenteditable]')) {
            element.classList.toggle('disabled', disabled);
        }
    }

    /** @inheritDoc */
    async _onRender(context, options) {
        await super._onRender(context, options);

        if (!this.document.testUserPermission(game.user, 'LIMITED', { exact: true })) {
            this.element
                .querySelector('.level-value')
                ?.addEventListener('change', event => this.document.updateLevel(Number(event.currentTarget.value)));

            const observer = this.document.testUserPermission(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER, {
                exact: true
            });
            if (observer) {
                this.element.querySelector('.window-content').classList.add('viewMode');
            }

            this._createFilterMenus();
            this._createSearchFilter();
        }
    }

    /* -------------------------------------------- */
    /*  Prepare Context                             */
    /* -------------------------------------------- */

    /** @inheritdoc */
    async _prepareContext(_options) {
        const context = await super._prepareContext(_options);

        context.domains = CONFIG.DH.DOMAIN.allDomains();
        context.attributes = Object.keys(this.document.system.traits).reduce((acc, key) => {
            acc[key] = {
                ...this.document.system.traits[key],
                label: _loc(CONFIG.DH.ACTOR.abilities[key].label),
                verbs: CONFIG.DH.ACTOR.abilities[key].verbs.map(x => game.i18n.localize(x)),
                isSpellcasting: this.document.system.spellcastModifierTrait?.key === key
            };

            return acc;
        }, {});

        context.resources = Object.keys(this.document.system.resources).reduce((acc, key) => {
            acc[key] = this.document.system.resources[key];
            return acc;
        }, {});
        const maxResource = Math.max(context.resources.hitPoints.max, context.resources.stress.max);
        context.resources.hitPoints.emptyPips =
            context.resources.hitPoints.max < maxResource ? maxResource - context.resources.hitPoints.max : 0;
        context.resources.stress.emptyPips =
            context.resources.stress.max < maxResource ? maxResource - context.resources.stress.max : 0;

        context.equippedItems = sortBy(
            this.document.items.filter(i => i.system.equipped && (i.type === 'weapon' || i.usable)),
            i => (i.type === 'weapon' ? (i.system.secondary ? 1 : 0) : 2)
        );

        context.beastformActive = this.document.effects.find(x => x.type === 'beastform');

        return context;
    }

    /**@inheritdoc */
    async _preparePartContext(partId, context, options) {
        context = await super._preparePartContext(partId, context, options);
        switch (partId) {
            case 'header':
                await this._prepareHeaderContext(context, options);
                break;
            case 'features':
                await this._prepareFeaturesContext(context, options);
                break;
            case 'loadout':
                await this._prepareLoadoutContext(context, options);
                break;
            case 'sidebar':
                await this._prepareSidebarContext(context, options);
                break;
            case 'biography':
                await this._prepareBiographyContext(context, options);
                break;
        }

        return context;
    }

    async _prepareHeaderContext(context, _options) {
        context.hasExtraResources = Boolean(Object.keys(this.document.system.availableExtraResources).length);
    }

    async _prepareFeaturesContext(context, _options) {
        const actor = this.actor;
        const features = actor.itemTypes.feature;
        const { value: classItem, subclass } = actor.system.class ?? {};
        const { value: multiclass, subclass: multiSubclass } = actor.system.multiclass ?? {};
        const anchorItems = [
            ...actor.itemTypes.transformation,
            actor.system.ancestry,
            actor.system.community,
            classItem,
            subclass,
            multiclass,
            multiSubclass
        ].filter(Boolean);

        const groups = anchorItems.map(item => {
            const type = item.system.isMulticlass ? (item.type === 'class' ? 'multiclass' : 'multiclassSubclass') : item.type;
            const label = type === 'multiclass' 
                ? 'DAGGERHEART.GENERAL.multiclass'
                : type === 'multiclassSubclass' 
                    ? `${game.i18n.localize('DAGGERHEART.GENERAL.multiclass')} ${game.i18n.localize('TYPES.Item.subclass')}`
                    : `TYPES.Item.${type}`;
            const linked = item.system.getLinkedItems();
            return {
                title: `${_loc(label)} - ${item.name}`,
                type,
                // If the item should be clickable/deletable
                anchorItem: !['class', 'subclass'].includes(item.type) ? item : null,
                deleteUuid: item.type === 'transformation' ? item.uuid : null,
                values: linked.filter(i => i.type === 'feature' && actor.system.isItemAvailable(i))
            }
        }).filter(g => g.values.length || g.deleteUuid);

        const companionFeatures = features.filter(f => 
            f.system.granter?.type === CONFIG.DH.ITEM.featureTypes.companion.id);
        if (companionFeatures.length) {
            groups.push({
                title: _loc('DAGGERHEART.ACTORS.Character.companionFeatures'),
                type: 'companion',
                values: companionFeatures
            });
        }

        const assignedFeatures = groups.flatMap(g => g.values.map(f => f.id));
        const looseFeatures = features.filter(i => !assignedFeatures.includes(i.id) && actor.system.isItemAvailable(i));
        groups.push({ 
            title: game.i18n.localize('DAGGERHEART.GENERAL.features'),
            type: 'feature',
            canCreate: true,
            values: looseFeatures
        })

        context.featureGroups = groups;
    }

    /**
     * Prepare render context for the Loadout part.
     * @param {ApplicationRenderContext} context
     * @param {ApplicationRenderOptions} options
     * @returns {Promise<void>}
     * @protected
     */
    async _prepareLoadoutContext(context, _options) {
        context.cardView = game.user.getFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.displayDomainCardsAsCard);
    }

    /**
     * Prepare render context for the Sidebar part.
     * @param {ApplicationRenderContext} context
     * @param {ApplicationRenderOptions} options
     * @returns {Promise<void>}
     * @protected
     */
    async _prepareSidebarContext(context, _options) {
        context.isDeath = this.document.system.deathMoveViable;
    }

    /**
     * Prepare render context for the Biography part.
     * @param {ApplicationRenderContext} context
     * @param {ApplicationRenderOptions} options
     * @returns {Promise<void>}
     * @protected
     */
    async _prepareBiographyContext(context, _options) {
        const { system } = this.document;
        const { TextEditor } = foundry.applications.ux;

        const paths = {
            background: 'biography.background',
            connections: 'biography.connections'
        };

        for (const [key, path] of Object.entries(paths)) {
            const value = foundry.utils.getProperty(system, path);
            context[key] = {
                field: system.schema.getField(path),
                value,
                enriched: await TextEditor.implementation.enrichHTML(value, {
                    secrets: this.document.isOwner,
                    relativeTo: this.document
                })
            };
        }
    }

    /* -------------------------------------------- */
    /*  Context Menu                                */
    /* -------------------------------------------- */

    static #getCreationMainContextOptions() {
        /** Returns true if the item is managed by the level up wizard. Such items shouldn't allow things like manual removal */
        function isItemWizardManaged(item) {
            const actor = item?.actor;
            if (!actor) return false;

            // If levelup automation is off in general or for this character, all items are unmanaged
            // This is disabled until we track on the actor whether it was managed by a wizard or not
            // const levelupAuto = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Automation).levelupAuto;
            // if (!levelupAuto) return false;

            // Core items aren't part of levelup data. TODO: add some way to flag a specific character as no auto leveling
            // If any core item is missing, we presume the entire thing is shot and let the user delete things
            const classPair = actor.system.class;
            const ancestry = actor.system.ancestry;
            const community = actor.system.community;
            if (!classPair.value || !classPair.subclass || !ancestry || !community) return false;

            const coreItems = [ancestry, community, actor.system.community, classPair?.value, classPair?.subclass];
            if (coreItems.includes(item)) return true;

            const levelups = Object.values(actor.system.levelData?.levelups) ?? [];
            const uuid = item.uuid;
            const sourceUuid = item.sourceUuid; // on older characters this may be missing
            return levelups.some(data => {
                if (item.type === 'subclass') {
                    const selectedSubclasses = data.selections.map(s => s.secondaryData?.subclass).filter(s => !!s);
                    return sourceUuid
                        ? selectedSubclasses.includes(sourceUuid)
                        : selectedSubclasses.length && item.system.isMulticlass;
                }

                const matchesCard = data.achievements.domainCards.some(i => i.itemUuid === uuid);
                const matchesSelection = data.selections.some(s => s.itemUuid === uuid);
                return matchesCard || matchesSelection;
            });
        }

        return [
            {
                label: 'CONTROLS.CommonDelete',
                icon: 'fa-solid fa-trash',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc?.isOwner && !isItemWizardManaged(doc);
                },
                onClick: async (event, target) => {
                    const doc = await getDocFromElement(target);
                    if (event.shiftKey) return doc.delete();
                    else return doc.deleteDialog();
                }
            }
        ];
    }

    /**
     * Get the set of ContextMenu options for DomainCards.
     * @returns {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} - The Array of context options passed to the ContextMenu instance
     * @this {CharacterSheet}
     * @protected
     */
    static #getDomainCardContextOptions() {
        /**@type {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} */
        const options = [
            {
                label: 'toLoadout',
                icon: 'fa-solid fa-arrow-up',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc?.isOwner && doc.system.inVault;
                },
                onClick: async (event, target) => {
                    const doc = await getDocFromElement(target);
                    await doc.system.toggleVault(event, false);
                }
            },
            {
                label: 'recall',
                icon: 'fa-solid fa-bolt-lightning',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc?.isOwner && doc.system.inVault;
                },
                onClick: async (event, target) => {
                    const doc = await getDocFromElement(target);
                    await doc.system.toggleVault(event, false, true);
                }
            },
            {
                label: 'toVault',
                icon: 'fa-solid fa-arrow-down',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc?.isOwner && !doc.system.inVault;
                },
                onClick: async (event, target) => {
                    const doc = await getDocFromElement(target);
                    await doc.system.toggleVault(event, true);
                }
            }
        ].map(option => ({
            ...option,
            label: `DAGGERHEART.APPLICATIONS.ContextMenu.${option.label}`,
            icon: `<i class="${option.icon}"></i>`
        }));

        return [...options, ...this._getContextMenuCommonOptions.call(this, { usable: true, toChat: true })];
    }

    /**
     * Get the set of ContextMenu options for Armors and Weapons.
     * @returns {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} - The Array of context options passed to the ContextMenu instance
     * @this {CharacterSheet}
     * @protected
     */
    static #getEquipmentContextOptions() {
        const options = [
            {
                label: 'toggleVersatile',
                icon: 'fa-solid fa-right-left',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc.isOwner && doc && doc.system.itemFeatures?.versatile;
                },
                onClick: (event, target) => CharacterSheet.#onToggleVersatileWeapon.call(this, event, target)
            },
            {
                label: 'equip',
                icon: 'fa-solid fa-hands',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc.isOwner && doc && !doc.system.equipped;
                },
                onClick: (event, target) => CharacterSheet.#onToggleEquipItem.call(this, event, target)
            },
            {
                label: 'unequip',
                icon: 'fa-solid fa-hands',
                visible: target => {
                    const doc = getDocFromElementSync(target);
                    return doc.isOwner && doc && doc.system.equipped;
                },
                onClick: (event, target) => CharacterSheet.#onToggleEquipItem.call(this, event, target)
            }
        ].map(option => ({
            ...option,
            label: `DAGGERHEART.APPLICATIONS.ContextMenu.${option.label}`,
            icon: `<i class="${option.icon}"></i>`
        }));

        return [...options, ...this._getContextMenuCommonOptions.call(this, { usable: true, toChat: true })];
    }

    /**
     * Get the set of ContextMenu options for Consumable and Loot.
     * @returns {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} - The Array of context options passed to the ContextMenu instance
     * @this {CharacterSheet}
     * @protected
     */
    static #getItemContextOptions() {
        return this._getContextMenuCommonOptions.call(this, { usable: true, toChat: true });
    }
    /* -------------------------------------------- */
    /*  Filter Tracking                             */
    /* -------------------------------------------- */

    /**
     * The currently active search filter.
     * @type {foundry.applications.ux.SearchFilter}
     */
    #search = {};

    /**
     * The currently active search filter.
     * @type {FilterMenu}
     */
    #menu = {};

    /**
     * Tracks which item IDs are currently displayed, organized by filter type and section.
     * @type {{
     *   inventory: {
     *     search: Set<string>,
     *     menu: Set<string>
     *   },
     *   loadout: {
     *     search: Set<string>,
     *     menu: Set<string>
     *   },
     * }}
     */
    #filteredItems = {
        inventory: {
            search: new Set(),
            menu: new Set()
        },
        loadout: {
            search: new Set(),
            menu: new Set()
        }
    };

    /* -------------------------------------------- */
    /*  Search Inputs                               */
    /* -------------------------------------------- */

    /**
     * Create and initialize search filter instances for the inventory and loadout sections.
     *
     * Sets up two {@link foundry.applications.ux.SearchFilter} instances:
     * - One for the inventory, which filters items in the inventory grid.
     * - One for the loadout, which filters items in the loadout/card grid.
     * @private
     */
    _createSearchFilter() {
        //Filters could be a application option if needed
        const filters = [
            {
                key: 'inventory',
                input: 'input[type="search"].search-inventory',
                content: '[data-application-part="inventory"] .items-section',
                callback: this._onSearchFilterInventory.bind(this)
            },
            {
                key: 'loadout',
                input: 'input[type="search"].search-loadout',
                content: '[data-application-part="loadout"] .items-section',
                callback: this._onSearchFilterCard.bind(this)
            }
        ];

        for (const { key, input, content, callback } of filters) {
            const filter = new foundry.applications.ux.SearchFilter({
                inputSelector: input,
                contentSelector: content,
                callback
            });
            filter.bind(this.element);
            this.#search[key] = filter;
        }
    }

    /**
     * Handle invetory items search and filtering.
     * @param {KeyboardEvent} event  The keyboard input event.
     * @param {string} query         The input search string.
     * @param {RegExp} rgx           The regular expression query that should be matched against.
     * @param {HTMLElement} html     The container to filter items from.
     * @protected
     */
    async _onSearchFilterInventory(_event, query, rgx, html) {
        this.#filteredItems.inventory.search.clear();

        for (const li of html.querySelectorAll('.inventory-item')) {
            const item = await getDocFromElement(li);
            if (!item) continue;
            
            const matchesSearch = !query || foundry.applications.ux.SearchFilter.testQuery(rgx, item.name);
            if (matchesSearch) this.#filteredItems.inventory.search.add(item.id);
            const { menu } = this.#filteredItems.inventory;
            li.hidden = !(menu.has(item.id) && matchesSearch);
        }
    }

    /**
     * Handle card items search and filtering.
     * @param {KeyboardEvent} event  The keyboard input event.
     * @param {string} query         The input search string.
     * @param {RegExp} rgx           The regular expression query that should be matched against.
     * @param {HTMLElement} html     The container to filter items from.
     * @protected
     */
    async _onSearchFilterCard(_event, query, rgx, html) {
        this.#filteredItems.loadout.search.clear();

        for (const li of html.querySelectorAll('.items-list .inventory-item, .card-list .card-item')) {
            const item = await getDocFromElement(li);
            if (!item) continue;
            
            const matchesSearch = !query || foundry.applications.ux.SearchFilter.testQuery(rgx, item.name);
            if (matchesSearch) this.#filteredItems.loadout.search.add(item.id);
            const { menu } = this.#filteredItems.loadout;
            li.hidden = !(menu.has(item.id) && matchesSearch);
        }
    }

    /* -------------------------------------------- */
    /*  Filter Menus                                */
    /* -------------------------------------------- */

    _createFilterMenus() {
        //Menus could be a application option if needed
        const menus = [
            {
                key: 'inventory',
                container: '[data-application-part="inventory"]',
                content: '.items-section',
                callback: this._onMenuFilterInventory.bind(this),
                target: '.filter-button',
                filters: FilterMenu.invetoryFilters
            },
            {
                key: 'loadout',
                container: '[data-application-part="loadout"]',
                content: '.items-section',
                callback: this._onMenuFilterLoadout.bind(this),
                target: '.filter-button',
                filters: FilterMenu.cardsFilters
            }
        ];

        menus.forEach(m => {
            const container = this.element.querySelector(m.container);
            this.#menu[m.key] = new FilterMenu(container, m.target, m.filters, m.callback, {
                contentSelector: m.content
            });
        });
    }

    /**
     * Callback when filters change
     * @param {PointerEvent} event
     * @param {HTMLElement} html
     * @param {import('../ux/filter-menu.mjs').FilterItem[]} filters
     */
    async _onMenuFilterInventory(_event, html, filters) {
        this.#filteredItems.inventory.menu.clear();

        for (const li of html.querySelectorAll('.inventory-item')) {
            const item = await getDocFromElement(li);

            const matchesMenu =
                filters.length === 0 || filters.some(f => foundry.applications.ux.SearchFilter.evaluateFilter(item, f));
            if (matchesMenu) this.#filteredItems.inventory.menu.add(item.id);

            const { search } = this.#filteredItems.inventory;
            li.hidden = !(search.has(item.id) && matchesMenu);
        }
    }

    /**
     * Callback when filters change
     * @param {PointerEvent} event
     * @param {HTMLElement} html
     * @param {import('../ux/filter-menu.mjs').FilterItem[]} filters
     */
    async _onMenuFilterLoadout(_event, html, filters) {
        this.#filteredItems.loadout.menu.clear();

        for (const li of html.querySelectorAll('.items-list .inventory-item, .card-list .card-item')) {
            const item = await getDocFromElement(li);

            const matchesMenu =
                filters.length === 0 || filters.some(f => foundry.applications.ux.SearchFilter.evaluateFilter(item, f));
            if (matchesMenu) this.#filteredItems.loadout.menu.add(item.id);

            const { search } = this.#filteredItems.loadout;
            li.hidden = !(search.has(item.id) && matchesMenu);
        }
    }

    /* -------------------------------------------- */
    /*  Application Listener Actions                */
    /* -------------------------------------------- */

    async updateItemResource(event) {
        const item = await getDocFromElement(event.currentTarget);
        if (!item) return;

        const max = event.currentTarget.max ? Number(event.currentTarget.max) : null;
        const value = max ? Math.min(Number(event.currentTarget.value), max) : event.currentTarget.value;
        await item.update({ 'system.resource.value': value });
        this.render();
    }

    async updateArmorMarks(event) {
        const inputValue = Number(event.currentTarget.value);
        const { value, max } = this.document.system.armorScore;
        const changeValue = Math.min(inputValue - value, max - value);

        event.currentTarget.value = inputValue < 0 ? 0 : value + changeValue;
        this.document.system.updateArmorValue({ value: changeValue });
    }

    /* -------------------------------------------- */
    /*  Application Clicks Actions                  */
    /* -------------------------------------------- */

    /**
     * Opens the character level management window.
     * If the character requires setup, opens the character creation interface.
     * If class or subclass is missing, shows an error notification.
     * @type {ApplicationClickAction}
     */
    static #levelManagement() {
        if (this.document.system.needsCharacterSetup)
            return new DhCharacterCreation(this.document).render({ force: true });

        const { value, subclass } = this.document.system.class;
        if (!value || !subclass)
            return ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.missingClassOrSubclass'));

        new CharacterLevelup(this.document).render({ force: true });
    }

    /**
     * Opens the charater level management window in viewMode.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static #onViewLevelups() {
        new LevelupViewMode(this.document).render({ force: true });
    }

    /**
     * Resets the character data and removes all embedded documents.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onResetCharacter() {
        new game.system.api.applications.dialogs.CharacterResetDialog(this.document).render({ force: true });
    }

    /**
     * Opens the Death Move interface for the character.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onMakeDeathMove() {
        await new DhDeathMove(this.document).render({ force: true });
    }

    /**
     * Opens a compendium pack given its dataset key.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onOpenPack(_event, button) {
        const { key } = button.dataset;

        const presets = {
            folder: key,
            filter:
                key === 'subclasses'
                    ? {
                        'system.linkedClass.uuid': {
                            key: 'system.linkedClass.uuid',
                            value: this.document.system.class.value?._stats.compendiumSource
                        }
                    }
                    : undefined,
            render: {
                noFolder: true
            }
        };

        ui.compendiumBrowser.open(presets);
    }

    /**
     * Rolls an attribute check based on the clicked button's dataset attribute.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onRollAttribute(event, button) {
        const result = await this.document.rollTrait(button.dataset.attribute, { event });
        if (!result) return;
    }

    //TODO: redo toggleEquipItem method

    /**
     * Toggles the equipped state of an item (armor or weapon).
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleEquipItem(_event, button) {
        const item = await getDocFromElement(button);
        if (!item) return;
        if (item.system.equipped) {
            await item.update({ 'system.equipped': false });
            return;
        }

        switch (item.type) {
            case 'armor':
                const currentArmor = this.document.system.armor;
                if (currentArmor) {
                    await currentArmor.update({ 'system.equipped': false });
                }

                await item.update({ 'system.equipped': true });
                break;
            case 'weapon':
                if (this.document.effects.find(x => !x.disabled && x.type === 'beastform')) {
                    return ui.notifications.warn(
                        game.i18n.localize('DAGGERHEART.UI.Notifications.beastformEquipWeapon')
                    );
                }

                await this.document.system.constructor.unequipBeforeEquip.bind(this.document.system)(item);

                await item.update({ 'system.equipped': true });
                break;
        }
    }

    static async #onToggleVersatileWeapon(_event, button) {
        const item = await getDocFromElement(button);
        if (!item) return;

        const versatileActive = item.getFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.itemFlags.versatileActive);
        await item.setFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.itemFlags.versatileActive, !versatileActive);
    }

    /**
     * Toggles the current view of the character's loadout display.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleLoadoutView(_, button) {
        const newAbilityView = button.dataset.value === 'true';
        await game.user.setFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.displayDomainCardsAsCard, newAbilityView);
        this.render();
    }

    /**
     * Toggles hitpoint resource value.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleHitPoints(_, button) {
        const hitPointsValue = Number.parseInt(button.dataset.value);
        const newValue =
            this.document.system.resources.hitPoints.value >= hitPointsValue ? hitPointsValue - 1 : hitPointsValue;
        await this.document.update({ 'system.resources.hitPoints.value': newValue });
    }

    /**
     * Toggles stress resource value.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleStress(_, button) {
        const StressValue = Number.parseInt(button.dataset.value);
        const newValue = this.document.system.resources.stress.value >= StressValue ? StressValue - 1 : StressValue;
        await this.document.update({ 'system.resources.stress.value': newValue });
    }

    /**
     * Toggles ArmorScore resource value.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleArmor(_, button, _element) {
        const { value, max } = this.document.system.armorScore;
        const inputValue = Number.parseInt(button.dataset.value);
        const newValue = value >= inputValue ? inputValue - 1 : inputValue;
        const changeValue = Math.min(newValue - value, max - value);

        this.document.system.updateArmorValue({ value: changeValue });
    }

    /**
     * Toggles a hope resource value.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleHope(_, button) {
        const hopeValue = Number.parseInt(button.dataset.value);
        const newValue = this.document.system.resources.hope.value >= hopeValue ? hopeValue - 1 : hopeValue;
        await this.document.update({ 'system.resources.hope.value': newValue });
    }

    /**
     * Toggles whether an item is stored in the vault.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleVault(event, button) {
        const doc = await getDocFromElement(button);
        if (!doc) return;
        return await doc.system.toggleVault(event);
    }

    /**
     * Toggle the used state of a resource dice.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleResourceDice(event, target) {
        const item = await getDocFromElement(target);

        const { dice } = event.target.closest('.item-resource').dataset;
        const diceState = item.system.resource.diceStates[dice];

        await item.update({
            [`system.resource.diceStates.${dice}.used`]: diceState ? !diceState.used : true
        });
    }

    /**
     * Handle the roll values of resource dice.
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onHandleResourceDice(_, target) {
        const item = await getDocFromElement(target);
        if (!item) return;

        const rollValues = await game.system.api.applications.dialogs.ResourceDiceDialog.create(item, this.document);
        if (!rollValues) return;

        await item.update({
            'system.resource.diceStates': rollValues.reduce((acc, state, index) => {
                acc[index] = { value: state.value, used: state.used };
                return acc;
            }, {})
        });
    }

    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static #onAdvanceResourceDie(_, target) {
        this.updateResourceDie(target, true);
    }

    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleItemReload(_, target) {
        const item = await getDocFromElement(target);
        if (!item || !item.system.resource?.max) 
            return;

        await item.update({ 
            'system.resource.value': item.system.needsReload ? 
                itemAbleRollParse(item.system.resource.max, this.document, item) : 0
        })
    }

    lowerResourceDie(event) {
        event.preventDefault();
        event.stopPropagation();
        this.updateResourceDie(event.target, false);
    }

    async updateResourceDie(target, advance) {
        const item = await getDocFromElement(target);
        if (!item) return;

        const advancedValue = item.system.resource.value + (advance ? 1 : -1);
        await item.update({
            'system.resource.value': Math.min(advancedValue, Number(item.system.resource.dieFaces.split('d')[1]))
        });
    }

    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onCancelBeastform(_, target) {
        const item = await getDocFromElement(target);
        if (!item) return;
        game.system.api.fields.ActionFields.BeastformField.handleActiveTransformations.call(item);
    }

    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onViewParty(_, target) {
        const parties = this.document.parties;
        if (parties.size <= 1) {
            parties.first()?.sheet.render({ force: true });
            return;
        }

        const buttons = parties.map(p => {
            const button = document.createElement('button');
            button.type = 'button';
            button.classList.add('plain');
            const img = document.createElement('img');
            img.src = p.img;
            button.append(img);
            const name = document.createElement('span');
            name.textContent = p.name;
            button.append(name);
            button.addEventListener('click', () => {
                p.sheet?.render({ force: true });
                game.tooltip.dismissLockedTooltips();
            });
            return button;
        });

        const html = document.createElement('div');
        html.classList.add('party-list');
        html.append(...buttons);

        game.tooltip.dismissLockedTooltips();
        game.tooltip.activate(target, {
            html,
            locked: true
        });
    }

    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleArmorManagement(_event, target) {
        const existingTooltip = document.body.querySelector('.locked-tooltip .armor-management-container');
        if (existingTooltip) {
            game.tooltip.dismissLockedTooltips();
            return;
        }

        const armorSources = getArmorSources(this.document)
            .filter(s => !s.disabled)
            .toReversed()
            .map(({ name, document, data }) => ({
                ...data,
                uuid: document.uuid,
                name
            }));
        if (!armorSources.length) return;

        const useResourcePips = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.appearance
        ).useResourcePips;
        const html = document.createElement('div');
        html.innerHTML = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/armorManagement.hbs`,
            {
                sources: armorSources,
                useResourcePips
            }
        );

        game.tooltip.dismissLockedTooltips();
        game.tooltip.activate(target, {
            html,
            locked: true,
            cssClass: 'bordered-tooltip dh-style',
            direction: 'DOWN'
        });

        html.querySelectorAll('.armor .slot').forEach(element => {
            element.addEventListener('click', CharacterSheet.armorSourcePipUpdate);
        });
    }

    static async armorSourceInput(event) {
        const effect = await foundry.utils.fromUuid(event.target.dataset.uuid);
        const value = Math.max(Math.min(Number.parseInt(event.target.value), effect.system.armorData.max), 0);
        event.target.value = value;
        const progressBar = event.target.closest('.status-section.armor-slots').querySelector('progress');
        progressBar.value = value;
    }

    /** Update specific armor source */
    static async armorSourcePipUpdate(event) {
        const target = event.target.closest('.slot');
        const { uuid, value } = target.dataset;
        const document = await foundry.utils.fromUuid(uuid);

        let inputValue = Number.parseInt(value);
        let decreasing;
        let newCurrent = 0;

        if (document.type === 'armor') {
            decreasing = document.system.armor.current >= inputValue;
            newCurrent = decreasing ? inputValue - 1 : inputValue;
            await document.update({ 'system.armor.current': newCurrent });
        } else if (document.system.armorData) {
            const { current } = document.system.armorData;
            decreasing = current >= inputValue;
            newCurrent = decreasing ? inputValue - 1 : inputValue;

            const newChanges = document.system.changes.map(change => ({
                ...change,
                value: change.type === 'armor' ? { ...change.value, current: newCurrent } : change.value
            }));

            await document.update({ 'system.changes': newChanges });
        } else {
            return;
        }

        const container = target.closest('.slot-bar');
        for (const armorSlot of container.querySelectorAll('.armor .slot i')) {
            const index = Number.parseInt(armorSlot.dataset.index);
            if (decreasing && index >= newCurrent) {
                armorSlot.classList.remove('fa-shield');
                armorSlot.classList.add('fa-shield-halved');
            } else if (!decreasing && index < newCurrent) {
                armorSlot.classList.add('fa-shield');
                armorSlot.classList.remove('fa-shield-halved');
            }
        }
    }
    
    /**
     * @type {ApplicationClickAction}
     * @this {CharacterSheet}
     */
    static async #onToggleResourceManagement(event, button) {
        event.stopPropagation();
        const existingTooltip = document.body.querySelector('.locked-tooltip .resource-management-container');
        if (existingTooltip) {
            game.tooltip.dismissLockedTooltips();
            return;
        }

        const extraResources = Object.entries(this.document.system.availableExtraResources)
            .reduce((acc, [key, resource]) => {
                const resourceData = this.document.system.resources[key];
                acc[key] = {
                    id: key,
                    label: game.i18n.localize(resource.label),
                    value: resourceData.value,
                    max: resourceData.max,
                    fullIcon: resource.images?.full ?? { value: 'fa-solid fa-circle', isIcon: true },
                    emptyIcon: resource.images?.empty ?? { value: 'fa-regular fa-circle', isIcon: true }
                };

                return acc;
            }, {});

        const html = document.createElement('div');
        html.innerHTML = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/resourceManagement.hbs`,
            {
                resources: extraResources
            }
        );

        const target = button.closest('.resource-section');
        game.tooltip.dismissLockedTooltips();
        game.tooltip.activate(target, {
            html,
            locked: true,
            cssClass: 'bordered-tooltip dh-style',
            direction: 'DOWN',
            noOffset: true
        });

        const resourceManager = target.querySelector('.resource-manager');
        resourceManager.classList.toggle('inverted');

        Hooks.once(CONFIG.DH.HOOKS.hooksConfig.lockedTooltipDismissed, () => {
            resourceManager.classList.toggle('inverted');
        });

        for (const element of html.querySelectorAll('.resource-value'))
            element.addEventListener('click', this.onUpdateResource.bind(this));
    }

    async onUpdateResource(event) {
        const target = event.target.closest('.resource-value');
        const { resource: resourceKey, value: textValue } = target.dataset;
        const resource = this.document.system.resources[resourceKey];

        const inputValue = Number.parseInt(textValue);
        const decreasing = inputValue <= resource.value;
        const value = decreasing ? inputValue - 1 : inputValue;
        
        await this.document.update({ [`system.resources.${resourceKey}.value`]: value }, { render: false });

        /* Update resource symbols */
        const section = target.closest('.resource-section');
        for (const element of section.querySelectorAll('.resource-value')) {
            const showFull = Number.parseInt(element.dataset.value) <= value;
            element.querySelector('.full').classList.toggle('hidden', !showFull);
            element.querySelector('.empty').classList.toggle('hidden', showFull);
        }
    }

    static #onTakeShortrest() {
        new game.system.api.applications.dialogs.Downtime(this.document, true).render({
            force: true
        });
    }

    static #onTakeLongrest() {
        new game.system.api.applications.dialogs.Downtime(this.document, false).render({
            force: true
        });
    }

    async _onDropItem(event, item) {
        const setupCriticalItemTypes = ['class', 'subclass', 'ancestry', 'community'];
        if (this.document.system.needsCharacterSetup && setupCriticalItemTypes.includes(item.type)) {
            const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: game.i18n.localize('DAGGERHEART.APPLICATIONS.CharacterCreation.setupSkipTitle')
                },
                content: game.i18n.localize('DAGGERHEART.APPLICATIONS.CharacterCreation.setupSkipContent')
            });

            if (!confirmed) return;
        }

        // Check for same actor drag/drop attempts
        const isSameActor = this.document.uuid === item.parent?.uuid;
        const loadoutFieldset = event.target.closest('[data-in-vault]');
        const vaulting = loadoutFieldset?.dataset.inVault === 'true';
        if (isSameActor && loadoutFieldset && item.type === 'domainCard' && vaulting !== item.system.inVault) {
            // This is likely an attempt to vault or unvault an item
            const { available } = this.document.system.loadoutSlot;
            if (!vaulting && !available && !item.system.loadoutIgnore) {
                return ui.notifications.warn('DAGGERHEART.UI.Notifications.loadoutMaxReached', { localize: true });
            }
            return item.update({ 'system.inVault': vaulting });
        } else if (isSameActor) {
            return super._onDropItem(event, item);
        }

        // Handle beastforms
        if (item.type === 'beastform') {
            if (this.document.effects.find(x => x.type === 'beastform')) {
                return ui.notifications.warn(
                    game.i18n.localize('DAGGERHEART.UI.Notifications.beastformAlreadyApplied')
                );
            }

            const itemData = item.toObject();
            const data = await CONFIG.Item.dataModels.beastform.getWildcardImage(this.document, itemData);
            if (data?.selectedImage) {
                if (data.usesDynamicToken) itemData.system.tokenRingImg = data.selectedImage;
                else itemData.system.tokenImg = data.selectedImage;
            }
            return await this._onDropItemCreate(itemData);
        }

        // If this is a type that gets deleted, delete it first (but still defer to super)
        const typesThatReplace = ['ancestry', 'community'];
        if (typesThatReplace.includes(item.type)) {
            await this.document.deleteEmbeddedDocuments(
                'Item',
                this.document.items.filter(x => x.type === item.type).map(x => x.id)
            );
        }

        return super._onDropItem(event, item);
    }

    async _onDropItemCreate(itemData, event) {
        itemData = itemData instanceof Array ? itemData : [itemData];
        return this.document.createEmbeddedDocuments('Item', itemData);
    }
}
