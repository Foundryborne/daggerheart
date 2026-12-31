import D20RollDialog from '../applications/dialogs/d20RollDialog.mjs';
import { BonusEffectCollection } from '../data/action/bonus-effects.mjs';
import { getAllResourceLabels, triggerChatRollFx } from '../helpers/utils.mjs';
import BaseRoll from './baseRoll.mjs';
import { getChatTargetData } from '../data/chat-message/helpers.mjs';

export default class DHRoll extends BaseRoll {
    baseTerms = [];

    /**
     * Creates a new Daggerheart roll
     * @param {string} formula 
     * @param {object} data 
     * @param {MoveContext | import('../data/action/_types').MoveContextParams} options 
     */
    constructor(formula, data = {}, options = {}) {
        // @todo: Consider constructing a RollConfig here if its a plain object to guarantee certain properties
        super(formula, data, foundry.utils.mergeObject(options, { roll: [] }, { overwrite: false }));
        // Get bonus effects in the right form, though ensure the reference does not change if its already correct
        const bonusEffects = options.bonusEffects;
        this.bonusEffects = bonusEffects instanceof BonusEffectCollection 
            ? bonusEffects
            : new BonusEffectCollection(bonusEffects ?? {}, { type: 'roll' });

        if (!this.data || !Object.keys(this.data).length) {
            this.data = options.getRollData?.() ?? options.data ?? {};
        }
    }

    get title() {
        return game.i18n.localize('DAGGERHEART.GENERAL.Roll.basic');
    }

    get modifierTotal() {
        return this.constructor.calculateTotalModifiers(this);
    }

    static messageType = 'adversaryRoll';

    static CHAT_TEMPLATE = 'systems/daggerheart/templates/ui/chat/roll.hbs';

    static DefaultDialog = D20RollDialog;

    /**
     * Creates the roll object as well as the chat message, and returns the context (not the roll).
     * @param {MoveContext} config 
     * @param {unknown} message 
     * @returns {MoveContext}
     */
    static async build(config = {}, message = {}) {
        // This is mostly likely a subclass. If its not, this is a dice pool, just roll as is
        const cls = config.rollClass
        if (cls && cls !== DHRoll) return cls.build(config, message);
        
        const roll = await this.buildConfigure(config, message);
        if (!roll) return;

        if (config.skips?.createMessage) config.messageRoll = roll;

        if (config.evaluate !== false) {
            await roll.evaluate();
            config.evaluated = roll;
        }
        
        for (const hook of config.hooks) {
            if (Hooks.call(`${CONFIG.DH.id}.postRoll${hook.capitalize()}`, config, message) === false) return null;
        }

        await this.buildPostConfigure(config, roll);
        return config;
    }

    static async buildPostConfigure(config, roll) {
        if (!config.skips.resources) {
            await config.spendResources({ save: false });
        }

        if (config.skips?.createMessage) {
            await triggerChatRollFx([roll]);
        } else if (!config.source?.message) {
            config.flags.actionChatMessageHandled ||= config.action?.chatDisplay;
            config.message = await this.toMessage(roll, config);
        }

        await config.resourceUpdates.updateResources();
    }

    static createRollInstance(config) {
        return new this(config.roll.formula, config.getRollData?.(), config);
    }

    /** 
     * @param {Partial<MoveContext>} config 
     * @returns {Promise<MoveContext>}
     * @protected
     */
    static async buildConfigure(config = {}, message = {}) {
        config.hooks = [...this.getHooks(), ''];
        for (const hook of config.hooks) {
            if (Hooks.call(`${CONFIG.DH.id}.preRoll${hook.capitalize()}`, config, message) === false) return null;
        }

        let roll = this.createRollInstance(config);
        if (config.dialog.configure !== false) {
            // Open Roll Dialog
            const DialogClass = config.dialog?.class ?? this.DefaultDialog;
            const configDialog = await DialogClass.configure(roll, config, message);
            if (!configDialog) return;
        }

        for (const hook of config.hooks) {
            if (
                Hooks.call(`${CONFIG.DH.id}.post${hook.capitalize()}RollConfiguration`, roll, config, message) === false
            )
                return [];
        }
        return roll;
    }

    static getRollBreakdownBaseTerms() {
        return [];
    }

    static getRollBreakdown(roll, optionsData, action) {
        const baseTerms = this.getRollBreakdownBaseTerms(action);
        const modifiers = foundry.utils.deepClone(optionsData.modifiers) ?? [];

        const rollBreakdown = [];
        for (let i = 0; i < roll.terms.length; i++) {
            if (!roll.terms[i].isDeterministic) continue;

            const termTotal = roll.terms[i].total;
            if (typeof termTotal === 'number') {
                const value = (roll.terms[i - 1]?.operator === '-' ? -1 : 1) * termTotal;
                let label = _loc('DAGGERHEART.GENERAL.customModifier');

                const baseTermsIndex = baseTerms.findIndex(x => x.value === value);
                const modifierIndex = modifiers.findIndex(x => x.value === value);
                if (baseTermsIndex !== -1) {
                    label = baseTerms[baseTermsIndex].label;
                    baseTerms.splice(baseTermsIndex, 1);
                } else if (modifierIndex !== -1){
                    label = modifiers[modifierIndex].label;
                    modifiers.splice(modifierIndex, 1);
                }

                rollBreakdown.push({ label, value });
            }
        }

        return rollBreakdown;
    }

