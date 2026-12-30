import { sortBy } from '../../helpers/functional.mjs';

const { HandlebarsApplicationMixin, ApplicationV2 } = foundry.applications.api;

/** 
 * Prompts for a subclass choice of a class
 * This would be a dialog if foundry allowed buttonless dialogs
 */
export class SelectSubclassDialog extends HandlebarsApplicationMixin(ApplicationV2) {
    /** @param {DhItem<InstanceType<typeof CONFIG.Item.dataModels.class>>} classItem */
    constructor(options, classItem) {
        super(options);
        this.classItem = classItem;
    }

    static DEFAULT_OPTIONS = {
        window: {
            width: 300
        },
        classes: ['daggerheart', 'dialog', 'dh-style', 'select-subclass'],
        actions: {
            select: this.#onSelect
        }
    }
    
    static PARTS = {
        main: {
            template: '/systems/daggerheart/templates/characterCreation/select-subclass-dialog.hbs'
        }
    };

    async _prepareContext(options) {
        const context = await super._prepareContext(options);

        const classItem = this.classItem;
        const choices = await classItem.system.fetchSubclasses();
        sortBy(choices.sort(), c => c.pack ? 0 : 1); // sort by name then pack vs no pack
        context.choices = choices;

        if (choices.length === 0) {
            ui.notifications.warn(_loc('DAGGERHEART.APPLICATIONS.CharacterCreation.Notifications.classMissingSubclass'));
            await this.close();
        }

        return context;
    }

    /** @this {SelectSubclassDialog} */
    static async #onSelect(_, target) {
        const selected = target.dataset.uuid;
        this.selected = await fromUuid(selected);
        this.close();
    }

    resolve() {
        return new Promise(resolve => {
            this.render(true);
            this.addEventListener('close', event => {
                resolve(this.selected ?? null);
            });
        });
    }
}