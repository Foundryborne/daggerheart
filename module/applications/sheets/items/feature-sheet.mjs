import DHBaseItemSheet from '../api/base-item.mjs';

/** @import { DHFeature } from '../../../data/item/_module.mjs'; */

/** @extends {DHBaseItemSheet<DhItem<DHFeature>>} */
export default class FeatureSheet extends DHBaseItemSheet {
    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        classes: ['feature'],
        actions: {
            addPropertyToken: this.#onAddPropertyToken,
            removePropertyToken: this.#onRemovePropertyToken
        }
    };

    /** @inheritdoc */
    static PARTS = {
        header: { template: 'systems/daggerheart/templates/sheets/items/feature/header.hbs' },
        tabs: { template: 'systems/daggerheart/templates/sheets/global/tabs/tab-navigation.hbs' },
        description: { 
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-description.hbs',
            scrollable: ['.description-section']
        },
        settings: { 
            template: 'systems/daggerheart/templates/sheets/items/feature/settings.hbs',
            scrollable: ['']
        },
        actions: {
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-actions.hbs',
            scrollable: ['']
        },
        effects: {
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-effects.hbs',
            scrollable: ['']
        }
    };

    /** @inheritdoc */
    static TABS = {
        primary: {
            tabs: [{ id: 'description' }, { id: 'settings' }, { id: 'actions' }, { id: 'effects' }],
            initial: 'description',
            labelPrefix: 'DAGGERHEART.GENERAL.Tabs'
        }
    };

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.featureFormChoices = CONFIG.DH.ITEM.featureForm;

        const evolutionLocked = this.document.system.actions.some(x => x.type === 'evolution');
        context.featureFormData = {
            value: this.document.system.featureForm,
            disabled: evolutionLocked,
            tooltip: evolutionLocked ? _loc('DAGGERHEART.ITEMS.Feature.evolutionLocked') : null
        };

        context.featureActorResources = CONFIG.DH.RESOURCE.optionalResources;
        
        return context;
    }

    /** @this FeatureSheet */
    static #onAddPropertyToken() {
        const newTokens = foundry.utils.deepClone(this.item._source.system.tokens);
        this.item.update({ 'system.tokens': [...newTokens, { key: 'propertyName' }]});
    }

    /** @this FeatureSheet */
    static #onRemovePropertyToken(event) {
        const idx = event.target.closest('[data-idx]')?.dataset.idx;
        const newTokens = foundry.utils.deepClone(this.item._source.system.tokens);
        newTokens.splice(Number(idx), 1);
        this.item.update({ 'system.tokens': newTokens });
    }
}
