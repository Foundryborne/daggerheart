import { emitGMUpdate, GMUpdateEvent, socketEvent } from '../systemRegistration/socket.mjs';
import { LevelOptionType } from '../data/levelTier.mjs';
import DHFeature from '../data/item/feature.mjs';
import { createScrollText, damageKeyToNumber, getDamageKey, createShallowProxy, pick, itemIsIdentical, convertDamageToThreshold } from '../helpers/utils.mjs';
import DhCompanionLevelUp from '../applications/levelup/companionLevelup.mjs';
import { ResourceUpdateMap } from '../data/actor/resource-update-map.mjs';
import { DHDamageData } from '../data/fields/action/damageField.mjs';

import { MoveContext } from '../data/action/move-context.mjs';
import DhpAdversary from '../data/actor/adversary.mjs';

export default class DhActor extends Actor {
    parties = new Set();

    #scrollTextQueue = [];
    #scrollTextInterval;

    /**
     * Shorthand getter for this system's metadata, but with a type safe fallback in case of a custom actor type.
     * @returns {import('../data/actor/base.mjs').ActorDataModelMetadata}
     */
    get metadata() {
        return this.system?.metadata ?? {};
    }

    /**
     * Return a user owning the actor. Priority goes by assigned character --> player owner --> active GM
     */
    get owner() {
        const { assignedUser, playerOwner, gmOwner } = game.users.reduce((data, user) => {
            if (!user.active) return data;

            if (!data.assignedUser && user.character?.id === this.id)
                data.assignedUser = user;
            else if (!data.playerOwner && !user.isGM && this.testUserPermission(user, 'OWNER'))
                data.playerOwner = user;

            return data;
        }, { assignedUser: null, playerOwner: null, gmOwner: game.users.activeGM });

        return assignedUser ?? playerOwner ?? gmOwner;
    }

    /**
     * Whether this actor is an NPC.
     * @returns {boolean}
     */
    get isNPC() {
        return this.system.metadata.isNPC;
    }

    /**
     * Returns the uuid of the original item this item was derived from, 
     * or its own uuid if its a compendium item or not derived from a source item.
     * @returns {string}
     */
    get sourceUuid() {
        const isCompendium = this._id && this.pack && !this.isEmbedded;
        return isCompendium ? this.uuid : this._stats.compendiumSource ?? this._stats.duplicateSource ?? this.uuid;
    }

    /**
     * Returns the uuid of the actor that is used for refreshing.
     * This isn't necessarily the sourceUuid. Compendium items don't have a refresh source.
     * @returns {string | null} the uuid to refresh from, or null if it can't be refreshed
     */
    get refreshSourceUuid() {
        const hasCompendiumSource = this._stats.compendiumSource?.startsWith('Compendium.');
        return !this.pack && hasCompendiumSource && ['adversary', 'environment'].includes(this.type)
            ? this._stats.compendiumSource
            : null;
    }

    get rollClass() {
        return CONFIG.Dice.daggerheart[['character', 'companion'].includes(this.type) ? 'DualityRoll' : 'D20Roll'];
    }

    get baseSaveDifficulty() {
        return this.system.difficulty ?? 10;
    }

    /** @inheritDoc */
    _initializeSource(source, options = {}) {
        source = super._initializeSource(source, options);
        if (source.type !== 'adversary') return source;

        const pack = game.packs.get(options.pack);
        if (!source._id || !pack || !game.compendiumArt.enabled) return source;

        const uuid = pack.getUuid(source._id);
        const artData = game.compendiumArt.get(uuid);
        const evolutionEntries = Object.entries(artData?.evolutions ?? {});
        if (evolutionEntries?.length) {
            for (const [featureId, actionData] of evolutionEntries) {
                const feature = source.items.find(x => x._id === featureId);
                if (!feature) continue;

                /**
                 * Currently assuming 1x evolution action on an evolution feature. 
                 * If this changes, add parsing for <featureId>/<actionId> 
                 */
                const action = Object.values(feature.system.actions).find(x => x.type === 'evolution');
                if (!action || !actionData.token) continue;

                if (!action.evolution.tokenOverride) action.evolution.tokenOverride = { dynamicToken: {} };
                
                const { texture, ring } = actionData.token;
                if (texture?.src) 
                    action.evolution.tokenOverride.tokenImage = texture.src;
                if (texture?.scale)
                    action.evolution.tokenOverride.tokenScale = texture.scale;

                if (ring?.subject?.texture)
                    action.evolution.tokenOverride.dynamicToken.image = ring.subject.texture;
                if (ring?.subject?.scale)
                    action.evolution.tokenOverride.dynamicToken.scale = ring.subject.scale;
                if (ring?.colors?.ring) 
                    action.evolution.tokenOverride.dynamicToken.ring = ring.colors.ring;
                if (ring?.colors?.background) 
                    action.evolution.tokenOverride.dynamicToken.background = ring.colors.background;
                if (ring?.effects?.length) {
                    const validEffects = ring.effects.filter(x => Boolean(CONFIG.DH.ACTIONS.dynamicEffects[x]));
                    const invalidEffects = ring.effects.filter(x => !CONFIG.DH.ACTIONS.dynamicEffects[x]);
                    if (invalidEffects.length) 
                        ui.notifications.warn(`Invalid DynamicToken effects were supplied to evolution feature ${actionData.name} (${invalidEffects.join(', ')})`);

                    if (validEffects.length)
                        action.evolution.tokenOverride.dynamicToken.effects = validEffects;
                }
                       
            }
        }  

        return source;
    }

