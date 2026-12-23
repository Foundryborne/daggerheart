const fields = foundry.data.fields;

const attributeField = label =>
    new fields.SchemaField({
        value: new fields.NumberField({ initial: 0, integer: true, label }),
        tierMarked: new fields.BooleanField({ initial: false }),
    });

const stressDamageReductionRule = localizationPath =>
    new fields.SchemaField({
        cost: new fields.NumberField({
            integer: true,
            label: `${localizationPath}.label`,
            hint: `${localizationPath}.hint`,
        }),
    });

const bonusField = label =>
    // @todo: use proper localization keys for this. Do it after we figure out what to do with dice
    new fields.SchemaField({
        bonus: new fields.NumberField({ integer: true, initial: 0, label: _loc('DAGGERHEART.ACTORS.Base.bonusFieldBonusLabel', { type: _loc(label) })}),
        dice: new fields.ArrayField(new fields.StringField(), { label: _loc('DAGGERHEART.ACTORS.Base.bonusFieldDiceLabel', { type: _loc(label) }) }),
    });

/**
 * Field used for actor resources. It is a resource that validates dynamically based on the config.
 * Because "max" may be defined during runtime, we don't attempt to clamp the maximum value.
 */
class ResourcesField extends fields.TypedObjectField {
    constructor(actorType) {
        super(
            new fields.SchemaField({
                value: new fields.NumberField({ min: 0, initial: 0, integer: true }),
                // Some resources allow changing max. A null max means its the default
                max: new fields.NumberField({ initial: null, integer: true, nullable: true }),
            }),
        );
        this.actorType = actorType;
    }

    getInitialValue() {
        const resources = CONFIG.DH.RESOURCE[this.actorType].all;
        return Object.values(resources).reduce((result, resource) => {
            result[resource.id] = {
                value: resource.initial,
                max: null,
            };
            return result;
        }, {});
    }

    _validateKey(key) {
        return key in CONFIG.DH.RESOURCE[this.actorType].all;
    }

    _cleanType(value, options, _state) {
        value = super._cleanType(value, options, _state);

        // If not partial, ensure all data exists
        if (!options.partial) {
            value = foundry.utils.mergeObject(this.getInitialValue(), value);
        }

        return value;
    }

    /**
     * Foundry bar attributes are unable to handle finding the schema field nor the label normally.
     * This returns the element if its a valid resource key and overwrites the element's label for that retrieval.
     */
    _getField(path) {
        if (path.length === 0) return this;
        const name = path.pop();
        if (name === this.element.name) return this.element_getField(path);

        const resources = CONFIG.DH.RESOURCE[this.actorType].all;
        if (name in resources || name === 'armor') {
            const field = this.element._getField(path);
            field.label = name === 'armor' ? 'DAGGERHEART.GENERAL.armorSlots' : resources[name].label;
            return field;
        }

        return undefined;
    }
}

class GoldField extends fields.SchemaField {
    constructor(options = {}) {
        super(
            {
                coins: new fields.NumberField({ initial: 0, integer: true }),
                handfuls: new fields.NumberField({ initial: 1, integer: true }),
                bags: new fields.NumberField({ initial: 0, integer: true }),
                chests: new fields.NumberField({ initial: 0, integer: true }),
            },
            options,
        );
    }
}

export { attributeField, ResourcesField, GoldField, stressDamageReductionRule, bonusField };