    /**
     * @param {DHRoll} roll 
     * @param {MoveContext} config
     */
    static async toMessage(roll, config) {
        config = await game.system.api.data.actions.MoveContext.build(config);
        const { actor, item, action } = config;
        let actionDescription = null;
        if (action?.chatDisplay) {
            actionDescription = action
                ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(action.description, {
                    relativeTo: config.actor,
                    rollData: config.getRollData() // should this use roll.data instead?
                })
                : null;
        }

        const reloadSetting = game.system.settings.automation.reload;
        const useReload = 
            item?.system.hasReload && 
            action?.type === 'attack' && 
            reloadSetting === CONFIG.DH.SETTINGS.reloadChoices.auto.id;
        const reloadResult = useReload ? await action?.handleReload?.() : {};
        
        const cls = getDocumentClass('ChatMessage');
        const msgData = {
            type: this.messageType,
            user: game.user.id,
            title: roll.title,
            speaker: cls.getSpeaker({ actor }),
            sound: config.flags.mute ? null : CONFIG.sounds.dice,
            system: { 
                ...foundry.utils.deepClone(config),
                targets: config.targets?.map(t => getChatTargetData(t, config)),
                actionDescription,
                reloadCheckValue: reloadResult.rollValue,
                successConsumed: config.roll?.success
            },
            rolls: [roll]
        };

        if (roll._evaluated) {
            const message = await cls.create(msgData, { messageMode: config.selectedMessageMode });

            if (roll.formula !== '' && game.dice3d) {
                await game.dice3d.waitFor3DAnimationByMessageID(message.id);
            }

            return message;
        } else return msgData;
    }

    /** @inheritDoc */
    async _prepareChatRenderContext({ flavor, isPrivate = false, ...options } = {}) {
        // todo: call _prepareChatRenderContext on damage rolls and then include them here
        // then move the damage types and roll tooltip to damageRoll _prepareChatRenderContext so they can be encapsulated
        // There are some quirks that have to be solved for this to be possible, for example:
        // - on damage rolls without d20/duality, this.options.damageTypes is empty, but options.system.message.damage.main.options.damageTypes isn't    
        let chatData = {};
        if (isPrivate) {
            chatData = {
                user: game.user.id,
                flavor: null,
                title: '???',
                roll: {
                    total: '??'
                },
                hasRoll: true,
                isPrivate
            };
        } else if (options.message) {
            options.message.system.user = game.user.id;
            options.message.system.allResourceLabels = getAllResourceLabels();
            chatData = options.message?.system ?? {};
        }

        const metagamingSettings = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Metagaming);
        const automationSettings = game.system.settings.automation;

        const rollTooltip = this.options.roll ?
            await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/tooltip/rollModifiers.hbs',
                { modifiers: this.options.roll.breakdown }
            ) : null;
 
        const damageRollTooltip = chatData.damage?.main ? 
            await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/tooltip/rollModifiers.hbs',
                { modifiers: chatData.damage.main.options.breakdown }
            ) : null; 
        const config = await chatData.getContext?.();
        return {
            roll: this,
            ...chatData,
            config,
            rollTooltip,
            damageRollTooltip,
            damageTypes: chatData.damage?.main?.options?.damageTypes
                ?.map(damageType => ({
                    ...CONFIG.DH.GENERAL.damageTypes[damageType]
                }))
                .filter(Boolean),
            targetData: chatData.hasTarget ? {
                currentTargets: chatData._getCurrentTargets(),
                selectedTargetsData: chatData._getSelectedTargetsData()
            } : null,
            action: chatData.action,
            parent: chatData.parent,
            targetMode: chatData.targetMode,
            areas: chatData.action?.areas,
            appliesEffects: chatData.appliesEffects,
            metagamingSettings,
            automationSettings
        }
    }

    static getHooks(hooks) {
        return hooks ?? [];
    }

    formatModifier(modifier) {
        if (Array.isArray(modifier)) {
            return [
                new foundry.dice.terms.OperatorTerm({ operator: '+' }),
                ...this.constructor.parse(modifier.join(' + '), this.data)
            ];
        } else if (Number.isNumeric(modifier)) {
            const numTerm = modifier < 0 ? '-' : '+';
            return [
                new foundry.dice.terms.OperatorTerm({ operator: numTerm }),
                new foundry.dice.terms.NumericTerm({ number: Math.abs(modifier) })
            ];
        } else {
            const numTerm = modifier < 0 ? '-' : '+';
            return [
                new foundry.dice.terms.OperatorTerm({ operator: numTerm }),
                ...this.constructor.parse(modifier, this.data)
            ];
        }
    }

    addModifiers(roll) {
        roll = roll ?? this.options.roll;
        roll.modifiers?.forEach(m => {
            this.terms.push(...this.formatModifier(m.value));
        });
    }

    getFaces(faces) {
        return Number(faces.startsWith('d') ? faces.replace('d', '') : faces);
    }

    // todo: convert to static method or move out, roll formulas should be immutable
    constructFormula(config) {
        // This is normally handled by subclasses. If its here, its likely just a static dice pool
        this.terms = Roll.parse(this.options.roll.formula, config.getRollData?.() ?? this.data);
        return (this._formula = this.constructor.getFormula(this.terms));
    }

    /**
     * Calculate total modifiers of any rolls, including non-dh rolls.
     * This exists because damage rolls still may receive base roll classes
     */
    static calculateTotalModifiers(roll) {
        let modifierTotal = 0;
        for (let i = 0; i < roll.terms.length; i++) {
            if (!roll.terms[i].isDeterministic) continue;
            const termTotal = roll.terms[i].total;
            if (typeof termTotal === 'number') {
                const multiplier = roll.terms[i - 1]?.operator === '-' ? -1 : 1;
                modifierTotal += multiplier * termTotal;
            }
        }

        return modifierTotal;
    }

    /** @inheritdoc */
    __prepareData(data) {
        // Ensure certain data exists to prevent errors
        data = super._prepareData(data) ?? {};
        data.rules ??= {};
        return data;
    }
}
