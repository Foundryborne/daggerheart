import { DhChatMessage } from '../../documents/_module.mjs';

export interface TargetData {
    id: string;
    actorId: string;
    name: string;
    img: string;
    difficulty?: number;
    evasion?: number;
    resistant?: boolean;
    immune?: boolean;
    damageTakenMultiplier?: number;

    // The below are added during data prep
    hitResult?: { success: boolean } | null;
    saveResult?: { success: boolean } | null;
}

declare module './base.mjs' {
    export default interface DhBaseChatData {
        parent: DhChatMessage<this>;
    }
}

declare module './actorRoll.mjs' {
    export default interface DhActorRoll {
        targets: TargetData[]
    }
}