import DamageDialog from '../applications/dialogs/damageDialog.mjs';
import { ChatDamageData } from '../data/chat-message/chatDamageData.mjs';
import { getCritDamageBonus, parseRallyDice, triggerChatRollFx } from '../helpers/utils.mjs';
import DHRoll from './dhRoll.mjs';

export default class DamageRoll extends DHRoll {
    constructor(formula, data = {}, options = {}) {
        super(formula, data, options);
        this.bonusEffects = options.damageEffects ?? options.bonusEffects;
    }

    get isCritical() {
        return this.options.isCritical;
    }

    get modifierTotal() {
        const criticalDamageBonus = this.isCritical ? getCritDamageBonus(this.terms) : 0;
        return super.modifierTotal + criticalDamageBonus;
    }

    get total() {
        const criticalDamageBonus = this.isCritical ? getCritDamageBonus(this.terms) : 0;
        return super.total + criticalDamageBonus;
    }

    static DefaultDialog = DamageDialog;

    static createRollInstance(config) {
        // damage still uses plain objects, and requires passing in data
        return new this(undefined, config.getRollData?.() ?? config.data ?? {}, config);
    }

    /** @inheritdoc */
    static async build(config = {}, message = {}) {
        const roll = await this.buildConfigure(config, message);
        if (!roll) return;

        if (config.skips?.createMessage) config.messageRoll = roll;

        if (config.evaluate !== false) {
            if (config.dialog.configure === false) roll.constructFormulas(config);
        
            const evaluateRoll = async roll => {
                await roll.roll.evaluate();
                roll.roll.options = {
                    ...roll.roll.options,
                    breakdown: this.getRollBreakdown(roll.roll, roll, config.action),
                    damageTypes: roll.damageTypes ? [...roll.damageTypes] : [],
                    fullRestore: !!roll.fullRestore,
                    itemId: roll.itemId
                };
                return roll.roll;
            }

            const noExistingDamageConfig = !config.damage;
            if (noExistingDamageConfig) config.damage = { main: null, resources: {} };

            if (config.damageFormula) {
                config.damage.main = await evaluateRoll(config.damageFormula);
                config.damage.main.options = { 
                    ...config.damage.main.options,
                    damageTypes: 
                        config.damageFormula.damageTypes ? [...config.damageFormula.damageTypes] : []
                };
            }
            
            for (const roll of config.resourceFormulas) {
                config.damage.resources[roll.applyTo] = await evaluateRoll(roll);
            }

            if (noExistingDamageConfig) {
                config.damage = new ChatDamageData(config.damage);
            }

            roll._evaluated = true;
        }
        
        const chatMessage = config.source?.message
            ? ui.chat.collection.get(config.source.message)
            : getDocumentClass('ChatMessage').applyMode({}, config.rollMode ?? 'public');

        const diceRolls = [];
        if (game.dice3d) {
            config.flags.mute = true;
            const pool = foundry.dice.terms.PoolTerm.fromRolls([
                ...(config.damage.main ? [config.damage.main] : []),
                ...Object.values(config.damage.resources)
            ]);
            diceRolls.push(Roll.fromTerms([pool]));
        }

        await triggerChatRollFx(diceRolls, {
            whisper: chatMessage.whisper?.length > 0 ? chatMessage.whisper : null,
            blind: chatMessage.blind
        });

        for (const hook of config.hooks) {
            if (Hooks.call(`${CONFIG.DH.id}.postRoll${hook.capitalize()}`, config, message) === false) return null;
        }

        if (config.skips?.createMessage) {
            await triggerChatRollFx([roll]);
        } else if (!config.source?.message) {
            config.flags.actionChatMessageHandled ||= config.action?.chatDisplay;
            config.message = await roll.toMessage({ config });
        }

        if (config.source?.message) {
            chatMessage.update({ 'system.damage': {
                ...config.damage.toObject(),
                main: config.damage.main,
                resources: config.damage.resources
            }});
        }

        return config;
    }

    static formatGlobal(rolls) {
        let formula, total;
        const applyTo = new Set(rolls.flatMap(r => r.applyTo));
        if (applyTo.size > 1) {
            const data = {};
            rolls.forEach(r => {
                if (data[r.applyTo]) {
                    data[r.applyTo].formula += ` + ${r.formula}`;
                    data[r.applyTo].total += r.total;
                } else {
                    data[r.applyTo] = {
                        formula: r.formula,
                        total: r.total
                    };
                }
            });
            formula = Object.entries(data).reduce((a, [k, v]) => a + ` ${k}: ${v.formula}`, '');
            total = Object.entries(data).reduce((a, [k, v]) => a + ` ${k}: ${v.total}`, '');
        } else {
            formula = rolls.map(r => r.formula).join(' + ');
            total = rolls.reduce((a, c) => a + c.total, 0);
        }
        return { formula, total };
    }

    getRollBonuses() {
        const type = this.options.messageType ?? (this.options.hasHealing ? 'healing' : 'damage');
        const modifiers = [...this.getBonus(`system.bonuses.${type}`)];

        return modifiers;
    }

