import BaseDataActor from './base.mjs';
import ForeignDocumentUUIDArrayField from '../fields/foreignDocumentUUIDArrayField.mjs';
import DHEnvironmentSettings from '../../applications/sheets-configs/environment-settings.mjs';
import { RefreshType, socketEvent } from '../../systemRegistration/socket.mjs';
import { fromUuids } from '../../helpers/utils.mjs';

export default class DhEnvironment extends BaseDataActor {
    scenes = new Set();

    static embedTemplate = 'systems/daggerheart/templates/components/actor-embed/environment.hbs';

    /**@override */
    static LOCALIZATION_PREFIXES = ['DAGGERHEART.ACTORS.Environment'];

    /**@inheritdoc */
    static get metadata() {
        return foundry.utils.mergeObject(super.metadata, {
            label: 'TYPES.Actor.environment',
            type: 'environment',
            settingSheet: DHEnvironmentSettings,
            hasResistances: false,
            hasAttribution: true,
        });
    }

    /**@inheritdoc */
    static defineSchema() {
        const fields = foundry.data.fields;
        return {
            ...super.defineSchema(),
            tier: new fields.NumberField({
                required: true,
                integer: true,
                choices: CONFIG.DH.GENERAL.tiers,
                initial: CONFIG.DH.GENERAL.tiers[1].id,
            }),
            type: new fields.StringField({ choices: CONFIG.DH.ACTOR.environmentTypes }),
            impulses: new fields.StringField(),
            difficulty: new fields.NumberField({ required: true, initial: 11, integer: true }),
            potentialAdversaries: new fields.TypedObjectField(
                new fields.SchemaField({
                    label: new fields.StringField(),
                    /* @todo replace with DocumentUUIDField, this type isn't good with compendium actors */
                    adversaries: new ForeignDocumentUUIDArrayField({ type: 'Actor' }),
                }),
            ),
            notes: new fields.HTMLField(),
        };
    }

    /* -------------------------------------------- */

    /**@inheritdoc */
    static DEFAULT_ICON = 'systems/daggerheart/assets/icons/documents/actors/forest.svg';

    /* -------------------------------------------- */

    get features() {
        return this.parent.items.filter(x => x.type === 'feature');
    }

    isItemValid(source) {
        return super.isItemValid(source) || source.type === 'feature';
    }

    _onUpdate(changes, options, userId) {
        super._onUpdate(changes, options, userId);
        for (const scene of this.scenes) {
            scene.render();
        }
    }

    _onDelete(options, userId) {
        super._onDelete(options, userId);
        for (const scene of this.scenes) {
            if (game.user.isActiveGM) {
                const newSceneEnvironments = scene.flags.daggerheart.sceneEnvironments.filter(
                    x => x !== this.parent.uuid,
                );
                scene.update({ 'flags.daggerheart.sceneEnvironments': newSceneEnvironments }).then(() => {
                    Hooks.callAll(socketEvent.Refresh, { refreshType: RefreshType.Scene });
                });
            }
        }
    }

    async _prepareEmbedContext(config, options) {
        const environmentTypes = CONFIG.DH.ACTOR.environmentTypes;

        // potential adversaries are strictly defined in our data, and do not match book format
        // get a consensus on what we should do, or accept that it will not match
        // Use source data since these are often compendium actors, which we really shouldn't use foreign document uuid for
        const groupSources = Object.values(this._source.potentialAdversaries ?? {});
        const adversaryGroups = await Promise.all(groupSources.map(async group =>
            `${group.label} (${(await fromUuids(group.adversaries)).map(a => a?.name).join(', ')})`,
        ));

        return {
            ...(await super._prepareEmbedContext(config, options)),
            type: _loc(environmentTypes[this.type]?.label),
            difficulty: this.difficulty || _loc('DAGGERHEART.ACTORS.Environment.Embed.special'),
            potentialAdversaries: adversaryGroups.join(', ') || _loc('DAGGERHEART.ACTORS.Environment.Embed.any'),
        };
    }
}
