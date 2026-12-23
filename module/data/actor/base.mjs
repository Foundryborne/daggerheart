import { prepareFeatureData, simplifyDescriptionForEmbed } from '../../applications/sheets/sheet-helpers.mjs';
import { createShallowProxy, getScrollTextData } from '../../helpers/utils.mjs';
import BonusAdjustment from '../activeEffect/changeTypes/bonusAdjustment.mjs';
import FormulaField from '../fields/formulaField.mjs';

const fields = foundry.data.fields;

/**
 * @import DhItem from '../../documents/item.mjs';
 * @import DHBaseActorSettings from '../../applications/sheets/api/actor-setting.mjs';
 */

/** Function to generate resistance fields for damage types */
const resistanceField = (resistanceLabel, immunityLabel, reductionLabel) =>
    new fields.SchemaField({
        resistance: new fields.BooleanField({
            initial: false,
            label: `${resistanceLabel}.label`,
            hint: `${resistanceLabel}.hint`,
            isAttributeChoice: true,
        }),
        immunity: new fields.BooleanField({
            initial: false,
            label: `${immunityLabel}.label`,
            hint: `${immunityLabel}.hint`,
            isAttributeChoice: true,
        }),
        reduction: new fields.NumberField({
            integer: true,
            initial: 0,
            label: `${reductionLabel}.label`,
            hint: `${reductionLabel}.hint`,
        }),
    });

/* Common rules applying to Characters and Adversaries */
export const commonActorRules = (extendedData = { damageReduction: {}, attack: { damage: {} } }) => ({
    conditionImmunities: new fields.SchemaField({
        hidden: new fields.BooleanField({
            initial: false,
            label: 'DAGGERHEART.GENERAL.Rules.conditionImmunities.hidden',
        }),
        restrained: new fields.BooleanField({
            initial: false,
            label: 'DAGGERHEART.GENERAL.Rules.conditionImmunities.restrained',
        }),
        vulnerable: new fields.BooleanField({
            initial: false,
            label: 'DAGGERHEART.GENERAL.Rules.conditionImmunities.vulnerable',
        }),
    }),
    damageReduction: new fields.SchemaField({
        thresholdImmunities: new fields.SchemaField({
            minor: new fields.BooleanField({
                initial: false,
                label: 'DAGGERHEART.GENERAL.Rules.damageReduction.thresholdImmunities.minor.label',
                hint: 'DAGGERHEART.GENERAL.Rules.damageReduction.thresholdImmunities.minor.hint',
            }),
        }),
        reduceSeverity: new fields.NumberField({
            initial: 0,
            min: 0,
            label: 'DAGGERHEART.GENERAL.Rules.damageReduction.reduceSeverity.label',
            hint: 'DAGGERHEART.GENERAL.Rules.damageReduction.reduceSeverity.hint',
        }),
        ...(extendedData.damageReduction ?? {}),
    }),
    attack: new fields.SchemaField({
        ...extendedData.attack,
        damage: new fields.SchemaField({
            standardAttack: new fields.ArrayField(new FormulaField(), { nullable: false, initial: [] }),
            hpDamageMultiplier: new fields.NumberField({
                required: true,
                nullable: false,
                initial: 1,
                label: 'DAGGERHEART.GENERAL.Attack.hpDamageMultiplier.label',
                hint: 'DAGGERHEART.GENERAL.Attack.hpDamageMultiplier.hint',
            }),
            hpDamageTakenMultiplier: new fields.NumberField({
                required: true,
                nullable: false,
                initial: 1,
                label: 'DAGGERHEART.GENERAL.Attack.hpDamageTakenMultiplier.label',
                hint: 'DAGGERHEART.GENERAL.Attack.hpDamageTakenMultiplier.hint',
            }),
            modifyDamageThresholds: new fields.SchemaField({
                major: new fields.NumberField({
                    integer: true,
                    nullable: false,
                    initial: 0,
                    label: 'DAGGERHEART.GENERAL.Rules.attack.damage.modifyDamageThresholds.major.label',
                    hint: 'DAGGERHEART.GENERAL.Rules.attack.damage.modifyDamageThresholds.major.hint',
                }),
                severe: new fields.NumberField({
                    integer: true,
                    nullable: false,
                    initial: 0,
                    label: 'DAGGERHEART.GENERAL.Rules.attack.damage.modifyDamageThresholds.severe.label',
                    hint: 'DAGGERHEART.GENERAL.Rules.attack.damage.modifyDamageThresholds.severe.hint',
                }),
            }),
            ...(extendedData.attack?.damage ?? {}),
        }),
    }),
    bonusAdjustments: new fields.TypedObjectField(
        new fields.EmbeddedDataField(BonusAdjustment),
    ),
});

