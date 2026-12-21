import D20RollDialog from '../applications/dialogs/d20RollDialog.mjs';
import D20Roll from './d20Roll.mjs';

export default class FateRoll extends D20Roll {
    constructor(formula, data = {}, options = {}) {
        super(formula, data, options);
    }

    static messageType = 'fateRoll';

    static DefaultDialog = D20RollDialog;

    get title() {
        return game.i18n.localize(`DAGGERHEART.GENERAL.fateRoll`);
    }

    get dHope() {
        return this.dice[0];
    }

    set dHope(faces) {
        // TODO this should not be asymmetrical with the getter. updateRollConfiguration() should use dHope.faces
        this.dHope.faces = this.getFaces(faces);
    }

    get dFear() {
        return this.dice[0];
    }

    set dFear(faces) {
        // TODO this should not be asymmetrical with the getter. updateRollConfiguration() should use dFear.faces
        this.dFear.faces = this.getFaces(faces);
    }

    get isCritical() {
        return false;
    }

    get fateDie() {
        return this.options.roll?.fateType ?? this.options.fateType;
    }

    get withHope() {
        return this.fateDie === 'Hope';
    }

    get withFear() {
        return this.fateDie === 'Fear';
    }

    get totalLabel() {
        const label = this.withHope ? 'DAGGERHEART.GENERAL.hope' : 'DAGGERHEART.GENERAL.fear';

        return game.i18n.localize(label);
    }

    static getHooks(hooks) {
        return [...(hooks ?? []), 'Fate'];
    }

    /** @inheritDoc */
    static fromData(data) {
        if (data.terms[0]) data.terms[0].class = foundry.dice.terms.Die.name;
        return super.fromData(data);
    }

    /** @inheritdoc */
    ensureValidBaseTerms() {
        const fateType = this.options.roll?.fateType ?? (this.terms[0]?.modifiers?.includes('f') ? 'Fear' : 'Hope');
        const { FearDie, HopeDie } = game.system.api.dice.diceTypes;
        const cls = fateType === 'Hope' ? HopeDie : FearDie;
        this.terms = [new cls({ ...(this.terms[0] ?? {}), faces: this.terms[0]?.faces ?? 12 })];
    }
}
