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

    const difficulty = actor?.system.difficulty;
    const evasion = actor?.system.evasion;
    const hasResistData = hasDamage && damage?.main && actor;
    const resistData = hasResistData ? 
        actor.getDamageTotalModifications(damage.main.damageTypes, action) : null;

    return {
        actorId: actor?.uuid,
        img: actor?.img,
        difficulty,
        evasion,
        resistant: Boolean(resistData?.resistant),
        immune: Boolean(resistData?.immune),
        damageTakenMultiplier: resistData?.damageTakenMultiplier
    }
}