    /** @inheritdoc */
    getActionChangeKeys() {
        const type = this.options.messageType ?? (this.options.hasHealing ? 'healing' : 'damage');
        return [
            'system.rules.attack.damage.hpDamageMultiplier',
            `system.bonuses.${type}`
        ];
    }
    
    static getRollBreakdownBaseTerms(action) {
        const damageBonus = action?.damage?.main?.value.bonus;
        if (!damageBonus) return [];

        return [{ label: _loc('DAGGERHEART.GENERAL.damageModifier'), value: damageBonus }];
    }

    constructFormulas(config) {
        return {
            damageFormula: this.constructFormula(this.options.damageFormula, config, true),
            resourceFormulas: this.options.resourceFormulas.map(x => this.constructFormula(x, config))
        };
    }

    constructFormula(formulaData, config, isDamage) {
        if (!formulaData) return null;
        this.options.isCritical = config.isCritical;

        formulaData.roll = new this.constructor(Roll.replaceFormulaData(formulaData.formula, this.data));
        formulaData.roll.terms = Roll.parse(formulaData.roll.formula, this.data);

        if (formulaData.extraFormula) {
            formulaData.roll.terms.push(
                new foundry.dice.terms.OperatorTerm({ operator: '+' }),
                ...this.constructor.parse(formulaData.extraFormula, this.data)
            );
        }

        if (isDamage && formulaData.applyTo === CONFIG.DH.GENERAL.healingTypes.hitPoints.id) {
            formulaData.modifiers = this.getRollBonuses(formulaData);
            this.addModifiers(formulaData);
            formulaData.modifiers?.forEach(m => {
                formulaData.roll.terms.push(...this.formatModifier(m.value));
            });

            /* To Remove When Reaction System */
            for (const mod in config.modifiers) {
                const modifier = config.modifiers[mod];
                if (
                    modifier.beforeCrit === true && 
                    (modifier.enabled || modifier.value)
                ) modifier.callback(formulaData);
            }

            /* To Remove When Reaction System */
            for (const mod in config.modifiers) {
                const modifier = config.modifiers[mod];
                if (!modifier.beforeCrit && (modifier.enabled || modifier.value)) modifier.callback(formulaData);
            }

            if (config.damageOptions.groupAttack?.numAttackers > 1) {
                const damageTypes = [foundry.dice.terms.Die, foundry.dice.terms.NumericTerm];
                for (const term of formulaData.roll.terms) {
                    if (damageTypes.some(type => term instanceof type)) {
                        term.number *= config.damageOptions.groupAttack.numAttackers;
                    }
                }
            }

            if (config.isCritical && config.dialog.configure !== false) {
                const total = getCritDamageBonus(formulaData.roll.terms)
                if (total > 0) {
                    formulaData.roll.terms.push(...this.formatModifier(total));
                }
            }

            const damageTakenMultiplier = this.getTotalBonus('system.rules.attack.damage.hpDamageMultiplier');
            if (damageTakenMultiplier && damageTakenMultiplier !== 1) {
                // The fully built up roll needs to be set inside of a paranthetical term, so we build the dice anew with all the pushed in terms.
                // We clone it to avoid infinite recursion.
                formulaData.roll = Roll.fromTerms(formulaData.roll.terms);

                formulaData.roll.terms = [
                    new foundry.dice.terms.ParentheticalTerm({ 
                        roll: formulaData.roll.clone(), 
                        term: formulaData.formula 
                    }),
                    new foundry.dice.terms.OperatorTerm({ operator: '*' }),
                    new foundry.dice.terms.NumericTerm({ number: damageTakenMultiplier })
                ];
            }
        }

        formulaData.roll._formula = this.constructor.getFormula(formulaData.roll.terms);
        
        return formulaData;
    }

    /** @param {MoveContext} config **/
    static temporaryModifierBuilder(config) {
        const mods = {};
        
        const actor = config.actor;
        if (actor) {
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
                        const rallyFaces = config.modifiers.rally.values.find(
                            r => r.value === config.modifiers.rally.value
                        )?.label;
                        part.roll.terms.push(
                            new foundry.dice.terms.OperatorTerm({ operator: '+' }),
                            ...this.parse(`1${rallyFaces}`)
                        );
                    }
                };
            }

            const item = actor.items.get(config.source.item);
            for (const [key, data] of Object.entries(item?.system.rollModifiers ?? {})) {
                mods[key] = {
                    label: data.label,
                    enabled: true,
                    callback: part => part.roll.terms[0].modifiers.push(...data.modifiers)
                };
            }
        }

        config.modifiers = mods;
        return mods;
    }

    /** @inheritdoc */
    async toMessage(messageData = {}, options) {
        messageData.config = await game.system.api.data.actions.MoveContext.build(messageData.config ?? {
            damageFormula: {},
            damage: {
                main: this
            }
        });
        return super.toMessage(messageData, options);
    }
}
