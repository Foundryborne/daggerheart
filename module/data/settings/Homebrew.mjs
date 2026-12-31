import { defaultRestOptions } from '../../config/generalConfig.mjs';
import { resetAndRerenderActors } from '../../helpers/utils.mjs';
import { ActionCollectionField } from '../fields/action-collection-field.mjs';

export default class DhHomebrew extends foundry.abstract.DataModel {
    /** @type {string[]} */
    static CORE_OPTIONAL_RESOURCES = null;
    static PREVIOUS_OPTIONAL_RESOURCES = null;

    static defineSchema() {
        const fields = foundry.data.fields;

        const currencyField = (initial, label, icon, initialAmount = 0) =>
            new fields.SchemaField({
                enabled: new fields.BooleanField({ required: true, initial: true }),
                label: new fields.StringField({
                    required: true,
                    initial,
                    label
                }),
                icon: new fields.StringField({ required: true, nullable: false, blank: true, initial: icon }),
                initialAmount: new fields.NumberField({
                    required: true,
                    integer: true,
                    min: 0,
                    initial: initialAmount,
                    label: 'DAGGERHEART.SETTINGS.Homebrew.currency.initialAmount'
                })
            });

        const restMoveField = () =>
            new fields.SchemaField({
                name: new fields.StringField({ required: true }),
                icon: new fields.StringField({ required: true }),
                img: new fields.FilePathField({
                    initial: 'icons/magic/life/cross-worn-green.webp',
                    categories: ['IMAGE'],
                    base64: false
                }),
                description: new fields.HTMLField(),
                actions: new ActionCollectionField(),
                effects: new fields.ArrayField(new fields.ObjectField())
            });

        const damageTypeField = type =>
            new fields.SchemaField({
                label: new fields.StringField({
                    nullable: true,
                    initial: null,
                    blank: false,
                    placeholder: CONFIG.DH.GENERAL.defaultDamageTypes[type]?.label
                }),
                abbreviation: new fields.StringField({
                    nullable: true,
                    initial: null,
                    blank: false,
                    placeholder: CONFIG.DH.GENERAL.defaultDamageTypes[type]?.abbreviation
                }),
                icon: new fields.StringField({ 
                    nullable: true,
                    initial: null,
                    blank: false
                })
            });

        return {
            maxFear: new fields.NumberField({
                required: true,
                integer: true,
                min: 0,
                initial: 12,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.maxFear.label'
            }),
            maxHope: new fields.NumberField({
                required: true,
                integer: true,
                min: 0,
                initial: 6,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.maxHope.label'
            }),
            maxLoadout: new fields.NumberField({
                required: true,
                integer: true,
                min: 0,
                initial: 5,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.maxLoadout.label'
            }),
            maxDomains: new fields.NumberField({
                required: true,
                integer: true,
                min: 0,
                initial: 2,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.maxDomains.label'
            }),
            traitArray: new fields.ArrayField(new fields.NumberField({ required: true, integer: true }), {
                initial: () => [2, 1, 1, 0, 0, -1]
            }),
            tokenSizes: new fields.SchemaField({
                tiny: new fields.NumberField({
                    integer: false,
                    initial: 0.5,
                    label: 'DAGGERHEART.CONFIG.TokenSize.tiny'
                }),
                small: new fields.NumberField({
                    integer: false,
                    initial: 0.8,
                    label: 'DAGGERHEART.CONFIG.TokenSize.small'
                }),
                medium: new fields.NumberField({
                    integer: false,
                    initial: 1,
                    label: 'DAGGERHEART.CONFIG.TokenSize.medium'
                }),
                large: new fields.NumberField({
                    integer: false,
                    initial: 2,
                    label: 'DAGGERHEART.CONFIG.TokenSize.large'
                }),
                huge: new fields.NumberField({
                    integer: false,
                    initial: 3,
                    label: 'DAGGERHEART.CONFIG.TokenSize.huge'
                }),
                gargantuan: new fields.NumberField({
                    integer: false,
                    initial: 4,
                    label: 'DAGGERHEART.CONFIG.TokenSize.gargantuan'
                })
            }),
            currency: new fields.SchemaField({
                title: new fields.StringField({
                    required: true,
                    initial: 'Gold',
                    label: 'DAGGERHEART.SETTINGS.Homebrew.currency.currencyName'
                }),
                coins: currencyField(
                    'Coins',
                    'DAGGERHEART.SETTINGS.Homebrew.currency.coinName',
                    'fa-solid fa-coin-front'
                ),
                handfuls: currencyField(
                    'Handfuls',
                    'DAGGERHEART.SETTINGS.Homebrew.currency.handfulName',
                    'fa-solid fa-coins',
                    1
                ),
                bags: currencyField('Bags', 'DAGGERHEART.SETTINGS.Homebrew.currency.bagName', 'fa-solid fa-sack'),
                chests: currencyField(
                    'Chests',
                    'DAGGERHEART.SETTINGS.Homebrew.currency.chestName',
                    'fa-solid fa-treasure-chest'
                )
            }),
            damageTypes: new fields.SchemaField({
                physical: damageTypeField('physical'),
                magical: damageTypeField('magical')
            }),
            restMoves: new fields.SchemaField({
                longRest: new fields.SchemaField({
                    nrChoices: new fields.NumberField({ required: true, integer: true, min: 1, initial: 2 }),
                    moves: new fields.TypedObjectField(restMoveField(), { initial: defaultRestOptions.longRest() })
                }),
                shortRest: new fields.SchemaField({
                    nrChoices: new fields.NumberField({ required: true, integer: true, min: 1, initial: 2 }),
                    moves: new fields.TypedObjectField(restMoveField(), { initial: defaultRestOptions.shortRest() })
                })
            }),
            domains: new fields.TypedObjectField(
                new fields.SchemaField({
                    id: new fields.StringField({ required: true }),
                    label: new fields.StringField({ required: true, initial: '', label: 'DAGGERHEART.GENERAL.label' }),
                    src: new fields.FilePathField({
                        categories: ['IMAGE'],
                        base64: false,
                        label: 'Image'
                    }),
                    description: new fields.HTMLField(),
                    color: new fields.ColorField({ 
                        label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.domains.color.label',
                        initial: '#000000'
                    }),
                    invertText: new fields.BooleanField({ 
                        label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.domains.invertText.label' 
                    })
                })
            ),
            adversaryTypes: new fields.TypedObjectField(
                new fields.SchemaField({
                    id: new fields.StringField({ required: true }),
                    label: new fields.StringField({ required: true, label: 'DAGGERHEART.GENERAL.label' }),
                    description: new fields.StringField(),
                    defaultImage: new fields.SchemaField({
                        img: new fields.FilePathField({
                            label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.adversaryTypes.defaultImage.img',
                            categories: ['IMAGE'],
                            base64: false,
                            initial: 'systems/daggerheart/assets/icons/documents/actors/dragon-head.svg'
                        }),
                        token: new fields.FilePathField({
                            label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.adversaryTypes.defaultImage.token',
                            categories: ['IMAGE'],
                            base64: false,
                            initial: 'systems/daggerheart/assets/icons/documents/actors/dragon-head.svg'
                        }),
                        dynamicToken: new fields.FilePathField({
                            label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.adversaryTypes.defaultImage.dynamicToken',
                            categories: ['IMAGE'],
                            base64: false,
                            initial: 'systems/daggerheart/assets/icons/documents/actors/dragon-head.svg'
                        }),
                        tokenScale: new fields.NumberField({ initial: 1 }),
                        dynamicTokenScale: new fields.NumberField({ initial: 1 })
                    })
                })
            ),
            resources: new fields.TypedObjectField(
                new fields.SchemaField({
                    resources: new fields.TypedObjectField(new fields.EmbeddedDataField(Resource))
                }),
                {
                    initial: {
                        character: { resources: {} }
                    }
                }
            ),
            itemFeatures: new fields.SchemaField({
                weaponFeatures: new fields.TypedObjectField(
                    new fields.SchemaField({
                        name: new fields.StringField({ required: true }),
                        img: new fields.FilePathField({
                            initial: 'icons/magic/life/cross-worn-green.webp',
                            categories: ['IMAGE'],
                            base64: false
                        }),
                        description: new fields.HTMLField(),
                        actions: new ActionCollectionField(),
                        effects: new fields.ArrayField(new fields.ObjectField())
                    })
                ),
                armorFeatures: new fields.TypedObjectField(
                    new fields.SchemaField({
                        name: new fields.StringField({ required: true }),
                        img: new fields.FilePathField({
                            initial: 'icons/magic/life/cross-worn-green.webp',
                            categories: ['IMAGE'],
                            base64: false
                        }),
                        description: new fields.HTMLField(),
                        actions: new ActionCollectionField(),
                        effects: new fields.ArrayField(new fields.ObjectField())
                    })
                )
            })
        };
    }

