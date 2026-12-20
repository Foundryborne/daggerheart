import DamageDialog from '../applications/dialogs/damageDialog.mjs';
import { BonusEffectCollection } from '../data/action/bonus-effects.mjs';
import { ChatDamageData } from '../data/chat-message/chatDamageData.mjs';
import { getChatActorProps } from '../data/chat-message/helpers.mjs';
import { getCritDamageBonus, triggerChatRollFx } from '../helpers/utils.mjs';
import DHRoll from './dhRoll.mjs';

export default class DamageRoll extends DHRoll {
    constructor(formula, data = {}, options = {}) {
        super(formula, data, options);
        // Get bonus effects in the right form, though ensure the reference does not change if its already correct
        const bonusEffects = options.damageEffects;
        const type = this.options.messageType ?? (this.options.hasHealing ? 'healing' : 'damage');
        this.bonusEffects = bonusEffects instanceof BonusEffectCollection 
            ? bonusEffects
            : new BonusEffectCollection(bonusEffects ?? {}, { type });
    }

    get damageTypes() {
        return this.options.damageTypes ?? [];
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

    /** @inheritdoc */
    get title() {
        return _loc('DAGGERHEART.GENERAL.damageRoll');
    }

    static DefaultDialog = DamageDialog;

    static createRollInstance(config) {
        // damage still uses plain objects, and requires passing in data
        return new this(undefined, config.getRollData?.() ?? config.data ?? {}, config);
    }

    /** @inheritdoc */
    static async build(config, message = {}) {
        const roll = await this.buildConfigure(config, message);
        if (!roll) return;

        if (config.skips?.createMessage) config.messageRoll = roll;

        if (config.evaluate !== false) {
            const calculated = config.calculateDamage(config);

            const noExistingDamageConfig = !config.damage;
            if (noExistingDamageConfig) config.damage = { main: null, resources: {} };

            if (calculated.main) {
                config.damage.main = await calculated.main.evaluate();
            }
            for (const [applyTo, roll] of Object.entries(calculated.resources)) {
                config.damage.resources[applyTo] = await roll.evaluate();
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
            config.message = await this.toMessage(roll, config);
        }

        if (config.source?.message) {
            chatMessage.update({ 
                system: {
                    damage: {
                        ...config.damage.toObject(),
                        main: config.damage.main,
                        resources: config.damage.resources
                    },
                    targets: chatMessage.system.targets?.map(t =>
                        foundry.utils.mergeObject(
                            t,
                            getChatActorProps(fromUuidSync(t.actorId), config),
                            { inplace: false }
                        )
                    )
                }
            });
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
    
    static getRollBreakdownBaseTerms(action) {
        const damageBonus = action?.damage?.main?.value.bonus;
        if (!damageBonus) return [];

        return [{ label: _loc('DAGGERHEART.GENERAL.damageModifier'), value: damageBonus }];
    }
}