/**
 * Describes metadata about the actor data model type
 * @typedef {Object} ActorDataModelMetadata
 * @property {string} label - A localizable label used on application.
 * @property {string} type - The system type that this data model represents.
 * @property {Boolean} isNPC - This data model represents a NPC?
 * @property {typeof DHBaseActorSettings} settingSheet - The sheet class used to render the settings UI for this actor type.
 * @property {boolean} hasResistances
 * @property {boolean} hasAttribution
 * @property {boolean} hasLimitedView
 * @property {boolean} useSize whether token size configuration is valid at the actor level for this actor type
 * @property {boolean} hasInventory whether this actor supports inventory items a display of them. A gold field will still be necessary.
 * @property {string[]} unquantifiable The inventory items that are never quantifiable on this actor type
 * @property {boolean} transferrableWithoutOwner if true, item transfers done by players without permissions will be sent to the GM
 * @property {boolean} targetable Whether this actor is a valid target type for actions
 */

/** Base actor type data model for all actors in Daggerheart */
export default class BaseDataActor extends foundry.abstract.TypeDataModel {
    /** @returns {ActorDataModelMetadata}*/
    static get metadata() {
        return {
            label: 'Base Actor',
            type: 'base',
            isNPC: true,
            settingSheet: null,
            hasResistances: true,
            hasAttribution: false,
            hasLimitedView: true,
            usesSize: false,
            hasInventory: false,
            unquantifiable: [],
            transferrableWithoutOwner: false,
            targetable: false,
        };
    }

    /** @returns {ActorDataModelMetadata} */
    get metadata() {
        return this.constructor.metadata;
    }

    /** @inheritDoc */
    static defineSchema() {
        const schema = {};

        if (this.metadata.hasAttribution) {
            schema.attribution = new fields.SchemaField({
                source: new fields.StringField(),
                page: new fields.NumberField(),
                campaignFrame: new fields.StringField(),
                artist: new fields.StringField(),
                srd: new fields.BooleanField({ nullable: false, initial: false }),
            });
        }
        if (this.metadata.isNPC) schema.description = new fields.HTMLField({ required: true, nullable: true });
        if (this.metadata.hasResistances)
            schema.resistance = new fields.SchemaField({
                physical: resistanceField(
                    'DAGGERHEART.GENERAL.DamageResistance.physicalResistance',
                    'DAGGERHEART.GENERAL.DamageResistance.physicalImmunity',
                    'DAGGERHEART.GENERAL.DamageResistance.physicalReduction',
                ),
                magical: resistanceField(
                    'DAGGERHEART.GENERAL.DamageResistance.magicalResistance',
                    'DAGGERHEART.GENERAL.DamageResistance.magicalImmunity',
                    'DAGGERHEART.GENERAL.DamageResistance.magicalReduction',
                ),
            });
        if (this.metadata.usesSize)
            schema.size = new fields.StringField({
                required: true,
                nullable: false,
                choices: CONFIG.DH.ACTOR.tokenSize,
                initial: CONFIG.DH.ACTOR.tokenSize.custom.id,
            });
        return schema;
    }

    /* -------------------------------------------- */

    /**
     * The default icon used for newly created Actors documents
     * @type {string}
     */
    static DEFAULT_ICON = null;

    get attributionLabel() {
        if (!this.attribution) return null;

        const { source, page, campaignFrame, srd } = this.attribution;
        const srdTag = srd ? `(${_loc('DAGGERHEART.APPLICATIONS.Attribution.srd')})` : null;
        return [campaignFrame || source, srdTag, page ? `pg ${page}.` : null].filter(x => x).join(' ');
    }

    /* -------------------------------------------- */

    isItemValid(source) {
        const inventoryTypes = ['weapon', 'armor', 'consumable', 'loot'];
        return this.metadata.hasInventory && inventoryTypes.includes(source.type);
    }

    /**
     * Obtain a data object used to evaluate any dice rolls associated with this Item Type
     * @param {object} [options] - Options which modify the getRollData method.
     * @returns {object}
     */
    getRollData() {
        return createShallowProxy(this);
    }

    /**
     * Checks if an item is available for use, such as multiclass features being disabled
     * on a character.
     *
     * @param {DhItem} item The item being checked for availability
     * @return {boolean} whether the item is available
     */
    isItemAvailable(item) {
        return true;
    }

    /** 
     * Given a trait from the rollTypes collections, resolves what trait that is for this actor.
     * For most actors, it is null, and only has a value for characters
     * @param {keyof typeof CONFIG.DH.ACTIONS.rollTypeTraits} trait
     */
    resolveTrait(trait) {
        return null;
    }

