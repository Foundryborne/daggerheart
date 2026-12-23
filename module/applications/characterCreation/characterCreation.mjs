import { abilities } from '../../config/actorConfig.mjs';
import { burden } from '../../config/generalConfig.mjs';
import { fromUuids } from '../../helpers/utils.mjs';
import { CharacterCreatorData } from './data.mjs';

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

export default class DhCharacterCreation extends HandlebarsApplicationMixin(ApplicationV2) {
    constructor(character) {
        super({});

        this.character = character;

        /** 
         * Persistable character creator data. It becomes loaded in _prepareContext()
         * @type {import('./_types').LoadedCharacterCreatorData}
         */
        this.setup;

        try {
            // Load from previous data. If there isn't any or the data errors, this gets handled separately
            this.setup = character.flags.daggerheart.characterSetup
                ? new CharacterCreatorData(character.flags.daggerheart.characterSetup)
                : null;
        } catch (ex) {
            console.error(ex);
        }

        this.setup ??= new CharacterCreatorData({
            traits: Object.keys(this.character.system.traits).reduce((acc, key) => {
                acc[key] = { value: null };
                return acc;
            }, {}),
            ancestry: this.character.system.ancestry ?? {},
            community: this.character.system.community ?? {},
            class: this.character.system.class?.value ?? {},
            subclass: this.character.system.class?.subclass ?? {},
            experiences: {
                [foundry.utils.randomID()]: { name: '', value: 2, core: true },
                [foundry.utils.randomID()]: { name: '', value: 2, core: true },
            },
            domainCards: [],
            equipment: {
                armor: {},
                primaryWeapon: {},
                secondaryWeapon: {},
                inventory: {
                    choiceA: {},
                    choiceB: {},
                },
            },
            visibility: 1,
        });

        this._dragDrop = this._createDragDropHandlers();
    }

    static DEFAULT_OPTIONS = {
        tag: 'form',
        classes: ['daggerheart', 'dialog', 'dh-style', 'character-creation'],
        position: { width: 700, height: 'auto' },
        actions: {
            viewCompendium: this.viewCompendium,
            viewItem: this.viewItem,
            useSuggestedTraits: this.#onUseSuggestedTraits,
            equipmentChoice: this.#onEquipmentChoice,
            setupGoNext: this.#onSetupGoNext,
            finish: this.#onFinish,
        },
        form: {
            handler: this.updateForm,
            submitOnChange: true,
            closeOnSubmit: false,
        },
        dragDrop: [
            { dragSelector: null, dropSelector: '.ancestry-card' },
            { dragSelector: null, dropSelector: '.community-card' },
            { dragSelector: null, dropSelector: '.class-card' },
            { dragSelector: null, dropSelector: '.subclass-card' },
            { dragSelector: null, dropSelector: '.domain-card' },
            { dragSelector: null, dropSelector: '.armor-card' },
            { dragSelector: null, dropSelector: '.primary-weapon-card' },
            { dragSelector: null, dropSelector: '.secondary-weapon-card' },
            { dragSelector: '.suggestion-inner-container', dropSelector: '.selections-container' },
        ],
    };

    static PARTS = {
        tabs: { template: 'systems/daggerheart/templates/characterCreation/tabs.hbs' },
        class: { template: 'systems/daggerheart/templates/characterCreation/tabs/class.hbs' },
        ancestry: { template: 'systems/daggerheart/templates/characterCreation/tabs/ancestry.hbs' },
        community: { template: 'systems/daggerheart/templates/characterCreation/tabs/community.hbs' },
        traits: { template: 'systems/daggerheart/templates/characterCreation/tabs/traits.hbs' },
        experience: { template: 'systems/daggerheart/templates/characterCreation/tabs/experience.hbs' },
        domainCards: { template: 'systems/daggerheart/templates/characterCreation/tabs/domainCards.hbs' },
        equipment: { template: 'systems/daggerheart/templates/characterCreation/equipment.hbs' },
        // story: { template: 'systems/daggerheart/templates/characterCreation/story.hbs' },
        footer: { template: 'systems/daggerheart/templates/characterCreation/footer.hbs' },
    };

