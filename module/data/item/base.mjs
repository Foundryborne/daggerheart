/**
 * Describes metadata about the item data model type
 * @typedef {Object} ItemDataModelMetadata
 * @property {string} label - A localizable label used on application.
 * @property {string} type - The system type that this data model represents.
 * @property {boolean} hasDescription - Indicates whether items of this type have description field
 * @property {boolean} isInventoryItem- Indicates whether items of this type is a Inventory Item
 */

import { simplifyDescriptionForEmbed } from '../../applications/sheets/sheet-helpers.mjs';
import {
    addLinkedItemsDiff,
    getScrollTextData,
    createShallowProxy,
    updateLinkedItemApps
} from '../../helpers/utils.mjs';
import { DHActionDiceData } from '../fields/action/damageField.mjs';
import { ActionCollectionField } from '../fields/action-collection-field.mjs';
import FormulaField from '../fields/formulaField.mjs';

const fields = foundry.data.fields;

export default class BaseDataItem extends foundry.abstract.TypeDataModel {
    static LOCALIZATION_PREFIXES = ['DAGGERHEART.ITEMS'];

    /** @returns {ItemDataModelMetadata}*/
    static get metadata() {
        return {
            label: 'Base Item',
            type: 'base',
            hasDescription: false,
            hasResource: false,
            isInventoryItem: false,
            hasActions: false,
            hasAttribution: true
        };
    }

    /**@returns {ItemDataModelMetadata}*/
    get metadata() {
        return this.constructor.metadata;
    }

    /** @inheritDoc */
    static defineSchema() {
        const schema = {
            attribution: new fields.SchemaField({
                source: new fields.StringField(),
                page: new fields.NumberField(),
                campaignFrame: new fields.StringField(),
                artist: new fields.StringField(),
                srd: new fields.BooleanField({ nullable: false, initial: false })
            })
        };

        if (this.metadata.hasDescription) {
            schema.description = new fields.HTMLField({ required: true, nullable: true });
            schema.gmNotes = new fields.HTMLField({ required: true, nullable: true });
        }

        if (this.metadata.hasResource) {
            schema.resource = new fields.SchemaField(
                {
                    type: new fields.StringField({
                        choices: CONFIG.DH.ITEM.itemResourceTypes,
                        initial: CONFIG.DH.ITEM.itemResourceTypes.simple
                    }),
                    value: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
                    max: new FormulaField({ nullable: true, initial: null, deterministic: true }),
                    icon: new fields.StringField(),
                    recovery: new fields.StringField({
                        choices: CONFIG.DH.GENERAL.refreshTypes,
                        initial: null,
                        nullable: true
                    }),
                    progression: new fields.StringField({
                        required: true,
                        choices: CONFIG.DH.ITEM.itemResourceProgression,
                        initial: CONFIG.DH.ITEM.itemResourceProgression.increasing.id
                    }),
                    diceStates: new fields.TypedObjectField(
                        new fields.SchemaField({
                            value: new fields.NumberField({ integer: true, initial: 1, min: 1 }),
                            used: new fields.BooleanField({ initial: false })
                        })
                    ),
                    dieFaces: new fields.StringField({
                        choices: CONFIG.DH.GENERAL.diceTypes,
                        initial: CONFIG.DH.GENERAL.diceTypes.d4
                    })
                },
                { nullable: true, initial: null }
            );
        }

        if (this.metadata.isInventoryItem)
            schema.quantity = new fields.NumberField({ integer: true, initial: 1, min: 0, required: true });

        if (this.metadata.hasActions) schema.actions = new ActionCollectionField();

        return schema;
    }

    /* -------------------------------------------- */

    /**
     * The default icon used for newly created Item documents
     * @type {string}
     */
    static DEFAULT_ICON = null;

    /* -------------------------------------------- */

    /**
     * Convenient access to the item's actor, if it exists.
     * @returns {DhActor | null}
     */
    get actor() {
        return this.parent.actor;
    }

    get actionsList() {
        // No actions on non-characters
        if (this.metadata.isInventoryItem && this.actor && this.actor.type !== 'character') {
            return [];
        }
        return this.actions;
    }

    get attributionLabel() {
        if (!this.attribution) return null;

        const { source, page, campaignFrame, srd } = this.attribution;
        const srdTag = srd ? `(${_loc('DAGGERHEART.APPLICATIONS.Attribution.srd')})` : null;
        return [campaignFrame || source, srdTag, page ? `pg ${page}.` : null].filter(x => x).join(' ');
    }

    /**
     * Augments the description for the item with type specific info to display. Implemented in applicable item subtypes.
     * @param {ItemDescriptionConfig} [config] Options that modify the styling of the rendered template.
     * @param {import('@client/applications/ux/text-editor.mjs').EnrichmentOptions} [options] Options for enrichHTML
     * @returns {Promise<{ prefix: string | null; value: string | null; suffix: string | null }>}
     */
    async getDescriptionData(config, options) {
        return { prefix: null, value: this.description, suffix: null };
    }

