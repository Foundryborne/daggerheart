import { DHDamageData } from '../../data/fields/action/damageField.mjs';
import { tagifyElement } from '../../helpers/utils.mjs';
import DHBaseActorSettings from '../sheets/api/actor-setting.mjs';

/** 
 * @typedef {import('@client/applications/_types.mjs').ApplicationClickAction} ApplicationClickAction
 * @import { DhAdversary } from '../../data/actor/_module.mjs';
 */

/** @extends {DHBaseActorSettings<DhActor<DhAdversary>>} */
export default class DHAdversarySettings extends DHBaseActorSettings {
    /**@inheritdoc */
    static DEFAULT_OPTIONS = {
        classes: ['adversary-settings'],
        position: { width: 455, height: 'auto' },
        actions: {
            addExperience: this.#onAddExperience,
            removeExperience: this.#onRemoveExperience,
            addAttack: this.#onAddAttack,
            removeAttack: this.#onRemoveAttack,
            addDamage: this.#onAddDamage,
            removeDamage: this.#onRemoveDamage,
            removeColossusPart: this.#onRemoveColossusPart
        }
    };

    /**@override */
    static PARTS = {
        header: {
            id: 'header',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/header.hbs'
        },
        tabs: { template: 'systems/daggerheart/templates/sheets/global/tabs/tab-navigation.hbs' },
        details: {
            id: 'details',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/details.hbs'
        },
        colossus: {
            id: 'colossus',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/colossus.hbs'
        },
        attack: {
            id: 'attack',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/attack.hbs'
        },
        experiences: {
            id: 'experiences',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/experiences.hbs',
            scrollable: ['.scroll-container']
        },
        features: {
            id: 'features',
            template: 'systems/daggerheart/templates/sheets-settings/adversary-settings/features.hbs',
            scrollable: ['']
        }
    };

    /** @override */
    static TABS = {
        primary: {
            tabs: [{ id: 'details' }, { id: 'colossus' }, { id: 'attack' }, { id: 'experiences' }, { id: 'features' }],
            initial: 'details',
            labelPrefix: 'DAGGERHEART.GENERAL.Tabs'
        }
    };

    /**@inheritdoc */
    _attachPartListeners(partId, htmlElement, options) {
        super._attachPartListeners(partId, htmlElement, options);

        const element = htmlElement.querySelector('.adversary-tag-input');
        if (element) {
            tagifyElement(
                element, 
                game.system.tagManager.fetchCategory('adversary'), 
                this.#onUpdateAdversaryTags.bind(this), 
                { enforceWhitelist: false }
            );
        }

        if (partId === 'details') {
            const subTypeOptions = Object.values(CONFIG.DH.ACTOR.adversarySubTypes);
            if (subTypeOptions.length) {
                const element = htmlElement.querySelector('.sub-types-input');
                tagifyElement(element, subTypeOptions, this.#onUpdateSubTypes.bind(this));
            }
        }

        if (partId === 'colossus') {
            for (const element of htmlElement.querySelectorAll('input[data-part-quantity]')) {
                element.addEventListener('blur', () => {
                    const idx = Number(element.closest('[data-idx]').dataset.idx);
                    const parts = this.actor.system.toObject()?.typeData?.parts ?? [];
                    parts[idx].quantity = Number(element.value);
                    this.actor.update({ 'system.typeData.parts': parts });
                })
            }
        }
    }

    async #onUpdateAdversaryTags(options) {
        const document = this.document;
        const selectedTags = options.map(x => ({ identifier: x.name.slugify(), label: x.name }));
        const toRemove = 
            Object.keys(document._source.system.tags)
                .filter(x => !selectedTags.some(t => t.identifier === x));
        const toAdd = selectedTags.filter(t => !(t.identifier in document._source.system.tags)); 

        await document.update({ 
            'system.tags': {
                ...Object.fromEntries(toAdd.map(t => [t.identifier, t])),
                ...Object.fromEntries(toRemove.map(t => [t, _del]))
            }
        });

        game.system.tagManager.registerActorTags('adversary', document);
        if (toRemove.length) game.system.tagManager.cleanTags('adversary', toRemove);
    }

