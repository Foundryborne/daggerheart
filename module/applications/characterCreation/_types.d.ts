import DHAncestry from '../../data/item/ancestry.mjs';
import DHArmor from '../../data/item/armor.mjs';
import DHClass from '../../data/item/class.mjs';
import DHCommunity from '../../data/item/community.mjs';
import DHDomainCard from '../../data/item/domainCard.mjs';
import DHSubclass from '../../data/item/subclass.mjs';
import DHWeapon from '../../data/item/weapon.mjs';
import { CharacterCreatorData } from './data.mjs';

interface LoadedData {
    class: DhItem<DHClass> | null;
    subclass: DhItem<DHSubclass> | null;
    community: DhItem<DHCommunity> | null;
    ancestry: DhItem<DHAncestry> | null;
    ancestryName: string | null;
    mixedAncestry: {
        second: DhItem<DHAncestry> | null;
        selected: string[];
    } | null;
    domainCards: DHItem<DHDomainCard>[];
    equipment: {
        primaryWeapon: DhItem<DHWeapon> | null;
        secondaryWeapon: DhItem<DHWeapon> | null;
        armor: DhItem<DHArmor> | null;
        inventory: {
            choiceA: DhItem | null;
            choiceB: DhItem | null;
        }
    }
}

export type LoadedCharacterCreatorData = Omit<CharacterCreatorData, keyof LoadedData> & LoadedData;