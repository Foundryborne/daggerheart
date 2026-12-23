import { emitGMCreate } from '../../systemRegistration/socket.mjs';

export default class DhBaseChatData extends foundry.abstract.TypeDataModel {
    get isAuthor() {
        return this.parent?.isAuthor;
    }

    get author() {
        return this.parent?.author;
    }

    get speaker() {
        return this.parent?.speaker;
    }

    get speakerActor() {
        return this.parent?.speakerActor;
    }

    addChatListeners(html) {
        for (const element of html.querySelectorAll('.action-areas')) {
            element.addEventListener('click', this.onCreateAreas.bind(this));
        }
    }

    async onCreateAreas(event) {
        const createArea = async selectedArea => {
            const effects = selectedArea.effects.map(effect => this.action.item.effects.get(effect).uuid);
            const { shape: shapeType, size: range, hasHole } = selectedArea;
            const shapeData = CONFIG.Canvas.layers.regions.layerClass.getTemplateShape({
                shapeType,
                range,
                hasHole,
            });

            const scene = game.scenes.get(game.user.viewedScene);
            const level = scene.levels.find(x => x.isView);

            const regionData = {
                name: selectedArea.name,
                levels: level ? [level.id] : [],
                shapes: [shapeData],
                restriction: { enabled: false, type: 'move', priority: 0 },
                behaviors:
                    effects.length > 0
                        ? [
                            {
                                name: _loc('TYPES.RegionBehavior.applyActiveEffect'),
                                type: 'applyActiveEffect',
                                system: {
                                    effects: effects,
                                },
                            },
                        ]
                        : [],
                displayMeasurements: true,
                locked: false,
                ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
                visibility: CONST.REGION_VISIBILITY.ALWAYS,
            };
            const placeRegion = data => {
                canvas.regions.placeRegion(data, {
                    create: true,
                    attachToToken: selectedArea.type === CONFIG.DH.ACTIONS.areaTypes.attached.id,
                });
            };

            // Regions with effects must be placed by the GM
            if (effects.length > 0 && !game.user.isGM) {
                if (!game.users.activeGM)
                    return ui.notifications.error(
                        _loc('DAGGERHEART.UI.Notifications.behaviorRegionRequiresGM'),
                    );

                const region = await canvas.regions.placeRegion(regionData, { create: false });
                emitGMCreate('Region', placeRegion, region, scene.id);
            } else {
                placeRegion(regionData);
            }
        };

        if (this.action.areas.length === 1) createArea(this.action.areas[0]);
        else if (this.action.areas.length > 1) {
            new foundry.applications.ux.ContextMenu.implementation(
                event.target,
                '.action-areas',
                this.action.areas.map(area => ({
                    label: area.name,
                    onClick: () => createArea(area),
                })),
                {
                    jQuery: false,
                    fixed: true,
                },
            );

            CONFIG.ux.ContextMenu.triggerContextMenu(event, '.action-areas');
        }
    }
}