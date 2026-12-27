import { resolveNearestDocument } from '../../helpers/utils.mjs';

/**
 * A collection of effect objects extracted from the actor for a specific type of roll.
 * @extends {Collection<string, import("./_types").BonusEffect>}
 */
export class BonusEffectCollection extends Collection {
    constructor(data, { type } = {}) {
        super();
        this.type = type ?? 'roll';
        this.update(data);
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
        for (const item of list) {
            const existing = this.get(item.id);

            // If changes have led to a conditional swap, update selection to match
            if (existing && existing.conditionalsPassed !== item.conditionalsPassed) {
                existing.selected = item.conditionalsPassed;
            }

            const newItem = foundry.utils.mergeObject(
                existing ?? {}, 
                { ...item, selected: existing?.selected ?? item?.selected },
                { recursive: false }
            );

            this.set(item.id, newItem);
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

    getEffectCosts({ effectId } = {}) {
        const effect = this.get(effectId);
        if (!effect || effect.origEffect.type !== 'ephemeral') return [];

        return effect.origEffect.system.costs.map(c => ({
            ...c,
            ephKey: effect.id,
            key: c.type,
            value: c.value,
            name: effect.name,
            itemId: c.type === 'resource' ? effect.origEffect.item?.id : null
        }));
    }

    /**
     * Grabs all instances of ActiveEffect.change values from the toggleable bonusEffects of the roll 
     * that match a given change.key partial path.
     * @param {rollData} rollData The roll data to extract from 
     * @returns {[{ label: string; value: any; damageType?: "physical" | "magical" | null}]}
     */
    getModifiers(rollData) {
        const path = `system.bonuses.${this.type}`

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
                    rollData,
                    change,
                    effect.origEffect,
                    { useUnmodifiedRolldata: true }
                );
                const typedValue = change.type === 'add' ? changeValue : (Number.isNumeric(changeValue) ? -changeValue : `-1 * (${changeValue})`);
                modifiers.push({ label: effect.name, value: typedValue });
            }
            for (const bonus of effect.bonuses) {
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
    getTotalBonus(path, { initial = 0 } = {}) {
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
        }, initial);
    }
}