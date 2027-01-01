import { ResourceUpdateMap } from '../actor/resource-update-map.mjs';
import { omit, pick } from '../../helpers/functional.mjs';
import D20Roll from '../../dice/d20Roll.mjs';
import { BonusEffectCollection } from './bonus-effects.mjs';
import { addDefaultRollDataProps, getAllResources, getCritDamageBonus, parseRallyDice, simplifyFormula } from '../../helpers/utils.mjs';
import { getChatTargetData } from '../chat-message/helpers.mjs';

/** @import DHBaseAction from './baseAction.mjs'; */

/** 
 * Action specific state/context for a specific use of an action.
 */
export class MoveContext {
    /** @type {DhActiveEffect[]} */
    #effects;

    /**
     * 
     * @param {import('./_types').MoveContextParams} data RollConfig data or creation data for one 
     * @param {object} options  Resolved document types for overrides. 
     *                          Mostly used to pass the event without mutation or in build() after parsing the source data. 
     * @param {Event} [options.event]
     * @param {DhActor} [options.actor]
     * @param {DhItem} [options.item]
     * @param {DHBaseAction} [options.action]
     */
    constructor(data = {}, { actor, item, action } = {}) {
        // Store documents and resolve missing 
        /** @type {DHBaseAction | null} */
        this.action = action ??= data.action ?? null;
        /** @type {DhActor | null} */
        this.actor = actor ??= data.actor ?? data.action?.actor ?? data.item?.actor ?? null;
        /** @type {DhItem | null} */
        this.item = item ??= data.item ?? data.action?.item ?? null;
        this.message = data.message;
        this.event ??= data.event;
        
        // Redirect to the partner if companion. Ideally we shouldn't do this and keep it on the partner,
        // but the system as a whole expects the partner to be the main roll.
        // todo: make it work somehow in the dice
        const partner = this.actor?.system?.partner;
        if (partner) {
            this.companion = this.actor;
            this.actor = partner;
        }

        // Passthrough certain props. This allows RollConfigs to be recreated
        this.title = data.title 
            ?? _loc(action?.name) 
            ?? (data.roll?.trait && actor?.system?.traits?.[data.roll.trait]
                ? _loc('DAGGERHEART.UI.Chat.dualityRoll.abilityCheckTitle', {
                    ability: _loc(CONFIG.DH.ACTOR.traits[data.roll?.trait]?.label)
                }) : null
            );
        /** The title of the dialog used to roll */
        this.headerTitle = data.headerTitle;
        this.actionType = data.actionType ?? action?.actionType ?? 'action';
        this.groupAction = data.groupAction;
        this.isCritical = data.isCritical;

        this.selectedMessageMode = data.selectedMessageMode ?? game.settings.get('core', 'messageMode');
        this.tierLimit = data.tierLimit;
        this.modifications = data.modifications;
        this.countdowns = data.countdowns;

        /** @type {import('../chat-message/_types').TargetData[]} */
        this.targets = data.targets?.map(getChatTargetData) ?? [];

        /** @type {import('./_types').MoveContextParams['skips']} */
        this.skips = foundry.utils.mergeObject({
            resources: false,
            triggers: false,
            createMessage: false,
            updateCountdowns: false,
            reaction: false,
            // If effects are given, don't override with new ones
            bonusEffects: Boolean(!data.evaluated && (data.skips?.bonusEffects ?? data.bonusEffects)),
            damageEffects: Boolean(data.skips?.damageEffects || data.damageEffects)
        }, data.skips ?? {});
        this.damageOptions = data.damageOptions ?? {};

        /** The list of selected experiences for the roll. Changes in the dialog. */
        this.experiences = data.experiences ?? [];
        /** The list of selected costs. Consumed via spendResources() and changes in the dialog */
        this.baseScale = data.costs?.find(c => c.scalable)?.total ?? 1;
        this.costs = data.costs ?? [];
        /** The uses that will be spent by this context */
        this.uses = data.uses;
        /** Resolved bonus effect data, mostly to restore selected status */
        this.bonusEffects = new BonusEffectCollection(data.bonusEffects ?? {}, { type: 'roll', actor });
        /** Resolved bonus effect data for damage, mostly to restore selected status */
        this.damageEffects = new BonusEffectCollection(data.damageEffects ?? {}, { actor });
        
        // Initialize props based on the documents and action
        // todo: determine which ones we can kill. hasTarget may need an alternative solution
        this.hasSave = Boolean(action?.hasSave);
        this.hasDamage = Boolean(action?.hasDamage || data.damageFormula); // todo: doesn't check resources
        this.hasEffect = Boolean(action?.hasEffect);
        this.hasTarget = data.hasTarget ?? Boolean(action?.hasTarget) ?? data.targets?.length; // targetField sets it to true, even though the action has it to false TODO: can we check targets?
        this.hasHealing = Boolean(action?.hasHealing);
        this.onSave = action?.save?.damageMod;
        this.isDirect = false;
        this.targetUuid = action?.targetUuid;
        /** Evaluated main roll @type {InstanceType<typeof game.system.api.dice.D20Roll>} */
        this.evaluated = data.evaluated ?? null;
        this.evaluate = action ? this.hasRoll : null; // todo: determine use and see if action filter is required

        /** Data used to configure the roll. The actual is in evaluated. @type {import('./_types').MoveRollProps | null} */
        this.roll = data.roll ?? 
            (data.hasRoll === false || !action?.hasRoll || this.roll === null ? null : action?.roll ?? {});
        this.damageFormula = data.damageFormula;
        this.resourceFormulas = data.resourceFormulas;
        this.hasRoll = Boolean(this.roll);
        
        this.damage = data.damage;
        
        this.resourceUpdates = new ResourceUpdateMap(this.actor);
        this.dialog = {}; // updated when keybindings are applied

        const damage = action?.damage;
        if (actor && damage) {
            this.isDirect = damage.main?.direct;
            const groupAttackTokens = damage.main?.groupAttack
                ? game.system.api.fields.ActionFields.DamageField.getGroupAttackTokens(
                    actor.id,
                    damage.main.groupAttack
                )
                : null;
            this.damageOptions.groupAttack ??= damage.main?.groupAttack
                ? {
                    numAttackers: Math.max(groupAttackTokens.length, 1),
                    range: damage.main.groupAttack
                }
                : null;
        }

        this.source = {
            actor: actor?.uuid,
            item: item?.id,
            action: action?.id,
            originItem: action?.originItem
        };

        /** 
         * Processing flags. Not part of the move, but tracks information about its usage.
         * Maybe also be used to perform auxiliary handling that isn't part of resolving a move (like muting the roll sound)
         * @type {import('./_types').MoveFlags}
         */
        this.flags = foundry.utils.mergeObject({
            initialized: false,
            actionChatMessageHandled: false,
            resourcesSpent: false,
            mute: false
        }, data.flags ?? {});
    }

