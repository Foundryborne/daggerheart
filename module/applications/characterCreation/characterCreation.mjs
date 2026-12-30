import { abilities } from '../../config/actorConfig.mjs';
import { burden } from '../../config/generalConfig.mjs';
import { createHtmlElement, fromUuids, getFeaturesHTMLData, resolveNearestDocument } from '../../helpers/utils.mjs';
import { RefreshType, socketEvent } from '../../systemRegistration/socket.mjs';
import { ItemBrowser } from '../ui/itemBrowser.mjs';
import { CharacterCreatorData } from './data.mjs';
import { SelectSubclassDialog } from './select-subclass.mjs';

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
                ? new CharacterCreatorData(character.flags.daggerheart.characterSetup, character)
                : null;
        } catch (ex) {
            console.error(ex);
        }

        this.setup ??= CharacterCreatorData.createDefaultData(character);

        this.subclassGroups = [];
        this.ancestries = [];
        this.communities = [];
        this.domainCards = [];

        this.equipmentGroups = {
            primaryWeapon: {
                label: '',
                items: [],
                columns: []
            },
            secondaryWeapon: {
                label: '',
                items: [],
                columns: []
            },
            armor: {
                label: '',
                items: [],
                columns: []
            },
            selectedTable: 'primaryWeapon'
        }

        this.selectedTable = {}

        this.setupHooks = Hooks.on(socketEvent.Refresh, ({ refreshType }) => {
            if (refreshType === RefreshType.CompendiumBrowser) {
                if (this.rendered) {
                    this.render();
                    this.loadItems();
                }
            }
        });

        this._dragDrop = this._createDragDropHandlers();
    }
    
    static DEFAULT_OPTIONS = {
        id: 'character-creation-{id}',
        tag: 'form',
        classes: ['daggerheart', 'dialog', 'dh-style', 'character-creation'],
        position: { width: '1250', height: '850' },
        window: {
            icon: 'fa-solid fa-wand-magic-sparkles',
            resizable: true
        },
        actions: {
            useSuggestedTraits: this.#onUseSuggestedTraits,
            equipmentChoice: this.#onEquipmentChoice,
            setupGoNext: this.#onSetupGoNext,
            finish: this.#onFinish,
            selectItem: this.#onSelectItem,
            selectTable: this.#onSelectTable,
            applySuggestedEquips: this.#onApplySuggestedEquips,
            removeSelectedItem: this.#onRemoveSelectedItem,
            mixedAncestryToggle: this.#onMixedAncestryToggle,
            selectAncestryFeature: this.#onSelectAncestryFeature,
            viewLore: this.#onViewLore
        },
        form: {
            handler: this.updateForm,
            submitOnChange: true,
            closeOnSubmit: false
        },
        dragDrop: [
            { dragSelector: null, dropSelector: '.tab' }
        ]
    };

    static PARTS = {
        tabs: { template: 'systems/daggerheart/templates/characterCreation/tabs.hbs' },
        class: { 
            template: 'systems/daggerheart/templates/characterCreation/tabs/class.hbs',
            scrollable: ['.scroll-container']
        },
        ancestry: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/ancestry.hbs',
            scrollable: ['.scroll-container']
        },
        ancestrySelections: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/ancestrySelections.hbs',
            scrollable: ['.scroll-container']
        },
        community: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/community.hbs',
            scrollable: ['.scroll-container']
        },
        traits: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/traits.hbs',
            scrollable: ['.scroll-container']
        },
        experience: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/experience.hbs',
            scrollable: ['.scroll-container']
        },
        domainCards: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/domainCards.hbs',
            scrollable: ['.scroll-container']
        },
        equipment: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/equipment.hbs',
            scrollable: ['.scroll-container']
        },
        footer: { template: 'systems/daggerheart/templates/characterCreation/footer.hbs' }
    };

    static TABS = {
        class: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'class',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.class'
        },
        ancestry: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'ancestry',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.ancestry'
        },
        community: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'community',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.community'
        },
        traits: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'traits',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.traits'
        },
        experience: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'experience',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.experience'
        },
        domainCards: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'domainCards',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.domainCards'
        },
        equipment: {
            active: false,
            cssClass: '',
            group: 'setup',
            id: 'equipment',
            label: 'DAGGERHEART.APPLICATIONS.CharacterCreation.tabs.equipment'
        }
    };

    TAB_INDICES = {
        class: 1,
        ancestry: 2,
        community: 3,
        traits: 4,
        experience: 5,
        domainCards: 6,
        equipment: 7
    };

    get title() {
        return _loc('DAGGERHEART.APPLICATIONS.CharacterCreation.title', { actor: this.character.name });
    }

    get equipment() {
        return this.setup.equipment;
    }

    get cardTheme() {
        return game.system.settings.appearance.tooltipCardTheme;
    }

    get choosableDomainCards() {
        const availableDomains = this.setup.class?.system.domains ?? [];
        return this.domainCards
            .filter(({ item }) => availableDomains.includes(item.system.domain) && item.system.level === 1)
    }

    async _renderFrame(options) {
        const frame = await super._renderFrame(options);
        const title = 'Reset Setup Data';
        const element = createHtmlElement('button', { 
            className: 'header-control icon fa-solid fa-arrow-rotate-right', 
            attributes: { type: 'button' },
            dataset: { tooltip: title }
        });
        this.window.controls.insertAdjacentElement('beforebegin', element);

        element.addEventListener('click', async () => {
            const confirm = await foundry.applications.api.Dialog.confirm({
                window: { title },
                content: 'Are you sure you want to reset setup data?'
            });

            if (confirm) {
                this.setup = CharacterCreatorData.createDefaultData(this.character);
                await this.save();
                this.changeTab('class', 'setup');
            }
        });

        return frame;
    }

    _getTabs(tabs) {
        const completionStatus = this.setup.checkCompletionStatus();

        for (const v of Object.values(tabs)) {
            v.active = this.tabGroups[v.group]
                ? this.tabGroups[v.group] === v.id
                : this.tabGroups.primary !== 'equipment'
                    ? v.active
                    : false;
            v.cssClass = v.active ? 'active' : '';
            if (v.group === 'setup') {
                v.disabled = v.id !== 'class' && !completionStatus.steps.class;
                v.complete = completionStatus.steps[v.id];
            }
        }

        return tabs;
    }

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);
        for (const d of this._dragDrop) d.bind(htmlElement);
    }

    async _prepareContext(options) {
        // Before anything else, initialize setup. Completion status relies on it
        await this.setup.initialize();

        this.tabGroups.setup = this.tabGroups.setup ?? 'class';
        const context = await super._prepareContext(options);
        const completion = context.completion = this.setup.checkCompletionStatus();
        context.tabs = this._getTabs(this.constructor.TABS);
        context.isLastTab = this.tabGroups.setup === 'equipment';
        context.nextDisabled = !completion.steps[this.tabGroups.setup];

        // Other render parts generally requires everything, but footer can be minimal
        // Footer only updates happen on tab switch
        if (foundry.utils.equals(options.parts, ['footer'])) {
            return context;
        }
        
        context.config = CONFIG.DH;
        context.domains = CONFIG.DH.DOMAIN.allDomains();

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
                return { label: _loc(`DAGGERHEART.CONFIG.Traits.${traitKey}.name`), value: trait };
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
                    verbs: [...abilities[traitKey].verbs],
                    options: options,
                    description: game.i18n.localize(abilities[traitKey].description)
                };
            })
        };
        context.traits.nrTotal = Object.keys(context.traits.values).length;
        context.traits.nrSelected = this.setup.getNrSelectedTrait();

        context.experience = {
            values: this.setup.experiences,
            nrTotal: Object.keys(this.setup.experiences).length,
            nrSelected: Object.values(this.setup.experiences).reduce((acc, exp) => acc + (exp.name ? 1 : 0), 0)
        };

        const allDomainData = CONFIG.DH.DOMAIN.allDomains();
        context.classDomains = this.setup.class?.system.domains.map(key => _loc(allDomainData[key].label)) ?? [];

        context.formatLabel = this.formatLabel;

        // These sub-renders are pretty much always re-rendered because of tabs anyways
        // We also rely on re-initalizing the setup for effectively everything
        await this._prepareClassContext(context);
        await this._prepareAncestryContext(context);
        await this._prepareCommunityContext(context);
        await this._prepareDomainCardContext(context);
        await this._prepareEquipmentContext(context);

        return context;
    }

    async _prepareClassContext(context) {
        // For some reason, despite initializing, class.system can be null when hitting next 
        context.subclassGroups = this.subclassGroups;
        const classItem = this.setup.class;
        const subclass = this.setup.subclass;
        context.class = classItem ? {
            ...classItem,
            compendium: 'classes',
            inventory: await classItem?.system.fetchInventoryChoices(),
            hopeFeatures: await getFeaturesHTMLData(classItem?.system.hopeFeatures),
            classFeatures: await getFeaturesHTMLData(classItem?.system.classFeatures)
        } : null;
        context.subclass = subclass ? { 
            ...subclass,
            compendium: 'subclasses',
            foundationFeatures: await getFeaturesHTMLData(subclass?.system.foundationFeatures),
            specializationFeatures: await getFeaturesHTMLData(subclass?.system.specializationFeatures),
            masteryFeatures: await getFeaturesHTMLData(subclass?.system.masteryFeatures)
        } : null;
    }

    async _prepareAncestryContext(context) {
        context.choosableAncestries = this.ancestries;
        context.mixedAncestry = Boolean(this.setup.mixedAncestry);
        context.selectedAncestries = this.setup.selectedAncestryUuids;
        const prepareAncestryData = async ancestry => {
            const primaryFeature = await fromUuid(ancestry?.system?.primaryFeature);
            const secondaryFeature = await fromUuid(ancestry?.system?.secondaryFeature);
            const custom = ancestry && !this.ancestries.some(a => a.uuid === ancestry?.uuid);
            const embedCard = custom ? Array.from(await ancestry.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('') : null;
            return {
                ...(ancestry ?? {}),
                uuid: ancestry?.uuid,
                compendium: 'ancestries',
                primaryFeature,
                secondaryFeature,
                loreReferencePath: CONFIG.DH.lore.ancestry[ancestry?.system?.loreReference],
                custom,
                embedCard
            };
        }
        context.primaryAncestry = await prepareAncestryData(this.setup.ancestry);
        context.secondaryAncestry = await prepareAncestryData(this.setup.mixedAncestry?.second);
        context.customAncestries = [context.primaryAncestry, context.secondaryAncestry]
            .filter(test => test?.custom)
        if (context.primaryAncestry && context.secondaryAncestry) {
            context.selections = [context.primaryAncestry, context.secondaryAncestry].map((data, idx) => ({
                ancestry: data,
                ancestryType: idx === 0 ? 'primary' : 'secondary',
                disabled: !(this.setup.ancestry && this.setup.mixedAncestry?.second),
                features: [data.primaryFeature, data.secondaryFeature].map((feature, idx) => ({
                    feature,
                    featureType: idx === 0 ? 'primary' : 'secondary',
                    selected: this.setup.mixedAncestry?.selected.includes(feature?.uuid)
                }))
            }));
        }
        context.primaryAncestry = await prepareAncestryData(this.setup.ancestry);
        context.secondaryAncestry = await prepareAncestryData(this.setup.mixedAncestry?.second);
        context.ancestryName = this.setup.ancestryName || this.setup.defaultAncestryName;
        context.ancestriesFull = context.selectedAncestries.length >= (this.setup.mixedAncestry ? 2 : 1);
    }

    async _prepareCommunityContext(context) {
        context.community = this.setup.community;
        context.choosableCommunities = this.communities;
        context.customCommunity = null;
        if (this.setup.community && !this.communities.some(c => c.uuid === this.setup.community?.uuid)) {
            const item = this.setup.community;
            const embedCard = Array.from(await item.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('');
            const loreReferencePath = CONFIG.DH.lore.community[item.system.loreReference];
            context.customCommunity = { item, uuid: item.uuid, embedCard, loreReferencePath };
        }
    }

    async _prepareDomainCardContext(context) {
        const domainCards = this.setup.domainCards;

        context.choosableDomainCards = this.choosableDomainCards
            .map(c => ({ ...c, selected: domainCards.some(i => c.uuid === i.uuid) }));
        context.domainCards = domainCards;
        context.selectedDomainCards = domainCards.map(d => d.uuid);
        context.totalDomainCards = this.setup.totalDomainCards; // todo: support adding more
      
        // Handle cards not pulled from the compendium
        const extraCards = domainCards
            .filter(s => !context.choosableDomainCards.some(c => s.uuid === c.uuid))
        context.customDomainCards = [];
        for (const item of extraCards) {
            const embedCard = Array.from(await item.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('');
            context.customDomainCards.push({ item, uuid: item.uuid, embedCard });
        }
    }

    async _prepareEquipmentContext(context) {
        const suggestions = await this.getEquipmentSuggestions();
        
        context.equipmentGroups = this.equipmentGroups;
        context.selectedTable = this.selectedTable;
        context.armor = {
            ...this.equipment.armor,
            suggestion: {
                ...suggestions.armor,
                uuid: suggestions.armor?.uuid,
                taken: suggestions.armor?.uuid === this.equipment.armor?.uuid
            },
            compendium: 'armor'
        };
        context.primaryWeapon = {
            ...this.equipment.primaryWeapon,
            suggestion: {
                ...suggestions.primaryWeapon,
                uuid: suggestions.primaryWeapon?.uuid,
                taken: suggestions.primaryWeapon?.uuid === this.equipment.primaryWeapon?.uuid
            },
            compendium: 'weapon'
        };
        context.secondaryWeapon = {
            ...this.equipment.secondaryWeapon,
            suggestion: {
                ...suggestions.secondaryWeapon,
                uuid: suggestions.secondaryWeapon?.uuid,
                taken: suggestions.secondaryWeapon?.uuid === this.equipment.secondaryWeapon?.uuid
            },
            disabled: this.equipment.primaryWeapon?.system?.burden === burden.twoHanded.value,
            compendium: 'weapon'
        };
        context.inventory = {
            take: suggestions.inventory.take,
            choiceA: { suggestions: suggestions.inventory.choiceA, compendium: 'consumables' },
            choiceB: { suggestions: suggestions.inventory.choiceB, compendium: 'general-items' }
        };
        context.noInventoryChoices =
            suggestions.inventory.take.length === 0 &&
            suggestions.inventory.choiceA?.length === 0 &&
            suggestions.inventory.choiceB?.length === 0;
        

        context.selectedEquipment = {
            armor: this.equipment.armor,
            primaryWeapon: this.equipment.primaryWeapon,
            secondaryWeapon: this.equipment.secondaryWeapon,
            choices: this.setup.equipment.inventory
        }
    }

    async getEquipmentSuggestions() {
        if (!this.setup.class) return { inventory: { take: [] } };

        const { choiceA, choiceB } = this.setup.equipment.inventory;
        const characterGuide = await this.setup.class?.system?.fetchSuggestedGear();
        const inventory = await this.setup.class?.system?.fetchInventoryChoices();

        return {
            ...(characterGuide ?? {}),
            inventory: {
                take: inventory.take?.filter(Boolean) ?? [],
                choiceA:
                    inventory.choiceA
                        ?.filter(Boolean)
                        .map(x => ({ ...x, uuid: x.uuid, selected: x.uuid === choiceA?.uuid })) ?? [],
                choiceB:
                    inventory.choiceB
                        ?.filter(x => x)
                        .map(x => ({ ...x, uuid: x.uuid, selected: x.uuid === choiceB?.uuid })) ?? []
            }
        };
    }
    
    async loadItems() {
        const browserSettings = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.CompendiumBrowserSettings
        );
        const promises = game.packs
            .filter(p => p.metadata?.type === 'Item')
            .map(pack => pack.getDocuments());
        Promise.all(promises).then(async result => {
            this.items = ItemBrowser.sortBy(
                result.flatMap(r => r).filter(r => !browserSettings.isEntryExcluded.bind(browserSettings)(r)),
                'name'
            );

            /* If any noticeable slowdown occurs, consider replacing with enriching description on clicking to expand descriptions */
            for (const item of this.items) {
                if (['weapon', 'armor'].includes(item.type)) {
                    item.system.enrichedTags = await foundry.applications.handlebars.renderTemplate(
                        'systems/daggerheart/templates/ui/itemBrowser/item-tags.hbs',
                        { item: item.system }
                    );
                }
            }

            if (this.presets?.filter) {
                Object.entries(this.presets.filter).forEach(([k, v]) => {
                    const filter = this.fieldFilter.find(c => c.name === k);
                    if (filter) filter.value = v.value;
                });
            }

            const subclassGroups = [];

            for (const item of this.items.filter(item => item.system?.linkedClass)) {
                const linkedClass = await foundry.utils.fromUuid(item.system.linkedClass);

                if (
                    subclassGroups.some(classItem => classItem.uuid === item.system.linkedClass)
                ) {} else {
                    if (linkedClass) {
                        subclassGroups.push({
                            label: linkedClass.name.toLowerCase(),
                            uuid: linkedClass.uuid,
                            items: this.items.filter(item => item.system?.linkedClass === linkedClass.uuid)
                        })
                    }
                }
            }

            const ancestries = [];
            for (const item of this.items.filter(item => item.type == 'ancestry')) {
                const embedCard = Array.from(await item.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('');
                const loreReferencePath = CONFIG.DH.lore.ancestry[item.system.loreReference];
                ancestries.push({ item, uuid: item.uuid, embedCard, loreReferencePath })
            }

            const communities = [];
            for (const item of this.items.filter(item => item.type == 'community')) {
                const embedCard = Array.from(await item.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('');
                const loreReferencePath = CONFIG.DH.lore.community[item.system.loreReference];
                communities.push({ item, uuid: item.uuid, embedCard, loreReferencePath })
            }

            const domainCards = [];
            for (const item of this.items.filter(item => item.type == 'domainCard')) {
                const embedCard = Array.from(await item.system.toEmbed({ theme: this.cardTheme })).map(el => el.outerHTML).join('');
                domainCards.push({ item, uuid: item.uuid, embedCard });
            }

            // Setup item browser table
            const weaponColumns = foundry.utils.deepClone(CONFIG.DH.ITEMBROWSER.typeConfig.weapons.columns)
                .filter(c => !['system.secondary', 'system.tier'].includes(c.key));
            weaponColumns.splice(weaponColumns.length - 1, 0, {
                key: 'system.attack.damage',
                label: 'DAGGERHEART.GENERAL.damage',
                format: (damage, item) => {
                    const rollData = { ...item.getRollData(), ...this.character.getRollData() };
                    return Roll.replaceFormulaData(damage?.main?.value.getFormula() ?? '', rollData);
                }
            });
            const armorColumns = foundry.utils.deepClone(CONFIG.DH.ITEMBROWSER.typeConfig.armors.columns)
                .filter(c => c.key !== 'system.tier')
            const equipmentGroups = {
                primaryWeapon: {
                    label: game.i18n.localize('DAGGERHEART.ITEMS.Class.guide.suggestedPrimaryWeaponTitle'),
                    items: [],
                    columns: weaponColumns
                },
                secondaryWeapon: {
                    label: game.i18n.localize('DAGGERHEART.ITEMS.Class.guide.suggestedSecondaryWeaponTitle'),
                    items: [],
                    columns: weaponColumns
                },
                armor: {
                    label: game.i18n.localize('DAGGERHEART.ITEMS.Class.guide.suggestedArmorTitle'),
                    items: [],
                    columns: armorColumns
                },
                selectedTable: 'primaryWeapon'
            }

            for (const item of this.items.filter(item => item.type == 'weapon' && item.system.tier === 1)) {
                if (item.system.secondary) {
                    equipmentGroups.secondaryWeapon.items.push(item)
                } else {
                    equipmentGroups.primaryWeapon.items.push(item)
                }
            }
            for (const item of this.items.filter(item => item.type == 'armor' && item.system.tier === 1)) {
                equipmentGroups.armor.items.push(item)
            }

            subclassGroups.sort((a, b) => a.label.localeCompare(b.label))

            this.subclassGroups = subclassGroups;
            this.ancestries = ancestries;
            this.communities = communities;
            this.domainCards = domainCards;
            this.equipmentGroups = equipmentGroups;
            this.selectedTable = equipmentGroups[equipmentGroups.selectedTable];
            this.render();
        });
    }

    changeTab(tab, group, options) {
        super.changeTab(tab, group, options);
        this.render({ parts: ['footer'] });
    }

    formatLabel(item, field) {
        const property = foundry.utils.getProperty(item, field.key);
        if (Array.isArray(property)) property.join(', ');
        if (typeof field.format !== 'function') return property ?? '-';
        return _loc(field.format(property, item));
    }

    /** Re-renders the selection for a specific card, in a way that isn't slow. Card lists are very slow on chrome otherwise */
    async #renderCardSelection(elementName, { full, selected }) {
        const element = this.element.querySelector(elementName);
        element.classList.toggle('full', full);
        for (const card of element.querySelectorAll(`.card[data-uuid]`)) {
            card.classList.toggle('selected', selected.includes(card.dataset.uuid));
        }
        const parts = ['tabs', 'footer'];
        if (element.classList.contains('ancestry-list')) parts.push('ancestrySelections');
        await this.save({ parts });
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.subclass>>} subclass */
    async selectSubclass(subclass) {
        const classItem = await foundry.utils.fromUuid(subclass.system?.linkedClass);
        if (!classItem) {
            return ui.notifications.warn(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.subclassMissingClass'));
        } else if (!classItem.system.domains.length) {
            return ui.notifications.warn(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.classMissingDomains'));
        }

        this.setup.class = classItem;
        this.setup.subclass = subclass;

        // Clear invalid domain cards
        this.setup.domainCards = this.setup.domainCards.filter(
            c => classItem.system.domains?.includes(c.system.domain)
        );

        // Clear invalid equipment
        for (const choice of ['choiceA', 'choiceB']) {
            const valid = classItem.system.inventory[choice];
            const test = this.setup.equipment.inventory[choice]?.uuid;
            if (test && !valid.includes(test)) {
                this.setup.equipment.inventory[choice] = null;
            }
        }
        
        await this.save();
        this.changeTab('class', 'setup');
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.ancestry>>} ancestry */
    async selectAncestry(ancestry) {
        const setup = this.setup;
        
        const alreadySelected = [setup.ancestry?.uuid, setup.mixedAncestry?.second?.uuid];
        if (alreadySelected.includes(ancestry.uuid)) {
            return; // todo: remove instead?
        }

        if (setup.ancestry && setup.mixedAncestry && (ancestry.uuid !== setup.ancestry?.uuid)) {
            this.setup.mixedAncestry = { second: ancestry, selected: [] };
        } else {
            this.setup.ancestry = ancestry;
            if (this.setup.mixedAncestry) this.setup.mixedAncestry.selected = [];
        }

        // If features have been cleared, reset them
        if (this.setup.ancestry && this.setup.mixedAncestry?.second && !this.setup.mixedAncestry.selected?.length) {
            this.setup.mixedAncestry.selected = [
                this.setup.ancestry.system.primaryFeature, 
                setup.mixedAncestry.second.system.secondaryFeature
            ];
        }

        // Avoid very slow card-rendering.  Re-render optimistically
        if (this.ancestries.some(a => a.uuid === ancestry.uuid)) {
            const selected = this.setup.selectedAncestryUuids;
            const full = selected.length >= (this.setup.mixedAncestry ? 2 : 1);
            await this.#renderCardSelection('.card-list.ancestry-list', { full, selected });
        } else {
            this.save(); // new custom ancestries require a re-render
        }
        this.changeTab('ancestry', 'setup');
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.community>>} community */
    async selectCommunity(community) {
        this.setup.community = community;
        // Avoid very slow card-rerendering. Re-render optimistically
        if (this.communities.some(c => c.uuid === community.uuid)) {
            await this.#renderCardSelection('.card-list.community-list', { 
                full: !!this.setup.community, 
                selected: [this.setup.community?.uuid]
            });
        } else {
            this.save(); // new custom communities require a re-render
        }

        this.changeTab('community', 'setup');
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.domainCard>>} card */
    async selectDomainCard(card) {
        const selected = this.setup.domainCards.some(c => c.uuid === card.uuid);
        if (!selected) {
            // todo: drag drop should unselect a card or warn that its full. Or perhaps we always warn that its full?
            if (this.setup.domainCards.length < this.setup.totalDomainCards) {
                this.setup.domainCards.push(card);
            }
        } else {
            this.setup.domainCards = this.setup.domainCards.filter(d => d.uuid !== card?.uuid);
        }

        // Avoid very slow card-rendering.  Re-render optimistically
        const choosable = this.choosableDomainCards;
        if (choosable.some(c => c.uuid === card.uuid)) {
            const selected = this.setup.domainCards.map(d => d.uuid);
            const full = selected.length >= this.setup.totalDomainCards;
            await this.#renderCardSelection('.card-list.domain-card-list', { full, selected });
        } else {
            this.save(); // new custom cards require a re-render
        }
        this.changeTab('domainCards', 'setup');
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.weapon>>} weapon */
    selectWeapon(weapon) {
        // Check if we're not combining a two handed primary and a secondary
        const isTwoHandedPrimary = !weapon.system.secondary && weapon.system?.burden === burden.twoHanded.value;
        const hasTwoHandedPrimary = this.equipment.primaryWeapon?.system?.burden === burden.twoHanded.value;
        const hasSecondary = !!this.equipment.secondaryWeapon;
        if ((weapon.system.secondary && hasTwoHandedPrimary) || (isTwoHandedPrimary && hasSecondary)) {
            return ui.notifications.warn(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.primaryIsTwoHanded'));
        }

        if (weapon.system.secondary) {
            this.equipment.secondaryWeapon = weapon;
        } else {
            this.equipment.primaryWeapon = weapon;
        }
        return this.save();
    }

    /** 
     * @param {import('@client/applications/api/handlebars-application.mjs').HandlebarsRenderOptions} renderOptions
     */
    async save(renderOptions) {
        this.setup.updateSource(this.setup.toObject(false));
        await this.character.update({ 'flags.daggerheart.characterSetup': _replace(this.setup.toObject()) });

        // updateSource re-initializes, so we need to bring it back to avoid race conditions
        // The render will also initialize, but due to cached data, this is cheap, and the extra safety is welcome
        await this.setup.initialize(); 

        await this.render(renderOptions);
    }

    /* -------------------------------------------- */
    /*  Event Handlers                              */
    /* -------------------------------------------- */

    async _preRender(context, options) {
        await super._preRender(context, options);
        if (options.isFirstRender) this.loadItems();
    }

    /** @this {DhCharacterCreation} */
    static async updateForm(event, _, formData) {
        this.setup = foundry.utils.mergeObject(this.setup, formData.object);
        if (this.setup.ancestryName === this.setup.defaultAncestryName) {
            this.setup.ancestryName = null;
        }
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onMixedAncestryToggle(event) {
        event.preventDefault();
        event.stopPropagation();
        if (this.setup.mixedAncestry) {
            this.setup.mixedAncestry = null;
        } else {
            this.setup.mixedAncestry = {
                second: { uuid: null },
                selected: []
            };
        }
        this.save();
    }

    /**
     * Used for multiclass selection
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onSelectAncestryFeature(event, target) {
        event.preventDefault();
        event.stopPropagation();

        const uuid = target.dataset.uuid;
        const featureType = target.dataset.featureType;
        const ancestryType = target.dataset.ancestryType;
        const selected = await foundry.utils.fromUuid(uuid);

        const otherAncestryType = ancestryType === 'primary' ? 'secondary' : 'primary';
        const otherFeatureType = featureType === 'primary' ? 'secondary' : 'primary';
        const otherAncestry = otherAncestryType === 'primary' ? this.setup.ancestry : this.setup.mixedAncestry.second;
        const otherSelected = await fromUuid(otherAncestry.system[`${otherFeatureType}Feature`]);

        // The order must be primary then secondary
        this.setup.mixedAncestry.selected = featureType === 'primary' 
            ? [selected?.uuid, otherSelected?.uuid].filter(Boolean)
            : [otherSelected?.uuid, selected?.uuid].filter(Boolean)

        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static #onUseSuggestedTraits() {
        this.setup.traits = Object.keys(this.setup.traits).reduce((acc, traitKey) => {
            acc[traitKey] = {
                ...this.setup.traits[traitKey],
                value: this.setup.class.system.characterGuide.suggestedTraits[traitKey]
            };
            return acc;
        }, {});

        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onEquipmentChoice(_, target) {
        this.setup.equipment.inventory[target.dataset.path] = await foundry.utils.fromUuid(target.dataset.uuid);
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static #onSetupGoNext() {
        const currentTabIdx = this.TAB_INDICES[this.tabGroups.setup];
        const nextTab = Object.entries(this.TAB_INDICES).find(([id, idx]) => idx === currentTabIdx + 1)?.[0];
        if (nextTab) {
            this.changeTab(nextTab, 'setup');
        }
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
            const uuid = baseData.uuid ?? baseData._stats?.compendiumSource ?? baseData._stats?.duplicateSource;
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
                    duplicateSource: !compendiumSource && uuid && !uuid.startsWith('Compendium.') ? uuid : null
                }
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
            ...setup.domainCards.map(d => createEmbeddedItemData(d))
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
                        }, {})
                    }
                },
                flags: {
                    daggerheart: {
                        characterSetup: _del
                    }
                }
            },
            { overwrite: true }
        );

        if (ui.compendiumBrowser) ui.compendiumBrowser.close();
        this.close();
    }

    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.armor>>} armor */
    selectArmor(armor) {
        this.equipment.armor = armor;   
        armor.system     
        return this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onSelectItem(event, target) {
        const item = await foundry.utils.fromUuid(target.dataset.uuid ?? target.dataset.itemUuid);
        switch (item?.type) {
            case 'subclass':
                return this.selectSubclass(item);
            case 'ancestry':
                return this.selectAncestry(item);
            case 'community':
                return this.selectCommunity(item);
            case 'domainCard':
                return this.selectDomainCard(item);
            case 'weapon':
                return this.selectWeapon(item);
            case 'armor':
                return this.selectArmor(item);
        }
    }

    _createDragDropHandlers() {
        return this.options.dragDrop.map(d => {
            d.callbacks = {
                drop: this._onDrop.bind(this)
            };
            return new foundry.applications.ux.DragDrop.implementation(d);
        });
    }

    async _onDrop(event) {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
        const item = await foundry.utils.fromUuid(data.uuid);

        if (item.type === 'class') {
            const select = new SelectSubclassDialog({}, item);
            const subclass = await select.resolve();
            if (subclass) this.selectSubclass(subclass);
            return;
        }

        switch (item?.type) {
            case 'subclass':
                return this.selectSubclass(item);
            case 'ancestry':
                return this.selectAncestry(item);
            case 'community':
                return this.selectCommunity(item);
            case 'domainCard':
                if (item.system.level > 1) 
                    return ui.notifications.error(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.domainCardTooHighLevel'));

                return this.selectDomainCard(item);
            case 'weapon':
                if (item.system.tier > 1) 
                    return ui.notifications.error(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.weaponTooHighLevel'));

                return this.selectWeapon(item);
            case 'armor':
                if (item.system.tier > 1) 
                    return ui.notifications.error(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.armorTooHighLevel'));

                return this.selectArmor(item);
        }
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onApplySuggestedEquips(_, target) {
        const suggestions = await this.getEquipmentSuggestions();
        this.equipment.primaryWeapon = suggestions.primaryWeapon
        this.equipment.secondaryWeapon = suggestions.secondaryWeapon
        this.equipment.armor = suggestions.armor
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onRemoveSelectedItem(_, target) {
        const type = target.dataset.type;
        const itemType = target.dataset.itemType;
        const uuid = target.dataset.uuid;

        switch (itemType) {
            case 'armor':
                if (type === 'primaryWeapon') {
                    this.equipment.primaryWeapon = {}
                } else if (type === 'secondaryWeapon') {
                    this.equipment.secondaryWeapon = {}
                } else {
                    this.equipment.armor = {}
                }
                break;
        
            case 'ancestry':
                if (type === 'primaryAncestry') {
                    this.setup.ancestry = null;
                } else if (type === 'secondaryAncestry') {
                    this.setup.mixedAncestry.second = null;
                }
                if (this.setup.mixedAncestry) {
                    this.setup.mixedAncestry.selected = [];
                }
                break;
            
            case 'domainCard':
                this.setup.domainCards = this.setup.domainCards.filter(d => d.uuid !== uuid);
                break;

            case 'community': {
                this.setup.community = null;
            }
        }

        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onSelectTable(_, target) {
        const table = target.dataset.table;
        this.equipmentGroups.selectedTable = table;
        this.selectedTable = this.equipmentGroups[table];
        this.save();
    }

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onViewLore(event, target) {
        event.preventDefault();
        event.stopPropagation();
        const [reference, hash] = target.dataset.reference.split('#');
        const document = await fromUuid(reference);
        if (!document) {
            ui.notifications.warn(_loc('DAGGERHEART.UI.Notifications.documentDoesNotExist'));
            return;
        }

        const isDetached = window.document !== event.target.ownerDocument;
        const sheet = resolveNearestDocument(document, foundry.documents.JournalEntry).sheet;
        const isV2 = sheet instanceof foundry.applications.api.ApplicationV2;
        if (!sheet.rendered && isV2 && isDetached) {
            sheet.detachWindow({ force: true, pageId: document.id, anchor: hash });
        } else {
            sheet.render(true, { pageId: document.id, anchor: hash });
        }
    }
}
