import { getIconVisibleActiveEffects } from '../../helpers/utils.mjs';
import { RefreshType } from '../../systemRegistration/socket.mjs';

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/**
 * A UI element which displays the Active Effects on a selected token.
 *
 * @extends ApplicationV2
 * @mixes HandlebarsApplication
 */

export default class DhEffectsDisplay extends HandlebarsApplicationMixin(ApplicationV2) {
    constructor(options = {}) {
        super(options);

        this.setupHooks();
    }

    /** @inheritDoc */
    static DEFAULT_OPTIONS = {
        id: 'effects-display',
        tag: 'div',
        classes: ['daggerheart', 'dh-style', 'effects-display'],
        window: {
            frame: false,
            positioned: false,
            resizable: false,
            minimizable: false,
        },
        actions: {},
    };

    /** @override */
    static PARTS = {
        resources: {
            root: true,
            template: 'systems/daggerheart/templates/ui/effects-display.hbs',
        },
    };

    /**
     * Debounce and slightly delayed request to re-render this panel. Necessary for situations where it is not possible
     * to properly wait for promises to resolve before refreshing the UI.
     */
    refresh = foundry.utils.debounce(this.render.bind(this), 50);

    get element() {
        return document.body.querySelector('.daggerheart.dh-style.effects-display');
    }

    get hidden() {
        return this.element.classList.contains('hidden');
    }

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);
        for (const element of this.element?.querySelectorAll('.effect-container a') ?? []) {
            element.addEventListener('click', e => this.#onClickEffect(e));
            element.addEventListener('contextmenu', e => this.#onClickEffect(e, -1));
        }
    }

    /** @override */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.effects = DhEffectsDisplay.getTokenEffects();

        return context;
    }

    static getTokenEffects = token => {
        const controlledTokens = canvas.tokens?.controlled ?? [];
        const actor = token
            ? token.actor
            : controlledTokens.length === 0
                ? !game.user.isGM
                    ? game.user.character
                    : null
                : controlledTokens[0]?.actor;
        return getIconVisibleActiveEffects(actor?.getActiveEffects() ?? []);
    };

    toggleHidden(token, focused) {
        if (!this.element) return;

        const effects = DhEffectsDisplay.getTokenEffects(focused ? token : null);
        this.element.hidden = effects.length === 0;

        Hooks.callAll(CONFIG.DH.HOOKS.effectDisplayToggle, this.element.hidden, token);

        this.render();
    }

    async #onClickEffect(event, delta = 1) {
        const element = event.target.closest('.effect-container');
        const effects = DhEffectsDisplay.getTokenEffects();
        const effect = effects.find(x => x.id === element.dataset.effectId);
        if (!effect || (delta >= 0 && !effect.system.stacking)) {
            return;
        }

        const maxValue = effect.system.stacking?.max ?? Infinity;
        const newValue = Math.clamp((effect.system.stacking?.value ?? 1) + delta, 0, maxValue);
        if (newValue > 0) {
            await effect.update({ 'system.stacking.value': newValue });
            this.render(); // may not be needed, but verify
        } else {
            await effect.delete();
        }
    }

    setupHooks() {
        Hooks.on('controlToken', this.toggleHidden.bind(this));
        Hooks.on(RefreshType.EffectsDisplay, this.toggleHidden.bind(this));
    }

    async close(options) {
        /* Opt out of Foundry's standard behavior of closing all application windows marked as UI when Escape is pressed */
        if (options.closeKey) return;

        Hooks.off('controlToken', this.toggleHidden);
        Hooks.off(RefreshType.EffectsDisplay, this.toggleHidden);
        return super.close(options);
    }

    async _onRender(context, options) {
        await super._onRender(context, options);

        this.element.hidden = context.effects.length === 0;
        if (options?.force) {
            document.getElementById('ui-right-column-1')?.appendChild(this.element);
        }

        ui.resources.handleOffset();
    }
}
