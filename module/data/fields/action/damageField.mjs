import FormulaField from '../formulaField.mjs';
import { getAllResourceLabels, setsEqual } from '../../../helpers/utils.mjs';
import IterableTypedObjectField from '../iterableTypedObjectField.mjs';
import { MoveContext } from '../../action/_module.mjs';

const fields = foundry.data.fields;

export default class DamageField extends fields.SchemaField {
    /**
     * Action Workflow order
     */
    static order = 20;

    /** @inheritDoc */
    constructor(options, context = {}) {
        super({
            main: new fields.EmbeddedDataField(DHDamageData, { nullable: true }),
            resources: new IterableTypedObjectField(DHResourceData)
        }, options, context);
    }

    /**
     * Roll Damage/Healing Action Workflow part.
     * Must be called within Action context or similar.
     * @param {object} config               Object that contains workflow datas. Usually made from Action Fields prepareConfig methods.
     * @param {string} [messageId=null]     ChatMessage Id where the clicked button belong.
     * @param {boolean} [force=false]       If the method should be executed outside of Action workflow, for ChatMessage button for example.
     * @this {DHBaseAction}
     */
    static async execute(config, messageId = null, force = false) {
        if (!this.hasDamage && !this.hasHealing) return;

        const automation = DamageField.getAutomation();
        if (this.hasRoll && automation === CONFIG.DH.SETTINGS.actionAutomationChoices.never.id && !force) {
            return;
        }

        // Get formulas. Don't pass config, since we want to defer resolvables till damage construction
        const damageFormula = this.damage.main ?
            DamageField.formatFormulas.call(this, [this.damage.main])[0] : null;
        const resourceFormulas = DamageField.formatFormulas.call(this, this.damage.resources);

        if (!damageFormula && !resourceFormulas.length) return false;

        // todo: find a way to reuse the context. Avoid DamageRoll alterations
        // The reuse needs to handle damage dialog being separately configurable from roll dialog
        messageId = config.message?._id ?? messageId;
        const damageConfig = await MoveContext.build({
            ...config,
            damageFormula,
            resourceFormulas
        });
        damageConfig.isCritical = Boolean(config.evaluated?.isCritical);

        if (!damageFormula && resourceFormulas.length && resourceFormulas.every(f => f.fullRestore))
            damageConfig.dialog.configure = false;
        if (config.hasSave) config.onSave = damageConfig.onSave = this.save.damageMod;

        damageConfig.source.message = messageId;
        damageConfig.directDamage = !!damageConfig.source?.message;

        const damageResult = await CONFIG.Dice.daggerheart.DamageRoll.build(damageConfig);
        if (!damageResult) return false;
        if (damageResult.flags.actionChatMessageHandled) config.flags.actionChatMessageHandled = true;

        config.damage = damageResult.damage;
        config.message ??= damageConfig.message;
    }

