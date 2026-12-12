const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @import DamageRoll from "../../dice/damageRoll.mjs" */

export default class DamageDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    /**
     * 
     * @param {DamageRoll} roll 
     * @param {MoveContext} config 
     * @param {object} options 
     */
    constructor(roll, config = {}, options = {}) {
        super(options);

        this.roll = roll;
        this.config = config;
        
        /** The original isCritical state before any alterations in the dialog. 
         * Used for checking if the state has been altered 
         */  
        this.originalIsCritical = config.isCritical;
        this.selectedEffects = this.config.damageEffects;

        this.actionCloneActor = config.actor?.getActionClone(config.action, { role: 'origin' });
        this.canChooseDamageType = this.actionCloneActor?.system.rules?.attack?.canChooseDamageType;
        
        if (this.canChooseDamageType && this.config.damageFormula)
            this.config.damageFormula.damageTypes = new Set([this.config.damageFormula.damageTypes.first()]);
    }

    static DEFAULT_OPTIONS = {
        tag: 'form',
        id: 'roll-selection',
        classes: ['daggerheart', 'dialog', 'dh-style', 'views', 'damage-selection'],
        position: {
            width: 400,
            height: 'auto'
        },
        window: {
            icon: 'fa-solid fa-dice'
        },
        actions: {
            toggleSelectedEffect: this.#onToggleSelectedEffect,
            updateDamageType: DamageDialog.#onUpdateDamageType,
            updateGroupAttack: this.updateGroupAttack,
            toggleCritical: this.toggleCritical,
            submitRoll: this.submitRoll
        },
        form: {
            handler: this.updateRollConfiguration,
            submitOnChange: true,
            submitOnClose: false
        }
    };

    /** @override */
    static PARTS = {
        damageSelection: {
            id: 'damageSelection',
            template: 'systems/daggerheart/templates/dialogs/dice-roll/damageSelection.hbs'
        }
    };

    get title() {
        return game.i18n.localize(
            `DAGGERHEART.EFFECTS.ApplyLocations.${this.config.hasHealing ? 'healing' : 'damage'}Roll.name`
        );
    }

    async _prepareContext(_options) {
        const context = await super._prepareContext(_options);
        context.config = CONFIG.DH;
        context.title = this.config.title ?? this.title;

        const { damageFormula, resourceFormulas } = this.roll.constructFormulas(this.config); 
        context.damageFormula = damageFormula;
        context.resourceFormulas = resourceFormulas;
        const damageTypes = damageFormula?.damageTypes ?? new Set();

        context.hasHealing = this.config.hasHealing;
        context.directDamage = this.config.directDamage;
        context.selectedMessageMode = this.config.selectedMessageMode;
        context.isCritical = this.config.isCritical;
        context.rollModes = Object.entries(CONFIG.ChatMessage.modes).map(([action, { label, icon }]) => ({
            action,
            label,
            icon
        }));
        context.modifiers = this.config.modifiers;
        context.hasSelectedEffects = Boolean(this.selectedEffects.size);
        context.selectedEffects = this.selectedEffects;

        context.damageOptions = this.config.damageOptions;
        context.rangeOptions = CONFIG.DH.GENERAL.groupAttackRange;
        
        if (this.canChooseDamageType) {
            const previousDamageType = 
                game.user.getFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.userFlags.previousDamageTypeChoice);
            context.selectedDamageTypes = 
                previousDamageType ? new Set([previousDamageType]) : damageTypes;  

            context.canChooseDamageType = true;
            context.damageTypesChoices = Object.entries(CONFIG.DH.GENERAL.damageTypes).reduce((acc, [key, data]) => {
                acc[key] = {
                    ...data,
                    selected: context.selectedDamageTypes.has(key)
                };

                return acc;
            }, {});
        } else {
            context.selectedDamageTypes = damageTypes;
        }

        return context;
    }

    static updateRollConfiguration(_event, _, formData) {
        const data = foundry.utils.expandObject(formData.object);

        if (this.config.damageFormula) 
            foundry.utils.mergeObject(this.config.damageFormula, data.damageFormula);
        
        foundry.utils.mergeObject(this.config.resourceFormulas, data.resourceFormulas);
        foundry.utils.mergeObject(this.config.modifiers, data.modifiers);
        this.config.selectedMessageMode = data.selectedMessageMode;

        if (data.damageOptions) {
            const numAttackers = data.damageOptions.groupAttack?.numAttackers;
            if (typeof numAttackers !== 'number' || numAttackers % 1 !== 0) {
                data.damageOptions.groupAttack.numAttackers = null;
            }

            foundry.utils.mergeObject(this.config.damageOptions, data.damageOptions);
        }

        this.render();
    }

    static updateGroupAttack() {
        const targets = Array.from(game.user.targets);
        if (targets.length === 0)
            return ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.noTokenTargeted'));

        const actorId = this.config.actor?.id;
        const range = this.config.damageOptions.groupAttack.range;
        const groupAttackTokens = game.system.api.fields.ActionFields.DamageField.getGroupAttackTokens(actorId, range);

        this.config.damageOptions.groupAttack.numAttackers = groupAttackTokens.length;
        this.render();
    }

    static toggleCritical() {
        this.config.isCritical = !this.config.isCritical;
        this.render();
    }

    /** @this DamageDialog */
    static #onToggleSelectedEffect(_event, button) {
        this.selectedEffects.toggle(button.dataset.key);
        this.render();
    }

    static async #onUpdateDamageType(_, button) {
        this.config.damageFormula.damageTypes = new Set([button.dataset.type]);
        await game.user.setFlag(
            CONFIG.DH.id, 
            CONFIG.DH.FLAGS.userFlags.previousDamageTypeChoice, 
            button.dataset.type
        );

        this.render();
    }

    static async submitRoll() {
        /* Sideeffect occuring in constructFormulas that sets this.config.isCritical to the false value. Can remove the below if it can be prevented */
        const sideEffectSafeIsCritical = this.config.isCritical;
        const { damageFormula, resourceFormulas } = this.roll.constructFormulas({ ...this.config, isCritical: false }); 

        this.config.isCritical = sideEffectSafeIsCritical;

        /* If the isCritical state has been altered in the dialog, we update the roll options */
        if (this.config.isCritical !== this.originalIsCritical) {
            damageFormula.roll.options.isCritical = this.config.isCritical;

            for (const formula of resourceFormulas)
                formula.roll.optionsisCritical = this.config.isCritical;
        }

        this.config.damageFormula = damageFormula;
        this.config.resourceFormulas = resourceFormulas;

        await this.close({ submitted: true });
    }

    /** @override */
    _onClose(options = {}) {
        if (!options.submitted) this.config = false;
    }

    static async configure(roll, config = {}) {
        return new Promise(resolve => {
            const app = new this(roll, config);
            app.addEventListener('close', () => resolve(app.config), { once: true });
            app.render({ force: true });
        });
    }
}
