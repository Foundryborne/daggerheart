import { AdversaryBPPerEncounter, BaseBPPerEncounter } from '../config/encounterConfig.mjs';
import { getAllResources, pick } from '../helpers/utils.mjs';

export default class DhTooltipManager extends foundry.helpers.interaction.TooltipManager {
    #wide = false;
    #bordered = false;

    /** @inheritdoc */
    async activate(element, options = {}) {
        this.#wide = false;
        this.#bordered = false;

        options.preferredDirection ??= element.dataset.tooltipDirectionPreferred;
        options.alternateDirection ??= element.dataset.tooltipDirectionAlternate;
        options.direction ??= element.dataset.tooltipDirection;

        const isMacro = document.getElementById('action-bar').contains(element);
        const macro = isMacro ? game.macros.get(game.user.hotbar[Number(element.dataset.slot)] ?? null) : null;
        const macroItemUuid = macro?.type === 'script' ? macro.command.match(/await game\.system\.api\.applications\.ui\.DhHotbar\.useItem\("([^"]+)"\);/)?.[1] : null;
        if (macroItemUuid && await fromUuid(macroItemUuid, { strict: false })) {
            element.dataset.tooltip = `#item#${macroItemUuid}`;
            options.direction = this.constructor.TOOLTIP_DIRECTIONS.UP;
        }

        let html = options.html;
        const key = element.dataset.tooltip?.match(/^#([\w-]+)#/)?.[1];
        switch (key) {
            case 'actor':
                html = await this.#activateActor(element, options);
                break;
            case 'battlepoints':
                return this.#activateBattlepoints(element, options);
            case 'effect-display':
                html = await this.#activateEffectDisplay(element, options);
                break;
            case 'item':
                html = await this.#activateItem(element, options);
                break;
            case 'attack':
                html = await this.#activateAttack(element, options);
                break;
            case 'advantage':
            case 'disadvantage':
                html = await this.#activateAdvantageDisadvantage(element, options);
                break;
            // Move Choices
            case 'shortRest':
            case 'longRest':
                html = await this.#activateRest(element, options);
                break;
            case 'deathMove':
                html = await this.#activateDeathMove(element, options);
                break;
        }

        this.noOffset = options.noOffset;
        super.activate(element, { ...options, html });
        if (typeof html === 'string') this.tooltip.innerHTML = html; // foundry likes to strip certain stuff like svgs, put it back
    }
    
    async #activateActor(element, options) {
        const actorUuid = element.dataset.tooltip.slice(7);
        const actor = await foundry.utils.fromUuid(actorUuid);
        if (!actor) return null;

        // If there is support for embeds, use that instead.
        const theme = game.system.settings.appearance.tooltipCardTheme;
        const embed = actor instanceof Actor ? await actor.system.toEmbed({ includeAttribution: true, theme }) : null;
        if (embed) {
            if (embed instanceof HTMLCollection) {
                this.tooltip.replaceChildren(...embed);
            } else {
                this.tooltip.replaceChildren(embed);
            }
            options.direction ??= this._determineItemTooltipDirection(element, options);
            return this.tooltip.innerHTML;
        }

        return null;
    }

    async #activateBattlepoints(element, options) {
        this.#wide = true;
        this.#bordered = true;

        const html = await this.getBattlepointHTML(element.dataset.combatId);
        options.direction = this._determineItemTooltipDirection(element, options);
        super.activate(element, { ...options, html: html });

