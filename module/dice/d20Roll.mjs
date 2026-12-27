import D20RollDialog from '../applications/dialogs/d20RollDialog.mjs';
import { triggerChatRollFx } from '../helpers/utils.mjs';
import DHRoll from './dhRoll.mjs';

/** The class for d20 rolls, but also the base class for all "main action rolls" like duality rolls */
export default class D20Roll extends DHRoll {
    constructor(formula, data = {}, options = {}) {
        super(formula, data, options);
        this.ensureValidBaseTerms();
    }

    static ADV_MODE = {
        NORMAL: 0,
        ADVANTAGE: 1,
        DISADVANTAGE: -1
    };

    static DefaultDialog = D20RollDialog;

    get title() {
        return _loc(
            `DAGGERHEART.GENERAL.Roll.${this.options?.actionType === 'reaction' ? 'reaction' : 'action'}`
        );
    }

    get d20() {
        return this.terms[0];
    }

    set d20(faces) {
        this.terms[0].faces = this.getFaces(faces);
    }

    get dAdvantage() {
        return this.dice[2];
    }

    get isCritical() {
        if (!this.d20._evaluated) return false;

        const criticalThreshold = this.options.actionType === 'reaction' ? 20 : this.options.roll?.criticalThreshold ?? 20;
        return this.d20.total >= criticalThreshold;
    }

    get hasAdvantage() {
        const adv = this.options.roll.advantage.type ?? this.options.roll.advantage;
        return adv === this.constructor.ADV_MODE.ADVANTAGE;
    }

    get hasDisadvantage() {
        const adv = this.options.roll.advantage.type ?? this.options.roll.advantage;
        return adv === this.constructor.ADV_MODE.DISADVANTAGE;
    }

    /**
     * Returns true if this roll is a succesful hit against this actor based on the given information
     * @param {DhTokenDocument | DhToken | DhActor | import('../data/chat-message/_types').TargetData} tokenOrActorOrTarget 
     */
    isHit(tokenOrActorOrTarget) {
        const actor = tokenOrActorOrTarget instanceof Actor ? tokenOrActorOrTarget : tokenOrActorOrTarget.actor;
        const toHitNumber = 
            tokenOrActorOrTarget.difficulty 
            ?? tokenOrActorOrTarget.evasion 
            ?? actor?.system.difficulty 
            ?? actor?.system.evasion;
        return toHitNumber !== null && (this.isCritical || this.total >= toHitNumber);
    }

    constructFormula(config) {
        this.terms = [];
        this.ensureValidBaseTerms();
        
        this.applyAdvantage();

        const trait = this.options.roll.trait && this.data.traits?.[this.options.roll.trait]
            ? this.options.roll.trait
            : null;

        this.baseTerms = foundry.utils.deepClone(this.dice);
        this.options.roll.modifiers = [
            trait ? {
                label: _loc(
                    this.options.roll.type === CONFIG.DH.GENERAL.rollTypes.spellcast.id
                        ? 'DAGGERHEART.CONFIG.RollTypes.spellcast.name'
                        : CONFIG.DH.ACTOR.traits[trait].label),
                value: this.data.traits[this.options.roll.trait].value
            } : null,
            ...foundry.utils.deepClone(this.options.roll.baseModifiers ?? []),
            ...this.bonusEffects.getModifiers(config.getRollData())
        ].filter(Boolean);

        const actorExperiences = this.data?.experiences ?? {};
        for (const m of this.options.experiences?.filter(m => !!actorExperiences[m]) ?? []) {
            this.options.roll.modifiers.push({
                label: actorExperiences[m].name,
                value: actorExperiences[m].value
            });
        }

        this.addModifiers();
        if (this.options.extraFormula) {
            this.terms.push(
                new foundry.dice.terms.OperatorTerm({ operator: '+' }),
                ...this.constructor.parse(this.options.extraFormula, this.data)
            );
        }

        this.resetFormula();
        return this._formula;
    }

    /** 
     * Modifies the terms to have the correct base dice for the type of roll.
     * This needs to happen as early as possible, and doing it during AST parsing can lead to bad reroll results.
     */
    ensureValidBaseTerms() {
        if (!(this.terms[0] instanceof foundry.dice.terms.Die)) {
            this.terms[0] = new foundry.dice.terms.Die({ faces: 20 });
        }
    }

    applyAdvantage() {
        this.d20.modifiers.findSplice(m => ['kh', 'kl'].includes(m));
        if (!this.hasAdvantage && !this.hasDisadvantage) this.d20.number = 1;
        else {
            this.d20.number = 2;
            this.d20.modifiers.push(this.hasAdvantage ? 'kh' : 'kl');
        }
    }

    /** @inheritdoc */
    static async build(config = {}, message = {}) {
        const roll = await this.buildConfigure(config, message);
        if (!roll) return;

        if (config.skips?.createMessage) config.messageRoll = roll;

        if (config.evaluate !== false) {
            await roll.evaluate();

            config.roll = foundry.utils.deepClone({
                ...config.roll,
                ...roll.options.roll,
                breakdown: this.getRollBreakdown(roll, roll.options.roll, config.action)
            });
            config.evaluated = roll;

            const data = config.roll;
            if (config.targets?.length) {
                config.targets.forEach(target => {
                    const difficulty = config.roll.difficulty ?? target.difficulty ?? target.evasion;
                    target.hit = roll.isCritical || roll.total >= difficulty;
                });
                data.success = config.targets.some(target => target.hit);
            } else if (config.roll.difficulty) data.success = roll.isCritical || roll.total >= config.roll.difficulty;

            if (roll._rallyIndex && roll.data?.parent)
                roll.data.parent.deleteEmbeddedDocuments('ActiveEffect', [roll._rallyIndex]);

            if (config.roll.fateType) {
                config.roll.fate = {
                    dice: roll.fateDie === 'Hope' ? roll.dHope.denomination : roll.dFear.denomination,
                    value: roll.fateDie === 'Hope' ? roll.dHope.total : roll.dFear.total,
                    fateDie: roll.fateDie
                };
            }
        }

        for (const hook of config.hooks) {
            if (Hooks.call(`${CONFIG.DH.id}.postRoll${hook.capitalize()}`, config, message) === false) return null;
        }

        if (config.skips?.createMessage) {
            await triggerChatRollFx([roll]);
        } else if (!config.source?.message) {
            config.flags.actionChatMessageHandled ||= config.action?.chatDisplay;
            config.message = await this.toMessage(roll, config);
        }

        return config;
    }

    async evaluate(options) {
        const result = await super.evaluate(options);

        if (this.constructor.name === 'D20Roll') {
            const { gmRollTrigger } = CONFIG.DH.DICESONICE;
            if (this.d20 && this.isCritical) {
                this.d20.options.sfx = gmRollTrigger.sfxTriggers.critical;
            }
        }

        return result;
    }

    async reroll(options) {
        const result = await super.reroll(options);
        if (this instanceof game.system.api.dice.DualityRoll) return result;

        if (options?.liveRoll) {
            await triggerChatRollFx([result]);
        }

        return result;
    }
}
