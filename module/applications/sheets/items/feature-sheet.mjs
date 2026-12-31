import { tagifyElement } from '../../../helpers/utils.mjs';
import DHBaseItemSheet from '../api/base-item.mjs';

/** @import { DHFeature } from '../../../data/item/_module.mjs'; */

/** @extends {DHBaseItemSheet<DhItem<DHFeature>>} */
export default class FeatureSheet extends DHBaseItemSheet {
    constructor(options) {
        super(options);

        game.system.tagManager.registerAllActorCategoryTags('adversary');
    }

    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        classes: ['feature'],
        actions: {
            addPropertyVariable: this.#onAddPropertyVariable,
            removePropertyVariable: this.#onRemovePropertyVariable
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

    /**@inheritdoc */
    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        const element = htmlElement.querySelector('.pool-tag-input');
        if (element) {
            tagifyElement(
                element, 
                game.system.tagManager.getCategory('adversary'), 
                this.#onUpdatePoolTags.bind(this)
            );
        }
    }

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
        context.pools = this.document.system.pools.map(x => x.tag);
        
        const actor = this.item.actor;
        context.showActorResources = !actor || actor.type === 'character' || this.item.system.actorResources?.size;
        context.showCharacterVariables = !actor || actor.type === 'character' || this.item.system.variables?.length;

        return context;
    }

    async #onUpdatePoolTags(options) {
        const document = this.document;
        const remaining = document.system.pools.filter(x => options.some(o => o.value === x.tag));
        const newPools = options
            .filter(o => !document.system.pools.some(x => x.tag === o.value))
            .map(x => ({ tag: x.value }));

        await document.update({ 
            'system.pools': [...remaining, ...newPools]
        });
    }
    
    /** @this FeatureSheet */
    static #onAddPropertyVariable() {
        const newVariables = foundry.utils.deepClone(this.item._source.system.variables);
        this.item.update({ 'system.variables': [...newVariables, { key: 'propertyName' }]});
    }

    /** @this FeatureSheet */
    static #onRemovePropertyVariable(event) {
        const idx = event.target.closest('[data-idx]')?.dataset.idx;
        const newVariables = foundry.utils.deepClone(this.item._source.system.variables);
        newVariables.splice(Number(idx), 1);
        this.item.update({ 'system.variables': newVariables });
    }
}
