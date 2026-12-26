import { getDocFromElement, evaluateFormula } from '../../../helpers/utils.mjs';
import { GMUpdateEvent, socketEvent } from '../../../systemRegistration/socket.mjs';
import DHApplicationMixin from './application-mixin.mjs';

const { ActorSheetV2 } = foundry.applications.sheets;

/** 
 * @import DHBaseActorSettings from './actor-setting.mjs';
 * @typedef {import('@client/applications/_types.mjs').ApplicationClickAction} ApplicationClickAction
 */

/**
 * A base actor sheet extending {@link ActorSheetV2} via {@link DHApplicationMixin}
 */
export default class DHBaseActorSheet extends DHApplicationMixin(ActorSheetV2) {
    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        classes: ['actor'],
        position: {
            width: 480
        },
        form: {
            submitOnChange: true
        },
        actions: {
            openSettings: DHBaseActorSheet.#openSettings,
            sendExpToChat: DHBaseActorSheet.#sendExpToChat,
            increaseActionUses: event => DHBaseActorSheet.#modifyActionUses(event, true),
            groupActionSelect: DHBaseActorSheet.#groupActionSelect,
            refreshFromCompendium: DHBaseActorSheet.#onRefreshFromCompendium
        },
        contextMenus: [
            {
                handler: DHBaseActorSheet.#getFeatureContextOptions,
                selector: '[data-item-uuid][data-type="feature"]',
                options: {
                    parentClassHooks: false,
                    fixed: true
                }
            }
        ],
        dragDrop: [
            { dragSelector: '.inventory-item[data-type="attack"]', dropSelector: null },
            { dragSelector: '.currency[data-currency] .drag-handle', dropSelector: null },
            // This exists in order to cancel a drag drop from happening. Implementation in _onDragStart()
            { dragSelector: '[draggable="true"] input[type=text], [draggable="true"] input[type=number]', dropSelector: null }
        ]
    };

    /* -------------------------------------------- */

    /**@type {typeof DHBaseActorSettings}*/
    #settingSheet;

    /**@returns {DHBaseActorSettings|null} */
    get settingSheet() {
        const SheetClass = this.document.metadata.settingSheet;
        return (this.#settingSheet ??= SheetClass ? new SheetClass({ document: this.document }) : null);
    }

    get isVisible() {
        const viewPermission = this.document.testUserPermission(game.user, this.options.viewPermission);
        const limitedOnly = this.document.testUserPermission(game.user, this.options.viewPermission, { exact: true });
        return limitedOnly ? this.document.metadata.hasLimitedView : viewPermission;
    }

    /** @inheritdoc */
    _getHeaderControls() {
        const controls = super._getHeaderControls();
        controls.push({
            icon: 'fa-solid fa-image',
            label: 'SIDEBAR.CharArt',
            action: 'showPortraitArtwork'
        });

        if (!this.actor.isToken && this.actor.refreshSourceUuid) {
            controls.push({
                label: _loc('DAGGERHEART.ITEMS.Base.Refresh.Title'),
                icon: 'fa-solid fa-arrow-rotate-left',
                action: 'refreshFromCompendium'
            });
        }

        return controls;
    }

    /* -------------------------------------------- */
    /*  Prepare Context                             */
    /* -------------------------------------------- */

    /**@inheritdoc */
    async _prepareContext(_options) {
        const context = await super._prepareContext(_options);
        context.isNPC = this.document.isNPC;
        context.isToken = this.document.isToken;
        context.useResourcePips = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.appearance
        ).useResourcePips;

        // Prepare inventory data
        if (this.document.metadata.hasInventory) {
            context.inventory = {
                currencies: {},
                sections: [
                    {
                        type: 'weapon',
                        title: 'TYPES.Item.weapon',
                        collection: this.document.itemTypes.weapon.sort((a, b) => a.sort - b.sort)
                    },
                    {
                        type: 'armor',
                        title: 'TYPES.Item.armor',
                        collection: this.document.itemTypes.armor.sort((a, b) => a.sort - b.sort)
                    },
                    {
                        type: 'consumable',
                        title: 'TYPES.Item.consumable',
                        collection: this.document.itemTypes.consumable.sort((a, b) => a.sort - b.sort)
                    },
                    {
                        type: 'loot',
                        title: 'TYPES.Item.loot',
                        collection: this.document.itemTypes.loot.sort((a, b) => a.sort - b.sort)
                    }
                ].map(v => ({ 
                    ...v, 
                    canCreate: context.editable,
                    isQuantifiable: !this.actor.metadata.unquantifiable.includes(v.type)
                }))
            };
            const { title, ...currencies } = game.settings.get(
                CONFIG.DH.id,
                CONFIG.DH.SETTINGS.gameSettings.Homebrew
            ).currency;
            for (const key in currencies) {
                context.inventory.currencies[key] = {
                    ...currencies[key],
                    field: context.systemFields.gold.fields[key],
                    value: context.source.system.gold[key]
                };
            }
            context.inventory.hasCurrency = Object.values(context.inventory.currencies).some(c => c.enabled);

            // Add loot sections for item categories that have a loot section
            // Move qualifying items to that section
            const lootSection = context.inventory.sections[3];
            const presentCategories = new Set(this.document.itemTypes.loot.map(l => l.system.category).filter(Boolean));
            for (const [key, data] of Object.entries(CONFIG.DH.ITEM.itemCategories)) {
                if (presentCategories.has(key) && data.sheetGroup) {
                    context.inventory.sections.push({
                        ...lootSection,
                        title: _loc(data.sheetGroup),
                        canCreate: false,
                        collection: lootSection.collection.filter(i => i.system.category === key)
                    });
                    lootSection.collection = lootSection.collection.filter(i => i.system.category !== key);
                }
            }

            // Set canCreate and 
        }

        return context;
    }

    /**@inheritdoc */
    async _preparePartContext(partId, context, options) {
        context = await super._preparePartContext(partId, context, options);
        switch (partId) {
            case 'effects':
                await this._prepareEffectsContext(context, options);
                break;
        }
        return context;
    }

    _configureRenderParts(options) {
        const parts = super._configureRenderParts(options);
        if (!this.document.metadata.hasLimitedView) return parts;

        if (this.document.testUserPermission(game.user, 'LIMITED', { exact: true })) return { limited: parts.limited };

        return Object.keys(parts).reduce((acc, key) => {
            if (key !== 'limited') acc[key] = parts[key];

            return acc;
        }, {});
    }

    /** @inheritDoc */
    async _onRender(context, options) {
        await super._onRender(context, options);

        if (
            this.document.metadata.hasLimitedView &&
            this.document.testUserPermission(game.user, 'LIMITED', { exact: true })
        ) {
            this.element.classList = `${this.element.classList} limited`;
        }
    }

    /**@inheritdoc */
    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        htmlElement.querySelector('.portrait > img, img.profile')
            ?.addEventListener('contextmenu', DHBaseActorSheet.#onDisplayPortraitArtwork.bind(this));

        htmlElement.querySelectorAll('.inventory-item-quantity').forEach(element => {
            element.addEventListener('change', this.updateItemQuantity.bind(this));
            element.addEventListener('click', e => e.stopPropagation());
        });
        htmlElement.querySelectorAll('.item-button .action-uses-button').forEach(element => {
            element.addEventListener('contextmenu', DHBaseActorSheet.#modifyActionUses);
        });
    }

    /** @inheritdoc */
    _prepareEffectsContext(context, options) {
        super._prepareEffectsContext(context, options);

        // Filter out effects from unequipped gear
        context.effects.inactives = context.effects.inactives.filter(({ effect, isSuppressed }) =>
            !isSuppressed || !effect.transfer || effect.parent?.system.equipped !== false
        );
    }

    /** Add support for input content editables */
    _toggleDisabled(disabled) {
        super._toggleDisabled(disabled);
        const form = this.form;
        for (const element of form.querySelectorAll('.input[contenteditable]')) {
            element.classList.toggle('disabled', disabled);
        }
    }

    /* -------------------------------------------- */
    /*  Context Menu                                */
    /* -------------------------------------------- */

    /**
     * Get the set of ContextMenu options for Features.
     * @returns {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} - The Array of context options passed to the ContextMenu instance
     * @this {DHBaseActorSheet}
     * @protected
     */
    static #getFeatureContextOptions() {
        return this._getContextMenuCommonOptions.call(this, { usable: true, toChat: true });
    }

    /**
     * Get the set of ContextMenu options for the base attack.
     * @returns {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} - The Array of context options passed to the ContextMenu instance
     * @this {CharacterSheet}
     * @protected
     */
    static getBaseAttackContextOptions() {
        /**@type {import('@client/applications/ux/context-menu.mjs').ContextMenuEntry[]} */
        return [
            {
                label: 'DAGGERHEART.CONFIG.RollTypes.attack.name',
                icon: 'fa-solid fa-burst',
                onClick: async (event, target) => (await getDocFromElement(target)).use(event)
            },
            {
                label: 'DAGGERHEART.GENERAL.damage',
                icon: 'fa-solid fa-explosion',
                onClick: async (event, target) => {
                    const doc = await getDocFromElement(target),
                        action = doc?.system?.attack ?? doc;
                    const config = await action.prepareConfig(event);
                    config.costs = [];
                    config.roll = null;
                    config.hasRoll = false;
                    return action && action.workflow.get('damage').execute(config, null, true);
                }
            },
            {
                label: 'DAGGERHEART.APPLICATIONS.ContextMenu.sendToChat',
                icon: 'fa-solid fa-message',
                onClick: async (_, target) => (await getDocFromElement(target)).toChat(this.document.uuid)
            }
        ];
    }

    /* -------------------------------------------- */
    /*  Application Listener Actions                */
    /* -------------------------------------------- */

    static #onDisplayPortraitArtwork() {
        const { ImagePopout } = foundry.applications.apps;
        const {img, name, uuid} = this.document;
        new ImagePopout({src: img, uuid, window: {title: name}}).render({force: true});
    }

    async updateItemQuantity(event) {
        const item = await getDocFromElement(event.currentTarget);
        await item?.update({ 'system.quantity': event.currentTarget.value });
    }

    /* -------------------------------------------- */
    /*  Application Clicks Actions                  */
    /* -------------------------------------------- */

    /**
     * Open the Actor Setting Sheet
     * @type {ApplicationClickAction}
     */
    static async #openSettings() {
        await this.settingSheet.render({ force: true });
    }

    /**
     * Send Experience to Chat
     * @type {ApplicationClickAction}
     */
    static async #sendExpToChat(_, button) {
        const experience = this.document.system.experiences[button.dataset.id];
        const cls = getDocumentClass('ChatMessage');

        const systemData = {
            actor: { name: this.actor.name, img: this.actor.img },
            author: game.users.get(game.user.id),
            action: {
                name: `${experience.name} ${experience.value.signedString()}`,
                img: '/icons/sundries/misc/admission-ticket-blue.webp'
            },
            itemOrigin: {
                name: game.i18n.localize('DAGGERHEART.GENERAL.Experience.single')
            },
            description: experience.description
        };

        const msg = {
            user: game.user.id,
            content: await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/chat/action.hbs',
                systemData
            ),
            speaker: cls.getSpeaker(),
            flags: {
                daggerheart: {
                    cssClass: 'dh-chat-message dh-style'
                }
            }
        };

        cls.create(msg);
    }

    /**
     *
     */
    static async #modifyActionUses(event, increase) {
        event.stopPropagation();
        event.preventDefault();
        const actionId = event.target.dataset.itemUuid;
        const action = await foundry.utils.fromUuid(actionId);

        const newValue = (action.uses.value ?? 0) + (increase ? 1 : -1);
        const maxUses = !action.uses.max ? 0 : 
            evaluateFormula(action.uses.max, { rollData: action.getRollData() });    

        await action.update({ 'uses.value': Math.min(Math.max(newValue, 0), maxUses) });
    }

    static async #groupActionSelect(event, button) {
        const action = await fromUuid(button.dataset.itemUuid);
        action.use(event, { groupAction: { forceSelect: true }});
    }

    /** @this DHBaseActorSheet */
    static async #onRefreshFromCompendium() {
        const refresh = await foundry.applications.api.DialogV2.confirm({
            window: {
                title: _loc('DAGGERHEART.ITEMS.Base.Refresh.Title')
            },
            content: _loc('DAGGERHEART.ITEMS.Base.Refresh.AreYouSure')
        });
        if (refresh) {
            this.document.refreshFromCompendium();
        }
    }

    /* -------------------------------------------- */
    /*  Application Drag/Drop                       */
    /* -------------------------------------------- */

    async _onDrop(event) {
        event.stopPropagation();
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
        if (data.type === 'Currency' && ['character', 'party'].includes(this.document.type)) {
            const originActor = await foundry.utils.fromUuid(data.originActor);
            if (!originActor || originActor.uuid === this.document.uuid) return;
            
            // Check if we can transfer here first, or if the actor type permits it otherwise
            const canTransferHere = 
                (this.document.isOwner || this.document.metadata.transferrableWithoutOwner) &&
                (originActor.isOwner || originActor.metadata.transferrableWithoutOwner);
            const requiresGM = !(originActor.isOwner && this.document.isOwner);
            if (!canTransferHere) {
                return ui.notifications.error(
                    game.i18n.format('DAGGERHEART.UI.Notifications.lackingItemTransferPermission', {
                        user: game.user.name,
                        target: this.document.name
                    })
                );
            } else if (requiresGM && !game.users.activeGM) {
                return ui.notifications.error(_loc('DAGGERHEART.UI.Notifications.gmRequired'));
            }
            
            const currency = data.currency;
            const quantity = await game.system.api.applications.dialogs.ItemTransferDialog.configure({
                originActor,
                targetActor: this.document,
                currency
            });
            if (quantity) {
                const newOriginValue = Math.max(0, originActor.system.gold[currency] - quantity);
                const newTargetValue = this.document.system.gold[currency] + quantity;
                if (requiresGM && !game.users.activeGM) {
                    // The GM might have gone offline by the time the option was chosen
                    ui.notifications.warn(_loc('DAGGERHEART.UI.Notifications.gmRequired'));
                } else if (!requiresGM) {
                    originActor.update({ [`system.gold.${currency}`]: newOriginValue });
                    this.document.update({ [`system.gold.${currency}`]: newTargetValue });
                } else {
                    game.socket.emit(`system.${CONFIG.DH.id}`, {
                        action: socketEvent.GMUpdate,
                        data: {
                            action: GMUpdateEvent.UpdateDocument,
                            data: { [`system.gold.${currency}`]: newOriginValue },
                            uuid: originActor.uuid
                        }
                    });
                    game.socket.emit(`system.${CONFIG.DH.id}`, {
                        action: socketEvent.GMUpdate,
                        data: {
                            action: GMUpdateEvent.UpdateDocument,
                            data: { [`system.gold.${currency}`]: newTargetValue },
                            uuid: this.document.uuid
                        }
                    });
                }
            }
            return;
        }

        return super._onDrop(event);
    }

    async _onDropItem(event, item) {
        const data = foundry.applications.ux.TextEditor.implementation.getDragEventData(event);
        const targetActor = this.document;
        const originActor = item.actor;
        if (!originActor || originActor.uuid === this.document.uuid || !this.document.metadata.hasInventory) {
            return super._onDropItem(event, item);
        }

        if (item.metadata.isInventoryItem) {
            const needsOwner = !targetActor.metadata.transferrableWithoutOwner;
            if (!targetActor.isOwner && needsOwner) {
                return ui.notifications.error(
                    game.i18n.format('DAGGERHEART.UI.Notifications.lackingItemTransferPermission', {
                        user: game.user.name,
                        target: this.document.name
                    })
                );
            }

            // Perform the actual transfer, showing a dialog when doing it
            const availableQuantity = Math.max(1, item.system.quantity);
            const actorItem = originActor.items.get(data.originId) ?? item;
            if (availableQuantity > 1) {
                const quantityTransferred = await game.system.api.applications.dialogs.ItemTransferDialog.configure({
                    item,
                    targetActor: this.document
                });
                if (quantityTransferred) {
                    return targetActor.transferItem({ item: actorItem, quantity: quantityTransferred });
                }
            } else {
                return targetActor.transferItem({ item: actorItem, quantity: availableQuantity });
            }
        }
    }

    /**
     * On dragStart on the item.
     * @param {DragEvent} event - The drag event
     */
    async _onDragStart(event) {
        // If the target is an input element, stop the dragdrop. This may be a resource inside a draggable
        // This relies on a dragdrop selector being registered for inputs specifically
        if (event.target.tagName === 'INPUT' && ['number', 'text'].includes(event.target.type)) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }

        // Handle drag/dropping currencies
        const currencyEl = event.currentTarget.closest('.currency[data-currency]');
        if (currencyEl) {
            const currency = currencyEl.dataset.currency;
            const data = { type: 'Currency', currency, originActor: this.document.uuid };
            event.dataTransfer.setData('text/plain', JSON.stringify(data));
            return;
        }

        // Handle drag/dropping attacks
        const attackItem = event.currentTarget.closest('.inventory-item[data-type="attack"]');
        if (attackItem) {
            const attackData = {
                type: 'Attack',
                actorUuid: this.document.uuid,
                name: this.document.system.attack.name,
                img: this.document.system.attack.img,
                fromInternal: true
            };
            event.dataTransfer.setData('text/plain', JSON.stringify(attackData));
            const bounds = attackItem.getBoundingClientRect();
            event.dataTransfer.setDragImage(attackItem, event.clientX - bounds.left, event.clientY - bounds.top);
            return;
        }

        const item = await getDocFromElement(event.target);
        if (item) {
            const inventoryItem = event.currentTarget.closest('.inventory-item-header, .inventory-item');
            const dragData = {
                ...item.toDragData(),
                originActor: this.document.uuid,
                originId: item.id
            };
            event.dataTransfer.setData('text/plain', JSON.stringify(dragData));
            if (inventoryItem) {
                const bounds = inventoryItem.getBoundingClientRect();
                event.dataTransfer.setDragImage(inventoryItem, event.clientX - bounds.left, event.clientY - bounds.top);
            }
            return;
        }

        super._onDragStart(event);
    }
}
