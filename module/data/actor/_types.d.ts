import DhActor from '../../documents/actor.mjs';
import ColossusAdversaryType from './adversaryTypes/colossusAdversaryType.mjs';
import HordeAdversaryType from './adversaryTypes/hordeAdversaryType.mjs';
import DhCharacter from './character.mjs';

declare module './base.mjs' {
    export default interface BaseDataActor {
        parent: DhActor<this>;
        typeData?: ColossusAdversaryType | HordeAdversaryType | null;
        attribution?: {
            source: string;
            page: number;
            campaignFrame: string;
            artist: string;
            srd: boolean;
        };
        description?: string;
        size?: string;
    }
}

declare module './companion.mjs' {
    export default interface DhCompanion {
        partner: DhActor<DhCharacter>;
    }
}
