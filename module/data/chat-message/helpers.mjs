/** 
 * @import DhActorRoll from "./actorRoll.mjs";
 * @import DhChatMessage from "../../documents/chatMessage.mjs";
 */


/** 
 * Retrieves chat target data to be saved into the chat message.
 * It also retrieves some extra data prep related properties that the data model prunes, but is useful for selected.
 * @param {DhTokenDocument} token
 * @param {MoveContext | DhChatMessage<DhActorRoll>} [moveOrMessage] the move or message, omit to avoid cloning
 * @returns {import("./_types").TargetData}
 */
export function getChatTargetData(token, moveOrMessage) {
    token = token.document ?? token; // ensure its a document
    const actor = token.actor;
    const difficulty = actor?.system.difficulty;
    const evasion = actor?.system.evasion;
    const mainDamage = moveOrMessage?.hasDamage ? moveOrMessage?.damage?.main : null;
    const modifications = actor && mainDamage 
        ? actor.getDamageTotalModifications(mainDamage.damageTypes, moveOrMessage)
        : {};
    return {
        actorId: actor?.uuid,
        img: actor?.img,
        id: token.id,
        name: token.name,
        difficulty,
        evasion,
        ...modifications
    };
}

/** 
 * Retrieves chat target data to be merged into the chat message
 * This pulls specific props and needs to be merged into the actual data
 * @param {import("./_types").TargetData} data
 * @param {MoveContext | DhChatMessage<DhActorRoll>} moveOrMessage
 */
export function updateChatTargetData(data, moveOrMessage) {
    const actor = fromUuidSync(data.actorId);
    const difficulty = actor?.system.difficulty;
    const evasion = actor?.system.evasion;
    const mainDamage = moveOrMessage?.hasDamage ? moveOrMessage?.damage?.main : null;
    const modifications = actor && mainDamage 
        ? actor.getDamageTotalModifications(mainDamage.damageTypes, moveOrMessage) : {};
    return {
        ...data,
        img: actor?.img ?? data.img,
        difficulty,
        evasion,
        ...modifications
    };
}