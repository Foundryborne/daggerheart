import { MigrationHandlerBase } from './base.mjs';

/** 
 * Generic settings were a appearance (client) setting default to true but are now a world setting default to false.
 * This migrates to the new setting
 */
export class Migration_2_14_0_FoundryStatus extends MigrationHandlerBase {
    /** @inheritdoc */
    version = '2.14.0';

    migrate() {
        const setting = game.settings.storage.get('client').getItem('daggerheart.Appearance');
        if (!setting) return;

        try {
            const data = JSON.parse(setting);
            if (data?.showGenericStatusEffects) {
                game.settings.set(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.ShowGenericStatusEffects, true);
            }
        } catch (ex) {
            console.error('Failed to migrate foundry status effects setting', ex);
        }
    }
}