    /** @inheritDoc */
    _initializeSource(source, options = {}) {
        source = super._initializeSource(source, options);
        for (const type of ['coins', 'handfuls', 'bags', 'chests']) {
            const initial = this.schema.fields.currency.fields[type].getInitialValue();
            source.currency[type] = foundry.utils.mergeObject(initial, source.currency[type], { inplace: false });
            source.currency[type].initialAmount ??= 0;
        }
        return source;
    }

    _initialize(options) {
        super._initialize(options);
        this.maxDomains ||= Infinity;
        this.maxLoadout ||= Infinity;
    }

    /** Invoked by the setting when data changes */
    handleChange() {
        // Update setting early so re-render attempts pull it
        game.system.settings.homebrew = this;

        if (this.maxFear) {
            if (ui.resources) ui.resources.render({ force: true });
        }

        this.refreshConfig();
        resetAndRerenderActors();
    }

    /** Update config values based on homebrew data. Make sure the references don't change */
    refreshConfig() {
        for (const [actorType, actorData] of Object.entries(this.resources)) {
            const config = CONFIG.DH.RESOURCE[actorType];
            for (const key of Object.keys(config.all)) {
                delete config.all[key];
            }
            Object.assign(config.all, {
                ...Object.entries(actorData.resources).reduce((result, [key, value]) => {
                    result[key] = value.toObject();
                    result[key].id = key;
                    return result;
                }, {}),
                ...config.custom,
                ...config.base
            });
        }

        // Add Optional Resources. Store which ones are core on first, then track changes between runs to delete
        DhHomebrew.CORE_OPTIONAL_RESOURCES ??= Object.keys(CONFIG.DH.RESOURCE.optionalResources);
        const optionalResourceKeys = Object.keys(this.resources.character.resources);
        for (const [key, resource] of Object.entries(this.resources.character.resources)) {
            if (resource.global || DhHomebrew.CORE_OPTIONAL_RESOURCES.includes(key)) continue;
            CONFIG.DH.RESOURCE.optionalResources[key] = {
                id: key,
                initial: resource.initial,
                max: resource.max,
                label: resource.label,
                images: resource.images,
                isOptional: true,
                isExtra: true
            };   
        }
        for (const key of DhHomebrew.PREVIOUS_OPTIONAL_RESOURCES ?? []) {
            const isCore = DhHomebrew.CORE_OPTIONAL_RESOURCES.includes(key);
            const isAlsoCurrent = optionalResourceKeys.includes(key);
            if (!isCore && !isAlsoCurrent) delete CONFIG.DH.RESOURCE.optionalResources[key];
        }
        DhHomebrew.PREVIOUS_OPTIONAL_RESOURCES = optionalResourceKeys;

        for (const type of ['physical', 'magical']) {
            const data = CONFIG.DH.GENERAL.damageTypes[type];
            const defaultData = CONFIG.DH.GENERAL.defaultDamageTypes[type];
            data.label = this.damageTypes[type].label ?? defaultData.label;
            data.lowercase = this.damageTypes[type].label?.toLowerCase() ?? defaultData.lowercase;
            data.abbreviation = this.damageTypes[type].abbreviation ?? defaultData.abbreviation;
            data.icon = this.damageTypes[type].icon ?? defaultData.icon;
        }
    }
}

