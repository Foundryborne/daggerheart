import { getAllResources } from '../../helpers/utils.mjs';

/** @import DHRoll from '../../dice/dhRoll.mjs'; */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export default class D20RollDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    /**
     * @param {DHRoll} roll 
     * @param {MoveContext} config 
     * @param {object} options 
     */
    constructor(roll, config = {}, options = {}) {
        super(options);
        this.roll = roll;
        this.config = config;
        this.originalActionType = config.actionType;
        this.selectedEffects = this.config.bonusEffects;
    }

    static DEFAULT_OPTIONS = {
        tag: 'form',
        // id: 'roll-selection',
        classes: ['daggerheart', 'dialog', 'dh-style', 'views', 'roll-selection'],
        position: {
            width: 'auto'
        },
        window: {
            icon: 'fa-solid fa-dice'
        },
        actions: {
            updateIsAdvantage: this.#onUpdateIsAdvantage,
            selectExperience: this.#onSelectExperience,
            toggleReaction: this.#onToggleReaction,
            toggleSelectedEffect: this.#onToggleSelectedEffect,
            submitRoll: this.#onSubmitRoll
        },
        form: {
            handler: this.updateRollConfiguration,
            submitOnChange: true,
            submitOnClose: false
        }
    };

    get title() {
        const baseTitle = [this.config.title, this.actor?.name].filter(Boolean).join(': ')
        return baseTitle || (this.config.roll?.fateType ? _loc('DAGGERHEART.GENERAL.fateRoll') : _loc('DAGGERHEART.GENERAL.Roll.basic'));
    }

    get actor() {
        return this.config.actor ?? null;
    }

    get item() {
        return this.config.item ?? null;
    }

    get action() {
        return this.config.action ?? null;
    }

    /** @override */
    static PARTS = {
        header: {
            id: 'header',
            template: 'systems/daggerheart/templates/dialogs/dice-roll/header.hbs'
        },
        rollSelection: {
            id: 'rollSelection',
            template: 'systems/daggerheart/templates/dialogs/dice-roll/rollSelection.hbs'
        }
    };

    async _prepareContext(_options) {
        // Re-initialize if required first, then get the roll data
        await this.config.initialize();
        const rollData = this.config.getRollData();

        const context = await super._prepareContext(_options);
        context.rollConfig = this.config;
        context.rollData = rollData;
        context.hasRoll = !!this.config.hasRoll;
        context.canRoll = true;
        context.selectedMessageMode = this.config.selectedMessageMode ?? game.settings.get('core', 'messageMode');
        context.rollModes = Object.entries(CONFIG.ChatMessage.modes).map(([action, { label, icon }]) => ({
            action,
            label,
            icon
        }));

        context.hasSelectedEffects = Boolean(this.selectedEffects.size);
        context.selectedEffects = this.selectedEffects;

        if (this.config.costs.length) {
            // todo: move label construction to config
            context.costs = this.config.costs.map(x => ({
                ...x,
                label: x.itemId 
                    ? this.actor.items.get(x.itemId).name
                    : x.isTag 
                        ? this.config.actor.system.tags[x.key]?.label
                        : _loc(getAllResources()[x.key].label)
            }));
            context.canRoll = this.config.testSufficientResources();
        }
        if (this.config.uses?.max) {
            context.uses = this.config.uses;
            context.canRoll &&= this.config.testSufficientUses();
        }
        if (this.roll) {
            context.roll = this.roll;
            context.rollType = this.roll?.constructor.name;
            context.rallyDie = this.roll.rallyChoices;

            const experiences = rollData.experiences;
            context.experiences = Object.keys(experiences).map(id => ({
                id,
                ...experiences[id]
            }));

            context.selectedExperiences = this.config.experiences;
            context.advantage = this.config.roll?.advantage;
            context.disadvantage = this.config.roll?.disadvantage;
            context.diceOptions = CONFIG.DH.GENERAL.diceTypes;
            context.dieFaces = CONFIG.DH.GENERAL.dieFaces.reduce((acc, face) => {
                acc[face] = `d${face}`;
                return acc;
            }, {});
            context.isLite = this.config.roll?.lite;
            context.extraFormula = this.config.extraFormula;
            context.formula = this.roll.constructFormula(this.config);
            if (this.actor?.system?.traits) context.abilities = this.getTraitModifiers();

            context.showReaction = !this.config.skips?.reaction && context.rollType !== 'FateRoll';
            context.isReaction = this.config.actionType === 'reaction';
        }

        return context;
    }

    /** @inheritdoc */
    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        for (const element of htmlElement.querySelectorAll('select[data-change-die]')) {
            element.addEventListener('change', event => {
                this.#onChangeDie(event, element);
            });
        }
    }

    getTraitModifiers() {
        return Object.values(CONFIG.DH.ACTOR.traits).map(a => ({
            id: a.id,
            label: `${game.i18n.localize(a.label)} (${this.actor.system.traits[a.id]?.value.signedString() ?? 0})`
        }));
    }

    static async updateRollConfiguration(_event, _, formData) {
        const { ...rest } = foundry.utils.expandObject(formData.object);

        this.config.selectedMessageMode = rest.selectedMessageMode;

        if (this.config.costs) {
            this.config.costs = foundry.utils.mergeObject(this.config.costs, rest.costs);
        }
        if (this.config.uses) this.config.uses = foundry.utils.mergeObject(this.config.uses, rest.uses);
        if (rest.roll?.dice) {
            this.roll = foundry.utils.mergeObject(this.roll, rest.roll.dice);
        }
        if (rest.hasOwnProperty('trait')) {
            // Get previous should-be title to check against
            const previousTrait = this.config.roll.trait;
            const previousTraitTitle = _loc('DAGGERHEART.UI.Chat.dualityRoll.abilityCheckTitle', {
                ability: _loc(CONFIG.DH.ACTOR.traits[previousTrait]?.label)
            });

            this.config.roll.trait = rest.trait;
            if (!this.config.source.item && this.config.roll.trait && this.config.title === previousTraitTitle) {
                this.config.title = _loc('DAGGERHEART.UI.Chat.dualityRoll.abilityCheckTitle', {
                    ability: _loc(CONFIG.DH.ACTOR.traits[this.config.roll.trait]?.label)
                });
            }
        }
        this.config.extraFormula = rest.extraFormula;
        this.render();
    }

    /** @this D20RollDialog */
    static #onUpdateIsAdvantage(_, button) {
        const advantage = Number(button.dataset.advantage);
        this.advantage = advantage === 1;
        this.disadvantage = advantage === -1;

        this.config.roll.advantage = this.config.roll.advantage === advantage ? 0 : advantage;
        if (this.config.roll.advantage === 0) return this.render();

        const rollData = this.config.getRollData();
        const defaultFaces =
            this.config.roll.advantage === 1
                ? rollData.rules.roll?.defaultAdvantageDice
                : rollData.rules.roll?.defaultDisadvantageDice;
        const faces = Number.parseInt(defaultFaces);
        this.roll.advantageFaces = Number.isNaN(faces) ? this.roll.advantageFaces : faces;

        this.render();
    }

    /** @this D20RollDialog */
    static #onSelectExperience(_, button) {
        const rollData = this.config.getRollData();
        this.config.experiences =
            this.config.experiences.indexOf(button.dataset.key) > -1
                ? this.config.experiences.filter(x => x !== button.dataset.key)
                : [...this.config.experiences, button.dataset.key];
        this.config.costs =
            this.config.costs.indexOf(this.config.costs.find(c => c.extKey === button.dataset.key)) > -1
                ? this.config.costs.filter(x => x.extKey !== button.dataset.key)
                : [
                    ...this.config.costs,
                    {
                        extKey: button.dataset.key,
                        key: this.config?.actor?.isNPC ? 'fear' : 'hope',
                        value: 1,
                        name: rollData.experiences[button.dataset.key]?.name
                    }
                ];
        this.render();
    }

    /** @this D20RollDialog */
    static #onToggleReaction() {
        if (this.config.roll) {
            const overrideType = this.originalActionType === 'reaction' ? 'trait' : 'reaction';
            this.config.actionType = 
                this.config.actionType === this.originalActionType ? overrideType : this.originalActionType;
            this.render();
        }
    }

    /** @this D20RollDialog */
    static #onToggleSelectedEffect(_event, button) {
        const { key, selectedState } = button.dataset;
        this.selectedEffects.toggle(key);
        this.config.toggleBonusEffectCosts(key, selectedState === 'true');
        this.render();
    }

    /** @this D20RollDialog */
    static async #onSubmitRoll(event) {
        await this.close({ submitted: true });
    }

    async #onChangeDie(event, target) {
        const denomination = Number(target.value.slice(1));
        const type = target.dataset.type;
        this.config.roll[`${type}Dice`] = denomination;
        this.render();
    }

    /** @override */
    _onClose(options = {}) {
        if (!options.submitted) this.config = false;
    }

    static async configure(roll, config = {}, options = {}) {
        return new Promise(resolve => {
            const app = new this(roll, config, options);
            app.addEventListener('close', () => resolve(app.config), { once: true });
            app.render({ force: true });
        });
    }
}
