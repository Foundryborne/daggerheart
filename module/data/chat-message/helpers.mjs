/** 
 * Retrieves chat target data to be saved into the chat message.
 * It also retrieves some extra data prep related properties that the data model prunes, but is useful for selected.
 * @param {DhTokenDocument} token
 * @param {object} options
 * @param {MoveContext} options.move
 * @returns {import("./_types").TargetData}
 */
export function getChatTargetData(token, options) {
    token = token.document ?? token; // ensure its a document
    const actor = token.actor;
    return {
        id: token.id,
        name: token.name,
        ...getChatActorProps(actor, options)
    };
}

export function getChatActorProps(actor, { hasDamage, damage, action } = {}) {
    if (!actor) return {};

    const difficulty = actor.system.difficulty;
    const evasion = actor.system.evasion;

    let resistant = null;
    let immune = null;
    let damageTakenMultiplier = null;

    const hasResistData = hasDamage && damage?.main;
    if (hasResistData) {
        for (const type of damage.main.damageTypes) {
            if (resistant !== false && actor.system.resistance?.[type]) {
                resistant = actor.system.resistance[type].resistance;
            }
            if (immune !== false && actor.system.resistance?.[type]) {
                immune = actor.system.resistance[type].immunity;
            }
        }

        const actionClone = actor.getActionClone(action);
        const hpDamageTakenMultiplier = actionClone?.system.rules?.attack?.damage?.hpDamageTakenMultiplier;
        damageTakenMultiplier = hpDamageTakenMultiplier && hpDamageTakenMultiplier !== 1 
            ? hpDamageTakenMultiplier : null;
    }

    return {
        actorId: actor?.uuid,
        img: actor?.img,
        difficulty,
        evasion,
        resistant: Boolean(resistant),
        immune: Boolean(immune),
        damageTakenMultiplier: damageTakenMultiplier
    }
}