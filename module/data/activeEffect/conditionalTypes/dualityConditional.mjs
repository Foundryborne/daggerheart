import { conditionalTypes, conditionalFailureModes, conditionalPhases } from '../../../config/effectConfig.mjs';

export default class DualityConditional extends foundry.abstract.DataModel {
    static get metadata() {
        return {
            phase: conditionalPhases.roll.id,
            failureMode: conditionalFailureModes.suppress.id
        };
    }

    static defineSchema() {
        const fields = foundry.data.fields;

        return {
            type: new fields.StringField({ 
                label: 'DAGGERHEART.GENERAL.type',
                required: true, 
                nullable: false, 
                blank: false, 
                initial: conditionalTypes.duality.id 
            }),
            dualityType: new fields.StringField({
                label: 'DAGGERHEART.EFFECTS.Conditionals.duality.dualityType',
                required: true,
                nullable: false,
                choices: {
                    hope: 'DAGGERHEART.GENERAL.hope',
                    fear: 'DAGGERHEART.GENERAL.fear'
                },
                initial: 'hope'
            })
        };
    }

    /** Duality conditionals only make sense for origin roles */
    role = 'origin';

    test(rollData) {
        const roll = rollData.message?.system.roll;
        const dualityResult = rollData.damageOptions?.duality ?? (roll?.withHope ? 'hope' : roll?.withFear ? 'fear' : null);
        return this.dualityType === dualityResult;
    }
}