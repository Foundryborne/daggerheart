import { getAllResources } from '../../helpers/utils.mjs';
import BaseEffect from './baseEffect.mjs';

export default class EphemeralEffect extends BaseEffect {
    static defineSchema() {
        const fields = foundry.data.fields;

        return {
            ...super.defineSchema(),
            availableAtMainRoll: new fields.BooleanField({  
                label: 'DAGGERHEART.ACTIVEEFFECT.Ephemeral.availableAtMainRoll'
            }), 
            costs: new fields.ArrayField(new fields.SchemaField({
                type: new fields.StringField({
                    label: 'DAGGERHEART.ACTIVEEFFECT.Ephemeral.costType',
                    required: true,
                    nullable: false,
                    initial: 'hope'
                }),
                value: new fields.NumberField({
                    label: 'DAGGERHEART.GENERAL.value',
                    min: 1,
                    initial: 1
                }),
                scalable: new fields.BooleanField({
                    label: 'DAGGERHEART.GENERAL.scalable'
                }),
                step: new fields.NumberField({ 
                    label: 'DAGGERHEART.GENERAL.step',
                    nullable: true, 
                    initial: null 
                }),
                max: new fields.NumberField({
                    label: 'DAGGERHEART.GENERAL.max',
                    nullable: true,
                    initial: null
                })
            }))
        }
    }

    getCostLabelData(contextCosts) {
        const contextEffectCosts = contextCosts?.filter(x => x.effectId === this.parent.id); 
        const nonPaidCosts = (contextEffectCosts?.length ? contextEffectCosts : this.costs).filter(x => !x.paid);
        if (!nonPaidCosts.length) return null;

        const costTypes = getAllResources();
        if (nonPaidCosts.length === 1) {
            return {
                label: `${nonPaidCosts[0].value} ${_loc(costTypes[nonPaidCosts[0].type].label)}`,
                tooltip: null
            }
        }

        
        return {
            label: _loc('DAGGERHEART.ACTIVEEFFECT.Ephemeral.multipleCostsLabel'),
            tooltip: nonPaidCosts.map(x => _loc(costTypes[x.type].label)).join(', ') 
        }
    }

    static getDefaultObject(options = {}) {
        return {
            ...super.getDefaultObject(options),
            type: 'ephemeral'
        }
    }
}