export const typeConfig = {
    adversaries: {
        columns: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            },
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                format: type => {
                    if (!type) return '-';

                    return CONFIG.DH.ACTOR.allAdversaryTypes()[type].label;
                }
            }
        ],
        filters: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                field: 'system.api.models.actors.DhAdversary.schema.fields.tier'
            },
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                field: 'system.api.models.actors.DhAdversary.schema.fields.type'
            },
            {
                key: 'system.difficulty',
                name: 'difficulty.min',
                label: 'DAGGERHEART.UI.ItemBrowser.difficultyMin',
                field: 'system.api.models.actors.DhAdversary.schema.fields.difficulty',
                operator: 'gte'
            },
            {
                key: 'system.difficulty',
                name: 'difficulty.max',
                label: 'DAGGERHEART.UI.ItemBrowser.difficultyMax',
                field: 'system.api.models.actors.DhAdversary.schema.fields.difficulty',
                operator: 'lte'
            },
            {
                key: 'system.resources.hitPoints.max',
                name: 'hp.min',
                label: 'DAGGERHEART.UI.ItemBrowser.hitPointsMin',
                field: 'system.api.models.actors.DhAdversary.schema.fields.resources.fields.hitPoints.fields.max',
                operator: 'gte'
            },
            {
                key: 'system.resources.hitPoints.max',
                name: 'hp.max',
                label: 'DAGGERHEART.UI.ItemBrowser.hitPointsMax',
                field: 'system.api.models.actors.DhAdversary.schema.fields.resources.fields.hitPoints.fields.max',
                operator: 'lte'
            },
            {
                key: 'system.resources.stress.max',
                name: 'stress.min',
                label: 'DAGGERHEART.UI.ItemBrowser.stressMin',
                field: 'system.api.models.actors.DhAdversary.schema.fields.resources.fields.stress.fields.max',
                operator: 'gte'
            },
            {
                key: 'system.resources.stress.max',
                name: 'stress.max',
                label: 'DAGGERHEART.UI.ItemBrowser.stressMax',
                field: 'system.api.models.actors.DhAdversary.schema.fields.resources.fields.stress.fields.max',
                operator: 'lte'
            }
        ]
    },
    environments: {
        columns: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            },
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                format: type => {
                    if (!type) return '-';

                    return CONFIG.DH.ACTOR.environmentTypes[type].label;
                }
            }
        ],
        filters: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                field: 'system.api.models.actors.DhEnvironment.schema.fields.tier'
            },
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                field: 'system.api.models.actors.DhEnvironment.schema.fields.type'
            },
            {
                key: 'system.difficulty',
                name: 'difficulty.min',
                label: 'DAGGERHEART.UI.ItemBrowser.difficultyMin',
                field: 'system.api.models.actors.DhEnvironment.schema.fields.difficulty',
                operator: 'gte'
            },
            {
                key: 'system.difficulty',
                name: 'difficulty.max',
                label: 'DAGGERHEART.UI.ItemBrowser.difficultyMax',
                field: 'system.api.models.actors.DhEnvironment.schema.fields.difficulty',
                operator: 'lte'
            }
        ]
    },
    items: {
        columns: [
            {
                key: 'type',
                label: 'DAGGERHEART.GENERAL.type',
                format: (type, item) => {
                    const typeLabel = type ? `TYPES.Item.${type}` : '-';
                    if (type === 'weapon') {
                        const isSecondary = item?.system.secondary;
                        const weaponType = isSecondary
                            ? 'DAGGERHEART.ITEMS.Weapon.secondaryWeapon.short'
                            : isSecondary === false
                                ? 'DAGGERHEART.ITEMS.Weapon.primaryWeapon.short'
                                : null;
                        return weaponType ? `${_loc(typeLabel)}<br/>(${_loc(weaponType)})` : typeLabel;
                    }
                    return typeLabel;
                }
            },
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            }
        ],
        filters: [
            {
                key: 'type',
                label: 'DAGGERHEART.GENERAL.type',
                choices: () =>
                    CONFIG.Item.documentClass.TYPES.filter(t =>
                        ['armor', 'weapon', 'consumable', 'loot'].includes(t)
                    ).map(t => ({ value: t, label: t }))
            },
            {
                key: 'system.secondary',
                label: 'DAGGERHEART.UI.ItemBrowser.subtype',
                choices: [
                    { value: false, label: 'DAGGERHEART.ITEMS.Weapon.primaryWeapon.full' },
                    { value: true, label: 'DAGGERHEART.ITEMS.Weapon.secondaryWeapon.full' }
                ]
            },
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                choices: [
                    { value: '1', label: '1' },
                    { value: '2', label: '2' },
                    { value: '3', label: '3' },
                    { value: '4', label: '4' }
                ]
            },
            {
                key: 'system.burden',
                label: 'DAGGERHEART.GENERAL.burden',
                field: 'system.api.models.items.DHWeapon.schema.fields.burden'
            },
            {
                key: 'system.attack.roll.trait',
                label: 'DAGGERHEART.GENERAL.Trait.single',
                field: 'system.api.models.actions.actionsTypes.attack.schema.fields.roll.fields.trait'
            },
            {
                key: 'system.attack.range',
                label: 'DAGGERHEART.GENERAL.range',
                field: 'system.api.models.actions.actionsTypes.attack.schema.fields.range'
            },
            {
                key: 'system.baseScore',
                name: 'armor.min',
                label: 'DAGGERHEART.UI.ItemBrowser.armorScoreMin',
                field: 'system.api.models.items.DHArmor.schema.fields.baseScore',
                operator: 'gte'
            },
            {
                key: 'system.baseScore',
                name: 'armor.max',
                label: 'DAGGERHEART.UI.ItemBrowser.armorScoreMax',
                field: 'system.api.models.items.DHArmor.schema.fields.baseScore',
                operator: 'lte'
            },
            {
                key: 'system.itemFeatures',
                label: 'DAGGERHEART.GENERAL.features',
                choices: () =>
                    [
                        ...Object.entries(CONFIG.DH.ITEM.weaponFeatures),
                        ...Object.entries(CONFIG.DH.ITEM.armorFeatures)
                    ].map(([k, v]) => ({ value: k, label: v.label })),
                operator: 'contains3'
            }
        ]
    },
    weapons: {
        columns: [
            {
                key: 'system.secondary',
                label: 'DAGGERHEART.UI.ItemBrowser.subtype',
                format: isSecondary => (isSecondary ? 'DAGGERHEART.ITEMS.Weapon.secondaryWeapon.short' : isSecondary === false ? 'DAGGERHEART.ITEMS.Weapon.primaryWeapon.short' : '-')
            },
            {
                key: 'system.attack.roll.trait',
                label: 'DAGGERHEART.GENERAL.Trait.single',
                format: trait => CONFIG.DH.ACTOR.traits[trait]?.label ?? '-'
            },
            {
                key: 'system.burden',
                label: 'DAGGERHEART.GENERAL.burden',
                format: burden => CONFIG.DH.GENERAL.burden[burden]?.label
            },
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            }
        ],
        filters: [
            {
                key: 'system.secondary',
                label: 'DAGGERHEART.UI.ItemBrowser.subtype',
                choices: [
                    { value: false, label: 'DAGGERHEART.ITEMS.Weapon.primaryWeapon.full' },
                    { value: true, label: 'DAGGERHEART.ITEMS.Weapon.secondaryWeapon.full' }
                ]
            },
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                choices: [
                    { value: '1', label: '1' },
                    { value: '2', label: '2' },
                    { value: '3', label: '3' },
                    { value: '4', label: '4' }
                ]
            },
            {
                key: 'system.burden',
                label: 'DAGGERHEART.GENERAL.burden',
                field: 'system.api.models.items.DHWeapon.schema.fields.burden'
            },
            {
                key: 'system.attack.roll.trait',
                label: 'DAGGERHEART.GENERAL.Trait.single',
                field: 'system.api.models.actions.actionsTypes.attack.schema.fields.roll.fields.trait'
            },
            {
                key: 'system.attack.range',
                label: 'DAGGERHEART.GENERAL.range',
                field: 'system.api.models.actions.actionsTypes.attack.schema.fields.range'
            },
            {
                key: 'system.itemFeatures',
                label: 'DAGGERHEART.GENERAL.features',
                choices: () =>
                    Object.entries(CONFIG.DH.ITEM.weaponFeatures).map(([k, v]) => ({ value: k, label: v.label })),
                operator: 'contains3'
            }
        ]
    },
    armors: {
        columns: [
            {
                key: 'system.baseThresholds',
                label: 'DAGGERHEART.UI.ItemBrowser.thresholds',
                format: thresholds => thresholds ? `${thresholds.major} / ${thresholds.severe}` : '-',
                sortBy: v => Number(v?.split(' / ')[0])
            },
            {
                key: 'system.armor.max',
                label: 'DAGGERHEART.ITEMS.Armor.scoreShort'
            },
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            }
        ],
        filters: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                choices: [
                    { value: '1', label: '1' },
                    { value: '2', label: '2' },
                    { value: '3', label: '3' },
                    { value: '4', label: '4' }
                ]
            },
            {
                key: 'system.armor.max',
                name: 'armor.min',
                label: 'DAGGERHEART.UI.ItemBrowser.armorScoreMin',
                field: 'system.api.models.items.DHArmor.schema.fields.armor.fields.max',
                operator: 'gte'
            },
            {
                key: 'system.armor.max',
                name: 'armor.max',
                label: 'DAGGERHEART.UI.ItemBrowser.armorScoreMax',
                field: 'system.api.models.items.DHArmor.schema.fields.armor.fields.max',
                operator: 'lte'
            },
            {
                key: 'system.itemFeatures',
                label: 'DAGGERHEART.GENERAL.features',
                choices: () =>
                    Object.entries(CONFIG.DH.ITEM.armorFeatures).map(([k, v]) => ({ value: k, label: v.label })),
                operator: 'contains3'
            }
        ]
    },
    loot: {
        filters: [
            {
                key: 'system.category',
                name: 'category',
                label: 'DAGGERHEART.ITEMS.Item.FIELDS.category.label',
                choices: () =>
                    [
                        { value: null, label: 'DAGGERHEART.GENERAL.none' },
                        ...Object.entries(CONFIG.DH.ITEM.itemCategories).map(
                            ([key, value]) => ({ value: key, label: value.label })
                        )
                    ]
            }
        ]
    },
    features: {
        columns: [],
        filters: []
    },
    cards: {
        columns: [
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                format: type => (type ? _loc(CONFIG.DH.DOMAIN.cardTypes[type]?.label ?? type) : '-')
            },
            {
                key: 'system.domain',
                label: 'DAGGERHEART.GENERAL.Domain.single',
                format: domain => (domain ? CONFIG.DH.DOMAIN.allDomains()[domain].label : '-')
            },
            {
                key: 'system.level',
                label: 'DAGGERHEART.GENERAL.level'
            }
        ],
        filters: [
            {
                key: 'system.type',
                label: 'DAGGERHEART.GENERAL.type',
                field: 'system.api.models.items.DHDomainCard.schema.fields.type'
            },
            {
                key: 'system.domain',
                label: 'DAGGERHEART.GENERAL.Domain.single',
                field: 'system.api.models.items.DHDomainCard.schema.fields.domain',
                operator: 'contains2'
            },
            {
                key: 'system.level',
                name: 'level.min',
                label: 'DAGGERHEART.UI.ItemBrowser.levelMin',
                field: 'system.api.models.items.DHDomainCard.schema.fields.level',
                operator: 'gte'
            },
            {
                key: 'system.level',
                name: 'level.max',
                label: 'DAGGERHEART.UI.ItemBrowser.levelMax',
                field: 'system.api.models.items.DHDomainCard.schema.fields.level',
                operator: 'lte'
            },
            {
                key: 'system.recallCost',
                name: 'recall.min',
                label: 'DAGGERHEART.UI.ItemBrowser.recallCostMin',
                field: 'system.api.models.items.DHDomainCard.schema.fields.recallCost',
                operator: 'gte'
            },
            {
                key: 'system.recallCost',
                name: 'recall.max',
                label: 'DAGGERHEART.UI.ItemBrowser.recallCostMax',
                field: 'system.api.models.items.DHDomainCard.schema.fields.recallCost',
                operator: 'lte'
            }
        ]
    },
    classes: {
        columns: [
            {
                key: 'system.evasion',
                label: 'DAGGERHEART.GENERAL.evasion'
            },
            {
                key: 'system.hitPoints',
                label: 'DAGGERHEART.GENERAL.HitPoints.plural'
            },
            {
                key: 'system.domains',
                label: 'DAGGERHEART.GENERAL.Domain.plural',
                format: domains => {
                    const config = CONFIG.DH.DOMAIN.allDomains();
                    return domains
                        .map(x => _loc(config[x]?.label) ?? null)
                        .filter(x => x)
                        .join(', ');
                }
            }
        ],
        filters: [
            {
                key: 'system.evasion',
                name: 'evasion.min',
                label: 'DAGGERHEART.UI.ItemBrowser.evasionMin',
                field: 'system.api.models.items.DHClass.schema.fields.evasion',
                operator: 'gte'
            },
            {
                key: 'system.evasion',
                name: 'evasion.max',
                label: 'DAGGERHEART.UI.ItemBrowser.evasionMax',
                field: 'system.api.models.items.DHClass.schema.fields.evasion',
                operator: 'lte'
            },
            {
                key: 'system.hitPoints',
                name: 'hp.min',
                label: 'DAGGERHEART.UI.ItemBrowser.hitPointsMin',
                field: 'system.api.models.items.DHClass.schema.fields.hitPoints',
                operator: 'gte'
            },
            {
                key: 'system.hitPoints',
                name: 'hp.max',
                label: 'DAGGERHEART.UI.ItemBrowser.hitPointsMax',
                field: 'system.api.models.items.DHClass.schema.fields.hitPoints',
                operator: 'lte'
            },
            {
                key: 'system.domains',
                label: 'DAGGERHEART.GENERAL.Domain.plural',
                choices: () => Object.values(CONFIG.DH.DOMAIN.allDomains()).map(d => ({ value: d.id, label: d.label })),
                operator: 'contains2'
            }
        ]
    },
    subclasses: {
        columns: [
            {
                key: 'system.linkedClass',
                label: 'TYPES.Item.class',
                format: linkedClass =>
                    foundry.utils.fromUuidSync(linkedClass)?.name ?? 'DAGGERHEART.UI.ItemBrowser.missing'
            },
            {
                key: 'system.spellcastingTrait',
                label: 'DAGGERHEART.UI.ItemBrowser.spellcasting',
                format: trait => (trait ? `DAGGERHEART.CONFIG.Traits.${trait}.name` : '-')
            }
        ],
        filters: [
            {
                key: 'system.linkedClass',
                label: 'TYPES.Item.class',
                choices: async items => {
                    const list = [];
                    for (const item of items.filter(item => item.system.linkedClass)) {
                        const linkedClass = await foundry.utils.fromUuid(item.system.linkedClass);
                        if (linkedClass) {
                            list.push({
                                value: linkedClass.uuid,
                                label: linkedClass.name
                            });
                        }
                    }

                    return list.reduce((a, c) => {
                        if (!a.find(i => i.value === c.value)) a.push(c);
                        return a;
                    }, []);
                }
            }
        ]
    },
    beastforms: {
        columns: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular'
            },
            {
                key: 'system.mainTrait',
                label: 'DAGGERHEART.GENERAL.Trait.single',
                format: trait => (trait ? `DAGGERHEART.CONFIG.Traits.${trait}.name` : '-')
            }
        ],
        filters: [
            {
                key: 'system.tier',
                label: 'DAGGERHEART.GENERAL.Tiers.singular',
                field: 'system.api.models.items.DHBeastform.schema.fields.tier'
            },
            {
                key: 'system.mainTrait',
                label: 'DAGGERHEART.GENERAL.Trait.single',
                field: 'system.api.models.items.DHBeastform.schema.fields.mainTrait'
            }
        ]
    },
    transformations: {
        columns: [],
        filters: []
    }
};

