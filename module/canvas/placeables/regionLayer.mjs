export default class DhRegionLayer extends foundry.canvas.layers.RegionLayer {
    static prepareSceneControls() {
        const sc = foundry.applications.ui.SceneControls;
        const { tools, ...rest } = super.prepareSceneControls();

        return {
            ...rest,
            tools: {
                select: tools.select,
                templateMode: tools.templateMode,
                rectangle: tools.rectangle,
                circle: tools.circle,
                ellipse: tools.ellipse,
                cone: tools.cone,
                inFront: {
                    name: 'inFront',
                    order: 7,
                    title: 'CONTROLS.inFront',
                    icon: 'fa-solid fa-eye',
                    toolclip: {
                        src: 'toolclips/tools/measure-cone.webm',
                        heading: 'CONTROLS.inFront',
                        items: sc.buildToolclipItems(['create', 'move', 'edit', 'hide', 'delete', 'rotate']),
                    },
                },
                ring: { ...tools.ring, order: 8 },
                line: { ...tools.line, order: 9 },
                emanation: { ...tools.emanation, order: 10 },
                polygon: { ...tools.polygon, order: 11 },
                grid: { ...tools.grid, order: 12 },
                hole: { ...tools.hole, order: 13 },
                snap: { ...tools.snap, order: 14 },
                togglePalette: { ...tools.togglePalette, order: 15 },
                clear: { ...tools.clear, order: 16 },
            },
        };
    }

    /** @inheritDoc */
    _isCreationToolActive() {
        return this.active && (game.activeTool === 'inFront' || game.activeTool in foundry.data.BaseShapeData.TYPES);
    }

    _createDragShapeData(event) {
        const hole = ui.controls.controls[this.options.name].tools.hole?.active ?? false;
        if (game.activeTool === 'inFront') return { type: 'cone', x: 0, y: 0, radius: 0, angle: 180, hole };

        const shape = super._createDragShapeData(event);
        const token =
            shape?.type === 'emanation' && shape.base?.type === 'token'
                ? this.#findTokenInBounds(event.interactionData.origin)
                : null;
        if (token) {
            shape.base.width = token.width;
            shape.base.height = token.height;
            event.interactionData.origin = token.getCenterPoint();
        }
        return shape;
    }

    async placeRegion(data, options = {}) {
        const preConfirm = data => {
            const shape = data.document.shapes[0];
            const isEmanation = shape.type === 'emanation';
            if (isEmanation) {
                const token = this.#findTokenInBounds(shape.base.origin);
                if (!token) return options.preConfirm?.(data) ?? true;
                const shapeData = shape.toObject();
                data.document.updateSource({
                    shapes: [
                        {
                            ...shapeData,
                            base: {
                                ...shapeData.base,
                                height: token.height,
                                width: token.width,
                                x: token.x,
                                y: token.y,
                            },
                        },
                    ],
                });
            }

            return options?.preConfirm?.(data) ?? true;
        };

        return await super.placeRegion(data, { ...options, preConfirm });
    }

    /** Searches for token at origin point, returning null if there are no tokens or multiple overlapping tokens */
    #findTokenInBounds(origin) {
        const { x, y } = origin;
        const gridSize = canvas.grid.size;
        const inBounds = canvas.scene.tokens.filter(t => {
            return x.between(t.x, t.x + t.width * gridSize) && y.between(t.y, t.y + t.height * gridSize);
        });
        return inBounds.length === 1 ? inBounds[0] : null;
    }

    static getTemplateShape({ shapeType, angle, range, direction, hasHole } = {}) {
        const { line, rectangle, inFront, cone, circle, emanation } = CONFIG.DH.GENERAL.templateTypes;

        /* Length calculation */
        const { grid, distance } = CONFIG.Scene.documentClass.schema.fields.grid.fields;
        const sceneGridSize = canvas.scene?.grid.size ?? grid.size.initial;
        const sceneGridDistance = canvas.scene?.grid.distance ?? distance.getInitialValue();
        const dimensionConstant = sceneGridSize / sceneGridDistance;

        const settings = canvas.scene?.rangeSettings;
        const rangeNumber = Number(range);
        const length = (!Number.isNaN(rangeNumber) ? rangeNumber : settings ? settings[range] : 0) * dimensionConstant;
        /*----*/

        const shapeData = {
            ...canvas.mousePosition,
            type: shapeType,
            direction: direction ?? 0,
        };

        switch (shapeType) {
            case rectangle.id:
                shapeData.width = length;
                shapeData.height = length;
                break;
            case line.id:
                shapeData.length = length;
                shapeData.width = 5 * dimensionConstant;
                break;
            case cone.id:
                shapeData.angle = angle ?? CONFIG.MeasuredTemplate.defaults.angle;
                shapeData.radius = length;
                break;
            case inFront.id:
                shapeData.angle = '180';
                shapeData.radius = length;
                shapeData.type = cone.id;
                break;
            case circle.id:
                shapeData.radius = length;
                break;
            case emanation.id:
                shapeData.radius = length;
                shapeData.base = {
                    type: 'token',
                    x: 0,
                    y: 0,
                    width: 1,
                    height: 1,
                    shape: game.canvas.grid.isHexagonal ? CONST.TOKEN_SHAPES.ELLIPSE_1 : CONST.TOKEN_SHAPES.RECTANGLE_1,
                    hole: hasHole,
                };
                break;
        }

        return shapeData;
    }
}