    /**
     * @returns {typeof CONFIG.Dice.daggerheart[keyof typeof CONFIG.Dice.daggerheart]}
     */
    get rollClass() {
        if (!this.roll) return CONFIG.Dice.daggerheart['DHRoll'];

        const rollClass = this.roll.lite
            ? 'DHRoll'
            : this.roll.fateType
                ? 'FateRoll'
                : this.actor?.rollClass?.name ?? (this.roll.type === 'trait' ? 'DualityRoll' : 'DHRoll');
        return CONFIG.Dice.daggerheart[rollClass] ?? CONFIG.Dice.daggerheart['DHRoll'];
    }

    /** 
     * Obtain a data object used to evaluate any dice rolls associated with this particular move
     * @returns {RollData}
     */
    getRollData() {
        const data = 
            this.action?.getRollData() 
            ?? this.item?.getRollData() 
            ?? this.actor?.getRollData() 
            ?? addDefaultRollDataProps();
        data.damageOptions = this.damageOptions;
        data.experiences = this.companion?.system?.experiences ?? this.actor?.system.experiences ?? {};
        data.traits ??= {};
        data.rules ??= {};
        data.action = {
            ...(data.action ?? {}),
            actionType: this.actionType, 
            roll: this.roll
        };
        data.scale = this.costs?.length // Right now only return the first scalable cost.
            ? (this.costs.find(c => c.scalable)?.total ?? 1)
            : 1;
        // Prof is treated as result proficiency, and system.proficiency is treated as just a stat
        data.prof = data.system.proficiency + this.damageEffects.getTotalBonus('system.bonuses.proficiency', { initial: 0 });
        data.toJSON = () => {
            // In case anyone tries to serialize this roll data, keep to a very minimal set of things
            return pick(data, ['experiences', 'traits', 'rules', 'action', 'criticalThreshold'])
        }

        return data;
    }