        const lockedTooltip = this.lockTooltip();
        lockedTooltip.querySelectorAll('.battlepoint-toggle-container input').forEach(element => {
            element.addEventListener('input', this.toggleModifier.bind(this));
        });
    }

    async #activateEffectDisplay(element, options) {
        this.#bordered = true;
        let effect;
        if (element.dataset.uuid) {
            const effectItem = await foundry.utils.fromUuid(element.dataset.uuid);
            const effectData = effectItem?.toObject();
            if (!effectData) return; // May be mid removal

            effect = {
                ...effectData,
                name: game.i18n.localize(effectData.name)
            };

            if (effectData.type === 'beastform') {
                const beastformData = {
                    features: [],
                    advantageOn: effectData.system.advantageOn,
                    beastformAttackData: effectItem.system.getBeastformAttackData()
                };

                const features = effectItem.parent.items.filter(x => effectItem.system.featureIds.includes(x.id));
                for (const feature of features) {
                    const featureData = feature.toObject();
                    featureData.enrichedDescription = await feature.system.getEnrichedDescription();
                    beastformData.features.push(featureData);
                }

                effect.description = await foundry.applications.handlebars.renderTemplate(
                    'systems/daggerheart/templates/ui/tooltip/parts/beastformData.hbs',
                    {
                        item: { system: beastformData }
                    }
                );
            } else {
                effect.description = game.i18n.localize(
                    effectData.description ?? effectItem.parent.system.description
                );
            }
        } else {
            const conditions = CONFIG.DH.GENERAL.conditions();
            const condition = conditions[element.dataset.condition];
            effect = {
                ...condition,
                name: game.i18n.localize(condition.name),
                description: game.i18n.localize(condition.description),
                appliedBy: element.dataset.appliedBy,
                isLockedCondition: true
            };
        }

        const html = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/effect-display.hbs`,
            {
                effect
            }
        );

        options.direction = this._determineItemTooltipDirection(element, options);

        return html;
    }

    async #activateItem(element, options) {
        const itemUuid = element.dataset.tooltip.slice(6);
        const item = await foundry.utils.fromUuid(itemUuid);
        const actor = item?.actor;
        if (!item) return null;

        // If there is support for embeds, use that instead.
        const cardTheme = game.system.settings.appearance.tooltipCardTheme;
        const embed = item instanceof Item ? await item.system.toEmbed({ ...element.dataset, theme: cardTheme }) : null;
        if (item instanceof Item && embed) {
            if (embed instanceof HTMLCollection) {
                this.tooltip.replaceChildren(...embed);
            } else {
                this.tooltip.replaceChildren(embed);
            }
            options.direction ??= this._determineItemTooltipDirection(element, options);
            return this.tooltip.innerHTML;
        }

        await this.enrichText(item);

        // Beastform special case
        if (item.type === 'beastform') {
            const html = await foundry.applications.handlebars.renderTemplate(
                `systems/daggerheart/templates/ui/tooltip/beastform.hbs`,
                {
                    item,
                    description: item.system?.enrichedDescription ?? item.enrichedDescription,
                    config: CONFIG.DH
                }
            );

            this.tooltip.innerHTML = html;
            options.direction ??= this._determineItemTooltipDirection(element, options);
            return html;
        }

        const tags = item._getTags() ?? [];
        if (item.type === 'feature') {
            const granter = item.actor?.items.get(item.system.granter?.id);
            if (granter) {
                tags.unshift(granter.name + ' ' + _loc(`TYPES.Item.${item.type}`));
            }
        } else if (item.type === 'weapon') {
            const type = item.system.secondary ? 'secondary' : 'primary';
            tags.unshift(_loc(`DAGGERHEART.ITEMS.Weapon.${type}Weapon.full`));
        }
        if (
            item instanceof Item &&
            item.isInventoryItem &&
            ((!actor && item.system.quantity > 1) || (actor && !actor.metadata.unquantifiable?.includes(item?.type)))
        ) {
            tags.unshift(`${_loc('DAGGERHEART.GENERAL.quantity')} ${item.system.quantity}`);
        }
        if (item instanceof game.system.api.models.actions.actionsTypes.base) {
            // todo: should these be in action._getTags()?
            function safeEval(formula) {
                try {
                    if (isNaN(formula)) {
                        const data = item.getRollData.bind(item)(),
                            roll = new Roll(Roll.replaceFormulaData(formula, data)).evaluateSync();
                        formula = roll.total;
                    }
                    return formula;
                } catch (ex) {
                    console.error(ex);
                    return formula;
                }
            }

            const refreshType = CONFIG.DH.GENERAL.refreshTypes[item.uses.recovery];
            if (item.uses.max) {
                tags.push(...[
                    `${_loc('DAGGERHEART.GENERAL.used')} ${item.uses.value ?? 0} / ${safeEval(item.uses.max)}`,
                    refreshType ? `${_loc('DAGGERHEART.GENERAL.recovery')} ${_loc(refreshType.label)}` : null
                ].filter(Boolean));
            }
            tags.push(
                ...item.cost.map(cost => {
                    const costType = getAllResources()[cost.key];
                    const baseTag = `${_loc('DAGGERHEART.GENERAL.Cost.single')} ${cost.value} ${_loc(costType?.label)}`;
                    if (cost.scalable) {
                        return `${baseTag} (${_loc('DAGGERHEART.GENERAL.scalable')} ${cost.step})`;
                    }
                    return baseTag;
                })
            );
            if (CONFIG.DH.GENERAL.range[item.range]) {
                tags.push(_loc(CONFIG.DH.GENERAL.range[item.range].label));
            }
            const targetType = item.target?.type ? CONFIG.DH.GENERAL.targetTypes[item.target.type] : null;
            if (targetType) {
                tags.push([
                    _loc('DAGGERHEART.GENERAL.Target.single'),
                    Number.isInteger(item.target.amount) ? item.target.amount : null,
                    targetType.id !== 'any' ? _loc(targetType.label) : null
                ].filter(Boolean).join(' '));
            } else {
                tags.push(`${_loc('DAGGERHEART.GENERAL.Target.single')} ${_loc('DAGGERHEART.GENERAL.none')}`);
            }
        }

        const html = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/basic.hbs`,
            {
                ...pick(item, ['img', 'name']),
                description: item.system?.enrichedDescription ?? item.enrichedDescription,
                config: CONFIG.DH,
                tags,
                duration: item.system?.duration?.type
            }
        );

        this.tooltip.innerHTML = html;
        options.direction ??= this._determineItemTooltipDirection(element, options);
        return html;
    }

    async #activateAttack(element, options) {
        const actorUuid = element.dataset.tooltip.slice(8);
        const actor = await foundry.utils.fromUuid(actorUuid);
        const attack = actor.system.attack;
        if (!attack) return null;

        const description = await foundry.applications.ux.TextEditor.enrichHTML(attack.description);
        const trait = CONFIG.DH.ACTOR.abilities[attack.roll?.trait];
        const range = CONFIG.DH.GENERAL.range[attack.range];

        const typeTags = Array.from(attack.damage?.main?.type ?? [])
            .map(t => game.i18n.localize(`DAGGERHEART.CONFIG.DamageType.${t}.abbreviation`))
            .join(' | ');
        const typeAddendum = typeTags ? ` (${typeTags})` : ``;

        const tags = [
            trait ? `${_loc('DAGGERHEART.GENERAL.Trait.single')} ${_loc(trait.label)}` : null,
            range ? _loc(range.label) : null,
            `${attack.getDamageFormula()}${typeAddendum}`
        ].filter(t => Boolean(t));
        const html = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/basic.hbs`,
            {
                ...pick(attack, ['img', 'name']),
                description: description,
                parent: actor,
                tags
            }
        );

        options.direction ??= this._determineItemTooltipDirection(element, options);
        return html;
    }

    async #activateAdvantageDisadvantage(element, options) {
        const isAdvantage = element.dataset.tooltip?.startsWith('#advantage#');
        const actorUuid = element.dataset.tooltip.slice(isAdvantage ? 11 : 14);
        const actor = await foundry.utils.fromUuid(actorUuid);

        if (actor) {
            return await foundry.applications.handlebars.renderTemplate(
                `systems/daggerheart/templates/ui/tooltip/advantage.hbs`,
                {
                    sources: isAdvantage ? actor.system.advantageSources : actor.system.disadvantageSources
                }
            );
        }
        return null;
    }

    async #activateDeathMove(element, options) {
        const name = element.dataset.deathName;
        const img = element.dataset.deathImg;
        const description = element.dataset.deathDescription;

        const html = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/basic.hbs`,
            { name, img, description }
        );

        this.tooltip.innerHTML = html;
        options.direction = this._determineItemTooltipDirection(
            element,
            { preferredDirection: this.constructor.TOOLTIP_DIRECTIONS.RIGHT }
        );
        return html;
    }

    async #activateRest(element, options) {
        const isShortRest = element.dataset.tooltip?.startsWith('#shortRest#');
        const key = element.dataset.tooltip.slice(isShortRest ? 11 : 10);
        const moves = game.system.settings.homebrew.restMoves[element.dataset.restType].moves;
        const move = moves[key];
        const description = await foundry.applications.ux.TextEditor.enrichHTML(move.description);
        const html = await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/basic.hbs`,
            {
                ...pick(move, ['img', 'name']),
                description: description
            }
        );

        this.tooltip.innerHTML = html;
        options.direction = this._determineItemTooltipDirection(
            element,
            { preferredDirection: this.constructor.TOOLTIP_DIRECTIONS.RIGHT }
        );
        return html;
    }

    _setAnchor(direction) {
        const directions = this.constructor.TOOLTIP_DIRECTIONS;
        const pad = this.constructor.TOOLTIP_MARGIN_PX;
        const pos = this.element.getBoundingClientRect();

        const { innerHeight, innerWidth } = this.tooltip.ownerDocument.defaultView;
        const tooltipPadding = 16;
        const horizontalOffset = this.noOffset ? tooltipPadding : this.tooltip.offsetWidth / 2 - pos.width / 2;
        const verticalOffset = this.noOffset ? tooltipPadding : this.tooltip.offsetHeight / 2 - pos.height / 2;

        const style = {};
        switch (direction) {
            case directions.DOWN:
                style.textAlign = 'center';
                style.left = pos.left - horizontalOffset;
                style.top = pos.bottom + pad;
                break;
            case directions.LEFT:
                style.textAlign = 'left';
                style.right = innerWidth - pos.left + pad;
                style.top = pos.top - verticalOffset;
                break;
            case directions.RIGHT:
                style.textAlign = 'right';
                style.left = pos.right + pad;
                style.top = pos.top - verticalOffset;
                break;
            case directions.UP:
                style.textAlign = 'center';
                style.left = pos.left - horizontalOffset;
                style.bottom = innerHeight - pos.top + pad;
                break;
            case directions.CENTER:
                style.textAlign = 'center';
                style.left = pos.left - horizontalOffset;
                style.top = pos.top - verticalOffset;
                break;
        }
        return this._setStyle(style);
    }

    _determineItemTooltipDirection(element, { 
        preferredDirection = this.constructor.TOOLTIP_DIRECTIONS.LEFT, 
        alternateDirection } = {}
    ) {
        const pos = element.getBoundingClientRect();
        const dirs = this.constructor.TOOLTIP_DIRECTIONS;
        switch (preferredDirection) {
            case this.constructor.TOOLTIP_DIRECTIONS.LEFT:
                alternateDirection ??= this.constructor.TOOLTIP_DIRECTIONS.DOWN;
                return dirs[
                    pos.x - this.tooltip.offsetWidth < 0
                        ? alternateDirection
                        : this.constructor.TOOLTIP_DIRECTIONS.LEFT
                ];
            case this.constructor.TOOLTIP_DIRECTIONS.UP:
                alternateDirection ??= this.constructor.TOOLTIP_DIRECTIONS.RIGHT;
                return dirs[
                    pos.y - this.tooltip.offsetHeight < 0
                        ? alternateDirection
                        : this.constructor.TOOLTIP_DIRECTIONS.UP
                ];
            case this.constructor.TOOLTIP_DIRECTIONS.RIGHT:
                alternateDirection ??= this.constructor.TOOLTIP_DIRECTIONS.DOWN;
                return dirs[
                    pos.x + this.tooltip.offsetWidth > document.body.clientWidth
                        ? alternateDirection
                        : this.constructor.TOOLTIP_DIRECTIONS.RIGHT
                ];
            case this.constructor.TOOLTIP_DIRECTIONS.DOWN:
                alternateDirection ??= this.constructor.TOOLTIP_DIRECTIONS.LEFT;
                return dirs[
                    pos.y + this.tooltip.offsetHeight > document.body.clientHeight
                        ? alternateDirection
                        : this.constructor.TOOLTIP_DIRECTIONS.DOWN
                ];
        }
    }

    /** @todo don't update the item itself witht he description, return the result instead */
    async enrichText(item) {
        const { TextEditor } = foundry.applications.ux;

        if (item.system?.metadata?.hasDescription) {
            const enrichedValue =
                (await item.system?.getEnrichedDescription?.()) ??
                (await TextEditor.enrichHTML(item.system.description));
            foundry.utils.setProperty(item, 'system.enrichedDescription', enrichedValue);
        } else if (item.description) {
            const enrichedValue = await TextEditor.enrichHTML(item.description);
            foundry.utils.setProperty(item, 'enrichedDescription', enrichedValue);
        }

        const enrichPaths = [
            { path: 'system', name: 'features' },
            { path: 'system', name: 'actions' },
            { path: 'system', name: 'customActions' }
        ];

        for (let data of enrichPaths) {
            const basePath = `${data.path ? `${data.path}.` : ''}${data.name}`;
            const pathValue = foundry.utils.getProperty(item, basePath);
            if (!pathValue) continue;

            if (Array.isArray(pathValue) || pathValue.size) {
                for (const [index, itemValue] of pathValue.entries()) {
                    const itemIsAction = itemValue instanceof game.system.api.models.actions.actionsTypes.base;
                    const value = itemIsAction || !itemValue?.item ? itemValue : itemValue.item;
                    const enrichedValue =
                        (await value.system?.getEnrichedDescription?.()) ??
                        (await TextEditor.enrichHTML(value.system?.description ?? value.description));
                    if (itemIsAction) value.enrichedDescription = enrichedValue;
                    else foundry.utils.setProperty(item, `${basePath}.${index}.enrichedDescription`, enrichedValue);
                }
            } else {
                const enrichedValue =
                    (await item.system?.getEnrichedDescription?.()) ?? (await TextEditor.enrichHTML(pathValue));
                foundry.utils.setProperty(
                    item,
                    `${data.path ? `${data.path}.` : ''}enriched${data.name.capitalize()}`,
                    enrichedValue
                );
            }
        }
    }

    /**@inheritdoc */
    _setStyle(position = {}) {
        super._setStyle(position);

        if (this.#wide) {
            this.tooltip.classList.add('wide');
        }

        if (this.#bordered) {
            this.tooltip.classList.add('bordered-tooltip');
        }
    }

    /**@inheritdoc */
    lockTooltip() {
        const clone = super.lockTooltip();
        if (this.#wide) clone.classList.add('wide');
        if (this.#bordered) clone.classList.add('bordered-tooltip');

        return clone;
    }

    /**@inheritdoc */
    dismissLockedTooltips() {
        super.dismissLockedTooltips();
        Hooks.callAll(CONFIG.DH.HOOKS.hooksConfig.lockedTooltipDismissed);
    }

    /** Get HTML for Battlepoints tooltip */
    async getBattlepointHTML(combatId) {
        const combat = game.combats.get(combatId);
        const adversaries =
            combat.turns
                ?.filter(x => x.actor?.isNPC && x.token.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE)
                ?.map(x => ({ ...x.actor, type: x.actor.system.type })) ?? [];
        
        const activePartyActors = game.actors.party?.system.partyMembers ?? [];
        const activePartyCharacters = activePartyActors.filter(x => Boolean(x) && x.type === 'character');
        const charactersInCombat = combat.turns?.filter(x => !x.isNPC && x.actor) ?? [];
        const nrCharacters = charactersInCombat.length ? charactersInCombat.length : activePartyCharacters.length;

        const currentBP = AdversaryBPPerEncounter(adversaries, nrCharacters);
        const maxBP = combat.system.extendedBattleToggles.reduce(
            (acc, toggle) => acc + toggle.category,
            BaseBPPerEncounter(nrCharacters)
        );

        const categories = combat.combatants.reduce((acc, combatant) => {
            if (combatant.actor?.type === 'adversary') {
                const keyData = Object.keys(acc).reduce((identifiers, categoryKey) => {
                    if (identifiers) return identifiers;
                    const category = acc[categoryKey];
                    const groupingIndex = category.findIndex(grouping =>
                        grouping.types.includes(combatant.actor.system.type)
                    );
                    if (groupingIndex !== -1) identifiers = { categoryKey, groupingIndex };

                    return identifiers;
                }, null);
                if (keyData) {
                    const { categoryKey, groupingIndex } = keyData;
                    const grouping = acc[categoryKey][groupingIndex];
                    const partyAmount = CONFIG.DH.ACTOR.adversaryTypes[combatant.actor.system.type].partyAmountPerBP;
                    grouping.individuals = (grouping.individuals ?? 0) + 1;

                    const currentNr = grouping.nr ?? 0;
                    grouping.nr = partyAmount ? Math.ceil(grouping.individuals / (nrCharacters ?? 0)) : currentNr + 1;
                }
            }

            return acc;
        }, foundry.utils.deepClone(CONFIG.DH.ENCOUNTER.adversaryTypeCostBrackets));

        const extendedBattleToggles = combat.system.extendedBattleToggles;
        const toggles = Object.keys(CONFIG.DH.ENCOUNTER.BPModifiers)
            .reduce((acc, categoryKey) => {
                const category = CONFIG.DH.ENCOUNTER.BPModifiers[categoryKey];
                acc.push(
                    ...Object.keys(category).reduce((acc, toggleKey) => {
                        const grouping = category[toggleKey];
                        acc.push({
                            ...grouping,
                            categoryKey: Number(categoryKey),
                            toggleKey,
                            checked: extendedBattleToggles.find(
                                x => x.category == categoryKey && x.grouping === toggleKey
                            ),
                            disabled: grouping.automatic
                        });

                        return acc;
                    }, [])
                );
                return acc;
            }, [])
            .sort((a, b) => {
                if (a.categoryKey < b.categoryKey) return -1;
                if (a.categoryKey > b.categoryKey) return 1;
                else return a.toggleKey.localeCompare(b.toggleKey);
            });

        return await foundry.applications.handlebars.renderTemplate(
            `systems/daggerheart/templates/ui/tooltip/battlepoints.hbs`,
            {
                combatId: combat.id,
                nrCharacters,
                currentBP,
                maxBP,
                categories,
                toggles
            }
        );
    }

    /** Enable/disable a BP modifier */
    async toggleModifier(event) {
        const { combatId, category, grouping } = event.target.dataset;
        const combat = game.combats.get(combatId);
        await combat.update({
            system: {
                battleToggles: combat.system.battleToggles.some(x => x.category == category && x.grouping === grouping)
                    ? combat.system.battleToggles.filter(x => x.category != category && x.grouping !== grouping)
                    : [...combat.system.battleToggles, { category: Number(category), grouping }]
            }
        });

        await combat.toggleModifierEffects(
            event.target.checked,
            combat.combatants.filter(x => x.actor?.type === 'adversary').map(x => x.actor),
            category,
            grouping
        );

        this.tooltip.innerHTML = await this.getBattlepointHTML(combatId);
        const lockedTooltip = this.lockTooltip();
        lockedTooltip.querySelectorAll('.battlepoint-toggle-container input').forEach(element => {
            element.addEventListener('input', this.toggleModifier.bind(this));
        });
    }
}
