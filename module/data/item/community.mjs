import { getFeaturesHTMLData } from '../../helpers/utils.mjs';
import BaseDataItem from './base.mjs';

const fields = foundry.data.fields;

export default class DHCommunity extends BaseDataItem {
    static embedTemplate = 'systems/daggerheart/templates/components/card/community.hbs';

    /** @inheritDoc */
    static get metadata() {
        return foundry.utils.mergeObject(super.metadata, {
            label: 'TYPES.Item.community',
            type: 'community',
            hasDescription: true
        });
    }

    /** @inheritDoc */
    static defineSchema() {
        return {
            ...super.defineSchema(),
            features: new fields.ArrayField(new fields.DocumentUUIDField({ required: true, nullable: false, type: 'Item' })),
            /** An id or path to the journal page that has information for this community */
            loreReference: new fields.StringField({ required: true, blank: false, nullable: true })
        };
    }

    /* -------------------------------------------- */

    /**@override */
    static DEFAULT_ICON = 'systems/daggerheart/assets/icons/documents/items/village.svg';

    /** @inheritdoc */
    async getDescriptionData(config = {}, options = {}) {
        const showReferenceInline = config.type === 'sheet';
        const reference = (CONFIG.DH.lore.community[this.loreReference] ?? this.loreReference ?? '').replace(/\[\]/g, '');
        const label = _loc('DAGGERHEART.ITEMS.Base.viewReference');
        const referenceLink = showReferenceInline && reference?.includes('JournalEntry.') 
            ? `<p>@UUID[${reference}]{${label}}</p>` : '';

        const baseDescription = `${this.description}${referenceLink}`;
        const features = await getFeaturesHTMLData(this.features, options);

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
            description
        };
    }
}