    async _preUpdate(changes, options, userId) {
        const allowed = await super._preUpdate(changes, options, userId);
        if (allowed === false) return;

        const autoSettings = game.system.settings.automation;
        if (changes.system?.resources && autoSettings.resourceScrollTexts) {
            const textData = Object.keys(changes.system.resources).reduce((acc, key) => {
                const resource = changes.system.resources[key];
                if (resource.value !== undefined && resource.value !== this.resources[key].value) {
                    acc.push(getScrollTextData(this.parent, resource, key));
                }

                return acc;
            }, []);
            options.scrollingTextData = textData;
        }

        // If the actor name matches the proto token (if linked or non-canvas) or token (if unlinked), also update the token.
        // This is often due to reflavoring or a character name chosen later.
        const actor = this.parent;
        const isNameChanged = changes.name && actor.name !== changes.name;
        const isImgChanged = changes.img && actor.img !== changes.img;
        const prototypeName = actor.prototypeToken?.name;
        const prototypeImg = actor.prototypeToken?.texture.src;
        const isPrototypeNameChanging = changes.prototypeToken?.name && changes.prototypeToken?.name !== prototypeName;
        const isPrototypeImgChanging = changes.prototypeToken?.texture?.src &&
            changes.prototypeToken?.texture?.src !== prototypeName;
        if (!actor.token && isNameChanged && actor.name === prototypeName && !isPrototypeNameChanging) {
            changes.prototypeToken = foundry.utils.mergeObject(changes.prototypeToken ?? {}, { name: changes.name });
        }
        if (!actor.token && isImgChanged && actor.img === prototypeImg && !isPrototypeImgChanging) {
            changes.prototypeToken = foundry.utils.mergeObject(
                changes.prototypeToken ?? {},
                { texture: { src: changes.img } },
            );
        }

        if (changes.system?.resources) {
            const defeatedSettings = game.settings.get(
                CONFIG.DH.id,
                CONFIG.DH.SETTINGS.gameSettings.Automation,
            ).defeated;
            const typeForDefeated = ['character', 'adversary', 'companion'].find(x => x === this.parent.type);
            if (defeatedSettings.enabled && typeForDefeated) {
                const resource = typeForDefeated === 'companion' ? 'stress' : 'hitPoints';
                const resourceValue = changes.system.resources[resource];
                if (
                    resourceValue &&
                    this.resources[resource].max &&
                    resourceValue.value !== this.resources[resource].value
                ) {
                    const becameMax = resourceValue.value === this.resources[resource].max;
                    const wasMax =
                        this.resources[resource].value === this.resources[resource].max &&
                        this.resources[resource].value !== resourceValue.value;
                    if (becameMax) {
                        this.parent.toggleDefeated(true);
                    } else if (wasMax) {
                        this.parent.toggleDefeated(false);
                    }
                }
            }
        }
    }

    _onUpdate(changes, options, userId) {
        super._onUpdate(changes, options, userId);

        if (options.scrollingTextData) this.parent.queueScrollText(options.scrollingTextData);
    }

    /**
     * Internal method to create a context for toEmbed(), which is passed to the template.
     * @param {object} [options] enrichment options
     * @returns {Promise<object>}
     * @protected
     */
    async _prepareEmbedContext(config = {}, options = {}) {
        const actor = this.parent;
        const { TextEditor } = foundry.applications.ux;
        const description = await TextEditor.implementation.enrichHTML(this.description, {
            secrets: true,
            relativeTo: actor,
            ...options,
        });

        async function prepareFeatureViewData(f) {
            const simplified = simplifyDescriptionForEmbed(f.system.description);
            return {
                name: f.name,
                featureForm: _loc(CONFIG.DH.ITEM.featureForm[f.system.featureForm]),
                description: await TextEditor.implementation.enrichHTML(simplified, {
                    secrets: true,
                    relativeTo: actor,
                    rollData: f.getRollData(),
                    ...options,
                }),
                children: [],
            };
        }

        // Make every feature with child features have their own section
        // We don't handle recursive features here
        const featureContext = prepareFeatureData(actor);
        const topLevel = await Promise.all(
            featureContext.filter(f => !f.childFeatures.length).map(f => prepareFeatureViewData(f.feature)),
        );
        const grouped = await Promise.all(
            featureContext.filter(f => f.childFeatures.length).map(async f => ({
                ...(await prepareFeatureViewData(f.feature)),
                children: await Promise.all(f.childFeatures.map(f => prepareFeatureViewData(f.feature))),
            })),
        );
        const featureGroups = [...topLevel, ...grouped];

        return {
            actor,
            description,
            featureGroups,
        };
    }

    /** @inheritdoc */
    async toEmbed(config = {}, options = {}) {
        const template = this.constructor.embedTemplate;
        if (!template) return null;

        const context = await this._prepareEmbedContext(config, options);
        context.config = config;
        const content = await foundry.applications.handlebars.renderTemplate(template, context);
        const container = document.createElement('div');
        container.innerHTML = content;
        if (['dark', 'light'].includes(config.theme)) {
            container.children[0].classList.add('themed', `theme-${config.theme}`);
        }
        return container.children;
    }
}