    async #onUpdateSubTypes(options) {
        const document = this.document;
        const selectedSubTypes = options.map(x => x.value);
        const toRemove = Object.keys(document._source.system.subTypes).filter(f => !selectedSubTypes.includes(f));
        const toAdd = selectedSubTypes.filter(f => !(f in document._source.system.subTypes)); 
        await document.update({ 
            'system.subTypes': {
                ...Object.fromEntries(toAdd.map(f => [f, { value: f }])),
                ...Object.fromEntries(toRemove.map(f => [f, _del]))
            }
        });
    }

    /** @inheritdoc */
    _prepareTabs(group) {
        const result = super._prepareTabs(group);

        const actor = this.actor;
        const isColossus = actor.system.typeData?.type === 'colossus';
        const colossusRole = isColossus ? actor.system.typeData.role : null;
        if (group === 'primary') {
            if (!isColossus) delete result.colossus;
            if (colossusRole !== 'framework') delete result.parts;
            if (colossusRole === 'part') delete result.experiences;
        }
        
        return result;
    }

    /** @inheritdoc */
    async _prepareContext(options) {
        const context = await super._prepareContext(options);

        // Get feature groups. Uncategorized go to actions
        const featureFormsTypes = ['passive', 'action', 'reaction'];
        const features = this.document.system.features.sort((a, b) => a.sort - b.sort);
        const featureGroups = featureFormsTypes.map(t => ({
            featureForm: t,
            label: _loc(CONFIG.DH.ITEM.featureForm[t]),
            features: features.filter(f => f.system.featureForm === t)
        }));
        featureGroups[1].features.push(...features.filter(f => !featureFormsTypes.includes(f.system.featureForm)));
        context.featureGroups = featureGroups;
        context.typeDataFields = this.document.system.typeData ? 
            context.systemFields.typeData.types[this.document.system.typeData.type]?.fields : null;
        context.availableSubTypes = Boolean(Object.keys(CONFIG.DH.ACTOR.adversarySubTypes).length);
        context.selectedSubTypes = Object.keys(this.document.system.subTypes);

        // Filter out data that is not configurable for colossi
        // These still exist under the hood, but its more user friendly to exclude
        if (this.actor.system.typeData?.type === 'colossus') {
            context.isColossus = true;
            const role = this.actor.system.typeData.role;
            context.resources = context.resources.filter(r => role === 'framework' ? r.key !== 'hitPoints' : r.key !== 'stress');
        }

        return context;
    }

    /** @inheritdoc */
    async _preparePartContext(partId, context) {
        context = await super._preparePartContext(partId, context);
        const actor = this.actor;
        switch (partId) {
            case 'details': {
                context.adversaryTags = Object.keys(this.document.system.tags);
                break;
            }
            case 'colossus': {
                const typeData = actor.system.typeData;
                if (typeData?.type === 'colossus') {
                    const framework = await typeData.fetchFrameworkActor();
                    context.colossus = {
                        role: typeData?.role,
                        framework: {
                            actor: framework,
                            linked: await typeData.isLinkedFramework(framework)
                        },
                        parts: await typeData.fetchParts()
                    };
                }

            }
        }
        return context;
    }

    async _processSubmitData(event, form, submitData, options) {
        // If the user is changing type, they may risk deleting certain data. Warn if that will happen.
        const actor = this.actor;
        if (actor.system.typeData && submitData.system?.type && submitData.system?.type !== actor.system.type) {
            const confirm = await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: _loc('DAGGERHEART.ACTORS.Adversary.changeType.title')
                },
                content: _loc('DAGGERHEART.ACTORS.Adversary.changeType.content')
            });
            if (!confirm) {
                this.render();
                return;
            }
        }
        return super._processSubmitData(event, form, submitData, options);
    }

    /**
     * 
     * @param {DragEvent} event 
     * @param {DhActor} document 
     * @returns 
     */
    async _onDropActor(event, document) {
        const tab = event.target.closest('.tab');
        if (tab.dataset.tab === 'colossus') {
            if (!document.isOwner) {
                ui.notifications.warn(_loc('DAGGERHEART.ACTORS.Adversary.colossus.Notifications.MustOwnBoth'));
                return false;
            }

            const actor = this.actor;
            const typeData = document.system.typeData;
            const uuid = document.uuid;
            const thisRole = actor.system.typeData?.role;
            const thatRole = typeData?.type === 'colossus' ? typeData.role : null;
            if (thisRole === 'framework') {
                if (thatRole !== 'part') {
                    ui.notifications.warn(_loc('DAGGERHEART.ACTORS.Adversary.colossus.Notifications.OnlyParts'));
                    return false;
                } else if ((actor.pack || document.pack) && actor.pack !== document.pack) {
                    ui.notifications.warn(_loc('DAGGERHEART.ACTORS.Adversary.colossus.Notifications.MustBeSameCompendium'));
                    return false;
                }

                const parts = foundry.utils.deepClone(this.actor.system.toObject().typeData?.parts ?? []);
                if (parts.some(p => p.uuid === uuid)) {
                    ui.notifications.warn(_loc('DAGGERHEART.ACTORS.Adversary.colossus.Notifications.AlreadyAddedPart'));
                    return false;
                } 
                parts.push({ uuid: document.uuid, quantity: 1 });
                return this.actor.update({ 'system.typeData.parts': parts });
            }
        }

        return super._onDropActor(event, document)
    }

    /* -------------------------------------------- */

    /**
     * Adds a new experience entry to the actor.
     * @type {ApplicationClickAction}
     */
    static async #onAddExperience() {
        const newExperience = {
            name: 'Experience',
            modifier: 0
        };
        await this.actor.update({ [`system.experiences.${foundry.utils.randomID()}`]: newExperience });
    }

    /**
     * Removes an experience entry from the actor.
     * @type {ApplicationClickAction}
     */
    static async #onRemoveExperience(_, target) {
        const experience = this.actor.system.experiences[target.dataset.experience];
        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: {
                title: game.i18n.format('DAGGERHEART.APPLICATIONS.DeleteConfirmation.title', {
                    type: game.i18n.localize(`DAGGERHEART.GENERAL.Experience.single`),
                    name: experience.name
                })
            },
            content: game.i18n.format('DAGGERHEART.APPLICATIONS.DeleteConfirmation.text', { name: experience.name })
        });
        if (!confirmed) return;

        await this.actor.update({ [`system.experiences.${target.dataset.experience}`]: _del });
    }

    /**
     * @this DHAdversarySettings 
     * @type {ApplicationClickAction}
     */
    static #onAddDamage() {
        this.actor.update({
            'system.attack.damage.main': {
                ...DHDamageData.schema.getInitialValue(),
                applyTo: 'hitPoints',
                type: 'physical'
            }
        });
    }
    
    /**
     * @this DHAdversarySettings 
     * @type {ApplicationClickAction}
     */
    static #onRemoveDamage() {
        this.actor.update({
            'system.attack.damage.main': null
        });
    }

    /**
     * @this DHAdversarySettings 
     * @type {ApplicationClickAction}
     */
    static #onAddAttack() {
        this.actor.update({
            'system.attack': _replace(this.document.system.schema.fields.attack.getInitialValue())
        })
    }

    /**
     * @this DHAdversarySettings 
     * @type {ApplicationClickAction}
     */
    static async #onRemoveAttack(event) {
        const confirm = event.shiftKey 
            || await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: _loc('COMMON.AreYouSure')
                },
                content: _loc('DAGGERHEART.ACTORS.Adversary.confirmDeleteAttack')
            });

        if (confirm) {
            this.actor.update({ 'system.attack': null });
        }
    }

    /**
     * @this DHAdversarySettings 
     * @type {ApplicationClickAction}
     */
    static async #onRemoveColossusPart(event) {
        const index = event.target.closest('[data-idx]').dataset.idx;
        if (Number.isNumeric(index)) {
            const parts = this.actor.system.toObject().typeData?.parts ?? [];
            parts.splice(Number(index), 1);
            this.actor.update({ 'system.typeData.parts': parts });
        }
    }
}
