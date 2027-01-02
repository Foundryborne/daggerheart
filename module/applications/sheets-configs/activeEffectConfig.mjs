import autocomplete from 'autocompleter';
import { pickBy } from '../../helpers/functional.mjs';
import { changeTypes } from '../../data/activeEffect/_module.mjs';
import { getAllResources } from '../../helpers/utils.mjs';

const { FormDataExtended } = foundry.applications.ux;
export default class DhActiveEffectConfig extends foundry.applications.sheets.ActiveEffectConfig {
    constructor(options) {
        super(options);

        const actorType = this.document.actor?.type;
        this.changeChoices = DhActiveEffectConfig.getChangeChoices({ actorType });
        this.damageReductionCostOptionKeys = Object.keys(pickBy(CONFIG.DH.GENERAL.healingTypes, (_, k) => [
            'hitPoints',
            'stress',
            'hope',
            'hope',
            'armor'
        ].includes(k)));
    }

    static DEFAULT_OPTIONS = {
        classes: ['daggerheart', 'sheet', 'dh-style'],
        actions: {
            showItem: DhActiveEffectConfig.#onShowItem,
            addEphemeralCost: DhActiveEffectConfig.#onAddEphemeralCost,
            removeEphemeralCost: DhActiveEffectConfig.#onRemoveEphemeralCost,
            addConditional: DhActiveEffectConfig.#onAddConditional,
            removeConditional: DhActiveEffectConfig.#onRemoveConditional,
            addCustomChange: DhActiveEffectConfig.#onAddCustomChange,
            removeCustomChange: DhActiveEffectConfig.#onRemoveCustomChange,
            addDamageReductionCost: DhActiveEffectConfig.#onAddDamageReductionCost,
            deleteDamageReductionCost: DhActiveEffectConfig.#onDeleteDamageReductionCost
        }
    };

    static PARTS = {
        header: { template: 'systems/daggerheart/templates/sheets/activeEffect/header.hbs' },
        tabs: { template: 'templates/generic/tab-navigation.hbs' },
        details: { template: 'systems/daggerheart/templates/sheets/activeEffect/details.hbs', scrollable: [''] },
        conditionals: { 
            template: 'systems/daggerheart/templates/sheets/activeEffect/conditionals.hbs',
            scrollable: ['']
        },
        settings: { template: 'systems/daggerheart/templates/sheets/activeEffect/settings.hbs' },
        changes: {
            template: 'systems/daggerheart/templates/sheets/activeEffect/changes.hbs',
            templates: ['systems/daggerheart/templates/sheets/activeEffect/change.hbs'],
            scrollable: ['']
        },
        footer: { template: 'systems/daggerheart/templates/sheets/global/tabs/tab-form-footer.hbs' }
    };

    static TABS = {
        sheet: {
            tabs: [
                { id: 'details', icon: 'fa-solid fa-book' },
                { id: 'settings', icon: 'fa-solid fa-bars', label: 'DAGGERHEART.GENERAL.Tabs.settings' },
                { id: 'conditionals', icon: 'fa-solid fa-sliders', label: 'DAGGERHEART.GENERAL.Tabs.conditionals' },
                { id: 'changes', icon: 'fa-solid fa-gears' }
            ],
            initial: 'details',
            labelPrefix: 'EFFECT.TABS'
        }
    };

