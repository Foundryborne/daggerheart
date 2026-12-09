export {};

// make sure every type data has a static type string, and include in the base actor types
// This allows if statements that check the type to narrow the type to the correct one

declare module './colossusAdversaryType.mjs' {
    export default interface ColossusAdversaryType {
        type: 'colossus';
        role: 'framework' | 'part';
        parts: { uuid: string; quantity: string }[];
    }
}

declare module './hordeAdversaryType.mjs' {
    export default interface HordeAdversaryType {
        type: 'horde';
    }
}