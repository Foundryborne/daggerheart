import { tagifyElement } from '../../../helpers/utils.mjs';
import DHBaseItemSheet from '../api/base-item.mjs';

/** @import { DHFeature } from '../../../data/item/_module.mjs'; */

/** @extends {DHBaseItemSheet<DhItem<DHFeature>>} */
export default class FeatureSheet extends DHBaseItemSheet {
    constructor(options) {
        super(options);

        this.#loadAdversaryTags(); // Load tags without awaiting
    }

    async #loadAdversaryTags() {
        for (const pack of game.packs.filter(x => x.metadata.type === 'Actor')) {
            for (const index of await pack.getIndex({ fields: ['system.tags'] }))
                CONFIG.DH.TagManager.registerTags('adversary', index.system.tags);
        }

        for (const actor of game.actors) 
            CONFIG.DH.TagManager.registerTags('adversary', actor.system.tags);
    }

    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        classes: ['feature']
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
                CONFIG.DH.TagManager.fetchCategory('adversary'), 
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
        context.pools = this.document.system.pools.map(x => x.tagIdentifier);

        return context;
    }

    async #onUpdatePoolTags(options) {
        const document = this.document;
        const remaining = document.system.pools.filter(x => options.some(o => o.value === x.tagIdentifier));
        const newPools = options
            .filter(o => !document.system.pools.some(x => x.tagIdentifier === o.value))
            .map(x => ({ tagIdentifier: x.value }));

        await document.update({ 
            'system.pools': [...remaining, ...newPools]
        });
    }
}
