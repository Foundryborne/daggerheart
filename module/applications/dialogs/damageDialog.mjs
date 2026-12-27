import { getAllResources } from '../../helpers/utils.mjs';

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @import DamageRoll from "../../dice/damageRoll.mjs" */

export default class DamageDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    /**
     * 
     * @param {DamageRoll} roll 
     * @param {MoveContext} config 
     * @param {object} options 
     */
    constructor(roll, config, options = {}) {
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
            toggleCritical: this.#onToggleCritical,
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
        return _loc(`DAGGERHEART.EFFECTS.ApplyLocations.${this.config.hasHealing ? 'healing' : 'damage'}Roll.name`);
    }

    get actor() {
        return this.config.actor ?? null;
    }

    async _prepareContext(_options) {
        // Re-initialize if required first, then get the roll data
        await this.config.initialize();

        const context = await super._prepareContext(_options);
        context.config = CONFIG.DH;
        context.title = this.config.title ?? this.title;
        context.canRoll = true;

        const damage = this.config.calculateDamage();
        context.damage = damage;
        const damageTypes = new Set(damage.main?.damageTypes);

        context.damageFormula = this.config.damageFormula;
        context.resourceFormulas = this.config.resourceFormulas;
        context.hasHealing = this.config.hasHealing;
        context.directDamage = this.config.directDamage;
        context.selectedMessageMode = this.config.selectedMessageMode;
        context.isCritical = this.config.isCritical;
        context.rollModes = Object.entries(CONFIG.ChatMessage.modes).map(([action, { label, icon }]) => ({
            action,
            label,
            icon
        }));
        context.tempModifiers = this.config.damageOptions.tempModifiers;
        context.hasSelectedEffects = Boolean(this.selectedEffects.size);
        context.selectedEffects = this.selectedEffects;

        context.damageOptions = this.config.damageOptions;
        context.rangeOptions = CONFIG.DH.GENERAL.groupAttackRange;

        const hasAltFormula = [this.config.damageFormula, ...Object.values(this.config.resourceFormulas)]
            .some(p => p?.altFormula?.fear)
        context.showDuality = hasAltFormula || this.config.damageEffects.some(e => e.conditionalTypes.includes('duality'));
        context.dualityOptions = {
            hope: 'DAGGERHEART.GENERAL.hope',
            fear: 'DAGGERHEART.GENERAL.fear'
        };
        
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

        return context;
    }

    static updateRollConfiguration(_event, _, formData) {
        const data = foundry.utils.expandObject(formData.object);
        this.config.selectedMessageMode = data.selectedMessageMode;

        if (this.config.damageFormula) 
            foundry.utils.mergeObject(this.config.damageFormula, data.damageFormula);
        foundry.utils.mergeObject(this.config.resourceFormulas, data.resourceFormulas);

        if (data.damageOptions) {
            const numAttackers = data.damageOptions.groupAttack?.numAttackers;
            if (data.damageOptions.groupAttack && (typeof numAttackers !== 'number' || numAttackers % 1 !== 0)) {
                data.damageOptions.groupAttack.numAttackers = null;
            }

            foundry.utils.mergeObject(this.config.damageOptions, data.damageOptions);
        }

        if (this.config.costs) {
            this.config.costs = foundry.utils.mergeObject(this.config.costs, data.costs);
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

    /** @this DamageDialog */
    static #onToggleCritical() {
        this.config.isCritical = !this.config.isCritical;
        if (this.config.damageOptions?.duality) {
            this.config.damageOptions.duality = this.config.isCritical 
                ? 'hope'
                : (this.config.evaluated?.duality ?? this.config.damageOptions.duality);
        }
        this.render();
    }

    /** @this DamageDialog */
    static #onToggleSelectedEffect(_event, button) {
        const { key, selectedState } = button.dataset;
        this.selectedEffects.toggle(key);
        this.config.toggleDamageEffectCosts(key, selectedState === 'true');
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