    static TABS = {
        class: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'class',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.class',
        },
        ancestry: {
            active: true,
            cssClass: '',
            group: 'setup',
            id: 'ancestry',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.ancestry',
        },
        community: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'community',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.community',
        },
        traits: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'traits',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.traits',
        },
        experience: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'experience',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.experience',
        },
        domainCards: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'domainCards',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.domainCards',
        },
        equipment: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'equipment',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.equipment',
        },
    };

    TAB_INDICES = {
        class: 1,
        ancestry: 2,
        community: 3,
        traits: 4,
        experience: 5,
        domainCards: 6,
        equipment: 7,
    };

    get title() {
        return _loc('DAGGERHEART.APPLICATIONS.CharacterCreation.title', { actor: this.character.name });
    }

    get equipment() {
        return this.setup.equipment;
    }

    _getTabs(tabs) {
        for (const v of Object.values(tabs)) {
            v.active = this.tabGroups[v.group]
                ? this.tabGroups[v.group] === v.id
                : this.tabGroups.primary !== 'equipment'
                    ? v.active
                    : false;
            v.cssClass = v.active ? 'active' : '';
            v.disabled = this.setup.visibility < this.TAB_INDICES[v.id];
        }

        return tabs;
    }

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        this._dragDrop.forEach(d => d.bind(htmlElement));

        htmlElement.querySelectorAll('.mixed-ancestry-slider').forEach(element => {
            element.addEventListener('input', this.mixedAncestryToggle.bind(this));
            element.addEventListener('click', this.mixedAncestryToggle.bind(this));
        });
    }

    async _prepareContext(_options) {
        this.tabGroups.setup = this.tabGroups.setup ?? 'class';
        const context = await super._prepareContext(_options);
        await this.setup.initialize();

        context.tabs = this._getTabs(this.constructor.TABS);
        const availableTraitModifiers = game.settings
            .get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew)
            .traitArray.map(trait => ({ key: trait, name: trait }));
        for (let trait of Object.values(this.setup.traits).filter(x => x.value !== null)) {
            const index = availableTraitModifiers.findIndex(x => x.key === trait.value);
            if (index !== -1) {
                availableTraitModifiers.splice(index, 1);
            }
        }

        context.suggestedTraits = this.setup.class?.system
            ? Object.keys(this.setup.class.system.characterGuide.suggestedTraits).map(traitKey => {
                const trait = this.setup.class.system.characterGuide.suggestedTraits[traitKey];
                return `${game.i18n.localize(`DAGGERHEART.CONFIG.Traits.${traitKey}.short`)} ${trait > 0 ? `+${trait}` : trait}`;
            })
            : [];
        context.traits = {
            values: Object.keys(this.setup.traits).map(traitKey => {
                const trait = this.setup.traits[traitKey];
                const options = [...availableTraitModifiers];
                if (trait.value !== null && !options.some(x => x.key === trait.value))
                    options.push({ key: trait.value, name: trait.value });

                return {
                    ...trait,
                    key: traitKey,
                    name: game.i18n.localize(abilities[traitKey].label),
                    options: options,
                };
            }),
        };
        context.traits.nrTotal = Object.keys(context.traits.values).length;
        context.traits.nrSelected = this.getNrSelectedTrait();

        context.experience = {
            values: this.setup.experiences,
            nrTotal: Object.keys(this.setup.experiences).length,
            nrSelected: Object.values(this.setup.experiences).reduce((acc, exp) => acc + (exp.name ? 1 : 0), 0),
        };

        context.community = this.setup.community;
        context.class = { ...this.setup.class, compendium: 'classes' };
        context.subclass = { ...this.setup.subclass, compendium: 'subclasses' };

        const allDomainData = CONFIG.DH.DOMAIN.allDomains();
        context.classDomains = context.class.uuid
            ? context.class.system.domains.map(key => game.i18n.localize(allDomainData[key].label))
            : [];
        context.domainCards = this.setup.domainCards;
        context.totalDomainCards = this.setup.totalDomainCards;
        context.missingCards = this.setup.totalDomainCards - this.setup.domainCards.length;

        context.visibility = this.setup.visibility;

        return context;
    }

    async _preparePartContext(partId, context) {
        switch (partId) {
            case 'footer':
                // todo: replace with a logic to check that the *current* tab is complete
                context.isLastTab = this.tabGroups.setup === 'equipment';
                context.nextDisabled = this.setup.visibility === this.TAB_INDICES[this.tabGroups.setup];
                break;
            case 'ancestry':
                context.mixedAncestry = Boolean(this.setup.mixedAncestry);
                const prepareAncestryData = async ancestry => {
                    return {
                        ...(ancestry ?? {}),
                        uuid: ancestry?.uuid,
                        compendium: 'ancestries',
                        primaryFeature: await fromUuid(ancestry?.system?.primaryFeature),
                        secondaryFeature: await fromUuid(ancestry?.system?.secondaryFeature),
                    };
                };
                context.primaryAncestry = await prepareAncestryData(this.setup.ancestry);
                context.secondaryAncestry = await prepareAncestryData(this.setup.mixedAncestry?.second);
                context.ancestryName = this.setup.ancestryName || this.setup.defaultAncestryName;
                break;
            case 'equipment':
                const suggestions = await this.getEquipmentSuggestions(
                    this.equipment.inventory.choiceA,
                    this.equipment.inventory.choiceB,
                );
                context.armor = {
                    ...this.equipment.armor,
                    suggestion: {
                        ...suggestions.armor,
                        uuid: suggestions.armor?.uuid,
                        taken: suggestions.armor?.uuid === this.equipment.armor?.uuid,
                    },
                    compendium: 'armor',
                };
                context.primaryWeapon = {
                    ...this.equipment.primaryWeapon,
                    suggestion: {
                        ...suggestions.primaryWeapon,
                        uuid: suggestions.primaryWeapon?.uuid,
                        taken: suggestions.primaryWeapon?.uuid === this.equipment.primaryWeapon?.uuid,
                    },
                    compendium: 'weapon',
                };
                context.secondaryWeapon = {
                    ...this.equipment.secondaryWeapon,
                    suggestion: {
                        ...suggestions.secondaryWeapon,
                        uuid: suggestions.secondaryWeapon?.uuid,
                        taken: suggestions.secondaryWeapon?.uuid === this.equipment.secondaryWeapon?.uuid,
                    },
                    disabled: this.equipment.primaryWeapon?.system?.burden === burden.twoHanded.value,
                    compendium: 'weapon',
                };
                context.inventory = {
                    take: suggestions.inventory.take,
                    choiceA: { suggestions: suggestions.inventory.choiceA, compendium: 'consumables' },
                    choiceB: { suggestions: suggestions.inventory.choiceB, compendium: 'general-items' },
                };
                context.noInventoryChoices =
                    suggestions.inventory.take.length === 0 &&
                    suggestions.inventory.choiceA?.length === 0 &&
                    suggestions.inventory.choiceB?.length === 0;

                break;
        }

        return context;
    }

    #calculateUpdateVisibility() {
        switch (this.setup.visibility) {
            case 7:
                return 7;
            case 6:
                return this.setup.domainCards.length >= this.setup.totalDomainCards ? 7 : 6;
            case 5:
                return Object.values(this.setup.experiences).every(x => x.name) ? 6 : 5;
            case 4:
                return this.getNrSelectedTrait() === 6 ? 5 : 4;
            case 3:
                return this.setup.community?.uuid ? 4 : 3;
            case 2:
                return this.setup.ancestry?.uuid ? 3 : 2;
            case 1:
                return this.setup.class?.uuid && this.setup.subclass?.uuid ? 2 : 1;
        }
    }

    getNrSelectedTrait() {
        const traitCompareArray = [
            ...game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew).traitArray,
        ];
        return Object.values(this.setup.traits).reduce((acc, x) => {
            const index = traitCompareArray.indexOf(x.value);
            if (index === -1) return acc;

            traitCompareArray.splice(index, 1);
            acc += 1;
            return acc;
        }, 0);
    }

    async getEquipmentSuggestions(choiceA, choiceB) {
        if (!this.setup.class) return { inventory: { take: [] } };

        const characterGuide = await this.setup.class?.system?.fetchSuggestedGear();
        const inventory = await this.setup.class?.system?.fetchInventoryChoices();

        return {
            ...(characterGuide ?? {}),
            inventory: {
                take: inventory.take?.filter(x => x) ?? [],
                choiceA:
                    inventory.choiceA
                        ?.filter(x => x)
                        .map(x => ({ ...x, uuid: x.uuid, selected: x.uuid === choiceA?.uuid })) ?? [],
                choiceB:
                    inventory.choiceB
                        ?.filter(x => x)
                        .map(x => ({ ...x, uuid: x.uuid, selected: x.uuid === choiceB?.uuid })) ?? [],
            },
        };
    }

    async save() {
        this.setup.visibility = Math.max(this.setup.visibility, this.#calculateUpdateVisibility());
        this.setup.updateSource(this.setup.toObject(false));
        await this.character.update({ 'flags.daggerheart.characterSetup': _replace(this.setup.toObject()) });
        this.render();
    }

    /* -------------------------------------------- */
    /*  Event Handlers                              */
    /* -------------------------------------------- */

    /** @this {DhCharacterCreation} */
    static async updateForm(event, _, formData) {
        this.setup = foundry.utils.mergeObject(this.setup, formData.object);
        if (this.setup.ancestryName === this.setup.defaultAncestryName) {
            this.setup.ancestryName = null;
        }

        this.setup.visibility = this.#calculateUpdateVisibility();
        this.save();
    }

    mixedAncestryToggle(event) {
        event.preventDefault();
        event.stopPropagation();
        this.setup.mixedAncestry = this.setup.mixedAncestry ? null : {};
        this.save();
    }

    _createDragDropHandlers() {
        return this.options.dragDrop.map(d => {
            d.callbacks = {
                dragstart: this._onDragStart.bind(this),
                drop: this._onDrop.bind(this),
            };
            return new foundry.applications.ux.DragDrop.implementation(d);
        });
    }

    static async viewCompendium(event, target) {
        const type = target.dataset.compendium ?? target.dataset.type,
            equipment = ['armor', 'weapon'];

        const presets = {
            folder: equipment.includes(type) ? `equipments.folders.${type}s` : type,
            render: {
                noFolder: true,
            },
        };

        if (type === 'domains')
            presets.filter = {
                'level.max': { key: 'level.max', value: 1 },
                'system.domain': { key: 'system.domain', value: this.setup.class?.system.domains ?? null },
            };

        if (type === 'subclasses') {
            const classItem = this.setup.class;
            presets.filter = {
                'system.linkedClass': { key: 'system.linkedClass', value: classItem?.sourceUuid },
            };
        }

        if (equipment.includes(type))
            presets.filter = {
                'system.tier': { key: 'system.tier', value: 1 },
                type: { key: 'type', value: type },
            };

        ui.compendiumBrowser.open(presets);
    }

    static async viewItem(_, target) {
        (await foundry.utils.fromUuid(target.dataset.uuid)).sheet.render(true);
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static #onUseSuggestedTraits() {
        this.setup.traits = Object.keys(this.setup.traits).reduce((acc, traitKey) => {
            acc[traitKey] = {
                ...this.setup.traits[traitKey],
                value: this.setup.class.system.characterGuide.suggestedTraits[traitKey],
            };
            return acc;
        }, {});

        this.setup.visibility = this.#calculateUpdateVisibility();
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onEquipmentChoice(_, target) {
        this.equipment.inventory[target.dataset.path] = await foundry.utils.fromUuid(target.dataset.uuid);
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static #onSetupGoNext() {
        const tabKeys = Object.keys(this.TAB_INDICES);
        const currentTabIdx = tabKeys.indexOf(this.tabGroups.setup);
        const nextTab = tabKeys[currentTabIdx + 1];
        if (nextTab) this.tabGroups.setup = nextTab;
        this.render();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onFinish(_, button) {
        button.disabled = true;

        // Inner function to create the base item data
        function createEmbeddedItemData(baseData) {
            if (!baseData || !(typeof baseData === 'object')) throw new Error('Unexpected missing baseData');
            const uuid = baseData.uuid ?? baseData._stats?.compendiumSource ?? baseData.stats?.duplicateSource;
            if (!uuid) throw new Error('Unexpected non-existing uuid', baseData);

            const compendiumSource = baseData._stats?.compendiumSource ?? (uuid.startsWith('Compendium.') ? uuid : null);
            return {
                ...baseData,
                effects: baseData.effects?.map(effect => effect.toObject()),
                flags: baseData?.flags,
                _stats: {
                    ...baseData._stats,
                    compendiumSource,
                    // mutually exclusive with compendiumSource
                    duplicateSource: !compendiumSource && uuid && !uuid.startsWith('Compendium.') ? uuid : null,
                },
            };
        }

        // Add the remaining items
        const setup = await this.setup.initialize();

        // Add the class first. All other items validate it during pre creation
        await this.character.createEmbeddedDocuments('Item', [createEmbeddedItemData(this.setup.class)]);

        const newItems = [
            createEmbeddedItemData(await setup.createAncestryItem()),
            createEmbeddedItemData(setup.community),
            createEmbeddedItemData(setup.subclass),
            ...setup.domainCards.map(d => createEmbeddedItemData(d)),
        ];
        if (setup.equipment.armor)
            newItems.push(createEmbeddedItemData(setup.equipment.armor));
        if (setup.equipment.primaryWeapon)
            newItems.push(createEmbeddedItemData(setup.equipment.primaryWeapon));
        if (setup.equipment.secondaryWeapon)
            newItems.push(createEmbeddedItemData(setup.equipment.secondaryWeapon));
        if (setup.equipment.inventory.choiceA)
            newItems.push(createEmbeddedItemData(setup.equipment.inventory.choiceA));
        if (setup.equipment.inventory.choiceB)
            newItems.push(createEmbeddedItemData(setup.equipment.inventory.choiceB));
        for (const data of await fromUuids(this.setup.class.system.inventory.take)) {
            newItems.push(createEmbeddedItemData(data));
        }

        await this.character.createEmbeddedDocuments('Item', newItems);
        await this.character.update(
            {
                system: {
                    traits: this.setup.traits,
                    experiences: {
                        ...this.setup.experiences,
                        ...Object.keys(this.character.system.experiences).reduce((acc, key) => {
                            acc[`${key}`] = _del;
                            return acc;
                        }, {}),
                    },
                },
                flags: {
                    daggerheart: {
                        characterSetup: _del,
                    },
                },
            },
            { overwrite: true },
        );

        if (ui.compendiumBrowser) ui.compendiumBrowser.close();
        this.close();
    }

    async _onDragStart(event) {
        const target = event.currentTarget;
        event.dataTransfer.setData('text/plain', JSON.stringify(target.dataset));
    }

    async _onDrop(event) {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
        const item = await foundry.utils.fromUuid(data.uuid);
        if (item.type === 'ancestry' && event.target.closest('.primary-ancestry-card')) {
            this.setup.ancestry = item;
        } else if (item.type === 'ancestry' && event.target.closest('.secondary-ancestry-card')) {
            this.setup.mixedAncestry.second = item;
        } else if (item.type === 'community' && event.target.closest('.community-card')) {
            this.setup.community = item;
        } else if (item.type === 'class' && event.target.closest('.class-card')) {
            this.setup.class = item;
            this.setup.subclass = null;
            this.setup.domainCards = [];
        } else if (item.type === 'subclass' && event.target.closest('.subclass-card')) {
            const classSubclasses = await this.setup.class.system.fetchSubclasses();
            if (classSubclasses.every(subclass => subclass.uuid !== item.uuid)) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.subclassNotInClass'));
                return;
            }

            this.setup.subclass = item;
        } else if (item.type === 'domainCard' && event.target.closest('.domain-card')) {
            if (!this.setup.class.uuid) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.missingClass'));
                return;
            }

            if (!this.setup.class.system.domains.includes(item.system.domain)) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.wrongDomain'));
                return;
            }

            if (item.system.level > 1) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.cardTooHighLevel'));
                return;
            }

            if (this.setup.domainCards.some(card => card.uuid === item.uuid)) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.duplicateCard'));
                return;
            }

            const idx = event.target.closest('.domain-card').dataset.card;
            this.setup.domainCards[idx ?? Math.max(0, this.setup.domainCards.length)] = item;
            this.setup.domainCards = this.setup.domainCards.filter(Boolean);
        } else if (item.type === 'armor' && event.target.closest('.armor-card')) {
            if (item.system.tier > 1) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.itemTooHighTier'));
                return;
            }

            this.equipment.armor = item;
        } else if (item.type === 'weapon' && event.target.closest('.primary-weapon-card')) {
            if (item.system.secondary) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.notPrimary'));
                return;
            }

            if (item.system.tier > 1) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.itemTooHighTier'));
                return;
            }

            if (item.system.burden === CONFIG.DH.GENERAL.burden.twoHanded.value) {
                this.equipment.secondaryWeapon = {};
            }

            this.equipment.primaryWeapon = item;
        } else if (item.type === 'weapon' && event.target.closest('.secondary-weapon-card')) {
            if (this.equipment.primaryWeapon?.system?.burden === burden.twoHanded.value) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.primaryIsTwoHanded'));
                return;
            }

            if (!item.system.secondary) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.notSecondary'));
                return;
            }

            if (item.system.tier > 1) {
                ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.itemTooHighTier'));
                return;
            }

            this.equipment.secondaryWeapon = item;
        } else {
            return;
        }

        this.setup.visibility = this.#calculateUpdateVisibility();
        this.save();
    }
}
