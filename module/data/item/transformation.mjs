import BaseDataItem from './base.mjs';
import { fromUuids, getFeaturesHTMLData } from '../../helpers/utils.mjs';

export default class DHTransformation extends BaseDataItem {
    static embedTemplate = 'systems/daggerheart/templates/components/card/transformation.hbs';

    /** @inheritDoc */
    static get metadata() {
        return foundry.utils.mergeObject(super.metadata, {
            label: 'TYPES.Item.transformation',
            type: 'transformation',
            hasDescription: true
        });
    }

    /** @inheritDoc */
    static defineSchema() {
        const fields = foundry.data.fields;
        return {
            ...super.defineSchema(),
            features: new fields.ArrayField(new fields.DocumentUUIDField({ required: true, nullable: false })),
            questions: new fields.HTMLField(),
            /** An id or path to the journal page that has the full description for this ancestry */
            loreReference: new fields.StringField({ required: true, blank: false, nullable: true })
        };
    }

    /* -------------------------------------------- */

    /**@override */
    static DEFAULT_ICON = 'systems/daggerheart/assets/icons/documents/items/vampire-dracula.svg';

    /* -------------------------------------------- */

    /** @inheritdoc */
    async getDescriptionData(config = {}, options = {}) {
        const showReferenceInline = config.type === 'sheet';
        const reference = (CONFIG.DH.lore.transformation[this.loreReference] ?? this.loreReference ?? '').replace(/\[\]/g, '');
        const label = _loc('DAGGERHEART.ITEMS.Base.viewReference');
        const referenceLink = showReferenceInline && reference?.includes('JournalEntry.')
            ? `<p>@UUID[${reference}]{${label}}</p>` : '';

        const baseDescription = `${this.description}${referenceLink}`
        const features = await getFeaturesHTMLData(await fromUuids(this._source.features), options);
        if (!features.length) return { prefix: null, value: baseDescription, suffix: null };
        
        const suffix = await foundry.applications.handlebars.renderTemplate(
            'systems/daggerheart/templates/sheets/items/description.hbs',
            { features }
        );

        return { prefix: null, value: baseDescription, suffix };
    }

    /** @inheritdoc */
    async _prepareEmbedContext(config = {}, options = {}) {
        const description = await this.getEnrichedDescription({ gmNotes: false, type: 'embed' }, options);
        return {
            item: this.parent,
            description,
            type: _loc('TYPES.Item.transformation')
        };
    }
}