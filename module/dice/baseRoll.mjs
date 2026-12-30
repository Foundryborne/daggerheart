import { addDefaultRollDataProps } from '../helpers/utils.mjs';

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
        // These are direct replacements, so they support @profd6 despite foundry normally needed (). 
        // We probably shouldn't do this, but the system depends on it.
        if (formula) {
            const defaults = addDefaultRollDataProps();
            formula = Object.keys(defaults).reduce((a, key) => a.replaceAll(`@${key}`, data[key] ?? defaults[key]), formula);
        }

        return super.replaceFormulaData(formula, data, options, _r)
    }

    /** 
     * Recompiles the formula string from component terms. 
     * It also performs basic simplification such as removing extraneous parentheticals.
     * @returns {string} The re-compiled formula
     */
    resetFormula() {
        function simplifyTerm(term) {
            if (typeof term === 'object' && Array.isArray(term?.terms)) {
                term.terms = term.terms.map(simplifyTerm);
            }

            if (term instanceof foundry.dice.terms.Die) {
                term._faces = simplifyTerm(term._faces);
                term._number = simplifyTerm(term._number);
            }
            if (term instanceof BaseRoll) {
                // terms have already been simplified, so reset
                // The terms of a die are either a number or a baseroll
                term.resetFormula();
            }
            if (term instanceof foundry.dice.terms.ParentheticalTerm) {
                if (Number.isNumeric(term.term)) {
                    return new foundry.dice.terms.NumericTerm({ number: Number(term.term), options: term.options });
                }
            }

            return term;
        }
        this.terms = this.terms.map(simplifyTerm);
        return super.resetFormula();
    }
}