    prepareData() {
        this.flags ??= {};
        this.flags.daggerheart ??= {};
        super.prepareData();

        // Update effects if it is the user's character or is controlled
        // A timeout avoids an infinite loop when accessing token actors before the delta is finished constructing
        window.setTimeout(() => {
            if (!canvas.ready) return;
            const controlled = canvas.tokens.controlled.some(t => t.actor === this);
            if (game.user.character === this || controlled) {
                ui.effectsDisplay.refresh();
            }
        }, 0);
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    static migrateData(source) {
        if (source.system?.attack && !source.system.attack.type) source.system.attack.type = 'attack';

        // Migrate feature granter stuff. source.items usually only exists the first time, not on subsequent updates
        if (source.type === 'character' && source.items) {
            for (const feature of source.items.filter(x => x.type === 'feature' && x.system.originItemType)) {
                if (feature.system.granter?.id) continue;

                const isMulticlass = feature.system.multiclassOrigin;
                let originFeature = source.items.find(
                    x => x.type === feature.system.originItemType && (!isMulticlass || x.system.isMulticlass)
                )?._id;
                if (!originFeature) continue;
                
                feature.system.granter = {
                    id: originFeature,
                    type: feature.system.originItemType,
                    multiclass: feature.system.multiclassOrigin,
                    identifier: feature.system.identifier
                };
            }
        }

        if (source.type === 'adversary') {
            if (source.system?.type === 'collosus') {
                source.system.type = 'colossus';
                if (source.system.typeData) source.system.typeData.type = 'colossus';
            }

            for (const effect of (source.effects ?? [])) {
                if (effect.type === 'horde') {
                    effect.type = 'base';
                    effect.disabled = false;
                    const variantDamage = new DHDamageData(source.system.attack.damage.main);
                    const hordeDamage = variantDamage.valueAlt?.getFormula() ?? '0';
                    effect.system.changes.push({
                        type: 'standardAttack',
                        value: {
                            name: '',
                            damageTypes: [],
                            attackRange: null,
                            trait: null,
                            img: null,
                            damageFormula: hordeDamage
                        },
                        phase: 'initial',
                        priority: 0
                    });
                    effect.system.conditionals = [{
                        type: 'dataCompare',
                        key: 'system.resources.hitPoints.value',
                        comparator: 'greaterEquals',
                        value: '@system.resources.hitPoints.max / 2'
                    }]
                }
            }
        }

        return super.migrateData(source);
    }

    /* -------------------------------------------- */

    /**@inheritdoc */
    static getDefaultArtwork(actorData) {
        const { type } = actorData;

        if (type === 'adversary') {
            return DhpAdversary.getTypeDefaultArtwork(actorData.system?.type);
        } else {
            const Model = CONFIG.Actor.dataModels[type];
            const img = Model.DEFAULT_ICON ?? this.DEFAULT_ICON;
            return {
                img,
                texture: {
                    src: img
                }
            };
        }
    }

    static createDialog(data, createOptions, options, renderOptions) {
        const collection = createOptions?.pack ? game.packs.get(createOptions.pack)?.folders : game.actors.folders;
        const folder = collection?.get(data.folder) ?? null;
        options.defaultEntity = folder?.getDefaultEntity(); // used in hook
        options.classes = [options.classes ?? [], 'actor-create'].flat(); // handled in hook
        options.parent = createOptions?.parent;
        options.pack = createOptions?.pack;
        return super.createDialog(data, createOptions, options, renderOptions);
    }

    /* -------------------------------------------- */

    /** @inheritDoc */
    getEmbeddedDocument(embeddedName, id, options) {
        let doc;
        switch (embeddedName) {
            case 'Action':
                doc = this.system.actions?.get(id);
                if (!doc && this.system.attack?.id === id) doc = this.system.attack;
                break;
            default:
                return super.getEmbeddedDocument(embeddedName, id, options);
        }
        if (options?.strict && !doc) {
            throw new Error(`The key ${id} does not exist in the ${embeddedName} Collection`);
        }
        return doc;
    }

    /**
     * Makes a clone for the actor with only ActiveEffects that pass their conditionals applied.
     * @param {BaseAction | MoveContext} action The action relevant to needing the data
     * @param {object} options
     * @param {"origin" | "target"} options.role whether to evaluate conditionals as the origin or as the target
     * @returns {DhActor}
     */
    getActionClone(moveOrAction, { role = 'origin' } = {}) {
        const rollData = (moveOrAction ?? this).getRollData();
        /** @param {DhActiveEffect} effect */
        const effectFilter = effect => {
            const conditionalRollPassed = effect.system.testConditionals(rollData, { 
                phase: CONFIG.DH.EFFECTS.conditionalPhases.roll.id,
                role
            });
            const conditionalPreparePassed = effect.system.testConditionals(rollData, { 
                phase: CONFIG.DH.EFFECTS.conditionalPhases.preparation.id,
                role
            }); 

            return !effect.disabled && !effect.isSuppressed && conditionalRollPassed && conditionalPreparePassed;
        }   

        const actor = this.clone({
            effects: this.effects.filter(effectFilter).map(e => e.toObject(true)),
            items: this.items.map(x => ({
                ...x.toObject(),
                effects: x.effects.filter(effectFilter).map(e => e.toObject(true))
            }))
        }, { keepId: true });

        return actor;
    }

    /** Perform a render, debounced in order to prevent overloading repeat render requests */
    renderDebounced = foundry.utils.debounce(options => {
        return this.render(options);
    }, 10);

    /**
     * Cleanup of any optional resources on the actor that are no longer available.
     * @param {string[]} featureIds 
     * @param {string[]} possibleRemovedResources 
     * @returns {Promise<unknown> | void}
     * @protected
     */
    _cleanupOptionalResources() {
        if (!(this.type in CONFIG.DH.RESOURCE)) return;

        // Get features and homebrew resources that are valid
        // Because we have to filter out possibly removed ones, 
        const features = this.itemTypes.feature;
        const featureProvidedResources = features.flatMap(f => Array.from(f.system.actorResources));
        const homebrewResources = game.system.settings.homebrew.toObject();
        const applicableHomebrewResources = homebrewResources.resources[this.type]?.resources ?? {};

        const resourceKeys = Object.keys(this.system._source.resources); 
        const keysToDelete = resourceKeys.filter(key => 
            !((key in CONFIG.DH.RESOURCE[this.type].base) 
                || featureProvidedResources.includes(key)
                || (key in applicableHomebrewResources))
        );

        if (keysToDelete.length) {
            return this.update({ 
                'system.resources': keysToDelete.reduce((r, k) => {
                    r[k] = _del;
                    return r;
                }, {})
            });
        }
    }

    /**
     * Get whether the actor is resistant or immune to damage carrying certain damageTypes.
     * An actor has to be resistant or immune to -all- related damageTypes for it to count.
     * @param {string[]} damageTypes 
     * @param {object} options options for cloning. This accepts move contexts and chat messages
     * @param {DHBaseAction} [options.action]
     */
    getDamageTotalModifications(damageTypes = [], { action } = {}) {
        let resistant = null;
        let immune = null;
        
        for (const type of damageTypes) {
            if (resistant !== false && this.system.resistance?.[type]) {
                resistant = this.system.resistance[type].resistance;
            }
            if (immune !== false && this.system.resistance?.[type]) {
                immune = this.system.resistance[type].immunity;
            }
        }

        const actionClone = this.getActionClone(action);
        const hpDamageTakenMultiplier = actionClone?.system.rules?.attack?.damage?.hpDamageTakenMultiplier;

        return { 
            resistant: Boolean(resistant), 
            immune: Boolean(immune),
            damageTakenMultiplier: hpDamageTakenMultiplier && hpDamageTakenMultiplier !== 1 
                ? hpDamageTakenMultiplier : null
        }
    }

    async updateLevel(newLevel) {
        if (!['character', 'companion'].includes(this.type) || newLevel === this.system.levelData.level.changed) return;

        const tiers = Object.values(game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.LevelTiers).tiers);
        const maxLevel = tiers.reduce((acc, tier) => Math.max(acc, tier.levels.end), 0);
        const multiclassMinLevel = Math.min(
            maxLevel,
            ...tiers.filter(t => t.options.multiclass).map(t => t.levels.start)
        );
        if (newLevel > this.system.levelData.level.current) {
            if (newLevel > maxLevel) {
                ui.notifications.warn(game.i18n.localize('DAGGERHEART.UI.Notifications.tooHighLevel'));
            }

            await this.update({ 'system.levelData.level.changed': Math.min(newLevel, maxLevel) });
        } else {
            const levelupAuto = game.system.settings.automation.levelupAuto;

            const usedLevel = Math.max(newLevel, 1);
            if (newLevel < 1) {
                ui.notifications.warn(game.i18n.localize('DAGGERHEART.UI.Notifications.tooLowLevel'));
            }

            const updatedLevelups = Object.keys(this.system.levelData.levelups).reduce((acc, level) => {
                if (Number(level) > usedLevel) acc[level] = _del;

                return acc;
            }, {});

            if (levelupAuto) {
                const features = [];
                const domainCards = [];
                const experiences = [];
                const subclassFeatureState = { class: null, multiclass: null };
                let multiclass = null;
                Object.keys(this.system.levelData.levelups)
                    .filter(x => x > usedLevel)
                    .forEach(levelKey => {
                        const level = this.system.levelData.levelups[levelKey];
                        const achievementCards = level.achievements.domainCards.map(x => x.itemUuid);
                        const advancementCards = level.selections
                            .filter(x => x.type === 'domainCard')
                            .map(x => x.itemUuid);
                        domainCards.push(...achievementCards, ...advancementCards);
                        experiences.push(...Object.keys(level.achievements.experiences));
                        features.push(...level.selections.flatMap(x => x.features));

                        const subclass = level.selections.find(x => x.type === 'subclass');
                        if (subclass) {
                            const path = subclass.secondaryData.isMulticlass === 'true' ? 'multiclass' : 'class';
                            const subclassState = Number(subclass.secondaryData.featureState) - 1;
                            subclassFeatureState[path] = subclassFeatureState[path]
                                ? Math.min(subclassState, subclassFeatureState[path])
                                : subclassState;
                        }

                        multiclass = level.selections.find(x => x.type === 'multiclass');
                    });

                for (let feature of features) {
                    if (feature.onPartner && !this.system.partner) continue;

                    const document = feature.onPartner ? this.system.partner : this;
                    document.items.get(feature.id)?.delete();
                }

                if (experiences.length > 0) {
                    const getUpdate = () => ({
                        'system.experiences': experiences.reduce((acc, key) => {
                            acc[key] = _del;
                            return acc;
                        }, {})
                    });
                    this.update(getUpdate());
                }

                if (subclassFeatureState.class) {
                    this.system.class.subclass.update({ 'system.featureState': subclassFeatureState.class });
                }

                if (subclassFeatureState.multiclass) {
                    this.system.multiclass.subclass.update({ 'system.featureState': subclassFeatureState.multiclass });
                }

                // Remove multiclass if we're removing a multiclass feature or if we're below the multiclass minimum level
                // Multclasses cannot be manually removed on the sheet, so this allows recovering in the case of errors
                if (multiclass || newLevel < multiclassMinLevel) {
                    const multiclassItems = this.items.filter(
                        x =>
                            x.uuid === multiclass?.itemUuid ||
                            x.system.isMulticlass ||
                            (['class', 'subclass'].includes(x.system.granter?.type) && x.system.granter?.multiclass)
                    );

                    this.deleteEmbeddedDocuments(
                        'Item',
                        multiclassItems.map(x => x.id)
                    );

                    this.update({
                        'system.multiclass': {
                            value: null,
                            subclass: null
                        }
                    });
                }

                for (let domainCard of domainCards) {
                    const itemCard = this.items.find(x => x.uuid === domainCard);
                    itemCard?.delete();
                }
            }

            await this.update({
                system: {
                    levelData: {
                        level: {
                            current: usedLevel,
                            changed: usedLevel
                        },
                        levelups: updatedLevelups
                    }
                }
            });

            if (this.system.companion) {
                this.system.companion.updateLevel(usedLevel);
            }

            this.sheet.render();
        }
    }

