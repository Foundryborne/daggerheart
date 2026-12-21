import { abilities } from '../../config/actorConfig.mjs';
import { burden } from '../../config/generalConfig.mjs';
import { fromUuids, getFeaturesHTMLData, resolveNearestDocument } from '../../helpers/utils.mjs';
import { RefreshType, socketEvent } from '../../systemRegistration/socket.mjs';
import { ItemBrowser } from '../ui/itemBrowser.mjs';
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
                [foundry.utils.randomID()]: { name: '', value: 2, core: true }
            },
            domainCards: [],
            equipment: {
                armor: {},
                primaryWeapon: {},
                secondaryWeapon: {},
                inventory: {
                    choiceA: {},
                    choiceB: {}
                }
            },
            visibility: 1
        });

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
    }
    
    static DEFAULT_OPTIONS = {
        id: 'character-creation-{id}',
        tag: 'form',
        classes: ['daggerheart', 'dialog', 'dh-style', 'character-creation'],
        position: { width: '1250', height: '850' },
        window: {
            icon: 'fa-solid fa-wand-magic-sparkles'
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
        }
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
        communitySelections: {
            template: 'systems/daggerheart/templates/characterCreation/tabs/communitySelections.hbs',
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

    async _prepareContext(_options) {
        this.tabGroups.setup = this.tabGroups.setup ?? 'class';
        const context = await super._prepareContext(_options);
        context.config = CONFIG.DH;
        context.domains = CONFIG.DH.DOMAIN.allDomains();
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
                    verbs: [...abilities[traitKey].verbs],
                    options: options,
                    description: game.i18n.localize(abilities[traitKey].description)
                };
            })
        };
        context.traits.nrTotal = Object.keys(context.traits.values).length;
        context.traits.nrSelected = this.getNrSelectedTrait();

        context.experience = {
            values: this.setup.experiences,
            nrTotal: Object.keys(this.setup.experiences).length,
            nrSelected: Object.values(this.setup.experiences).reduce((acc, exp) => acc + (exp.name ? 1 : 0), 0)
        };

        context.class = {
            ...this.setup.class,
            compendium: 'classes',
            inventory: await this.setup.class?.system.fetchInventoryChoices(),
            hopeFeatures: await getFeaturesHTMLData(this.setup.class?.system.hopeFeatures),
            classFeatures: await getFeaturesHTMLData(this.setup.class?.system.classFeatures)
        };
        context.subclass = { 
            ...this.setup.subclass,
            compendium: 'subclasses',
            foundationFeatures: await getFeaturesHTMLData(this.setup.subclass?.system.foundationFeatures),
            specializationFeatures: await getFeaturesHTMLData(this.setup.subclass?.system.specializationFeatures),
            masteryFeatures: await getFeaturesHTMLData(this.setup.subclass?.system.masteryFeatures)
        };

        const allDomainData = CONFIG.DH.DOMAIN.allDomains();
        context.classDomains = context.class.uuid
            ? context.class.system.domains.map(key => game.i18n.localize(allDomainData[key].label))
            : [];

        context.visibility = this.setup.visibility;

        context.subclassGroups = this.subclassGroups;
        context.equipmentGroups = this.equipmentGroups;
        context.selectedTable = this.selectedTable;

        context.mixedFeatures = this.setup.mixedFeatures;

        context.formatLabel = this.formatLabel;

        const prepareAncestryData = async ancestry => {
            const primaryFeature = await fromUuid(ancestry?.system?.primaryFeature);
            const secondaryFeature = await fromUuid(ancestry?.system?.secondaryFeature);
            return {
                ...(ancestry ?? {}),
                compendium: 'ancestries',
                primaryFeature,
                secondaryFeature,
                loreReferencePath: CONFIG.DH.lore.ancestry[ancestry?.system?.loreReference]
            };
        }

        context.primaryAncestry = await prepareAncestryData(this.setup.ancestry);
        context.secondaryAncestry = await prepareAncestryData(this.setup.mixedAncestry?.second);

        context.community = this.setup.community;

        context.domainCards = this.setup.domainCards;

        context.selectedEquipment = {
            armor: this.equipment.armor,
            primaryWeapon: this.equipment.primaryWeapon,
            secondaryWeapon: this.equipment.secondaryWeapon,
            choices: this.setup.equipment.inventory
        }

        return context;
    }

    async _preparePartContext(partId, context) {
        switch (partId) {
            case 'footer':
                // todo: replace with a logic to check that the *current* tab is complete
                context.isLastTab = this.tabGroups.setup === 'equipment';
                context.nextDisabled = this.setup.visibility === this.TAB_INDICES[this.tabGroups.setup]
                break;
            case 'ancestry':
            case 'ancestrySelections': {
                context.choosableAncestries = this.ancestries;
                context.mixedAncestry = Boolean(this.setup.mixedAncestry);
                context.selectedAncestries = this.setup.selectedAncestryUuids;
                const prepareAncestryData = async ancestry => {
                    const primaryFeature = await fromUuid(ancestry?.system?.primaryFeature);
                    const secondaryFeature = await fromUuid(ancestry?.system?.secondaryFeature);
                    return {
                        ...(ancestry ?? {}),
                        compendium: 'ancestries',
                        primaryFeature,
                        secondaryFeature,
                        loreReferencePath: CONFIG.DH.lore.ancestry[ancestry?.system?.loreReference]
                    };
                }
                context.primaryAncestry = await prepareAncestryData(this.setup.ancestry);
                context.secondaryAncestry = await prepareAncestryData(this.setup.mixedAncestry?.second);
                if (context.primaryAncestry && context.secondaryAncestry) {
                    context.selections = [context.primaryAncestry, context.secondaryAncestry].map((data, idx) => ({
                        ancestry: data.ancestry,
                        ancestryType: idx === 0 ? 'primary' : 'secondary',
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
                break;
            }
            case 'community':
            case 'communitySelections':
                context.community = this.setup.community;
                context.choosableCommunities = this.communities;
                break;
            case 'domainCards': {
                const availableDomains = this.setup.class?.system.domains ?? [];
                context.choosableDomainCards = this.domainCards
                    .filter(({ item }) => availableDomains.includes(item.system.domain) && item.system.level === 1)
                    .map(c => ({ ...c, selected: this.setup.domainCards.some(i => c.uuid === i.uuid) }));
                context.domainCards = this.setup.domainCards;
                context.selectedDomainCards = this.setup.domainCards.map(d => d.uuid);
                context.totalDomainCards = this.setup.totalDomainCards; // support adding more
                break;
            }
            case 'equipment':
                const suggestions = await this.getEquipmentSuggestions();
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

                break;
        }

        return context;
    }

    /** 
     * Calculates what tab we should be allowed to view.
     * Replace to only requiring class to proceed to traits and on. However we will need an end step check to support that
     */
    #calculateUpdateVisibility() {
        if (Object.values(this.setup.domainCards).every(x => x)) return 7;
        if (this.getNrSelectedTrait() === 6) return 6; // Experiences are allowed to be blank
        if (this.setup.community) return 4;
        if (this.setup.ancestry) return 3;
        if (this.setup.class && this.setup.subclass) return 2;
        return 1;
    }

    getNrSelectedTrait() {
        const traitCompareArray = [
            ...game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew).traitArray
        ];
        return Object.values(this.setup.traits).reduce((acc, x) => {
            const index = traitCompareArray.indexOf(x.value);
            if (index === -1) return acc;

            traitCompareArray.splice(index, 1);
            acc += 1;
            return acc;
        }, 0);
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
            const cardTheme =
                game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.appearance).tooltipCardTheme;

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
                const embedCard = Array.from(await item.system.toEmbed({ theme: cardTheme })).map(el => el.outerHTML).join('');
                const loreReferencePath = CONFIG.DH.lore.ancestry[item.system.loreReference];
                ancestries.push({ item, uuid: item.uuid, embedCard, loreReferencePath })
            }

            const communities = [];
            for (const item of this.items.filter(item => item.type == 'community')) {
                const embedCard = Array.from(await item.system.toEmbed({ theme: cardTheme })).map(el => el.outerHTML).join('');
                const loreReferencePath = CONFIG.DH.lore.community[item.system.loreReference];
                communities.push({ item, uuid: item.uuid, embedCard, loreReferencePath })
            }

            const domainCards = [];
            for (const item of this.items.filter(item => item.type == 'domainCard')) {
                const embedCard = Array.from(await item.system.toEmbed({ theme: cardTheme })).map(el => el.outerHTML).join('');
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

    formatLabel(item, field) {
        const property = foundry.utils.getProperty(item, field.key);
        if (Array.isArray(property)) property.join(', ');
        if (typeof field.format !== 'function') return property ?? '-';
        return _loc(field.format(property, item));
    }

    /** 
     * @param {import('@client/applications/api/handlebars-application.mjs').HandlebarsRenderOptions} renderOptions
     */
    async save(renderOptions) {
        this.setup.visibility = Math.max(this.setup.visibility, this.#calculateUpdateVisibility());
        this.setup.updateSource(this.setup.toObject(false));
        await this.character.update({ 'flags.daggerheart.characterSetup': _replace(this.setup.toObject()) });
        this.render(renderOptions);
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

        this.setup.mixedAncestry.selected = [selected.uuid, otherSelected.uuid];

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
            this.tabGroups.setup = nextTab;
        }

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

    /**
     * @type {ApplicationClickAction}
     * @this {DhCharacterCreation}
     */
    static async #onSelectItem(_, target) {
        const type = target.dataset.type;

        if (type === 'ancestry') {
            const setup = this.setup;
            const ancestry = await foundry.utils.fromUuid(target.dataset.uuid);
            if (setup.ancestry && setup.mixedAncestry && (ancestry.uuid !== setup.ancestry?.uuid)) {
                this.setup.mixedAncestry = {
                    second: ancestry,
                    selected: [this.setup.ancestry.system.primaryFeature, ancestry.system.secondaryFeature]
                }
            } else {
                this.setup.ancestry = ancestry;
            }

            // Avoid very slow card-rendering.  Re-render optimistically
            const selectedAncestries = this.setup.selectedAncestryUuids;
            const ancestriesFull = selectedAncestries.length >= (this.setup.mixedAncestry ? 2 : 1);
            this.element.querySelector('.ancestry-list').classList.toggle('full', ancestriesFull);
            for (const card of this.element.querySelectorAll('.ancestry-list .card[data-uuid]')) {
                card.classList.toggle('selected', selectedAncestries.includes(card.dataset.uuid));
            }
            await this.save({ parts: ['tabs', 'ancestrySelections', 'footer'] });
            return;
        }
        
        if (type === 'community') {
            const community = await foundry.utils.fromUuid(target.dataset.uuid);
            this.setup.community = community;

            // Avoid very slow card-rerendering. Re-render optimistically
            this.element.querySelector('.community-list').classList.toggle('full', !!this.setup.community);
            for (const card of this.element.querySelectorAll('.community-list .card[data-uuid]')) {
                card.classList.toggle('selected', card.dataset.uuid === this.setup.community?.uuid);
            }
            await this.save({ parts: ['tabs', 'communitySelections', 'footer'] });
            return;
        }
        
        switch (type) {
            case 'subclass':
                const subclass = await foundry.utils.fromUuid(target.dataset.uuid);
                const classItem = await foundry.utils.fromUuid(subclass.system?.linkedClass);
                this.setup.class = classItem;
                this.setup.subclass = subclass;
                this.setup.domainCards = this.setup.domainCards.filter(
                    c => classItem.system.domains?.includes(c.system.domain)
                );
                break;

            case 'domainCard':
                const card = await foundry.utils.fromUuid(target.dataset.uuid);
                if (!card) break;

                const selected = this.setup.domainCards.some(c => c.uuid === card.uuid);
                if (!selected && this.setup.domainCards.length < this.setup.totalDomainCards) {
                    this.setup.domainCards.push(card);
                } else if (selected) {
                    this.setup.domainCards = this.setup.domainCards.filter(d => d.uuid !== card?.uuid);
                }
                break;

            case 'weapon':
                const weapon = await foundry.utils.fromUuid(target.dataset.itemUuid);

                if (weapon.system.secondary) {
                    if (this.equipment.primaryWeapon?.system?.burden === burden.twoHanded.value) return ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.primaryIsTwoHanded'));
                    this.equipment.secondaryWeapon = weapon;
                } else {
                    this.equipment.primaryWeapon = weapon;
                }
                break;

            case 'armor':
                const armor = await foundry.utils.fromUuid(target.dataset.itemUuid);
                this.equipment.armor = armor;
                break;
        }

        this.save();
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
        const indexID = target.dataset.id;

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
                    this.setup.ancestry = { uuid: null }
                } else if (type === 'secondaryAncestry') {
                    this.setup.mixedAncestry.second = { uuid: null };
                    this.setup.mixedAncestry.selected = [];
                }
                break;
            
            case 'domainCard':
                this.setup.domainCards[indexID] = {}
                break;

            case 'community': {
                this.setup.community = {};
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