    /**
     * Apply Damage/Healing Action Worflow part.
     * @param {MoveContext} config        Object that contains workflow datas. Usually made from Action Fields prepareConfig methods.
     * @param {import('../../chat-message/_types').TargetData[]} targets     Arrays of targets to bypass pre-selected ones.
     * @param {boolean} force   If the method should be executed outside of Action workflow, for ChatMessage button for example.
     * @this {DHBaseAction}
     */
    static async applyDamage(config, targets = null, force = false) {
        targets ??= config.targets.filter(target => target.hitResult?.success || config.evaluated?.isHit(target));
        if (!config.damage || !targets?.length || !force) return;

        for (const resourceKey in config.damage.resources) {
            const resource = config.damage.resources[resourceKey];
            if (resource.options.itemId)
                resource.options.target = this.parent.parent;
        }

        const targetDamage = [];
        const damagePromises = [];
        for (const target of targets) {
            const actor = foundry.utils.fromUuidSync(target.actorId);
            if (!actor) {
                ui.notifications.error(
                    _loc('DAGGERHEART.UI.Notifications.actorMissing', { actorName: target.name })
                );
                continue;
            }
            
            const actorTokens = actor.getDependentTokens();
            const token = actorTokens.find(x => x.id === target.id) ?? actor.prototypeToken;
            
            if (config.hasHealing)
                damagePromises.push(
                    actor.takeHealing(config.damage).then(updates => targetDamage.push({ 
                        token: { 
                            id: token.id,
                            name: token.prototypeToken?.name ?? token.name,
                            img: token.texture.src  
                        }, 
                        updates 
                    }))
                );
            else {
                const configDamage = config.damage.clone();
                configDamage.main &&= configDamage.main.toJSON();

                if (configDamage.main) {
                    if (target.damageTakenMultiplier) 
                        configDamage.main.total = Math.ceil(config.damage.main.total * target.damageTakenMultiplier);

                    if (config.onSave) {
                        const onSaveData = CONFIG.DH.ACTIONS.damageOnSave[config.onSave];
                        if (onSaveData) {
                            if (
                                (onSaveData.onSuccess && target.saveResult?.success === true) ||
                                (!onSaveData.onSuccess && !target.saveResult?.success)
                            ) {
                                configDamage.main.total *= onSaveData.mod ?? 1;
                            }
                        }
                    }
                }

                damagePromises.push(
                    actor
                        .takeDamage(configDamage, { actionUuid: this.uuid, isDirect: config.isDirect})
                        .then(updates => { 
                            if (!updates?.length) return;

                            const tokenData = {
                                id: token.id, 
                                name: token.prototype?.name ?? token.name, 
                                img: token.texture.src,
                                resistant: target.resistant,
                                immune: target.immune,
                                damageTakenMultiplier: target.damageTakenMultiplier
                            };
                            
                            targetDamage.push({
                                token: tokenData,
                                updates 
                            })
                        })
                );
            }
        }

        const speakerActor = this.actor;
        Promise.all(damagePromises).then(async _ => {
            const summaryMessageSettings = game.settings.get(
                CONFIG.DH.id,
                CONFIG.DH.SETTINGS.gameSettings.Automation
            ).summaryMessages;
            if (!summaryMessageSettings.damage || !targetDamage.length) return;

            const { hideObserverPermissionInChat } = game.settings.get(
                CONFIG.DH.id,
                CONFIG.DH.SETTINGS.gameSettings.Metagaming
            );

            const cls = getDocumentClass('ChatMessage');
            const resourceLabelData = getAllResourceLabels();
            const msg = {
                type: 'systemMessage',
                user: game.user.id,
                speaker: cls.getSpeaker({ actor: speakerActor }),
                flags: { [CONFIG.DH.id]: { resourcesUpdates: targetDamage } },
                title: game.i18n.localize(
                    `DAGGERHEART.UI.Chat.damageSummary.${config.hasHealing ? 'healingTitle' : 'title'}`
                ),
                content: await foundry.applications.handlebars.renderTemplate(
                    'systems/daggerheart/templates/ui/chat/damageSummary.hbs',
                    {
                        targets: targetDamage.map(x => ({ 
                            ...x, 
                            updates: x.updates.map(u => { 
                                const resource = resourceLabelData[u.key];
                                const value = (u.isReversed || u.value === 0) ? u.value : -u.value;
                                return {
                                    ...u, 
                                    value: value,
                                    fullClearLabel: _loc(resource.fullClearVerbage, { resource: resource.label }),
                                    clearLabel: 
                                        _loc(resource.clear, { resource: resource.label, quantity: Math.abs(value) }),
                                    markLabel: 
                                        _loc(resource.mark, { resource: resource.label, quantity: Math.abs(value) })
                                }
                            }) 
                        })),
                        allResourceLabels: getAllResourceLabels(),
                        hideObserverPermissionInChat,
                        isGM: game.user.isGM,
                        type: config.hasHealing ? 'healing' : 'damage'
                    }
                )
            };

            cls.create(msg);
        });
    }

    /**
     * Prepare formulas for Damage Roll
     * Must be called within Action context or similar.
     * @param {DHResourceData[]} damageData  Array of DHResourceData
     * @param {object} data         Action getRollData
     * @returns
     */
    static formatFormulas(damageData, data) {
        const formulas = damageData.map(part => ({
            formula: part.fullRestore ? '0' : part.value.getFormula(this.actor),
            altFormula: part.resultBased && part.valueAlt ? {
                fear: part.valueAlt.getFormula(this.actor)
            } : null,
            damageTypes: part.type ?? new Set(),
            applyTo: part.applyTo,
            fullRestore: !!part.fullRestore,
            itemId: part.itemId
        }));

        const formattedFormulas = [];
        for (const formula of formulas) {
            if (isNaN(formula.formula) && data)
                formula.formula = Roll.replaceFormulaData(formula.formula, this.getRollData(data));
            const same = formattedFormulas.find(
                f => setsEqual(f.damageTypes, formula.damageTypes) && f.applyTo === formula.applyTo
            );
            if (same) {
                same.formula += ` + ${formula.formula}`;
                same.fullRestore ||= formula.fullRestore;
            } else formattedFormulas.push(formula);
        }

        return formattedFormulas;
    }

