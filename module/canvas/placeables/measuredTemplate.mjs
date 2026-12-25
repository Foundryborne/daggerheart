export default class DhMeasuredTemplate extends foundry.canvas.placeables.MeasuredTemplate {
    _refreshRulerText() {
        super._refreshRulerText();

        const rangeMeasurementSettings = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.variantRules
        ).rangeMeasurement;
        if (rangeMeasurementSettings.enabled) {
            const splitRulerText = this.ruler.text.split(' ');
            if (splitRulerText.length > 0) {
                const rulerValue = Number(splitRulerText[0]);
                const result = DhMeasuredTemplate.getRangeLabels(rulerValue, rangeMeasurementSettings);
                this.ruler.text = result.distance + (result.units ? ' ' + result.units : '');
            }
        }
    }

    static getRangeLabels(distanceValue, settings = canvas.scene?.rangeSettings) {
        if (!settings?.enabled) {
            return { distance: distanceValue, units: canvas.scene?.grid?.units }
        }

        const result = { distance: distanceValue, units: '' };
        distanceValue = Math.round(distanceValue / canvas.grid.distance) * canvas.grid.distance; // round down to nearest 5 
        const distanceKey = ['melee', 'veryClose', 'close', 'far'].find(r => settings[r] >= distanceValue);
        result.distance = _loc(CONFIG.DH.GENERAL.range[distanceKey ?? 'veryFar']?.label);
        return result;
    }
}