    /**
     * Get ChangeChoices for the changes autocomplete. Static for use in this class aswell as in settings-active-effect-config.mjs
     * @param {object} [options]
     * @param {string} [options.actorType] the actor to filter the choices to
     * @returns {ChangeChoice { value: string, label: string, hint: string, group: string }[]}
     */
    static getChangeChoices({ actorType } = {}) {
        const ignoredActorKeys = ['config', 'DhEnvironment', 'DhParty', 'DhNPC'];
        const ignoredRuleKeys = ['standardAttack'];

        const getAllLeaves = (root, group, ignoredKeys = [], parentPath = '') => {
            const leaves = [];
            const rootKey = `${parentPath ? `${parentPath}.` : ''}${root.name}`;
            for (const field of Object.values(root.fields)) {
                if (field instanceof foundry.data.fields.SchemaField)
                    leaves.push(...getAllLeaves(field, group, ignoredKeys, rootKey));
                else if (!ignoredKeys.includes(field.name))
                    leaves.push({
                        value: `${rootKey}.${field.name}`,
                        label: game.i18n.localize(field.label),
                        hint: game.i18n.localize(field.hint),
                        group
                    });
            }

            return leaves;
        };

        const extraChoices = Object.entries(CONFIG.DH.ACTOR.activeEffectExtraPaths).reduce((acc, [key, paths]) => {
            acc[key] = paths.map(x => ({
                ...x,
                label: _loc(x.label),
                hint: x.hint ? _loc(x.hint) : null,
                group: _loc(x.group),
                isFullPath: true
            }));

            return acc;
        }, {});

        return Object.keys(game.system.api.models.actors).reduce((acc, key) => {
            if (ignoredActorKeys.includes(key)) return acc;

            const model = game.system.api.models.actors[key];
            if (actorType && model.metadata.type && model.metadata.type !== actorType) {
                return acc;
            }

            const group = game.i18n.localize(model.metadata.label);
            const attributes = CONFIG.Token.documentClass.getTrackedAttributes(model.metadata.type);

            const getTranslations = path => {
                if (path === 'resources.hope.max')
                    return {
                        label: game.i18n.localize('DAGGERHEART.SETTINGS.Homebrew.FIELDS.maxHope.label'),
                        hint: ''
                    };

                const field = model.schema.getField(path);
                return {
                    label: field ? game.i18n.localize(field.label) : path,
                    hint: field ? game.i18n.localize(field.hint) : ''
                };
            };

            const bars = attributes.bar.flatMap(x => {
                const joined = `${x.join('.')}.max`;
                return { value: joined, ...getTranslations(joined), group };
            });
            const values = attributes.value.flatMap(x => {
                const joined = x.join('.');
                return { value: joined, ...getTranslations(joined), group };
            });

            const bonuses = getAllLeaves(model.schema.fields.bonuses, group);
            const rules = getAllLeaves(model.schema.fields.rules, group, ignoredRuleKeys);
            const extra = extraChoices[model.metadata.type];

            acc.push(...extra, ...bars, ...values, ...rules, ...bonuses);

            return acc;
        }, extraChoices.allActors);
    }

    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);
        const changeChoices = this.changeChoices;

        for (const element of htmlElement.querySelectorAll('.effect-change-input')) {
            autocomplete({
                input: element,
                fetch: function (text, update) {
                    if (!text) {
                        update(changeChoices);
                    } else {
                        text = text.toLowerCase();
                        var suggestions = changeChoices.filter(n => n.label.toLowerCase().includes(text));
                        update(suggestions);
                    }
                },
                render: function (item, search) {
                    const label = game.i18n.localize(item.label);
                    const matchIndex = label.toLowerCase().indexOf(search.toLowerCase());

                    const beforeText = label.slice(0, matchIndex);
                    const matchText = label.slice(matchIndex, matchIndex + search.length);
                    const after = label.slice(matchIndex + search.length, label.length);

                    const element = document.createElement('li');
                    element.innerHTML =
                        `${beforeText}${matchText ? `<strong>${matchText}</strong>` : ''}${after}`.replaceAll(
                            ' ',
                            '&nbsp;'
                        );
                    if (item.hint) {
                        element.dataset.tooltip = game.i18n.localize(item.hint);
                    }

                    return element;
                },
                renderGroup: function (label) {
                    const itemElement = document.createElement('div');
                    itemElement.textContent = game.i18n.localize(label);
                    return itemElement;
                },
                onSelect: function (item) {
                    element.value = item.isFullPath ? item.value : `system.${item.value}`;
                },
                click: e => e.fetch(),
                customize: function (_input, _inputRect, container) {
                    container.style.zIndex = foundry.applications.api.ApplicationV2._maxZ;
                },
                minLength: 0
            });
            // Block submit from enter key in case it was autocomplete handling
            // While autocompleter has a preventSubmit param, it doesn't seem to work here
            element.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                }
            })
        }

        // Generally hide flat multiplier if multiplier isn't set to flat
        for (const formulaRow of htmlElement.querySelectorAll('.formula')) {
            const multiplier = formulaRow.querySelector('.multiplier select');
            const flatMultiplierContainer = formulaRow.querySelector('.flatMultiplier');
            if (multiplier && flatMultiplierContainer) {
                multiplier.addEventListener('change', () => {
                    flatMultiplierContainer.hidden = multiplier.value !== 'flat';
                });
            }
        }

        // Add listeners for situations where we need to immediately submit
        // todo: consider generalizing as some sort of data-submit-on-change property
        htmlElement.querySelector('.stacking-change-checkbox')
            ?.addEventListener('change', this.#onStackingChangeToggle.bind(this));
        htmlElement.querySelector('.range-dependence-change-checkbox')
            ?.addEventListener('change', this.#onRangeDependenceChangeToggle.bind(this));
        htmlElement.querySelector('.armor-damage-thresholds-checkbox')
            ?.addEventListener('change', this.#onArmorDamageThresholdToggle.bind(this));
        for (const element of htmlElement.querySelectorAll('.bonus-adjustment-type-select')) {
            element.addEventListener('change', this.#onBonusAdjustmentTypeChange.bind(this));
        }

        for (const element of htmlElement.querySelectorAll('.ephemeral-scalable-checkbox')) {
            element.addEventListener('change', this.#onEphemeralScalableChange.bind(this));
        }

        // Handle changes in bonus change types
        for (const bonusEl of htmlElement.querySelectorAll('fieldset[data-type=bonus]')) {
            const affects = bonusEl.querySelector('.affects select');
            const multiplier = bonusEl.querySelector('.multiplier select');
            const custom = bonusEl.querySelector('.custom');
            const basicFormula = bonusEl.querySelector('.basic-formula');
            const damageTypeArea = bonusEl.querySelector('.damageType');
            const damageType = damageTypeArea.querySelector('select');
            if (affects && damageTypeArea && damageType) {
                affects.addEventListener('change', () => {
                    damageTypeArea.hidden = affects.value !== 'damage';
                    if (affects.value !== 'damage') {
                        damageType.value = '';
                    }
                })
            }
            multiplier.addEventListener('change', () => {
                const multiplierValue = multiplier.value;
                basicFormula.hidden = multiplierValue === 'custom';
                custom.hidden = multiplierValue !== 'custom';
            });
        }
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        context.nameSlug = this.document.name.slugify();
        context.systemFields = context.document.system.schema.fields;

        return context;
    }

    async _preparePartContext(partId, context) {
        const partContext = await super._preparePartContext(partId, context);
        switch (partId) {
            case 'header':
                const localizationType = this.document.type.capitalize();
                partContext.effectSubTypeLabel = _loc(`DAGGERHEART.ACTIVEEFFECT.${localizationType}.subtitle`);
                partContext.effectSubTypeTooltip = _loc(`DAGGERHEART.ACTIVEEFFECT.${localizationType}.subtitleTooltip`);
                const originItem = this.document?.item ?? await fromUuid(this.document.origin);
                if (originItem) {
                    partContext.originItem = originItem.item ?? (originItem instanceof Item ? originItem : null);
                }
                break;
            case 'details':
                partContext.isItemEffect = partContext.isItemEffect || this.options.isSetting;
                const useGeneric = game.settings.get(
                    CONFIG.DH.id,
                    CONFIG.DH.SETTINGS.gameSettings.ShowGenericStatusEffects
                );
                if (!useGeneric) {
                    partContext.statuses = Object.values(CONFIG.DH.GENERAL.conditions()).map(status => ({
                        value: status.id,
                        label: game.i18n.localize(status.name)
                    }));
                }
                break;
            case 'settings':
                const groups = {
                    time: _loc('EFFECT.DURATION.UNITS.GROUPS.time'),
                    combat: _loc('EFFECT.DURATION.UNITS.GROUPS.combat')
                };
                partContext.durationUnits = CONST.ACTIVE_EFFECT_DURATION_UNITS.map(value => ({
                    value,
                    label: _loc(`EFFECT.DURATION.UNITS.${value}`),
                    group: CONST.ACTIVE_EFFECT_TIME_DURATION_UNITS.includes(value) ? groups.time : groups.combat
                }));

                if (this.document.type === 'ephemeral') {
                    partContext.ephemeralCostOptions = getAllResources();
                }

                break;
            case 'conditionals': 
                partContext.conditionalOptions = CONFIG.DH.EFFECTS.conditionalTypes;
                break;
            case 'changes':
                const typedChanges = (this.document._source.changes ?? []).reduce((acc, change, index) => {
                    acc[change.type] ??= [];
                    acc[change.type].push({ ...change, index });
                    return acc;
                }, {});
                partContext.changes = partContext.changes.filter(c => !!c);
                partContext.typedChanges = typedChanges;
                partContext.creatableTypes = Object.keys(changeTypes)
                    .filter(t => !typedChanges[t] || !typedChanges[t][0].single)
                    .map(t => ({ value: t, label: _loc(CONFIG.DH.EFFECTS.customChangeTypes[t]?.label) }))
                    .sort((a, b) => a.label.localeCompare(b.label));
                
                partContext.damageReductions = this.document.changes.reduce((acc, x, index) => {
                    if (x.type === 'damageReduction') {
                        const baseCostOptions = this.damageReductionCostOptionKeys.reduce((acc, costKey) => {
                            if (!x.value.costs.find(x => x.type === costKey)) {
                                acc[costKey] = CONFIG.DH.GENERAL.healingTypes[costKey];
                            }

                            return acc;
                        }, {});
                        acc.push({
                            ...x,
                            changeIndex: index,
                            value: {
                                ...x.value,
                                costs: x.value.costs.map(x => ({
                                    ...x,
                                    costOptions: { 
                                        ...(x.type ? { [x.type]: CONFIG.DH.GENERAL.healingTypes[x.type]} : {}), 
                                        ...baseCostOptions 
                                    }
                                })) 
                            }
                        });
                    }

                    return acc;
                }, []);
                break;
        }

        return partContext;
    }

    #onStackingChangeToggle(event) {
        const stackingFields = this.document.system.schema.fields.stacking.fields;
        const systemData = {
            stacking: event.target.checked
                ? { value: stackingFields.value.initial, max: stackingFields.max.initial }
                : null
        };
        return this.submit({ updateData: { system: systemData } });
    }

    #onRangeDependenceChangeToggle(event) {
        const rangeFields = this.document.system.schema.fields.rangeDependence.fields;
        const systemData = {
            rangeDependence: event.target.checked
                ? _replace({
                    type: rangeFields.type.initial,
                    target: rangeFields.target.initial,
                    range: rangeFields.range.initial
                })
                : null
        };
        return this.submit({ updateData: { system: systemData } });
    }

    #onArmorDamageThresholdToggle(event) {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system?.changes ?? {});
        const index = Number(event.target.dataset.index);
        if (event.target.checked) {
            changes[index].value.damageThresholds = { major: 0, severe: 0 };
        } else {
            changes[index].value.damageThresholds = null;
        }

        return this.submit({ updateData: { system: { changes } } });
    }

    // Trigger a submission with existing data, and include the bonus adjustment type change
    #onBonusAdjustmentTypeChange(event) {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system?.changes ?? {});
        const index = Number(event.target.dataset.index);
        if (changes[index]) {
            changes[index].change.type = event.target.value;
        }
        return this.submit({ updateData: { system: { changes } } });
    }

    #onEphemeralScalableChange(event) {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const costs = Object.values(submitData.system.costs ?? {});
        costs[event.target.dataset.costKey].scalable = event.target.checked;
        costs[event.target.dataset.costKey].step ??= 1;

        return this.submit({ updateData: { system: { costs } } });
    }

    static #onAddDamageReductionCost(event) {
        const element = event.target.closest('[data-reduction-index]')
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system?.changes ?? {});
        const index = Number(element.dataset.reductionIndex);

        changes[index].value.costs = changes[index].value.costs ? Object.values(changes[index].value.costs) : [];
        const availableType = this.damageReductionCostOptionKeys
            .find(x => !changes[index].value.costs.some(cost => cost.type === x));
        if (!availableType) return;

        changes[index].value.costs.push({ type: availableType, value: 1 });

        return this.submit({ updateData: { system: { changes } } });
    }

    static #onDeleteDamageReductionCost(event) {
        const { reductionIndex, costIndex } = 
            event.target.closest('[data-reduction-index]').dataset;
        
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system?.changes ?? {});
        const rIndex = Number(reductionIndex);
        const cIndex = Number(costIndex);
        changes[rIndex].value.costs = Object.values(changes[rIndex].value.costs);
        changes[rIndex].value.costs.splice(cIndex, 1); 

        return this.submit({ updateData: { system: { changes } } });
    }

    /** @inheritdoc */
    _renderChange(context) {
        const { change, index, defaultPriority } = context;
        if (!(change.type in CONST.ACTIVE_EFFECT_CHANGE_TYPES)) return null;

        const changeTypesSchema = this.document.system.schema.fields.changes.element.types;
        const fields = context.fields ?? (changeTypesSchema[change.type] ?? changeTypesSchema.add).fields;
        if (typeof change.value !== 'string') change.value = JSON.stringify(change.value);
        Object.assign(
            change,
            ['key', 'type', 'value', 'priority'].reduce((paths, fieldName) => {
                paths[`${fieldName}Path`] = `system.changes.${index}.${fieldName}`;
                return paths;
            }, {})
        );
        return (
            game.system.api.documents.DhActiveEffect.CHANGE_TYPES[change.type].render?.(
                change,
                index,
                defaultPriority
            ) ??
            foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/sheets/activeEffect/change.hbs',
                {
                    change,
                    index,
                    defaultPriority,
                    fields,
                    types: Object.keys(CONST.ACTIVE_EFFECT_CHANGE_TYPES).reduce((r, key) => {
                        r[key] = foundry.documents.ActiveEffect.CHANGE_TYPES[key].label;
                        return r;
                    }, {})
                }
            )
        );
    }

    /** @inheritDoc */
    _onChangeForm(_formConfig, event) {
        if (foundry.utils.isElementInstanceOf(event.target, 'select') && event.target.name === 'system.duration.type') {
            const durationSection = this.element.querySelector('.custom-duration-section');
            if (event.target.value === 'custom') durationSection.classList.add('visible');
            else durationSection.classList.remove('visible');

            const durationDescription = this.element.querySelector('.duration-description');
            if (event.target.value === 'temporary') durationDescription.classList.add('visible');
            else durationDescription.classList.remove('visible');
        }

        const conditionalComparatorMatch = event.target.name.match(/system.conditionals.\d.comparator/);
        if (conditionalComparatorMatch) {
            const parent = event.target.closest('[data-index]');
            const comparator = CONFIG.DH.EFFECTS.conditionalComparators[event.target.value];
            parent.querySelector('.conditional-value').hidden = comparator.ignoresValue;
        }

        if (event.target.name.match('name')) {
            for (const element of this.element.querySelectorAll('[data-placeholder-is-name]')) {
                element.placeholder = event.target.value;
            }
            for (const element of this.element.querySelectorAll('[data-placeholder-is-name-slug]')) {
                element.placeholder = event.target.value.slugify();
            }
        }
    }

    /** @inheritDoc */
    _processFormData(event, form, formData) {
        const submitData = super._processFormData(event, form, formData);
        if (submitData.start && !submitData.start.time) submitData.start.time = '0';
        else if (!submitData) submitData.start = null;

        return submitData;
    }

    /** @inheritDoc */
    _processSubmitData(event, form, submitData, options) {
        if (this.options.isSetting) {
            // Settings should update source instead
            this.document.updateSource(submitData);
            this.render();
        } else {
            return super._processSubmitData(event, form, submitData, options);
        }
    }

    /** Creates an active effect config for a setting */
    static async configureSetting(effect, options = {}) {
        const document = new CONFIG.ActiveEffect.documentClass({ ...foundry.utils.duplicate(effect), _id: effect.id });
        return new Promise(resolve => {
            const app = new this({ document, ...options, isSetting: true });
            app.addEventListener(
                'close',
                () => {
                    const newEffect = app.document.toObject(true);
                    newEffect.id = newEffect._id;
                    delete newEffect._id;
                    resolve(newEffect);
                },
                { once: true }
            );
            app.render({ force: true });
        });
    }

    /* -------------------------------------------- */
    /*  Event handlers                              */
    /* -------------------------------------------- */
    
    /**
     * Handles viewing an item linked from the effect header
     * @this {DhActiveEffectConfig}
     * @type {ApplicationClickAction}
     */
    static #onShowItem(_event, button) {
        const { itemId } = button.dataset;
        if (!itemId) return;
        const item = fromUuidSync(itemId);
        if (item.visible) item.sheet?.render({ force: true });
    }

    static #onAddEphemeralCost() {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const existingCosts = submitData.system.costs ? Object.values(submitData.system.costs) : [];
        const updatedCosts = [...existingCosts, { type: 'hope', value: 1 }];

        return this.submit({ updateData: { 
            'system.costs': updatedCosts
        }});
    }

    static #onRemoveEphemeralCost(_event, button) {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        if (!submitData.system.costs) return;

        const updatedCosts = Object.values(submitData.system.costs)
            .filter((_, index) => index !== Number.parseInt(button.dataset.index))
        return this.submit({ updateData: { 
            'system.costs': updatedCosts
        }});
    }

    /**
     * Handles adding a conditional
     * @this {DhActiveEffectConfig}
     * @type {ApplicationClickAction}
     */
    static #onAddConditional() {
        const type = this.element.querySelector('.conditional-select-input').value;
        const conditionals = [...this.document.system.conditionals, { type }];
        event.target.value = '';
        return this.submit({ updateData: { system: { conditionals } } });
    }

    /**
     * Handles removing a conditional
     * @this {DhActiveEffectConfig}
     * @type {ApplicationClickAction}
     */
    static #onRemoveConditional(_event, button) {
        const conditionals = this.document.system.conditionals
        const index = Number(button.dataset.index);
        conditionals.splice(index, 1);
        return this.submit({ updateData: { system: { conditionals } } });
    }

    /**
     * Handles adding a custom change type
     * @this {DhActiveEffectConfig}
     * @type {ApplicationClickAction}
     */
    static #onAddCustomChange() {
        const select = this.element.querySelector('.change-type');
        const changeType = game.system.api.data.activeEffects.changeTypes[select?.value];
        if (!changeType) return;

        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system?.changes ?? {});
        changes.push(changeType.getInitialValue());
        return this.submit({ updateData: { system: { changes } } });
    }

    /**
     * Handles removing a custom change type
     * @this {DhActiveEffectConfig}
     * @type {ApplicationClickAction}
    */
    static #onRemoveCustomChange(event) {
        const submitData = this._processFormData(null, this.form, new FormDataExtended(this.form));
        const changes = Object.values(submitData.system.changes);
        const index = Number(event.target.dataset.index);
        changes.splice(index, 1);
        return this.submit({ updateData: { system: { changes } } });
    }
}
