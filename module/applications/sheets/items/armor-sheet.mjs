import DHBaseItemSheet from '../api/base-item.mjs';
import ItemAttachmentSheet from '../api/item-attachment-sheet.mjs';

/** @import { DHArmor } from '../../../data/item/_module.mjs'; */

/** @extends {DHBaseItemSheet<DhItem<DHArmor>>} */
export default class ArmorSheet extends ItemAttachmentSheet(DHBaseItemSheet) {
    /**@inheritdoc */
    static DEFAULT_OPTIONS = {
        classes: ['armor'],
        tagifyConfigs: [
            {
                selector: '.features-input',
                options: async () => {
                    const options = CONFIG.DH.ITEM.orderedArmorFeatures();
                    const TextEditor = foundry.applications.ux.TextEditor;
                    for (const option of options) {
                        // Descriptions may use Lookup's with fallback values, which we want to show
                        option.description = await TextEditor.enrichHTML(_loc(option.description));
                    }
                    return options;
                },
                callback: ArmorSheet.#onFeatureSelect,
            },
        ],
    };

    /** @inheritdoc */
    static PARTS = {
        header: { template: 'systems/daggerheart/templates/sheets/items/armor/header.hbs' },
        tabs: { template: 'systems/daggerheart/templates/sheets/global/tabs/tab-navigation.hbs' },
        description: {
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-description.hbs',
            scrollable: ['.description-section'],
        },
        actions: {
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-actions.hbs',
            scrollable: [''],
        },
        settings: {
            template: 'systems/daggerheart/templates/sheets/items/armor/settings.hbs',
            scrollable: [''],
        },
        effects: {
            template: 'systems/daggerheart/templates/sheets/global/tabs/tab-effects.hbs',
            scrollable: [''],
        },
    };

    /**@inheritdoc */
    async _preparePartContext(partId, context) {
        await super._preparePartContext(partId, context);

        switch (partId) {
            case 'settings':
                context.features = Object.keys(this.document.system.itemFeatures);
                break;
        }

        return context;
    }

    async updateArmorEffect(event) {
        const value = Number.parseInt(event.target.value);
        const armorEffect = this.document.system.armorEffect;
        if (Number.isNaN(value) || !armorEffect) return;

        await armorEffect.system.armorChange.updateArmorMax(value);
        this.render();
    }

    /**
     * Callback function used by `tagifyElement`.
     * @param {Array<Object>} selectedOptions - The currently selected tag objects.
     */
    static async #onFeatureSelect(selectedOptions) {
        const document = this.document;
        const selectedFeatures = selectedOptions.map(x => x.value);
        const toRemove = Object.keys(document.system.itemFeatures).filter(f => !selectedFeatures.includes(f));
        const toAdd = selectedFeatures.filter(f => !(f in document.system.itemFeatures));
        await document.update({
            'system.itemFeatures': {
                ...Object.fromEntries(toAdd.map(f => [f, { value: f }])),
                ...Object.fromEntries(toRemove.map(f => [f, _del])),
            },
        });
    }
}
