import DataCompareConditional from './dataCompareConditional.mjs';
import WeaponRestrictionConditional from './weaponRestrictionConditional.mjs';
import ActionTypeConditional from './actionTypeConditional.mjs';
import DamageTypeConditional from './damageTypeConditional.mjs';
import StatusConditional from './statusConditional.mjs';
import DualityConditional from './dualityConditional.mjs';
import { conditionalTypes as types } from '../../../config/effectConfig.mjs';

export const conditionalTypes = {
    [types.dataCompare.id]: DataCompareConditional,
    [types.weaponRestriction.id]: WeaponRestrictionConditional,
    [types.actionType.id]: ActionTypeConditional,
    [types.damageType.id]: DamageTypeConditional,
    [types.status.id]: StatusConditional,
    [types.duality.id]: DualityConditional
}