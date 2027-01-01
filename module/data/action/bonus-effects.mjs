import { resolveNearestDocument } from '../../helpers/utils.mjs';

/**
 * A collection of effect objects extracted from the actor for a specific type of roll.
 * @extends {Collection<string, import("./_types").BonusEffect>}
 */
export class BonusEffectCollection extends Collection {
    constructor(data, { type, actor } = {}) {
        super();
        this.actor = actor;
        this.type = type ?? 'roll';
        this.update(data);
    }

    get selected() {
        return this.filter(b => b.selected);
    }

    /**
     * Merge new effects into old effects, removing/adding what exists, while maintaining references
     * @param {Map<string, import("./_types").BonusEffect> | Record<string, import("./_types").BonusEffect> | import("./_types").BonusEffect[]} newEffects 
     * @returns 
     */
    update(newEffects) {
        if (!newEffects) return;

        const list = Array.isArray(newEffects) 
            ? newEffects
            : [...newEffects instanceof Map ? newEffects.values() : Object.values(newEffects)];
        const newKeys = list.map(e => e.id);
        for (const effect of list) {
            const existing = this.get(effect.id);

            // If changes have led to a conditional swap, update selection to match
            const conditionalChanged = existing && existing.conditionalsPassed !== effect.conditionalsPassed;
            if (conditionalChanged && (!effect.conditionalsPassed || effect.type !== 'ephemeral')) {
                existing.selected = effect.conditionalsPassed;
            }

            const newItem = foundry.utils.mergeObject(
                existing ?? {}, 
                { 
                    ...effect, 
                    selected: existing?.selected ?? effect?.selected,
                    costs: existing?.costs ?? effect?.costs
                },
                { recursive: false }
            );

            this.set(effect.id, newItem);
        }
        for (const oldKey of this.keys().filter(k => !newKeys.includes(k))) {
            this.delete(oldKey);
        }
    }

    /** Toggles the selected state of an effect by id, if it exists */
    toggle(id) {
        const existing = this.get(id);
        if (existing) existing.selected = !existing.selected;
    }

    /**
     * Grabs all instances of ActiveEffect.change values from the toggleable bonusEffects of the roll 
     * that match a given change.key partial path.
     * @param {rollData} rollData The roll data to extract from 
     * @returns {[{ label: string; value: any; damageType?: "physical" | "magical" | null}]}
     */
    getModifiers(rollData) {
        const path = `system.bonuses.${this.type}`;

        const modifiers = [];
        for (const effect of this.contents) {
            if (!effect.selected) continue;
            for (const change of effect.changes) {
                if (!change.key?.includes(path)) continue;
                
                // TODO: We should handle override and all other modes. It'll have to be done in a different way
                // as we cannot just go through each change and sum them up. We'll have to get the total value with
                // overrides and everything considered.
                if (!['add', 'subtract'].includes(change.type)) continue;

                const changeValue = game.system.api.documents.DhActiveEffect.getChangeValue(
                    rollData, // resolves to an actor in the method, by traveling up from system data
                    change,
                    effect.origEffect,
                    rollData
                );
                const typedValue = change.type === 'add' ? changeValue : (Number.isNumeric(changeValue) ? -changeValue : `-1 * (${changeValue})`);
                modifiers.push({ label: effect.name, value: typedValue });
            }
            // effect.bonuses for type=roll can contain damage bonuses to be selected and carried over to the damage step - filtering to this.type for modifiers.
            for (const bonus of effect.bonuses.filter(x => x.affects === this.type)) {
                const adjustments = rollData.rules?.bonusAdjustments?.[bonus.identifier] ?? [];
                const formula = bonus.getFormula({ adjustments, rollData });
                modifiers.push({ label: effect.name, value: formula, damageType: bonus.damageType });
            }
        }

        return modifiers;
    }

    /**
     * Sums the values of all instances of ActiveEffect.change values from the toggleable bonusEffects of the roll 
     * that match a given change.key partial path. Only for use on ActiveEffects.change with strictly numerical values.
     * @param {string} path The full or partial effect.change key 
     * @returns {number}
     */
    getTotalBonus(path, { initial } = {}) {
        const DhActiveEffect = CONFIG.ActiveEffect.documentClass;
        const changes = this
            .filter(e => e.selected)
            .flatMap(e => e.changes.filter(c => c.key?.includes(path)))
            .sort((a, b) => a.priority - b.priority);
        const field = new foundry.data.fields.NumberField(); // todo: consider pulling from data model
        return changes.reduce((acc, change) => {
            const effect = change.effect ?? resolveNearestDocument(change, ActiveEffect);
            const changeValue = DhActiveEffect.getChangeValue(this.data, change, effect);
            return field.applyChange(acc, {}, { ...change, value: changeValue });
        }, initial ?? foundry.utils.getProperty(this.actor?._source, path) ?? 0);
    }
}