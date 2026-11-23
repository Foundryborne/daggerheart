import D20RollDialog from '../applications/dialogs/d20RollDialog.mjs';
import D20Roll from './d20Roll.mjs';
import { parseRallyDice, shouldUseHopeFearAutomation } from '../helpers/utils.mjs';
import { updateResourcesForDualityReroll } from './helpers.mjs';

export default class DualityRoll extends D20Roll {
    _advantageNumber = 1;
    _rallyIndex;

    constructor(formula, data = {}, options = {}) {
        super(formula, data, options);
        this.rallyChoices = this.setRallyChoices();
        this.guaranteedCritical = options.guaranteedCritical;

        const advantageFaces = data.rules?.roll?.advantageFaces ? Number.parseInt(data.rules.roll.advantageFaces) : 6;
        this.advantageFaces = Number.isNaN(advantageFaces) ? 6 : advantageFaces;
    }

    static messageType = 'dualityRoll';

    static DefaultDialog = D20RollDialog;

    get title() {
        return game.i18n.localize(
            `DAGGERHEART.GENERAL.${this.options?.actionType === 'reaction' ? 'reactionRoll' : 'dualityRoll'}`
        );
    }

    get dHope() {
        return this.dice[0];
    }

    set dHope(faces) {
        // TODO this should not be asymmetrical with the getter. updateRollConfiguration() should use dHope.faces
        this.dHope.faces = this.getFaces(faces);
    }

    get dFear() {
        return this.dice[1];
    }

    set dFear(faces) {
        // TODO this should not be asymmetrical with the getter. updateRollConfiguration() should use dFear.faces
        this.dFear.faces = this.getFaces(faces);
    }

    get dAdvantage() {
        return this.dice[2] instanceof game.system.api.dice.diceTypes.AdvantageDie ? this.dice[2] : null;
    }

    get dDisadvantage() {
        return this.dice[2] instanceof game.system.api.dice.diceTypes.DisadvantageDie ? this.dice[2] : null;
    }

    get advantageNumber() {
        return this._advantageNumber;
    }

    set advantageNumber(value) {
        this._advantageNumber = Number(value);
    }

    get extraDice() {
        const { HopeDie, FearDie, AdvantageDie, DisadvantageDie } = game.system.api.dice.diceTypes;
        return this.dice.filter(x => ![HopeDie, FearDie, AdvantageDie, DisadvantageDie].some(die => x instanceof die));
    }

    setRallyChoices() {
        return this.data?.parent?.appliedEffects.reduce((a, c) => {
            const change = c.system.changes.find(ch => ch.key === 'system.bonuses.rally');
            if (change) a.push({ value: c.id, label: parseRallyDice(change.value, c) });
            return a;
        }, []);
    }

    get dRally() {
        if (!this.rallyFaces) return null;
        if (this.hasDisadvantage || this.hasAdvantage) return this.dice[3];
        else return this.dice[2];
    }

    get rallyFaces() {
        const rallyChoice = this.rallyChoices?.find(r => r.value === this._rallyIndex)?.label;
        return rallyChoice ? this.getFaces(rallyChoice) : null;
    }

    get isCritical() {
        if (this.guaranteedCritical) return true;
        if (!this.dHope._evaluated || !this.dFear._evaluated) return false;
        return this.dHope.total === this.dFear.total;
    }

    get withHope() {
        if (!this._evaluated || this.guaranteedCritical) return false;
        return this.dHope.total > this.dFear.total;
    }

    get withFear() {
        if (!this._evaluated || this.guaranteedCritical) return false;
        return this.dHope.total < this.dFear.total;
    }

    get totalLabel() {
        const label = this.guaranteedCritical
            ? 'DAGGERHEART.GENERAL.guaranteedCriticalSuccess'
            : this.isCritical
                ? 'DAGGERHEART.GENERAL.criticalSuccess'
                : this.withHope
                    ? 'DAGGERHEART.GENERAL.hope'
                    : 'DAGGERHEART.GENERAL.fear';

        return game.i18n.localize(label);
    }

    static getHooks(hooks) {
        return [...(hooks ?? []), 'Duality'];
    }

    /** @inheritDoc */
    static fromData(data) {
        if (data.terms[0]) data.terms[0].class = 'HopeDie';
        if (data.terms[2]) data.terms[2].class = 'FearDie';
        if (data.options.roll.advantage?.type && data.terms[4]?.faces) {
            data.terms[4].class = data.options.roll.advantage.type === 1 ? 'AdvantageDie' : 'DisadvantageDie';
        }
        return super.fromData(data);
    }

    /** @inheritdoc */
    ensureValidBaseTerms() {
        // Ensure it starts with a hope + fear, but otherwise don't touch the formula
        const rules = this.data.rules;
        this.terms = [
            new game.system.api.dice.diceTypes.HopeDie({
                ...(this.terms[0] ?? {}), 
                faces: this.terms[0]?.faces ?? this.options.roll?.hopeDice ?? rules.dualityRoll?.defaultHopeDice ?? 12
            }),
            new foundry.dice.terms.OperatorTerm({ operator: '+' }), 
            new game.system.api.dice.diceTypes.FearDie({
                ...(this.terms[2] ?? {}),
                faces: this.terms[2]?.faces ?? this.options.roll?.fearDice ?? rules.dualityRoll?.defaultFearDice ?? 12 
            }),
            ...(this.terms[3] instanceof foundry.dice.terms.OperatorTerm ? this.terms.slice(3) : [])
        ];
    }