export class Resource extends foundry.abstract.DataModel {
    static defineSchema() {
        const fields = foundry.data.fields;
        return {
            initial: new fields.NumberField({
                required: true,
                integer: true,
                initial: 0,
                min: 0,
                label: 'DAGGERHEART.GENERAL.initial'
            }),
            max: new fields.NumberField({
                nullable: true,
                initial: null,
                min: 0,
                label: 'DAGGERHEART.GENERAL.max'
            }),
            label: new fields.StringField({ label: 'DAGGERHEART.GENERAL.label' }),
            images: new fields.SchemaField({
                full: imageIconField('fa solid fa-circle'),
                empty: imageIconField('fa-regular fa-circle')
            }),
            global: new fields.BooleanField({  
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.resources.resources.global.label',
                initial: true
            })
        };
    }

    static getDefaultResourceData = label => {
        const images = Resource.schema.fields.images.getInitialValue();
        return {
            initial: 0,
            max: 0,
            label: label ?? '',
            images
        };
    };

    static getDefaultImageData = imageKey => {
        return Resource.schema.fields.images.fields[imageKey].getInitialValue();
    };
}

export const imageIconField = defaultValue =>
    new foundry.data.fields.SchemaField(
        {
            value: new foundry.data.fields.StringField({
                initial: defaultValue,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.resources.resources.value.label'
            }),
            isIcon: new foundry.data.fields.BooleanField({
                required: true,
                initial: true,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.resources.resources.isIcon.label'
            }),
            noColorFilter: new foundry.data.fields.BooleanField({
                required: true,
                initial: false,
                label: 'DAGGERHEART.SETTINGS.Homebrew.FIELDS.resources.resources.noColorFilter.label'
            }),
            opacity: new foundry.data.fields.NumberField({
                required: true,
                initial: 1,
                min: 0.1,
                step: 0.1,
                max: 1,
                label: 'DAGGERHEART.GENERAL.opacity'
            })
        },
        { required: true }
    );
