import DHBaseAction from './baseAction.mjs';

export default class DhCountdownAction extends DHBaseAction {
    static extraSchemas = [...super.extraSchemas, 'countdown'];

    get defaultValues() {
        return {
            ...super.defaultValues,
            countdown: {
                name: this.parent.parent.name,
                img: this.img,
                progress: {
                    startFormula: '1',
                },
            },
        };
    }

    /** @inheritdoc */
    static getSourceConfig(parent) {
        const updateSource = game.system.api.data.actions.actionsTypes.base.getSourceConfig(parent);
        updateSource.name = game.i18n.localize('DAGGERHEART.ACTIONS.Config.countdown.startCountdown');
        updateSource['countdown'] = [
            {
                ...game.system.api.data.countdowns.DhCountdown.defaultCountdown(),
                name: parent.parent.name,
                img: parent.parent.img,
                progress: {
                    startFormula: '1',
                },
            },
        ];

        return updateSource;
    }

    /** @inheritDoc */
    static migrateData(source) {
        for (const countdown of Object.values(source.countdown)) {
            if (countdown.progress.max) {
                countdown.progress.startFormula = countdown.progress.max;
                countdown.progress.start = 1;
                countdown.progress.max = null;
            }
            if (countdown.defaultOwnership) {
                // Inherit (-1) is use default, and None (0) is hidden. All others are visible
                countdown.hidden = countdown.defaultOwnership === -1 ? null : countdown.defaultOwnership === 0;
                delete countdown.defaultOwnership;
            }
        }

        return super.migrateData(source);
    }
}
