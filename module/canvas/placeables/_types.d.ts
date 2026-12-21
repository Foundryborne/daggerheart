export {};

declare module './token.mjs' {
    export default interface DhTokenPlaceable {
        actor: DhActor | null;
        document: DhTokenDocument;
    }
}