    applyAdvantage() {
        const advDieClass = this.hasAdvantage
            ? game.system.api.dice.diceTypes.AdvantageDie
            : this.hasDisadvantage
                ? game.system.api.dice.diceTypes.DisadvantageDie
                : null;
        if (advDieClass) {
            const modifier = this.hasAdvantage ? 'a' : 'd';
            const advDie = new advDieClass({ 
                faces: this.advantageFaces, number: this.advantageNumber, modifiers: [modifier] 
            });
            if (this.terms.length < 4) {
                if (this.advantageNumber > 1) advDie.modifiers = ['kh'];
                this.terms.push(
                    new foundry.dice.terms.OperatorTerm({ operator: this.hasDisadvantage ? '-' : '+' }),
                    advDie
                );
            } else {
                this.terms[4] = advDie;
            }
        }
        if (this.rallyFaces)
            this.terms.push(
                new foundry.dice.terms.OperatorTerm({ operator: this.hasDisadvantage ? '-' : '+' }),
                new foundry.dice.terms.Die({ faces: this.rallyFaces })
            );
    }

    getRollBonuses() {
        const modifiers = super.getRollBonuses();

        if (this.options.roll.trait && this.data.traits?.[this.options.roll.trait])
            modifiers.unshift({
                label: _loc(
                    this.options.roll.type === CONFIG.DH.GENERAL.rollTypes.spellcast.id
                        ? 'DAGGERHEART.CONFIG.RollTypes.spellcast.name'
                        : `DAGGERHEART.CONFIG.Traits.${this.options.roll.trait}.name`),
                value: this.data.traits[this.options.roll.trait].value
            });

        const weapons = ['primaryWeapon', 'secondaryWeapon'];
        weapons.forEach(w => {
            if (this.options.source.item && this.options.source.item === this.data[w]?.id)
                modifiers.push(...this.getModifiers(`roll.${w}`));
        });

        return modifiers;
    }

    /** @inheritdoc */
    getActionChangeKeys() {
        return ['system.bonuses.roll'];
    }
    
    /** @inheritdoc */
    static async build(config, message) {
        // super.build() returns this config on success, but null/undefined on cancellation or failure
        config = await super.build(config, message);
        if (!config) return null;

        const roll = config.evaluated ?? config.messageRoll;
        await DualityRoll.dualityUpdate(config);
        await DualityRoll.handleTriggers(roll, config);
        return config;
    }

    // todo: move to actor or move context
    static async handleTriggers(roll, config) {
        if (!config.source?.actor || config.skips?.triggers) return;

        const updates = [];
        const dualityUpdates = await game.system.registeredTriggers.runTrigger(
            CONFIG.DH.TRIGGER.triggers.dualityRoll.id,
            roll.data?.parent,
            roll,
            roll.data?.parent
        );
        if (dualityUpdates?.length) updates.push(...dualityUpdates);

        if (config.evaluated?.withFear && config.actionType === 'action') {
            const fearUpdates = await game.system.registeredTriggers.runTrigger(
                CONFIG.DH.TRIGGER.triggers.fearRoll.id,
                roll.data?.parent,
                roll,
                roll.data?.parent
            );
            if (fearUpdates?.length) updates.push(...fearUpdates);
        }

        config.resourceUpdates.addResources(updates);
    }

    static async addDualityResourceUpdates(config) {
        if (
            !config.source?.actor ||
            !shouldUseHopeFearAutomation() ||
            config.actionType === 'reaction' ||
            config.skips?.resources
        )
            return;
        const actor = await fromUuid(config.source.actor);
        let updates = [];
        if (!actor) return;

        if (config.evaluated?.isCritical || config.evaluated?.withHope)
            updates.push({ key: 'hope', value: 1, enabled: true });
        if (config.evaluated?.isCritical) updates.push({ key: 'stress', value: -1, enabled: true });
        if (config.evaluated?.withFear) updates.push({ key: 'fear', value: 1, enabled: true });

        if (updates.length) {
            // const target = actor.system.partner ?? actor;
            if (!['dead', 'defeated', 'unconscious'].some(x => actor.statuses.has(x))) {
                config.resourceUpdates.addResources(updates);
            }
        }
    }

    static async dualityUpdate(config) {
        const countdownAutomation = game.system.settings.automation.countdownAutomation;
        if (countdownAutomation && config.actionType !== 'reaction' && !config.skips?.updateCountdowns) {
            const { updateCountdowns } = game.system.api.applications.ui.DhCountdowns;

            if (config.evaluated?.withFear) {
                await updateCountdowns(
                    CONFIG.DH.GENERAL.countdownProgressionTypes.actionRoll.id,
                    CONFIG.DH.GENERAL.countdownProgressionTypes.fear.id
                );
            } else {
                await updateCountdowns(CONFIG.DH.GENERAL.countdownProgressionTypes.actionRoll.id);
            }
        }

        await DualityRoll.addDualityResourceUpdates(config);
    }

    async reroll(options) {
        const oldDuality = this.withHope ? 1 : this.withFear ? -1 : 0;
        const rerolled = DualityRoll.fromData((await super.reroll(options)).toJSON());

        if (options?.liveRoll) {
            if (game.dice3d) {
                await game.dice3d.showForRoll(rerolled, game.user, true);
            } else {
                foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice });
            }

            if (this.options.actionType !== 'reaction') {
                const newDuality = rerolled.withHope ? 1 : rerolled.withFear ? -1 : 0;
                const actor = await foundry.utils.fromUuid(this.options.source.actor);
                updateResourcesForDualityReroll(oldDuality, newDuality, actor);
            }
        }

        return rerolled;
    }
}
