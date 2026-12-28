/** 
 * @import DhActorRoll from "./actorRoll.mjs";
 * @import DhChatMessage from "../../documents/chatMessage.mjs";
 */

/** 
 * Retrieves chat target data to be saved into the chat message.
 * It also retrieves some extra data prep related properties that the data model prunes, but is useful for selected.
 * @param {DhTokenDocument | import("./_types").TargetData} value
 * @param {MoveContext | DhChatMessage<DhActorRoll>} [moveOrMessage] the move or message, omit to avoid cloning
 * @returns {import("./_types").TargetData}
 */
export function getChatTargetData(value, moveOrMessage = null) {
    const PrototypeToken = foundry.data.PrototypeToken;
    const Token = foundry.canvas.placeables.Token;
    const valueIsToken = value instanceof TokenDocument || value instanceof Token || value instanceof PrototypeToken;
    const token = valueIsToken ? value : canvas.scene.tokens.get(value?.id);
    const existingData = valueIsToken ? null : value;

    const actor = token?.actor ?? fromUuidSync(value.actorId);
    const difficulty = actor?.system.difficulty;
    const evasion = actor?.system.evasion;
    const mainDamage = moveOrMessage?.hasDamage ? moveOrMessage?.damage?.main : null;
    const modifications = actor && mainDamage 
        ? actor.getDamageTotalModifications(mainDamage.damageTypes, moveOrMessage)
        : {};
    return {
        ...(existingData ?? {}),
        id: token?.id ?? existingData?.id,
        actorId: actor?.uuid ?? existingData?.actorId,
        img: actor?.img ?? existingData?.actorUuid,
        name: token?.name ?? existingData?.name,
        difficulty,
        evasion,
        ...modifications
    };
}
