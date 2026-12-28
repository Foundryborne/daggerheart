import DhChatMessage from '../../documents/chatMessage.mjs';
import BonusChange from '../activeEffect/changeTypes/bonus.mjs';
import { DHDamageData, DHResourceData } from '../fields/action/damageField.mjs';
import * as dice from './_module.mjs';

/**
 * Data used to build a RollConfig object such as duality rolls.
 * @see MoveContext
 */
interface MoveContextParams {
    event: Event;
    actor: DhActor;
    item: DhItem;
    action: DHBaseAction;
    /** Not persisted, but if set, informs followup events of what message to update */
    message: DhChatMessage;

    title: string;
    headerTitle: string;
    actionType: string;
    selectedMessageMode: unknown;
    tierLimit: number;
    modifications: unknown;
    targets: DhTokenDocument[];
    countdowns: unknown;
    hasRoll: boolean;

    /** The list of selected experiences */
    experiences: string[];
    /** The list of selected costs */
    costs: MoveCost[];
    /** The uses that will be spent by this action */
    uses: {
        value: number;
        max: string;
        recovery: string;
        consumeOnSuccess: boolean;
    };

    roll: MoveRollProps;
    damage: unknown;
    damageOptions: {
        groupAttack?: boolean;
        duality?: 'hope' | 'fear';
        tempModifiers?: Record<string, unknown>;
    };
    skips: {
        resources?: boolean;
        triggers?: boolean;
        createMessage?: boolean;
        updateCountdowns?: boolean;
        reaction?: boolean;
        bonusEffects?: boolean;
        damageEffects?: boolean;
    };        
    source: {
        /** uuid of the actor this roll is coming from */
        actor: string;
        item: string;
        action: string;
        originItem: string;
    };
    evaluated: dice.DHRoll;

    /** Processing flags. Not part of the move, but tracks information about its usage */
    flags?: Partial<MoveFlags>;
}

export interface MoveRollProps {
    rollClass?: keyof typeof CONFIG.Dice.daggerheart;
    lite?: boolean;
    type?: string;
    trait?: string;
    fateType?: string;
    difficulty?: number;
    hopeDice?: number;
    fearDice?: number;
}

/** Processing flags. Not part of the move, but tracks information about its usage */
export interface MoveFlags {
    /** If set, skips creation of dedicated toChat messages. Used to prevent duplicates. */
    actionChatMessageHandled: boolean;
    /** If set, spentResources has been executed */
    resourcesSpent: boolean;
    /** If set, roll sound will be muted by the system */
    mute: boolean;
}

export interface MoveCost {
    key: string; 
    scale: number; 
    step: number; 
    total: number; 
    enabled: boolean; 
    max: number; 
    maxStep: number;
}

export interface BonusEffect {
    id: string;
    name: string;
    description: string;
    conditionalTypes: string[];
    changes: unknown[];
    bonuses: BonusChange[];
    conditionalsPassed: boolean;
    selected: boolean;
    costs: unknown[];
}

declare module './baseAction.mjs' {
    export default interface DHBaseAction {
        _id: string;
        systemPath: string;
        type?: string;
        baseAction: boolean;
        name?: string;
        description: string;
        img?: string;
        chatDisplay: boolean;
        originItem: object;
        actionType: string;
        targetUuid?: string;
        
        damage: {
            main: DHDamageData;
            /** An iterable record of items (todo: type the iterable record) */
            resources: Record<string, DHResourceData>;
        }
    }
}
