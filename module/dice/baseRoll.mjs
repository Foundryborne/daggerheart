export default class BaseRoll extends foundry.dice.Roll {
    /** @inheritdoc */
    static CHAT_TEMPLATE = 'systems/daggerheart/templates/ui/chat/foundryRoll.hbs';

    /** @inheritdoc */
    static TOOLTIP_TEMPLATE = 'systems/daggerheart/templates/ui/chat/foundryRollTooltip.hbs';

    get modifierTotal() {
        return this.total - this.dice.reduce((acc, dice) => acc + dice.total, 0);
    }

    // Additional math functions for use in roll functions
    // Equivalent functions exist in pf2e
    static #mathOverrides = {
        match: (...args) => args.find(a => a !== null) ?? 0,
        when: (condition, then) => (condition ? then : null),
        eq: (a, b) => a === b ? 1 : 0,
        gt: (a, b) => a > b ? 1 : 0,
        gte: (a, b) => a >= b ? 1 : 0
    }

    /** Overriden  */
    static MATH_PROXY = new Proxy(Math, {
        has: () => true, // Include everything
        get: (t, k) => k === Symbol.unscopables ? undefined : (this.#mathOverrides[k] ?? t[k]),
        set: () => console.error('You may not set properties of the Roll.MATH_PROXY environment') // No-op
    });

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