    async levelUp(levelupData) {
        const levelupAuto = game.system.settings.automation.levelupAuto;
        const getStatsWithSource = document => ({ ...(document._stats ?? {}), compendiumSource: document.uuid });

        const levelups = {};
        for (var levelKey of Object.keys(levelupData)) {
            const level = levelupData[levelKey];

            if (levelupAuto) {
                for (var experienceKey in level.achievements.experiences) {
                    const experience = level.achievements.experiences[experienceKey];
                    await this.update({
                        [`system.experiences.${experienceKey}`]: {
                            name: experience.name,
                            value: experience.modifier,
                            core: true
                        }
                    });
                }
            }

            let multiclass = null;
            const featureAdditions = [];
            const domainCards = [];
            const subclassFeatureState = { class: null, multiclass: null };
            const selections = [];
            for (var optionKey of Object.keys(level.choices)) {
                const selection = level.choices[optionKey];
                for (var checkboxNr of Object.keys(selection)) {
                    const checkbox = selection[checkboxNr];

                    const tierOption = LevelOptionType[checkbox.type];
                    if (tierOption.features?.length > 0) {
                        featureAdditions.push({
                            checkbox: {
                                ...checkbox,
                                level: Number(levelKey),
                                optionKey: optionKey,
                                checkboxNr: Number(checkboxNr)
                            },
                            features: tierOption.features
                        });
                    } else if (checkbox.type === 'multiclass') {
                        multiclass = {
                            ...checkbox,
                            level: Number(levelKey),
                            optionKey: optionKey,
                            checkboxNr: Number(checkboxNr)
                        };
                    } else if (checkbox.type === 'domainCard') {
                        domainCards.push({
                            ...checkbox,
                            level: Number(levelKey),
                            optionKey: optionKey,
                            checkboxNr: Number(checkboxNr)
                        });
                    } else {
                        if (checkbox.type === 'subclass') {
                            const path = checkbox.secondaryData.isMulticlass === 'true' ? 'multiclass' : 'class';
                            subclassFeatureState[path] = Math.max(
                                Number(checkbox.secondaryData.featureState),
                                subclassFeatureState[path]
                            );
                        }

                        selections.push({
                            ...checkbox,
                            level: Number(levelKey),
                            optionKey: optionKey,
                            checkboxNr: Number(checkboxNr)
                        });
                    }
                }
            }

            for (var addition of featureAdditions) {
                if (levelupAuto) {
                    for (var featureData of addition.features) {
                        const feature = new DHFeature({
                            ...featureData,
                            description: game.i18n.localize(featureData.description)
                        });

                        const document = featureData.toPartner && this.system.partner ? this.system.partner : this;
                        const embeddedItem = await document.createEmbeddedDocuments('Item', [
                            {
                                ...featureData,
                                name: game.i18n.localize(featureData.name),
                                type: 'feature',
                                system: feature
                            }
                        ]);
                        const newFeature = {
                            onPartner: Boolean(featureData.toPartner && this.system.partner),
                            id: embeddedItem[0].id
                        };
                        addition.checkbox.features = !addition.checkbox.features
                            ? [newFeature]
                            : [...addition.checkbox.features, newFeature];
                    }
                }

                selections.push(addition.checkbox);
            }

            if (multiclass) {
                if (levelupAuto) {
                    const subclassItem = await foundry.utils.fromUuid(multiclass.secondaryData.subclass);
                    const subclassData = subclassItem.toObject();
                    const multiclassItem = await foundry.utils.fromUuid(multiclass.data[0]);
                    const multiclassData = multiclassItem.toObject();

                    const embeddedItem = await this.createEmbeddedDocuments('Item', [
                        {
                            ...multiclassData,
                            uuid: multiclassItem.uuid, // todo: replace with setting an id and using keepId
                            _stats: getStatsWithSource(multiclassItem),
                            system: {
                                ...multiclassData.system,
                                features: multiclassData.system.features.filter(x => x.type !== 'hope'),
                                domains: [multiclass.secondaryData.domain],
                                isMulticlass: true
                            }
                        }
                    ]);

                    await this.createEmbeddedDocuments('Item', [
                        {
                            ...subclassData,
                            uuid: subclassItem.uuid, // todo: replace with setting an id and using keepId
                            _stats: getStatsWithSource(subclassItem),
                            system: {
                                ...subclassData.system,
                                isMulticlass: true
                            }
                        }
                    ]);
                    selections.push({ ...multiclass, itemUuid: embeddedItem[0].uuid });
                } else {
                    selections.push({ ...multiclass });
                }
            }

            for (var domainCard of domainCards) {
                if (levelupAuto) {
                    const cardItem = await foundry.utils.fromUuid(domainCard.data[0]);
                    const cardData = cardItem.toObject();
                    const embeddedItem = await this.createEmbeddedDocuments('Item', [
                        {
                            ...cardData,
                            uuid: cardItem.uuid, // todo: replace with setting an id and using keepId
                            _stats: getStatsWithSource(cardItem),
                            system: {
                                ...cardData.system,
                                inVault: true
                            }
                        }
                    ]);
                    selections.push({ ...domainCard, itemUuid: embeddedItem[0].uuid });
                } else {
                    selections.push({ ...domainCard });
                }
            }

            const achievementDomainCards = [];
            if (levelupAuto) {
                for (var card of Object.values(level.achievements.domainCards)) {
                    const cardItem = await foundry.utils.fromUuid(card.uuid);
                    const cardData = cardItem.toObject();
                    const embeddedItem = await this.createEmbeddedDocuments('Item', [
                        {
                            ...cardData,
                            _stats: getStatsWithSource(cardItem),
                            system: {
                                ...cardData.system,
                                inVault: true
                            }
                        }
                    ]);
                    card.itemUuid = embeddedItem[0].uuid;
                    achievementDomainCards.push(card);
                }
            }

            if (subclassFeatureState.class) {
                await this.system.class.subclass.update({ 'system.featureState': subclassFeatureState.class });
            }

            if (subclassFeatureState.multiclass) {
                await this.system.multiclass.subclass.update({
                    'system.featureState': subclassFeatureState.multiclass
                });
            }

            levelups[levelKey] = {
                achievements: {
                    ...level.achievements,
                    domainCards: achievementDomainCards
                },
                selections: selections
            };
        }

        const levelChange = this.system.levelData.level.changed - this.system.levelData.level.current;
        await this.update({
            system: {
                levelData: {
                    level: {
                        current: this.system.levelData.level.changed
                    },
                    levelups: levelups
                }
            }
        });
        this.sheet.render();

        if (this.system.companion && !this.system.companion.system.levelData.canLevelUp) {
            const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: game.i18n.localize('DAGGERHEART.ACTORS.Character.companionLevelup.confirmTitle')
                },
                content: game.i18n.format('DAGGERHEART.ACTORS.Character.companionLevelup.confirmText', {
                    name: this.system.companion.name,
                    levelChange: levelChange
                })
            });

            if (!confirmed) return;

            await this.system.companion.updateLevel(this.system.companion.system.levelData.level.current + levelChange);
            new DhCompanionLevelUp(this.system.companion).render({ force: true });
        }
    }

    /**
     * @param {Partial<MoveContext>} config
     * @returns {Promise<MoveContext>}
     */
    async diceRoll(config) {
        config = config instanceof MoveContext && config.actor === this
            ? config
            : await MoveContext.build(config, { actor: this });
        const result = await config.rollClass.build(config);
        if (result && !config.skips.resources) {
            await config.spendResources();
        }

        return result;
    }

    async rollTrait(trait, options = {}) {
        const config = await MoveContext.build({
            headerTitle: `${game.i18n.localize('DAGGERHEART.GENERAL.dualityRoll')}: ${this.name}`,
            roll: {
                type: 'trait',
                trait
            },
            actionType: 'action',
            ...options,
            actor: this
        });
        return await this.diceRoll(config);
    }

    /** @inheritDoc */
    async toggleStatusEffect(statusId, { active, overlay = false } = {}) {
        const status = CONFIG.statusEffects.find(e => e.id === statusId);
        if (!status) throw new Error(`Invalid status ID "${statusId}" provided to Actor#toggleStatusEffect`);
        const existing = [];

        if (status._id) {
            // Find the effect with the static _id of the status effect
            const effect = this.effects.get(status._id);
            if (effect) existing.push(effect.id);
        } else {
            // If no static _id, find all effects that have this status
            for (const effect of this.effects) {
                if (effect.statuses.has(status.id)) existing.push(effect.id);
            }
        }

        // Remove the existing effects unless the status effect is forced active
        if (existing.length) {
            if (active) return true;
            await this.deleteEmbeddedDocuments('ActiveEffect', existing);
            return false;
        }

        // Create a new effect unless the status effect is forced inactive
        if (!active && active !== undefined) return;

        const ActiveEffect = getDocumentClass('ActiveEffect');
        const effect = await ActiveEffect.fromStatusEffect(statusId);
        if (overlay) effect.updateSource({ 'flags.core.overlay': true });
        return ActiveEffect.implementation.create(effect, { parent: this, keepId: true });
    }

    /**@inheritdoc */
    getRollData() {
        const rollData = createShallowProxy(super.getRollData());
        rollData.id = this.id;
        rollData.name = this.name;
        rollData.system = this.system.getRollData();
        rollData.flags = this.flags;
        rollData.prof = this.system.proficiency ?? 1;
        rollData.cast = this.system.spellcastModifier ?? 1;
        rollData.fear = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Resources.Fear);

        return rollData;
    }

    /**
     * Helper to perform the actual transfer of an item to this actor, including stack/unstack logic based on target quantifiability.
     * Make sure item is the actor item before calling this method or there will be issues
     */
    async transferItem({ item, quantity }) {
        const originActor = item.actor;
        const targetActor = this;
        if (!originActor) {
            // Todo: eventually support unowned items as well. These would simply just resolve stacking rules
            throw new Error('transferItem can only be called on embedded items');
        }

        if (!originActor.isOwner || !targetActor.isOwner) {
            if (!game.users.activeGM) {
                ui.notifications.error(_loc('DAGGERHEART.UI.Notifications.gmRequired'));
            } else {
                await game.socket.emit(`system.${CONFIG.DH.id}`, {
                    action: socketEvent.TransferItem,
                    data: { item: item.uuid, targetActor: this.uuid, quantity }
                });
            }

            return;
        }

        const batch = [];

        // First add/update the item to the target actor
        const allowStacking = !targetActor.system.metadata.unquantifiable?.includes(item.type);
        const existing = allowStacking ? targetActor.items.find(x => itemIsIdentical(x, item)) : null;
        if (existing) {
            batch.push({
                action: 'update',
                documentName: 'Item',
                parent: targetActor,
                updates: [{ _id: existing.id, 'system.quantity': existing.system.quantity + quantity }]
            });
        } else {
            const itemsToCreate = [];
            if (allowStacking) {
                itemsToCreate.push(foundry.utils.mergeObject(item.toObject(true), { system: { quantity } }));
            } else {
                const createData = new Array(Math.max(1, quantity))
                    .fill(0)
                    .map(() => foundry.utils.mergeObject(item.toObject(), { system: { quantity: 1 } }));
                itemsToCreate.push(...createData);
            }
            batch.push({
                action: 'create',
                documentName: 'Item',
                parent: targetActor,
                data: itemsToCreate
            });
        }

        // Remove the item from the original actor (by either deleting it, or updating its quantity)
        if (quantity >= item.system.quantity) {
            batch.push({
                action: 'delete',
                documentName: 'Item',
                parent: originActor,
                ids: [item.id]
            });
        } else {
            batch.push({
                action: 'update',
                documentName: 'Item',
                parent: originActor,
                updates: [{ _id: item.id, 'system.quantity': item.system.quantity - quantity }]
            });
        }

        return foundry.documents.modifyBatch(batch);
    }

    /** 
     * Checks to see if damage can be reduced in one way or another.
     * @param {number} hpDamage the amount of marked hp that will be marked
     * @param {Set<string>} types a list of damage types
     */
    #canReduceDamage(hpDamage, types) {
        const { stressDamageReduction, disabledArmor, reduceSeverity, thresholdImmunities } = 
            this.system.rules.damageReduction;
        if (disabledArmor) return false;

        const availableStress = this.system.resources.stress.max - this.system.resources.stress.value;

        const canUseArmor =
            this.system.armorScore.value < this.system.armorScore.max &&
            types.every(t => this.system.armorApplicableDamageTypes[t] === true);

        const canUseStress = Object.keys(stressDamageReduction).reduce((acc, x) => {
            const rule = stressDamageReduction[x];
            if (damageKeyToNumber(x) <= hpDamage) return acc || (rule.enabled && availableStress >= rule.cost);
            return acc;
        }, false);

        const hasReduceSeverity = types.some(t => reduceSeverity[t]);
        
        const hasThresholdImmunity = Object.entries(thresholdImmunities)
            .filter(([key, value]) => Boolean(value) && damageKeyToNumber(key) === hpDamage)
            .length;

        return canUseArmor || canUseStress || hasReduceSeverity || hasThresholdImmunity;
    }

    /**
     * Handling of the actor taking damage
     * @param {Object} args 
     * @param {{ actionUuid: string, isDirect: bool  }} params 
     * @returns { Object }
     */
    async takeDamage(args, { actionUuid = null, isDirect = false } = {}) {
        args = this.#parseDamageArgs(args);
        const action = await fromUuid(actionUuid);
        if (Hooks.call(`${CONFIG.DH.id}.preTakeDamage`, this, args, action) === false) return null;

        const updates = args.resourceUpdates;
        if (args.main) {
            // todo: avoid side effects, but hook currently requires it
            args.main.value = this.calculateDamage(args.main.value, args.main.damageTypes);
        }

        if (Hooks.call(`${CONFIG.DH.id}.postCalculateDamage`, this, args, action) === false) return null;

        // Convert deducted resources to a record of updates. Return if nothing to do.
        if (!updates.some(u => u.value) && !args.main) return null; 

        if (args.main && this.type === 'companion') {
            updates.push({ value: 1, key: 'stress' });
        } else if (args.main) {
            const action = await fromUuid(actionUuid);
            const actionActorClone = action?.actor?.getActionClone(action, { role: 'origin' });
            const hpDamage = { 
                value: convertDamageToThreshold(args.main.value, this.system.damageThresholds, actionActorClone),
                damageTypes: new Set(args.main.damageTypes), 
                key: CONFIG.DH.GENERAL.healingTypes.hitPoints.id
            };
            if (this.type === 'character' && !isDirect && hpDamage.value > 0 && this.#canReduceDamage(hpDamage.value, hpDamage.damageTypes)) {
                if (this.owner.id !== game.user.id) {  
                    ui.notifications.info(_loc('DAGGERHEART.UI.Notifications.damageReductionDialogOpened', { user: this.owner.name }));
                }

                const armorSlotResult = await this.owner.query(
                    'armorSlot',
                    {
                        actorId: this.uuid,
                        actionUuid: actionUuid,
                        damage: args.main.value,
                        type: [...hpDamage.damageTypes]
                    },
                    {
                        timeout: 30000
                    }
                );
                if (!armorSlotResult) return [];

                const { modifiedDamage, armorChanges, resourceCosts } = armorSlotResult;
                hpDamage.value = modifiedDamage;
                for (const armorChange of armorChanges) {
                    updates.push({ value: armorChange.amount, key: 'armor', uuid: armorChange.uuid });
                }

                for (const resource of resourceCosts) {
                    const stressUpdate = updates.find(u => u.key === resource.key);
                    if (stressUpdate) stressUpdate.value += resource.value;
                    else updates.push(resource);
                }
            } else if (this.type === 'adversary') {
                const actorClone = this.getActionClone(await fromUuid(actionUuid), { role: 'target' });
                const reducedSeverity = actorClone.system.rules.damageReduction.reduceSeverity;
                hpDamage.value = Math.max(hpDamage.value - reducedSeverity, 0);
                if (actorClone.system.rules.damageReduction.thresholdImmunities[getDamageKey(hpDamage.value)]) {
                    hpDamage.value = Math.max(0, hpDamage.value - 1);
                }
            }

            // Merge existing hitPoint deduction with finalised damage deduction
            const existing = updates.find(u => u.key === CONFIG.DH.GENERAL.healingTypes.hitPoints.id);
            if (existing) {
                existing.value += hpDamage.value;
                existing.damageTypes = hpDamage.damageTypes;
            } else {
                updates.push(hpDamage);
            }
        }

        const results = await game.system.registeredTriggers.runTrigger(
            CONFIG.DH.TRIGGER.triggers.postDamageReduction.id,
            this,
            updates,
            this
        );

        if (results?.length) {
            const resourceMap = new ResourceUpdateMap(results[0].originActor);
            for (var result of results) resourceMap.addResources(result.updates);
            resourceMap.updateResources();
        }
        
        for (const u of updates) {
            const shouldFlip = (
                u.key === 'fear' || 
                (this.system?.resources?.[u.key] && !this.system.resources[u.key].isReversed)
            );
            u.value = shouldFlip ? u.value * -1 : u.value;
            u.isReversed = !shouldFlip;
        }

        await this.modifyResource(updates);

        if (Hooks.call(`${CONFIG.DH.id}.postTakeDamage`, this, updates, action) === false) return null;

        return updates;
    }

    async takeHealing(args) {
        args = this.#parseDamageArgs({ resources: 'resources' in args ? args.resources : args });
        if (Hooks.call(`${CONFIG.DH.id}.preTakeHealing`, this, args) === false) return null;

        const updates = args.resourceUpdates;
        for (const u of updates) {
            const shouldFlip = !(
                u.key === 'fear' || 
                u.key === 'resource' || 
                (this.system?.resources?.[u.key] && !this.system.resources[u.key].isReversed)
            );
            u.value = shouldFlip ? u.value * -1 : u.value;
            u.isReversed = shouldFlip;
        }

        await this.modifyResource(updates);

        if (Hooks.call(`${CONFIG.DH.id}.postTakeHealing`, this, updates) === false) return null;

        return updates;
    }

    /** Parse damage args that may be coming from takeHealing or takeDamage. Used to simplify macro usage and roll vs non-roll usage */
    #parseDamageArgs(args = {}) {
        const damageRoll = 'total' in args ? args : (args.main ?? args.damage);
        const damageValue = typeof damageRoll === 'number' ? damageRoll : damageRoll?.total;
        const damageTypes = Array.from(damageRoll?.options?.damageTypes ?? damageRoll?.damageTypes ?? []);
        const main = typeof damageValue === 'number' ? { key: 'damage', value: damageValue, damageTypes } : null;
        const resourceUpdates = Object.entries(args.resources ?? {}).map(([key, damage]) => ({
            key,
            value: typeof damage === 'number' ? damage : damage?.total ?? 0,
            clear: typeof damage === 'number' ? false : !!damage?.options?.fullRestore,
            itemId: typeof damage === 'number' ? null : damage?.options?.itemId,
            target: typeof damage === 'number' ? null : damage?.options?.target
        }));

        return { main, resourceUpdates };
    }

    calculateDamage(baseDamage, type) {
        const { resistant, immune } = this.getDamageTotalModifications(type);
        if (immune) baseDamage = 0;
        else if (resistant) baseDamage = Math.ceil(baseDamage / 2);

        const flatReduction = this.getDamageTypeReduction(type);
        const damage = Math.max(baseDamage - (flatReduction ?? 0), 0);

        return damage;
    }

    getDamageTypeReduction(type) {
        if (!type?.length) return 0;
        const reduction = Object.entries(this.system.resistance).reduce(
            (a, [index, value]) => (type.includes(index) ? Math.min(value.reduction, a) : a),
            Infinity
        );
        return reduction === Infinity ? 0 : reduction;
    }

    /**
     * Resources are modified asynchronously, so be careful not to update the same resource in
     * quick succession.
     */
    async modifyResource(resources) {
        if (!resources?.length) return;

        if (resources.find(r => r.key === 'stress')) this.convertStressDamageToHP(resources);
        let updates = {
            actor: { target: this, resources: {} },
            armor: { target: this.system.armor, resources: {} },
            items: {}
        };
        
        for (const r of resources) {
            if (r.itemId) {
                const { path, value } = game.system.api.fields.ActionFields.CostField.getItemIdCostUpdate(r);
                updates.items[`${r.itemId}-${r.key}`] = {
                    target: r.target,
                    resources: { [path]: value }
                };
            } else if (r.isTag) {
                updates.actor.resources[`system.tags.${r.key}.pool`] = Math.max(this.system.tags[r.key].pool + r.value, 0);
            } else {
                const valueFunc = (base, resource, baseMax) => {
                    if (resource.clear) return baseMax && !base.isReversed ? baseMax : 0;

                    return (base.value ?? base) + resource.value;
                };
                switch (r.key) {
                    case 'fear':
                        ui.resources.updateFear(
                            valueFunc(
                                game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Resources.Fear),
                                r,
                                game.system.settings.homebrew.maxFear
                            )
                        );
                        break;
                    case 'armor':
                        if (!r.uuid) this.system.updateArmorValue(r);
                        else this.system.updateArmorEffectValue(r);
                        break;
                    default:
                        if (this.system.resources?.[r.key]) {
                            updates.actor.resources[`system.resources.${r.key}.value`] = Math.max(
                                Math.min(
                                    valueFunc(this.system.resources[r.key], r, this.system.resources[r.key].max),
                                    this.system.resources[r.key].max
                                ),
                                0
                            );
                        }
                        break;
                }
            }
        }

        Object.keys(updates).forEach(async key => {
            const u = updates[key];
            if (key === 'items') {
                Object.values(u).forEach(async item => {
                    await emitGMUpdate(
                        GMUpdateEvent.UpdateDocument,
                        item.target.update.bind(item.target),
                        item.resources,
                        item.target.uuid
                    );
                });
            } else {
                if (Object.keys(u.resources).length > 0) {
                    await emitGMUpdate(
                        GMUpdateEvent.UpdateDocument,
                        u.target.update.bind(u.target),
                        u.resources,
                        u.target.uuid
                    );
                }
            }
        });

        return this;
    }

    convertStressDamageToHP(resources) {
        const stressDamage = resources.find(r => r.key === 'stress'),
            newValue = this.system.resources.stress.value + stressDamage.value;
        if (newValue <= this.system.resources.stress.max) return;
        const hpDamage = resources.find(r => r.key === 'hitPoints');
        if (hpDamage) hpDamage.value++;
        else
            resources.push({
                key: 'hitPoints',
                value: 1
            });
    }

    async toggleDefeated(defeatedState) {
        const settings = game.system.settings.automation.defeated;
        const { deathMove, unconscious, defeated, dead } = CONFIG.DH.GENERAL.conditions();
        const defeatedConditions = new Set([deathMove.id, unconscious.id, defeated.id, dead.id]);
        if (!defeatedState) {
            for (let defeatedId of defeatedConditions) {
                await this.toggleStatusEffect(defeatedId, { overlay: settings.overlay, active: defeatedState });
            }
        } else {
            const noDefeatedConditions = this.statuses.intersection(defeatedConditions).size === 0;
            if (noDefeatedConditions) {
                const condition = settings[`${this.type}Default`];
                await this.toggleStatusEffect(condition, { overlay: settings.overlay, active: defeatedState });
            }
        }
    }

    async setDeathMoveDefeated(defeatedIconId) {
        const settings = game.system.settings.automation.defeated;
        const actorDefault = settings[`${this.type}Default`];
        if (!settings.enabled || !settings.enabled || !actorDefault || actorDefault === defeatedIconId) return;

        for (let defeatedId of Object.keys(CONFIG.DH.GENERAL.defeatedConditionChoices)) {
            await this.toggleStatusEffect(defeatedId, { overlay: settings.overlay, active: false });
        }

        if (defeatedIconId) await this.toggleStatusEffect(defeatedIconId, { overlay: settings.overlay, active: true });
    }

    queueScrollText(scrollingTextData) {
        this.#scrollTextQueue.push(...scrollingTextData.map(data => () => createScrollText(this, data)));
        if (!this.#scrollTextInterval) {
            const scrollFunc = this.#scrollTextQueue.pop();
            scrollFunc?.();

            const intervalFunc = () => {
                const scrollFunc = this.#scrollTextQueue.pop();
                scrollFunc?.();
                if (this.#scrollTextQueue.length === 0) {
                    clearInterval(this.#scrollTextInterval);
                    this.#scrollTextInterval = null;
                }
            };

            this.#scrollTextInterval = setInterval(intervalFunc.bind(this), 600);
        }
    }

    /** @inheritdoc */
    async importFromJSON(json) {
        if (!this.type === 'character') return await super.importFromJSON(json);

        if (!CONST.WORLD_DOCUMENT_TYPES.includes(this.documentName)) {
            throw new Error('Only world Documents may be imported');
        }

        const parsedJSON = JSON.parse(json);
        if (foundry.utils.isNewerVersion('1.1.0', parsedJSON._stats.systemVersion)) {
            const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: game.i18n.localize('DAGGERHEART.ACTORS.Character.InvalidOldCharacterImportTitle')
                },
                content: game.i18n.localize('DAGGERHEART.ACTORS.Character.InvalidOldCharacterImportText')
            });
            if (!confirmed) return;
        }

        return await super.importFromJSON(json);
    }

    /**
     * Generate an array of localized tag.
     * @returns {string[]} An array of localized tag strings.
     */
    _getTags() {
        const tags = [];
        if (this.system._getTags) tags.push(...this.system._getTags());
        return tags;
    }

    /** Get active effects */
    getActiveEffects() {
        const conditions = CONFIG.DH.GENERAL.conditions();
        const statusMap = new Map(foundry.CONFIG.statusEffects.map(status => [status.id, status]));
        const autoVulnerableActive = this.system.isAutoVulnerableActive;
        return this.allApplicableEffects()
            .filter(x => !x.disabled && !x.isSuppressed)
            .reduce((acc, effect) => {
                /* Could be generalized if needed. Currently just related to Vulnerable */
                const isAutoVulnerableEffect =
                    effect.flags.daggerheart?.autoApplyFlagId === conditions.vulnerable.autoApplyFlagId;
                if (isAutoVulnerableEffect) {
                    if (!autoVulnerableActive) return acc;

                    effect.appliedBy = game.i18n.localize('DAGGERHEART.CONFIG.Condition.vulnerable.autoAppliedByLabel');
                    effect.isLockedCondition = true;
                    effect.condition = 'vulnerable';
                }

                acc.push(effect);

                const currentStatusActiveEffects = acc.filter(
                    x => x.statuses.size === 1 && x.name === game.i18n.localize(statusMap.get(x.statuses.first())?.name)
                );

                for (var status of effect.statuses) {
                    if (!currentStatusActiveEffects.find(x => x.statuses.has(status))) {
                        const statusData = statusMap.get(status);
                        if (statusData) {
                            acc.push({
                                condition: status,
                                appliedBy: game.i18n.localize(effect.name),
                                name: game.i18n.localize(statusData.name),
                                statuses: new Set([status]),
                                img: statusData.icon ?? statusData.img,
                                description: game.i18n.localize(statusData.description),
                                tint: effect.tint
                            });
                        }
                    }
                }

                return acc;
            }, []);
    }

    /* Temporarily copying the foundry method to add a fix to a bug with scenes 
       https://discord.com/channels/170995199584108546/1296292044011995136/1446693077443149856
    */
    getDependentTokens({ scenes, linked = false } = {}) {
        if (this.isToken && !scenes) return [this.token];
        if (scenes) scenes = Array.isArray(scenes) ? scenes : [scenes];
        else scenes = Array.from(this._dependentTokens.keys());

        /* Code to filter out nonexistant scenes */
        scenes = scenes.filter(scene => game.scenes.some(x => x.id === scene.id));

        if (this.isToken) {
            const parent = this.token.parent;
            return scenes.includes(parent) ? [this.token] : [];
        }

        const allTokens = [];
        for (const scene of scenes) {
            if (!scene) continue;
            const tokens = this._dependentTokens.get(scene);
            for (const token of tokens ?? []) {
                if (!linked || token.actorLink) allTokens.push(token);
            }
        }

        return allTokens;
    }

    /**@inheritdoc */
    *allApplicableEffects({ noSelfArmor, noTransferArmor, includeEphemerals } = {}) {
        /** @param {DhActiveEffect} effect */
        const isRemovedByConditional = effect => {
            const { preparation } = CONFIG.DH.EFFECTS.conditionalPhases;
            const { hide } = CONFIG.DH.EFFECTS.conditionalFailureModes;
            const rollData = this.getRollData();
            return !effect.system.testConditionals(rollData, { phase: preparation.id, failureMode: hide.id });
        }

        for (const effect of this.effects) {
            if (!includeEphemerals && effect.type === 'ephemeral') continue;
            if ((!noSelfArmor || effect.type !== 'armor') && !isRemovedByConditional(effect)) yield effect;
        }
        for (const item of this.items) {
            for (const effect of item.effects) {
                if (!includeEphemerals && effect.type === 'ephemeral') continue;
                if (effect.transfer && (!noTransferArmor || effect.type !== 'armor') && !isRemovedByConditional(effect)) yield effect;
            }
        }
    }

    /** 
     * Refreshes this actor's data, effects, and items using information from the compendium.
     * @param {options} [options]
     * @param {boolean} [options.save] if set to false, returns the batch data to perform the operation instead of doing it
     */
    async refreshFromCompendium({ save = true } = {}) {
        const latest = await fromUuid(this.refreshSourceUuid);
        if (!latest) {
            return ui.notifications.error(_loc('DAGGERHEART.ITEMS.Base.Refresh.Error.doesNotExist'));
        }
        if (latest.type !== this.type) {
            return ui.notifications.error(_loc('DAGGERHEART.ITEMS.Base.Refresh.Error.invalidType'));
        }
        if (latest.system.tier !== this.system.tier) {
            // An adversary that has been re-tiered is not eligible for refresh
            return ui.notifications.error(_loc('DAGGERHEART.ITEMS.Base.Refresh.Error.invalidTier'));
        }

        const currentSource = this.toObject(true);
        const latestSource = latest.toObject(true);
        const system = foundry.utils.mergeObject(latestSource.system, {
            notes: currentSource.system.notes || latestSource.system.notes
        });

        // Handle Effects
        const effectsToDelete = this.effects.filter(e => !latest.effects.has(e.id)).map(i => i.id);
        const effectUpdates = [];
        const effectCreates = [];
        for (const effectSource of latestSource.effects) {
            const existingEffect = this.effects.get(effectSource._id)?.toObject(true);
            if (!existingEffect) {
                effectCreates.push(effectSource);
            } else {
                effectUpdates.push(foundry.utils.mergeObject(effectSource, pick(existingEffect, ['disabled'])))
            }
        }

        // Hnadle Items
        const itemsToDelete = this.items.filter(e => !latest.items.has(e.id)).map(i => i.id);
        const itemCreates = latestSource.items.filter(i => !this.items.has(i._id));
        const batchFromItems = (await Promise.all(
            this.items
                .filter(i => latest.items.has(i.id))
                .map(i => i.refreshFromCompendium({ save: false, latest: latest.items.get(i.id) }))
        )).flat();

        /** @type {foundry.abstract.types.DatabaseWriteOperation[]} */
        const batch = [{
            parent: this.parent,
            documentName: this.documentName,
            pack: this.pack,
            action: 'update',
            updates: [{
                _id: this._id,
                name: latestSource.name,
                img: latestSource.img,
                system: _replace(system)
            }],
            isRefresh: true
        }];
        if (effectCreates.length) {
            batch.push({
                parent: this,
                documentName: 'ActiveEffect',
                action: 'create',
                data: effectCreates,
                keepId: true
            });
        }
        if (effectUpdates.length) {
            batch.push({
                parent: this,
                documentName: 'ActiveEffect',
                action: 'update',
                updates: effectUpdates,
                recursive: false,
                diff: false
            });
        }
        if (effectsToDelete.length) {
            batch.push({
                parent: this,
                documentName: 'ActiveEffect',
                action: 'delete',
                ids: effectsToDelete
            });
        }
        if (itemCreates.length) {
            batch.push({
                parent: this,
                documentName: 'Item',
                action: 'create',
                data: itemCreates,
                keepId: true
            });
        }
        if (itemsToDelete.length) {
            batch.push({
                parent: this,
                documentName: 'Item',
                action: 'delete',
                ids: itemsToDelete
            });
        }
        batch.push(...batchFromItems);
        if (save) {
            if (batch.length) await foundry.documents.modifyBatch(batch);
        } else {
            return batch;
        }
    }

    /* -------------------------------------------- */
    /*  Event Handlers                              */
    /* -------------------------------------------- */
    
    /**@inheritdoc */
    async _preCreate(data, options, user) {
        if ((await super._preCreate(data, options, user)) === false) return false;
        const update = {};

        // Set default token size. Done here as we do not want to set a datamodel default, since that would apply the sizing to third party actor modules that aren't set up with the size system.
        if (this.system.metadata.usesSize && !data.system?.size) {
            foundry.utils.mergeObject(update, {
                system: {
                    size: CONFIG.DH.ACTOR.tokenSize.medium.id
                }
            })
        }

        // Set the ones actor linked by default
        if (['character', 'companion', 'party', 'environment', 'loot'].includes(this.type)) {
            foundry.utils.mergeObject(update, { prototypeToken: { actorLink: true } });
        }

        // Configure prototype token settings
        if (['character', 'companion', 'party'].includes(this.type)) {
            foundry.utils.mergeObject(update, {
                prototypeToken: {
                    sight: { enabled: true },
                    disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY
                }
            });
        }

        if (this.type === 'loot') {
            foundry.utils.mergeObject(update, {
                ownership: {
                    default: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED
                }
            })
        }

        if (this.type === 'npc') {
            foundry.utils.mergeObject(update, {
                prototypeToken: {
                    disposition: CONST.TOKEN_DISPOSITIONS.FRIENDLY
                }
            });
        }

        this.updateSource(update);
    }

    _onUpdate(changes, options, userId) {
        super._onUpdate(changes, options, userId);
        for (const party of this.parties) {
            party.renderDebounced({ parts: ['partyMembers'] });
        }
    }

    async _preDelete(options, user) {
        if ((await super._preDelete(options, user)) === false) return false;

        if (this.prototypeToken.actorLink) {
            game.system.registeredTriggers.unregisterItemTriggers(this.items);
        } else {
            for (const token of this.getActiveTokens()) {
                game.system.registeredTriggers.unregisterItemTriggers(token.actor.items);
            }
        }
    }

    _onDelete(options, userId) {
        super._onDelete(options, userId);
        for (const party of this.parties) {
            party.renderDebounced({ parts: ['partyMembers'] });
        }
    }

    _onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId) {
        super._onUpdateDescendantDocuments(parent, collection, documents, changes, options, userId);
        
        for (const party of this.parties) {
            party.renderDebounced({ parts: ['partyMembers'] });
        }

        if (collection === 'items') {
            if (game.user.id === userId) {
                this._cleanupOptionalResources();
            }
        }
    }

    _onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId) {
        super._onDeleteDescendantDocuments(parent, collection, documents, ids, options, userId);
        if (collection === 'items') {
            if (game.user.id === userId) {
                this._cleanupOptionalResources();
            }
        }
    }
}
