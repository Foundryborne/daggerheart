import { triggerChatRollFx } from '../../helpers/utils.mjs';

export class ChatDamageData extends foundry.abstract.DataModel {
    constructor(data = {}, options = {}) {
        super(data, options);
        
        this._prepareRolls();
    }

    get isCritical() {
        if (this.parent && this.parent instanceof game.system.api.data.MemberData) {
            return this.parent.roll.isCritical;
        }
        if (this.parent
            && this.parent instanceof game.system.api.data.chatMessages.config.damageRoll
            && this.parent.parent
        ) {
            return Roll.fromJSON(this.parent.parent._source.rolls[0]).isCritical;
        }

        return undefined;
    }

    static defineSchema() {
        const fields = foundry.data.fields;
        
        return {
            main: new fields.JSONField({ nullable: true, validate: ChatDamageData.#validateRoll}),
            resources: new fields.TypedObjectField(new fields.JSONField({validate: ChatDamageData.#validateRoll}))
        };
    }

    get active() {
        return !!this.main || Boolean(Object.keys(this.resources).length);
    }

    static #validateRoll(rollJSON) {
        if (rollJSON) {
            const roll = JSON.parse(rollJSON);
            if (!roll.evaluated) throw new Error('Roll objects added to ChatMessage documents must be evaluated');
        }
    }

    _prepareRolls() {
        this.main &&= Roll.fromData({
            ...this.main, 
            options: { 
                ...this.main.options, 
                isCritical: 
                    this.main.options.isCritical === false ? false : (this.main.options.isCritical || this.isCritical) 
            } 
        });

        for (const key of Object.keys(this.resources)) {
            this.resources[key] = Roll.fromData(this.resources[key]);
        }
    }

    /** @inheritdoc */
    clone(data = {}, context = {}) {
        // Overriden to return prepared data. Fixes certain roll pipeline issues
        data = foundry.utils.mergeObject(this.toObject(false), data, {
            insertKeys: false,
            applyOperators: true,
            inplace: true
        });
        return new this.constructor(data, { parent: this.parent, ...context, strict: false });
    }

    async rerollDamageDie(isResource, damageType, dice, resultIndex) {
        const reroll = isResource ? this.resources[damageType] : this.main;
        const rerollDice = reroll.dice[dice];
        const rerolledResult = await rerollDice.rerollResult(resultIndex);
        await reroll._evaluate();
    
        if (rerolledResult) {
            const fakeRoll = {
                _evaluated: true,
                dice: [new foundry.dice.terms.Die({
                    ...rerollDice,
                    results: [rerolledResult],
                    total: rerolledResult.value,
                    faces: rerollDice.faces
                })],
                options: { appearance: {} }
            };
            await triggerChatRollFx([fakeRoll]);
        }
    }
}