    /**
     * Return the automation setting for execute method for current user role
     * @returns {string} Id from settingsConfig.mjs actionAutomationChoices
     */
    static getAutomation() {
        return (
            (game.user.isGM && game.system.settings.automation.roll.damage.gm) ||
            (!game.user.isGM && game.system.settings.automation.roll.damage.players)
        );
    }

    static getGroupAttackTokens(actorId, range) {
        if (!canvas.scene) return [];

        const targets = Array.from(game.user.targets);
        const rangeSettings = canvas.scene?.rangeSettings;
        if (!rangeSettings) return [];
        
        return canvas.scene.tokens.filter(x => {
            if (x.actor?.id !== actorId) return false;
            return targets.some(target => x.object.isWithinRange(target, range));
        });
    }
}

export class DHActionDiceData extends foundry.abstract.DataModel {
    /** @override */
    static defineSchema() {
        return {
            multiplier: new fields.StringField({
                choices: CONFIG.DH.GENERAL.multiplierTypes,
                initial: 'flat',
                label: 'DAGGERHEART.ACTIONS.Config.damage.multiplier',
                nullable: false,
                required: true
            }),
            flatMultiplier: new fields.NumberField({
                nullable: true,
                initial: 1,
                label: 'DAGGERHEART.ACTIONS.Config.damage.flatMultiplier'
            }),
            dice: new fields.StringField({
                choices: CONFIG.DH.GENERAL.diceTypes,
                initial: CONFIG.DH.GENERAL.diceTypes.d6,
                label: 'DAGGERHEART.GENERAL.Dice.single',
                nullable: false,
                required: true
            }),
            bonus: new fields.NumberField({ nullable: true, initial: null, label: 'DAGGERHEART.GENERAL.bonus' }),
            custom: new fields.SchemaField({
                enabled: new fields.BooleanField({ label: 'DAGGERHEART.ACTIONS.Config.general.customFormula' }),
                formula: new FormulaField({ label: 'DAGGERHEART.ACTIONS.Config.general.formula', initial: '' })
            })
        };
    }

    get hasFormula() {
        const formula = this.getFormula();
        return formula === '0';
    }

    /**
     * @returns {string} the formula associated with this damage field
     */
    getFormula() {
        if (this.custom?.enabled) return this.custom.formula;

        const multiplier = this.multiplier === 'flat' ? this.flatMultiplier : `@${this.multiplier}`;
        if (!multiplier) return String(this.bonus || 0);

        const dice = `${multiplier ?? 1}${this.dice}`;
        const sign = this.bonus < 0 ? ' - ' : ' + ';
        return this.bonus ? `${dice}${sign}${Math.abs(this.bonus)}` : dice;
    }
}

export class DHResourceData extends foundry.abstract.DataModel {
    /** @override */
    static defineSchema() {
        return {
            base: new fields.BooleanField({ initial: false, readonly: true, label: 'Base' }),
            itemId: new fields.StringField({ nullable: true, initial: null }),
            applyTo: new fields.StringField({
                required: true,
                blank: false,
                initial: CONFIG.DH.GENERAL.healingTypes.hitPoints.id,
                label: 'DAGGERHEART.ACTIONS.Settings.applyTo.label'
            }),
            resultBased: new fields.BooleanField({
                initial: false,
                label: 'DAGGERHEART.ACTIONS.Settings.resultBased.label'
            }),
            fullRestore: new fields.BooleanField({
                initial: false,
                label: 'DAGGERHEART.ACTIONS.Settings.fullRestore.label'
            }),
            value: new fields.EmbeddedDataField(DHActionDiceData),
            valueAlt: new fields.EmbeddedDataField(DHActionDiceData, { nullable: true, initial: null })
        };
    }
}

export class DHDamageData extends DHResourceData {
    /** @override */
    static defineSchema() {
        return {
            ...super.defineSchema(),
            includeBase: new fields.BooleanField({
                initial: false,
                label: 'DAGGERHEART.ACTIONS.Settings.includeBase.label'
            }),
            direct: new fields.BooleanField({ initial: false, label: 'DAGGERHEART.CONFIG.DamageType.direct.name' }),
            groupAttack: new fields.StringField({
                choices: CONFIG.DH.GENERAL.groupAttackRange,
                blank: true,
                label: 'DAGGERHEART.ACTIONS.Settings.groupAttack.label'
            }),
            type: new fields.SetField(
                new fields.StringField({
                    choices: CONFIG.DH.GENERAL.damageTypes,
                    initial: 'physical',
                    nullable: false,
                    required: true
                }),
                {
                    label: game.i18n.localize('DAGGERHEART.GENERAL.type')
                }
            )
        };
    }
}