    /**
     * Gets the enriched and augmented description for the item.
     * @param {ItemDescriptionConfig} [config] Options that modify the styling of the rendered template.
     * @param {import('@client/applications/ux/text-editor.mjs').EnrichmentOptions} [config] Options for enrichHTML
     * @returns {Promise<string>}
     */
    async getEnrichedDescription(config = {}, options = {}) {
        if (!this.metadata.hasDescription) return '';
        config.gmNotes ??= true;
        config.type ??= 'sheet';

        const { prefix, value, suffix } = await this.getDescriptionData(config, options);
        const separator = config.type === 'embed' ? '\n' : '\n<hr>\n';
        let fullDescription = [prefix, value, suffix].filter(p => !!p).join(separator);
        if (this.gmNotes && config.gmNotes) {
            const gmNotesElement = document.createElement('section');
            gmNotesElement.classList.add('gm-notes-section');
            gmNotesElement.dataset.visibility = 'gm';
            const header = document.createElement('header');
            header.classList.add('gm-notes');
            header.textContent = _loc('DAGGERHEART.ITEMS.FIELDS.gmNotes.label');
            gmNotesElement.innerHTML = header.outerHTML + this.gmNotes;
            fullDescription += gmNotesElement.outerHTML;
        }
        if (config.type === 'embed') {
            fullDescription = simplifyDescriptionForEmbed(fullDescription);
        }
        return await foundry.applications.ux.TextEditor.implementation.enrichHTML(fullDescription, {
            ...options,
            relativeTo: options.relativeTo ?? this.parent,
            rollData: this.getRollData(),
            secrets: options.secrets ?? this.parent.isOwner
        });
    }

    getLinkedItems() {
        if (!this.actor) return [];

        return this.actor.items.filter(x => x.system.granter?.id === this.parent.id);
    }

    /**
     * Obtain a data object used to evaluate any dice rolls associated with this Item Type
     * @param {object} [options] - Options which modify the getRollData method.
     * @returns {object}
     */
    getRollData(options = {}) {
        const data = this.actor?.getRollData() ?? {};
        data.item = createShallowProxy(this);
        return data;
    }

    prepareBaseData() {
        super.prepareBaseData();
        game.system.registeredTriggers.registerItemTriggers(this.parent);
    }

    async _preCreate(data, options, user) {
        // Skip if no initial action is required or actions already exist
        if (this.metadata.hasInitialAction && foundry.utils.isEmpty(this.actions)) {
            const metadataType = this.metadata.type;
            const actionType = { weapon: 'attack' }[metadataType];
            const ActionClass = game.system.api.models.actions.actionsTypes[actionType];

            const action = new ActionClass(
                {
                    _id: foundry.utils.randomID(),
                    type: actionType,
                    name: game.i18n.localize(CONFIG.DH.ACTIONS.actionTypes[actionType].name),
                    ...ActionClass.getSourceConfig(this.parent)
                },
                {
                    parent: this.parent
                }
            );

            this.updateSource({ actions: [action] });
        }

        return super._preCreate(data, options, user);
    }

    async _preUpdate(changed, options, userId) {
        const allowed = await super._preUpdate(changed, options, userId);
        if (allowed === false) return false;

        addLinkedItemsDiff(changed.system?.features, this.features, options);

        const autoSettings = game.system.settings.automation;
        const armorChanged =
            changed.system?.armor?.current !== undefined && changed.system.armor.current !== this.armor.current;
        if (armorChanged && autoSettings.resourceScrollTexts && this.parent.parent?.type === 'character') {
            const armorChangeValue = changed.system.armor.current - this.armor.current;
            const armorData = getScrollTextData(
                this.parent.parent,
                { value: armorChangeValue + this.parent.parent.system.armorScore.value },
                'armor'
            );
            options.scrollingTextData = [armorData];
        }

        if (changed.system?.actions) {
            const updateDamage = (changes, originData) => {
                const resultBased = changes.resultBased ?? originData?.resultBased;
                changes.valueAlt = resultBased 
                    ? (changes.valueAlt ?? originData?.valueAlt ?? DHActionDiceData.schema.getInitialValue())
                    : null;
            }

            for (const [key, action] of Object.entries(changed.system.actions)) {
                const existing = this.actions.get(key);
                if (!action?.damage || !existing) continue;

                if (action.damage.main) {
                    updateDamage(action.damage.main, existing.damage?.main);
                }
                for (const [resource, resourceData] of Object.entries(action.damage.resources ?? {})) {
                    const existingResource = existing.damage?.resources?.[resource];
                    updateDamage(resourceData, existingResource);
                }
            }

            const triggersToRemove = Object.keys(changed.system.actions).reduce((acc, key) => {
                const action = changed.system.actions[key];
                if (action && Object.keys(action).length === 0 && this.actions.has(key)) {
                    acc.push(...this.actions.get(key).triggers.map(x => x.trigger));
                }

                return acc;
            }, []);

            game.system.registeredTriggers.unregisterTriggers(triggersToRemove, this.parent.uuid);

            const actor = this.actor;
            if (actor && !(actor?.token instanceof TokenDocument)) {
                for (const token of this.parent.parent.getActiveTokens()) {
                    game.system.registeredTriggers.unregisterTriggers(
                        triggersToRemove,
                        `${token.document.uuid}.${this.parent.uuid}`
                    );
                }
            }
        }
    }

    _onUpdate(changed, options, userId) {
        super._onUpdate(changed, options, userId);

        updateLinkedItemApps(options, this.parent.sheet);

        if (this.parent?.parent && options.scrollingTextData)
            this.parent.parent.queueScrollText(options.scrollingTextData);
    }

    async _prepareEmbedContext(config = {}, options = {}) {
        return {
            item: this.parent
        };
    }

    /** @inheritdoc */
    async toEmbed(config = {}, options = {}) {
        const template = this.constructor.embedTemplate;
        if (!template) return null;

        // Card styling has certain defaults designed for embedding
        config.caption ??= false;
        config.cite ??= false;
        config.inline ??= true;

        const context = await this._prepareEmbedContext(config, options);
        const content = await foundry.applications.handlebars.renderTemplate(template, context)
        const container = document.createElement('div');
        container.innerHTML = content;
        container.children[0].dataset.uuid = this.parent.uuid;
        if (['dark', 'light'].includes(config.theme)) {
            container.children[0].classList.add('themed', `theme-${config.theme}`);
        }
        return container.children;
    }
}