    /** 
     * Perform data sanitation and get data based on current parameters.
     * Can be called after making changes to data in order to re-initialize using new data.
     */
    initialize() {
        // Preset certain properties before effect and modifier extraction
        if (this.roll) {
            if (this.actor?.system && 'criticalThreshold' in this.actor.system) {
                this.roll.criticalThreshold ??= this.actor.system?.criticalThreshold;
            }

            const evaluated = this.evaluated;
            if (this.hasDamage) this.damageOptions.duality ??= evaluated?.duality;
        }

        // Extract effects, and test conditionals
        const rollData = this.getRollData();
        const applicableEffects = this.actor?.allApplicableEffects({ 
            noTransferArmor: true, noSelfArmor: true, includeEphemerals: true
        }) ?? [];
        this.#effects = [...applicableEffects].filter(e => !e.isSuppressed).reduce((acc, effect) => {
            const conditionalPassed = effect.system.testConditionals(rollData, { 
                phase: CONFIG.DH.EFFECTS.conditionalPhases.roll.id,
                failureMode: 'hide'
            });
            if (conditionalPassed)
                acc.push(effect);

            return acc;
        }, []);

        // Acquire bonus effects for the main roll and damage, so that we can start getting modifiers
        if (!this.skips.bonusEffects) {
            const extracted = this.roll ? this.#extractBonusEffects('roll', { rollData }) : {};
            this.bonusEffects.update(extracted);
        }
        if (!this.skips.damageEffects) {
            const damageVariant = this.hasHealing ? 'healing' : this.hasDamage ? 'damage' : null;
            const extracted = damageVariant ? this.#extractBonusEffects(damageVariant, { rollData }) : {};
            this.damageEffects.type = damageVariant;
            this.damageEffects.update(extracted);
        }
        // On first time load, auto enable damage effect if it was already enabled as a bonus effect
        if (!this.flags.initialized) {
            for (const effect of this.evaluated?.options.bonusEffects ?? []) {
                const damageEffect = this.damageEffects.get(effect.id);
                if (damageEffect) {
                    damageEffect.selected ||= effect.selected;
                }
            }
        }

        // Create temporary modifiers, but only once - these don't rely on other configurations
        this.damageOptions.tempModifiers ??= this.#extractTemporaryModifers();

        this.guaranteedCritical = this.actor?.appliedEffects.reduce((a, c) => {
            const change = c.system.changes.find(ch => ch.key === 'system.rules.roll.guaranteedCritical');
            if (change) a = true;
            return a;
        }, false);
        if (this.guaranteedCritical) {
            this.dialog.configure = false;
        }

        if (this.costs && this.actor) {
            // Filter out costs from disabled bonus effects, and add any missing ones
            const enabledEffects = [this.bonusEffects.selected, this.damageEffects.selected].flat();
            this.costs = this.costs.filter(c => c.paid || !c.effectId || enabledEffects.some(e => e.id === c.effectId));
            for (const effect of enabledEffects) {
                if (!this.costs.some(c => c.effectId === effect.id)) {
                    this.costs.push(...effect.costs);
                }
            }

            // todo: consider deleting calcCosts and handling all sanitization here. A lot of the bind logic is confusing to follow
            const CostField = game.system.api.fields.ActionFields.CostField;
            this.costs = CostField.calcCosts.call(this.action?.actor ? this.action : { actor: this.actor }, this.costs);
            const resources = getAllResources();
            for (const cost of this.costs) {
                cost.label = cost.itemId 
                    ? (this.actor.items.get(cost.itemId)?.name ?? 'N/A')
                    : cost.isTag 
                        ? (this.actor.system.tags?.[cost.key]?.label ?? 'N/A')
                        : _loc(resources[cost.key].label)
            }
        }

        if (this.uses) {
            this.uses.value ??= 0;
            this.uses.remaining = this.action?.remainingUses;
            this.uses.enabled ??= true;
        }

        this.applyKeybindings();
        this.flags.initialized = true;
    }

    /** 
     * Apply the results of an event's options to data
     * This occurs during the initialize phase
     */
    applyKeybindings(event = this.event) {
        // Apply configure prop, but only if not set to allow overrides
        // todo: should this be a thing in skips?
        this.dialog.configure ??= !event || !(event.shiftKey || event.altKey || event.ctrlKey)

        const keys = {
            normal: event && (event.shiftKey || event.altKey || event.ctrlKey),
            advantage: Boolean(event?.altKey),
            disadvantage: Boolean(event?.ctrlKey)
        };

        // Determine advantage mode
        if (this.roll) {
            const advantage = this.roll.advantage === D20Roll.ADV_MODE.ADVANTAGE || keys.advantage || this.advantage;
            const disadvantage =
                this.roll.advantage === D20Roll.ADV_MODE.DISADVANTAGE || keys.disadvantage || this.disadvantage;
            this.roll.advantage = advantage && !disadvantage
                ? D20Roll.ADV_MODE.ADVANTAGE :
                !advantage && disadvantage
                    ? D20Roll.ADV_MODE.DISADVANTAGE
                    : D20Roll.ADV_MODE.NORMAL;
        }
    }

    /** 
     * Tests if the costs can be sufficiently paid for by the actor
     * @returns {boolean}
     */
    testSufficientResources() {
        if (!this.costs?.length) return true;

        const actionLike = this.action ?? { actor: this.actor };

        const CostField = game.system.api.fields.ActionFields.CostField;
        const realCosts = CostField.getRealCosts.call(actionLike, this.costs.filter(c => !c.paid));
        const hasFearCost = realCosts.findIndex(c => c.key === 'fear');

        if (hasFearCost > -1) {
            const fearCost = realCosts.splice(hasFearCost, 1)[0];
            if (
                !game.user.isGM ||
                fearCost.total > game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Resources.Fear)
            )
                return false;
        }

        /* isReversed is a sign that the resource is inverted, IE it counts upwards instead of down */
        const resources = CostField.getResources.call(actionLike, realCosts);
        return realCosts.reduce(
            (a, c) =>
                !resources[c.key]
                    ? a
                    : a && resources[c.key].isReversed
                        ? resources[c.key].value + (c.total ?? c.value) <= resources[c.key].max
                        : resources[c.key]?.value >= (c.total ?? c.value),
            true
        );
    }

    /** 
     * Tests if there are sufficient uses for this action
     * @returns {boolean}
     */
    testSufficientUses() {
        if (!this.uses) return true;

        const uses = this.uses;
        let max = uses.max ?? 0;
        if (isNaN(max)) {
            const roll = new Roll(Roll.replaceFormulaData(uses.max, this.getRollData())).evaluateSync();
            max = roll.total;
        }
        return (uses.hasOwnProperty('enabled') && !uses.enabled) || uses.value + 1 <= max;
    }

    /** 
     * Spend all costs and uses, and whatever else may have been added to resourceUpdates
     * @param {object} [options]
     * @param {boolean} [options.successCost=false]     Consume only resources configured as "On Success only"
     */
    async spendResources({ successCost = false, alwaysConsume = false, save = true } = {}) {
        if (!this.actor) return; // nothing to spend resources on

        const CostField = game.system.api.fields.ActionFields.CostField;
        const actor = this.actor.system.partner ?? this.actor;
        const usefulResources = {
            ...foundry.utils.deepClone(actor.system.resources),
            fear: {
                value: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Resources.Fear),
                max: game.system.settings.homebrew.maxFear,
                reversed: false
            },
            ...Object.entries(actor.system.tags ?? {}).reduce((acc, [identifier, tag]) => {
                acc[identifier] = { value: tag.pool, isTag: true };
                return acc;
            }, {})
        };

        // Include item costs
        for (const cost of this.costs) {
            if (cost.itemId) {
                const item = this.actor.items.get(cost.itemId);
                if (!item) continue;

                usefulResources[cost.key] = {
                    value: cost.value,
                    target: item,
                    itemId: cost.itemId
                };
            }
        }

        const isSuccess = this.roll?.success; // is this the right property?

        const costsToConsume = this.costs.filter(
            c =>
                !c.paid && (
                    alwaysConsume ||
                    (!successCost && (!c.consumeOnSuccess || isSuccess)) ||
                    (successCost && c.consumeOnSuccess)
                )
        );

        for (const cost of costsToConsume) cost.paid = true;

        const resources = CostField.getRealCosts(costsToConsume).reduce((a, c) => {
            const resource = usefulResources[c.key];
            if (resource) {
                a.push({
                    key: c.key,
                    value: (c.total ?? c.value) * (resource.isReversed ? 1 : -1),
                    target: resource.target,
                    itemId: resource.itemId,
                    isTag: Boolean(resource.isTag)
                });
            }

            return a;
        }, []);

        this.resourceUpdates.addResources(resources);
        if (save) await this.resourceUpdates.updateResources();

        if (
            this.action &&
            this.uses?.enabled &&
            (alwaysConsume || 
                (!successCost && (!this.uses?.consumeOnSuccess || isSuccess)) ||
                (successCost && this.uses?.consumeOnSuccess))
        ) {
            await this.action.update({ 'uses.value': this.action.uses.value + 1 });
        }

        this.flags.resourcesSpent = true;
    }

    /**
     * Using this config, calculates the damage roll and resource rolls. 
     * It does not assign to this.damage, that has to be done after its evaluated.
     */
    calculateDamage() {
        const DamageRoll = CONFIG.Dice.daggerheart.DamageRoll;
        const rollData = this.getRollData();
        const modifiers = this.damageEffects.getModifiers(rollData);
        const damageTypes = new Set(this.damageFormula?.damageTypes ?? []);

        const calculateRoll = (data, isDamage) => {
            if (!data) return null;

            const duality = data.altFormula ? this.damageOptions.duality ?? this.evaluated?.duality : null;
            const baseFormula = duality === 'fear'
                ? data.altFormula?.fear ?? data.formula
                : data.formula;
            const parts = [baseFormula, data.extraFormula].filter(Boolean);
            if (isDamage) parts.push(...modifiers.map(m => m.value).filter(Boolean));
            let roll = new DamageRoll(parts.map(p => simplifyFormula(p)).join(' + '), rollData);

            if (isDamage) {
                const tempModifiers = this.damageOptions.tempModifiers;

                // Add any damage types the modifier might add unless damage type is choosable. 
                // In Daggerheart, types combine, but otherworldly forces a choice.
                if (!rollData.rules?.attack?.canChooseDamageType) {
                    for (const m of modifiers) {
                        if (m.damageType) damageTypes.add(m.damageType);
                    }
                }

                /* To Remove When Reaction System */
                for (const mod in tempModifiers) {
                    const modifier = tempModifiers[mod];
                    if (
                        modifier.beforeCrit === true && 
                        (modifier.enabled || modifier.value)
                    ) modifier.callback({ ...data, roll });
                }

                /* To Remove When Reaction System */
                for (const mod in tempModifiers) {
                    const modifier = tempModifiers[mod];
                    if (!modifier.beforeCrit && (modifier.enabled || modifier.value)) {
                        modifier.callback({ ...data, roll });
                    }
                }

                if (this.damageOptions.groupAttack?.numAttackers > 1) {
                    const damageTermTypes = [foundry.dice.terms.Die, foundry.dice.terms.NumericTerm];
                    for (const term of roll.terms) {
                        if (damageTermTypes.some(type => term instanceof type)) {
                            term.number *= this.damageOptions.groupAttack.numAttackers;
                        }
                    }
                }

                if (this.isCritical && this.dialog.configure !== false) {
                    const total = getCritDamageBonus(roll.terms)
                    if (total > 0) {
                        roll.terms.push(...roll.formatModifier(total));
                    }
                }

                const damageTakenMultiplier = this.damageEffects.getTotalBonus('system.rules.attack.damage.hpDamageMultiplier', { initial: 1 });
                if (damageTakenMultiplier && damageTakenMultiplier !== 1) {
                    // The fully built up roll needs to be set inside of a paranthetical term, so we build the dice anew with all the pushed in terms.
                    // We clone it to avoid infinite recursion.
                    roll = Roll.fromTerms(roll.terms);

                    roll.terms = [
                        new foundry.dice.terms.ParentheticalTerm({ 
                            roll: roll.clone(), 
                            term: roll.formula 
                        }),
                        new foundry.dice.terms.OperatorTerm({ operator: '*' }),
                        new foundry.dice.terms.NumericTerm({ number: damageTakenMultiplier })
                    ];
                }
            }

            roll.options = {
                damageTypes: isDamage ? [...damageTypes] : [],
                breakdown: DamageRoll.getRollBreakdown(roll, { modifiers }, this.action),
                fullRestore: !!data.fullRestore,
                itemId: data.itemId,
                duality
            };

            roll.resetFormula();
            return roll;
        };

        return {
            main: calculateRoll(this.damageFormula, true),
            resources: Object.fromEntries(
                this.resourceFormulas?.map(x => ([x.applyTo, calculateRoll(x, false)])) ?? []
            )
        };
    }

    static async build(data, options = {}) {
        // If this is already a RollConfig and there are no options, do a passthrough
        // This allows passing users to pass plain objects to functions that expect a RollConfig.
        // Do not change this behavior without careful consideration - the code likes to bolt on props and they could be lost
        // todo: initialize if not already initialized
        if (data instanceof MoveContext && foundry.utils.isEmpty(options)) {
            return data;
        }

        if (data.source) {
            options.actor ??= data.actor ?? await fromUuid(data.source.actor);
            options.item ??= data.item ?? options.actor?.items.get(data.source.item);
            // todo: support action. Currently none of this is needed as getters resolve it, but we might eventually need it
            // It might be handly to make a getter to resolve actor/item/action from source data, as action has multiple cases
            // Check actorRoll.mjs for implementation
        }

        const config = new this(data, options);
        await config.initialize();
        return config;
    }

    toJSON() {
        // MoveContext is pasted to roll.options. We don't want certain properties to get serialized in the roll
        // In theory it should be possible to store target token uuids and restore in build, but we don't need that
        return omit(this, ['actor', 'item', 'action', 'effects', 'event', 'evaluated']);
    }

    /** 
     * Extracts bonus effects from the list of applicable effects. 
     * @returns {import('./_types').BonusEffect[]} */
    #extractBonusEffects(type, { rollData }) {
        if (!this.actor) return {};

        const getPropsByType = type => {
            const result = [`system.bonuses.${type}`];
            if (['damage', 'healing'].includes(type)) {
                result.push('system.bonuses.proficiency');
                if (this.damageFormula) result.push('system.rules.attack.damage.hpDamageMultiplier');
            }
            return result;
        };

        const damageKeys = getPropsByType('damage');
        const changeKeys = getPropsByType(type);

        return (this.#effects ?? []).reduce((acc, effect) => {
            if (!(effect instanceof ActiveEffect)) return acc;

            // Test if this should be disabled by default. 
            // "hidden" type conditionals are filtered out earlier during #effects extraction
            const conditionalsPassed = effect.system?.testConditionals?.(rollData, { phase: 'roll' });

            // Some old v13 messages don't have system data and will cause errors here during roll construction otherwise. TODO. See if message.roll.options.effects can be saved/instantiated as actual ActiveEffects, then this can be removed.
            const bonuses = effect.system.changes?.filter(c => c.type === 'bonus' && c.getAffectsType(type));
            if (
                bonuses?.length || 
                effect.system.changes?.some(x => 
                    changeKeys.some(key => x.key?.includes(key)) ||
                    (type === 'roll' && effect.system?.availableAtMainRoll && damageKeys.some(key => x.key?.includes(key))))
            ) {
                acc.push({
                    id: effect.id,
                    type: effect.type,
                    name: effect.name,
                    description: effect.description,
                    conditionalTypes: effect.system?.conditionals?.map(c => c.type) ?? [],
                    changes: effect.system.changes,
                    bonuses,
                    origEffect: effect,
                    conditionalsPassed: conditionalsPassed,
                    selected: conditionalsPassed && !effect.disabled && effect.type !== 'ephemeral',
                    costs: (effect.system?.costs ?? []).map(cost => ({
                        ...cost,
                        key: cost.type,
                        effectId: effect.id,
                        itemId: cost.type === 'resource' ? effect.item?.id : null
                    })) 
                });
            }

            return acc;
        }, []);
    }

    /** 
     * Extracts all temporary modifiers, include dice modifiers, used for the roll.
     * Some of these like bard ralley are harcoded and could be made generic.
     */
    #extractTemporaryModifers() {
        const actor = this.actor;
        if (!actor) return {};

        const mods = {};
        
        // Bardic Rally
        const rallyChoices = (actor.appliedEffects ?? []).reduce((a, c) => {
            const change = c.system.changes.find(ch => ch.key === 'system.bonuses.rally');
            if (change) a.push({ value: c.id, label: parseRallyDice(change.value, c) });
            return a;
        }, []);
        if (rallyChoices.length) {
            mods.rally = {
                label: 'DAGGERHEART.CLASS.Feature.rallyDice',
                values: rallyChoices,
                value: null,
                beforeCrit: true,
                callback: part => {
                    const tempModifiers = this.damageOptions.tempModifiers;
                    const rallyFaces = tempModifiers.rally.values.find(
                        r => r.value === tempModifiers.rally.value
                    )?.label;
                    part.roll.terms.push(
                        new foundry.dice.terms.OperatorTerm({ operator: '+' }),
                        ...Roll.parse(`1${rallyFaces}`)
                    );
                }
            };
        }

        const item = actor.items.get(this.source.item);
        for (const [key, data] of Object.entries(item?.system.rollModifiers ?? {})) {
            mods[key] = {
                label: data.label,
                enabled: true,
                callback: part => part.roll.terms[0].modifiers.push(...data.modifiers)
            };
        }

        return mods;
    }
}