export const compendiumConfig = {
    // actors
    characters: {
        id: 'characters',
        keys: ['characters'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.characters',
        type: ['character'],
        documentName: 'Actor'
        // listType: 'characters'
    },
    adversaries: {
        id: 'adversaries',
        keys: ['adversaries'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.adversaries',
        type: ['adversary'],
        listType: 'adversaries',
        documentName: 'Actor'
    },
    environments: {
        id: 'environments',
        keys: ['environments'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.environments',
        type: ['environment'],
        listType: 'environments',
        documentName: 'Actor'
    },

    // items
    ancestries: {
        id: 'ancestries',
        keys: ['ancestries'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.ancestries',
        type: ['ancestry'],
        documentName: 'Item'
    },
    equipments: {
        id: 'equipments',
        keys: ['armors', 'weapons', 'consumables', 'loot'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.equipment',
        type: ['armor', 'weapon', 'consumable', 'loot'],
        listType: 'items',
        folders: {
            weapons: {
                id: 'weapons',
                keys: ['weapons'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.weapons',
                type: ['weapon'],
                listType: 'weapons'
            },
            armors: {
                id: 'armors',
                keys: ['armors'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.armors',
                type: ['armor'],
                listType: 'armors'
            },
            consumables: {
                id: 'consumables',
                keys: ['consumables'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.consumables',
                type: ['consumable']
            },
            loots: {
                id: 'loots',
                keys: ['loots'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.loots',
                listType: 'loot',
                type: ['loot']
            }
        },
        documentName: 'Item'
    },
    classes: {
        id: 'classes',
        keys: ['classes'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.classes',
        type: ['class'],
        /* folders: {
            features: {
                id: 'features',
                keys: ['classes'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.features',
                type: ['feature']
            },
            items: {
                id: 'items',
                keys: ['classes'],
                label: 'DAGGERHEART.UI.ItemBrowser.folders.items',
                type: ['armor', 'weapon', 'consumable', 'loot'],
                listType: 'items'
            }
        }, */
        listType: 'classes',
        documentName: 'Item'
    },
    subclasses: {
        id: 'subclasses',
        keys: ['subclasses'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.subclasses',
        type: ['subclass'],
        listType: 'subclasses',
        documentName: 'Item'
    },
    domains: {
        id: 'domains',
        keys: ['domains'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.domainCards',
        type: ['domainCard'],
        listType: 'cards',
        documentName: 'Item'
    },
    communities: {
        id: 'communities',
        keys: ['communities'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.communities',
        type: ['community'],
        documentName: 'Item'
    },
    beastforms: {
        id: 'beastforms',
        keys: ['beastforms'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.beastforms',
        type: ['beastform'],
        listType: 'beastforms',
        documentName: 'Item'
    },
    features: {
        id: 'features',
        keys: ['features'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.features',
        type: ['feature'],
        documentName: 'Item'
    },
    transformations: {
        id: 'transformations',
        keys: ['transformations'],
        label: 'DAGGERHEART.UI.ItemBrowser.folders.transformations',
        type: ['transformation'],
        documentName: 'Item'
    }
};
