export default class DhActorDirectory extends foundry.applications.sidebar.tabs.ActorDirectory {
    static DEFAULT_OPTIONS = {
        renderUpdateKeys: ['system.levelData.level.current', 'system.partner', 'system.tier', 'system.type']
    };

    static _entryPartial = 'systems/daggerheart/templates/ui/sidebar/actor-document-partial.hbs';

    async _prepareDirectoryContext(context, options) {
        await super._prepareDirectoryContext(context, options);
        const adversaryTypes = CONFIG.DH.ACTOR.allAdversaryTypes();
        const environmentTypes = CONFIG.DH.ACTOR.environmentTypes;
        context.getTypeLabel = document => {
            return document.type === 'adversary'
                ? game.i18n.localize(adversaryTypes[document.system.type]?.label ?? 'TYPES.Actor.adversary')
                : document.type === 'environment'
                    ? game.i18n.localize(environmentTypes[document.system.type]?.label ?? 'TYPES.Actor.environment')
                    : null;
        };
    }

    _prepareDuplicateData(document) {
        const data = super._prepareDuplicateData(document);
        if (document.prototypeToken.name === document.name)
            data.prototypeToken = foundry.utils.mergeObject(data.prototypeToken ?? {}, { name: data.name });

        return data;
    }

    /** @inheritDoc */
    _onDragStart(event) {
        let actor;
        const { entryId } = event.currentTarget.dataset;
        if (entryId) {
            actor = this.collection.get(entryId);
            if (!actor?.visible) return false;
        }
        super._onDragStart(event);

        // Create the drag preview.
        if (actor && canvas.ready) {
            const img = event.currentTarget.querySelector('img');
            const pt = actor.prototypeToken;
            const usesSize = actor.system.metadata.usesSize;
            const tokenSizes = game.system.settings.homebrew.tokenSizes;
            const width = usesSize ? tokenSizes[actor.system.size] : pt.width;
            const height = usesSize ? tokenSizes[actor.system.size] : pt.height;

            const w = width * canvas.dimensions.size * Math.abs(pt.texture.scaleX) * canvas.stage.scale.x;
            const h = height * canvas.dimensions.size * Math.abs(pt.texture.scaleY) * canvas.stage.scale.y;
            const preview = foundry.applications.ux.DragDrop.implementation.createDragImage(img, w, h);
            event.dataTransfer.setDragImage(preview, w / 2, h / 2);
        }
    }

    /**
     * Work around foundry core bug. Remove when https://github.com/foundryvtt/foundryvtt/issues/14954 is fixed and bump min version
     * @inheritdoc
     */
    async _createDroppedFolderDocuments(folder, documents) {
        if (folder.pack) {
            const pack = game.packs.get(folder.pack);
            if (pack) documents = await pack.getDocuments({ _id__in: documents.map(d => d._id) });
        }
        try {
            const transformed = documents.map(d => game.actors.fromCompendium(d, { keepId: true }));
            const pack = this.collection.collection;
            if ('createOrReplaceDocuments' in this.documentClass) {
                await this.documentClass.createOrReplaceDocuments(transformed, { pack, preserve: ['ownership'] });
            } else {
                await this.documentClass.createDocuments(transformed, { pack, keepId: true });
            }

        } catch(err) {
            ui.notifications.error(err.message);
            throw err;
        }
    }

    _getEntryContextOptions() {
        const options = super._getEntryContextOptions();
        options.push(
            {
                label: 'DAGGERHEART.UI.Sidebar.actorDirectory.duplicateToNewTier',
                icon: `<i class="fa-solid fa-arrow-trend-up" inert></i>`,
                visible: li => {
                    const actor = game.actors.get(li.dataset.entryId);
                    return actor?.type === 'adversary' && actor.system.type !== 'social';
                },
                callback: async li => {
                    const actor = game.actors.get(li.dataset.entryId);
                    if (!actor) throw new Error('Unexpected missing actor');

                    const tiers = [1, 2, 3, 4].filter(t => t !== actor.system.tier);
                    const content = document.createElement('div');
                    const select = document.createElement('select');
                    select.name = 'tier';
                    select.append(
                        ...tiers.map(t => {
                            const option = document.createElement('option');
                            option.value = t;
                            option.textContent = game.i18n.localize(`DAGGERHEART.GENERAL.Tiers.${t}`);
                            return option;
                        })
                    );
                    content.append(select);

                    const tier = await foundry.applications.api.Dialog.input({
                        classes: ['dh-style', 'dialog'],
                        window: { title: 'DAGGERHEART.UI.Sidebar.actorDirectory.pickTierTitle' },
                        content,
                        ok: {
                            label: 'DAGGERHEART.UI.Sidebar.actorDirectory.createAdversary',
                            callback: (event, button, dialog) => Number(button.form.elements.tier.value)
                        }
                    });

                    if (tier === actor.system.tier) {
                        ui.notifications.warn('This actor is already at this tier');
                    } else if (tier) {
                        const source = actor.system.adjustForTier(tier);
                        await Actor.create(source);
                        ui.notifications.info(`Tier ${tier} ${actor.name} created`);
                    }
                }
            },
            {
                label: 'DAGGERHEART.UI.Sidebar.actorDirectory.activateParty',
                icon: `<i class="fa-regular fa-square"></i>`,
                visible: li => {
                    const actor = game.actors.get(li.dataset.entryId);
                    return actor && actor.type === 'party' && !actor.system.active;
                },
                callback: async li => {
                    const actor = game.actors.get(li.dataset.entryId);
                    if (!actor) throw new Error('Unexpected missing actor');

                    await game.settings.set(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.ActiveParty, actor.id);
                    ui.actors.render();
                }
            }
        );

        return options;
    }
}
