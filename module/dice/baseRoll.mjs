export default class BaseRoll extends foundry.dice.Roll {
    /** @inheritdoc */
    static CHAT_TEMPLATE = 'systems/daggerheart/templates/ui/chat/foundryRoll.hbs';

    /** @inheritdoc */
    static TOOLTIP_TEMPLATE = 'systems/daggerheart/templates/ui/chat/foundryRollTooltip.hbs';

    get modifierTotal() {
        return this.total - this.dice.reduce((acc, dice) => acc + dice.total, 0);
    }

    /** @inheritdoc  */
    static replaceFormulaData(formula, data = {}, options, _r) {
        // Overrides the basic replacement to include global roll data, even if no roll data is included
        // todo: consider retiring, though we'd have to add this pretty much everywhere.
        if (formula) {
            const defaultingTypes = [
                ...Object.keys(CONFIG.DH.GENERAL.multiplierTypes).map(x => ({ term: x, default: 1 })),
                { term: 'partySize', default: game.actors?.party?.system.partyMembers.length ?? 0 }
            ];
            formula = defaultingTypes.reduce((a, c) => a.replaceAll(`@${c.term}`, data[c.term] ?? c.default), formula);
        }

        return super.replaceFormulaData(formula, data, options, _r)
    }
}
