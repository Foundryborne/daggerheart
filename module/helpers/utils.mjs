import { diceTypes, range } from '../config/generalConfig.mjs';
import Tagify from '@yaireo/tagify';
import { shuffleArray, sortBy } from './functional.mjs';
export * from './functional.mjs';

/**
 * @import DhActor from '../documents/actor.mjs';
 */

/** 
 * @param {unknown} value
 * @returns {string}
 */
export function signedNumber(value, { zero = '+' } = {}) {
    const number = Number(value);
    if (number === 0) return `${zero ?? ''}${value}`;
    return number > 0 ? `+${value}` : String(value);
}

export function rollCommandToJSON(text) {
    if (!text) return {};

    const flavorMatch = text?.match(/{(.*)}$/);
    const flavor = flavorMatch ? flavorMatch[1] : null;

    // Match key="quoted string"  OR  key=unquotedValue
    const PAIR_RE = /(\w+)\s*=\s*("(?:[^"\\]|\\.)*"|[^\]}\s]+)/g; //updated regex to allow escaped quotes in quoted strings and avoid matching closing brackets/braces
    const result = {};
    for (const [, key, raw] of text.matchAll(PAIR_RE)) {
        let value;
        if (raw.startsWith('"') && raw.endsWith('"')) {
            // Strip the surrounding quotes, un-escape any \" sequences
            value = raw.slice(1, -1).replace(/\\"/g, '"');
        } else if (/^(true|false)$/i.test(raw)) {
            // Boolean
            value = raw.toLowerCase() === 'true';
        } else if (!Number.isNaN(Number(raw))) {
            // Numeric
            value = Number(raw);
        } else {
            // Fallback to string
            value = raw;
        }
        result[key] = value;
    }
    return { result, flavor };
}

export const getCommandTarget = (options = {}) => {
    const { allowNull = false } = options;
    let target = game.canvas.tokens.controlled.length > 0 ? game.canvas.tokens.controlled[0].actor : null;
    if (!game.user.isGM) {
        target = game.user.character;
        if (!target && !allowNull) {
            ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.noAssignedPlayerCharacter'));
            return null;
        }
    }
    if (!target && !allowNull) {
        ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.noSelectedToken'));
        return null;
    }
    if (target && target.type !== 'character') {
        if (!allowNull) {
            ui.notifications.error(game.i18n.localize('DAGGERHEART.UI.Notifications.onlyUseableByPC'));
        }
        return null;
    }

    return target;
};

export const chunkify = (array, chunkSize, mappingFunc) => {
    var chunkifiedArray = [];
    for (let i = 0; i < array.length; i += chunkSize) {
        const chunk = array.slice(i, i + chunkSize);
        if (mappingFunc) {
            chunkifiedArray.push(mappingFunc(chunk));
        } else {
            chunkifiedArray.push(chunk);
        }
    }

    return chunkifiedArray;
};

export const tagifyElement = (element, baseOptions, onChange, tagifyOptions = {}) => {
    const { maxTags, ...restTagifyOptions } = tagifyOptions;
    const options = Array.isArray(baseOptions)
        ? baseOptions
        : Object.keys(baseOptions).map(optionKey => ({
            ...baseOptions[optionKey],
            id: optionKey
        }));

    const tagifyElement = new Tagify(element, {
        tagTextProp: 'name',
        enforceWhitelist: true,
        keepInvalidTags: true, // allows removing and viewing invalid tags
        whitelist: options.map(option => {
            return {
                value: option.id,
                name: game.i18n.localize(option.label),
                src: option.src,
                description: option.description
            };
        }),
        maxTags: typeof maxTags === 'function' ? maxTags() : maxTags,
        dropdown: {
            searchKeys: ['value', 'name'],
            mapValueTo: 'name',
            enabled: 0,
            maxItems: 100,
            closeOnSelect: true,
            highlightFirst: false
        },
        templates: {
            tag(tagData) {
                return `<tag
                            contenteditable='false'
                            spellcheck='false'
                            tabIndex="${this.settings.a11y.focusableTags ? 0 : -1}"
                            class="${this.settings.classNames.tag} ${tagData.class ? tagData.class : ''}"
                            data-tooltip="${tagData.description ? htmlToText(tagData.description) : tagData.name}"
                            data-value="${tagData.value}"
                            ${this.getAttributes(tagData)}> 
                    <x class="${this.settings.classNames.tagX}" role='button' aria-label='remove tag'></x>
                    <div>
                        <span class="${this.settings.classNames.tagText}">${tagData[this.settings.tagTextProp] || tagData.value}</span>
                        ${tagData.src ? `<img src="${tagData.src}"></i>` : ''}
                    </div>
                </tag>`;
            }
        },
        ...restTagifyOptions
    });

    tagifyElement.on('add', event => {
        if (event.detail.data.__isValid === 'not allowed') return;

        const input = event.detail.tagify.DOM.originalInput;
        const currentList = input.value ? JSON.parse(input.value) : [];
        onChange([...currentList, event.detail.data], { option: event.detail.data.value, removed: false }, input);
    });
    tagifyElement.on('remove', event => {
        const input = event.detail.tagify.DOM.originalInput;
        const currentList = input.value ? JSON.parse(input.value) : [];
        onChange(
            currentList.filter(x => x.value !== (event.detail.data?.value ?? event.detail.tag?.dataset?.value)),
            { option: event.detail.data?.value ?? event.detail.tag?.dataset?.value, removed: true },
            event.detail.tagify.DOM.originalInput
        );
    });
};

export const getDeleteKeys = (property, innerProperty, innerPropertyDefaultValue) => {
    return Object.keys(property).reduce((acc, key) => {
        if (innerProperty) {
            if (innerPropertyDefaultValue !== undefined) {
                acc[`${key}`] = {
                    [innerProperty]: innerPropertyDefaultValue
                };
            } else {
                acc[`${key}.${innerProperty}`] = _del;
            }
        } else {
            acc[`${key}`] = _del;
        }

        return acc;
    }, {});
};

export const convertDamageToThreshold = (damage, damageThresholds, originActor) => {
    if (damage <= 0) return 0;

    const modifyThresholds = originActor?.system.rules?.attack?.damage?.modifyDamageThresholds;

    const { major: baseMajor, severe: baseSevere } = damageThresholds;
    const major = baseMajor + (modifyThresholds?.major ?? 0);
    const severe = baseSevere + (modifyThresholds?.severe ?? 0);

    const massiveDamageEnabled = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.variantRules)
        .massiveDamage.enabled;
    if (massiveDamageEnabled && damage >= damageThresholds.severe * 2) {
        return 4;
    }

    return (severe && damage >= severe) ? 3 : (major && damage >= major) ? 2 : 1;
}

export const getDamageKey = damage => {
    return ['none', 'minor', 'major', 'severe', 'massive', 'any'][damage];
};

export const getDamageLabel = damage => {
    return game.i18n.localize(`DAGGERHEART.GENERAL.Damage.${getDamageKey(damage)}`);
};

export const damageKeyToNumber = key => {
    return {
        none: 0,
        minor: 1,
        major: 2,
        severe: 3,
        massive: 4,
        any: 5
    }[key];
};

/**
 * Shorthand for creating an html element with certain properties as shorthand
 * @template {keyof HTMLElementTagNameMap} T
 * @param {T} tagName 
 * @returns {HTMLElementTagNameMap[T]}
 */
export function createHtmlElement(tagName, { text = null, html = null, className = null, attributes, data }) {
    const tag = document.createElement(tagName);
    if (text) {
        tag.textContent = text;
    } else if (html instanceof HTMLElement) {
        tag.append(html);
    } else {
        tag.innerHTML = html;
    }
    if (className) tag.classList.add(...className.split(' '));
    for (const [key, value] of Object.entries(attributes ?? {})) {
        tag.setAttribute(key, value);
    }
    for (const [key, value] of Object.entries(data ?? {})) {
        if (value === null || value === undefined) continue;
        tag.dataset[key] = String(value);
    }
    return tag;
}

export default function constructHTMLButton({
    label,
    dataset = {},
    classes = [],
    icon = '',
    type = 'button',
    disabled = false
}) {
    const button = document.createElement('button');
    button.type = type;

    for (const [key, value] of Object.entries(dataset)) {
        button.dataset[key] = value;
    }
    button.classList.add(...classes);
    if (icon) icon = `<i class="${icon}"></i> `;
    if (disabled) button.disabled = true;
    button.innerHTML = `${icon}${label}`;

    return button;
}

export const adjustDice = (dice, decrease) => {
    const diceKeys = Object.keys(diceTypes);
    const index = diceKeys.indexOf(dice);
    const newIndex = decrease ? Math.max(index - 1, 0) : Math.min(index + 1, diceKeys.length - 1);
    return diceTypes[diceKeys[newIndex]];
};

export const adjustRange = (rangeVal, decrease) => {
    const rangeKeys = Object.keys(range);
    const index = rangeKeys.indexOf(rangeVal);
    const newIndex = decrease ? Math.max(index - 1, 0) : Math.min(index + 1, rangeKeys.length - 1);
    return range[rangeKeys[newIndex]];
};

/**
 *
 * @param {DhActor} actor - The actor for which all tokens will run a data update.
 * @param {string} update - The data update to be applied to all tokens.
 * @param {func} updateToken - Optional, specific data update for the non-prototype tokens as a function using the token data. Useful to handle wildcard images where each token has a different image but the prototype has a wildcard path.
 */
export const updateActorTokens = async (actor, update, updateToken) => {
    await actor.prototypeToken.update({ ...update });

    /* Update the tokens in all scenes belonging to Actor */
    for (let token of actor.getDependentTokens()) {
        const tokenActor = token.baseActor ?? token.actor;
        if (token.id && tokenActor?.id === actor.id) {
            await token.update({
                ...(updateToken ? updateToken(token) : update),
                _id: token.id
            });
        }
    }
};

/**
 * Retrieves a Foundry document associated with the nearest ancestor element
 * that has a `data-item-uuid` attribute.
 * @param {HTMLElement} element - The DOM element to start the search from.
 * @returns {Promise<foundry.abstract.Document|null>} The resolved document, or null if not found or invalid.
 */
export async function getDocFromElement(element) {
    const target = element.closest('[data-item-uuid]');
    return (await foundry.utils.fromUuid(target.dataset.itemUuid)) ?? null;
}

/**
 * Retrieves a Foundry document associated with the nearest ancestor element
 * that has a `data-item-uuid` attribute.
 * @param {HTMLElement} element - The DOM element to start the search from.
 * @returns {foundry.abstract.Document|null} The resolved document, or null if not found, invalid
 * or in embedded compendium collection.
 */
export function getDocFromElementSync(element) {
    const target = element.closest('[data-item-uuid]');
    try {
        return foundry.utils.fromUuidSync(target.dataset.itemUuid) ?? null;
    } catch {
        return null;
    }
}

/**
 * Adds the update diff on a linkedItem property to update.options for use
 * in _onUpdate via the updateLinkedItemApps function.
 * @param {Array} changedItems            The candidate changed list
 * @param {Array} currentItems            The current list
 * @param {object} options                Additional options which modify the update request
 */
export function addLinkedItemsDiff(changedItems, currentItems, options) {
    if (changedItems) {
        const prevItems = new Set(currentItems);
        const newItems = new Set(changedItems);
        options.toLink = Array.from(
            newItems
                .difference(prevItems)
                .map(item => item?.item ?? item)
                .filter(x => (typeof x === 'object' ? x?.item : x))
        );

        options.toUnlink = Array.from(
            prevItems
                .difference(newItems)
                .map(item => item?.item?.uuid ?? item?.uuid ?? item)
                .filter(x => (typeof x === 'object' ? x?.item : x))
        );
    }
}

/**
 * Adds or removes the current Application from linked document apps
 * depending on an update diff in the linked item list.
 * @param {object} options                Additional options which modify the update requests
 * @param {object} sheet                  The application to add or remove from document apps
 */
export function updateLinkedItemApps(options, sheet) {
    for (const featureUuid of [...(options.toUnlink ?? []), ...(options.toLink ?? [])]) {
        const doc = foundry.utils.fromUuidSync(featureUuid);
        if (doc?.apps) doc.apps[sheet.id] = sheet;
    }
}

/** 
 * Helper that performs a formula replacement, handling DH specific special syntax.
 */
export const itemAbleRollParse = (value, actor, item, rollData) => {
    if (!value) return value;

    const isItemTarget = value.toLowerCase().includes('item.@');
    const slicedValue = isItemTarget ? value.replaceAll(/item\.@/gi, '@') : value;
    const model = isItemTarget || item instanceof Item ? item : actor;
    rollData ??= isItemTarget || !model?.getRollData ? model : model.getRollData();

    try {
        // The AE may be referring to a field (like a config value) that also refers to a field
        // nestedReplaceFormulaData only has a max depth of 2, and cannot infinite recursion
        return nestedReplaceFormulaData(slicedValue, rollData);
    } catch {
        return '';
    }
};

export const setsEqual = (a, b) => a.size === b.size && [...a].every(value => b.has(value));

export function getScrollTextData(actor, resource, key) {
    const { BOTTOM, TOP } = CONST.TEXT_ANCHOR_POINTS;

    const resources = actor.system.resources;
    const increased = resources[key].value < resource.value;
    const value = -1 * (resources[key].value - resource.value);
    const { label, isReversed } = resources[key];

    const text = `${game.i18n.localize(label)} ${value.signedString()}`;
    const stroke = increased ? (isReversed ? 0xffffff : 0x000000) : isReversed ? 0x000000 : 0xffffff;
    const fill = increased ? (isReversed ? 0x0032b1 : 0xffe760) : isReversed ? 0xffe760 : 0x0032b1;
    const direction = increased ? (isReversed ? BOTTOM : TOP) : isReversed ? TOP : BOTTOM;

    return { text, stroke, fill, direction };
}

export function createScrollText(actor, data) {
    if (actor) {
        actor.getActiveTokens().forEach(token => {
            const { text, ...options } = data;
            canvas.interface.createScrollingText(token.getCenterPoint(), data.text, {
                duration: 2000,
                distance: token.h,
                jitter: 0,
                ...options
            });
        });
    }
}

export function itemIsIdentical(a, b) {
    const compendiumSource = a._stats.compendiumSource === b._stats.compendiumSource;
    const name = a.name === b.name;
    const description = a.system.description === b.system.description;

    return compendiumSource && name & description;
}

export async function waitForDiceSoNice(message) {
    if (message && game.dice3d) {
        await game.dice3d.waitFor3DAnimationByMessageID(message.id);
    }
}

export function refreshIsAllowed(allowedTypes, typeToCheck) {
    if (!allowedTypes) return true;

    switch (typeToCheck) {
        case CONFIG.DH.GENERAL.refreshTypes.scene.id:
        case CONFIG.DH.GENERAL.refreshTypes.session.id:
        case CONFIG.DH.GENERAL.refreshTypes.longRest.id:
            return allowedTypes.includes?.(typeToCheck) ?? allowedTypes.has(typeToCheck);
        case CONFIG.DH.GENERAL.refreshTypes.shortRest.id:
            return allowedTypes.some(
                x =>
                    x === CONFIG.DH.GENERAL.refreshTypes.shortRest.id ||
                    x === CONFIG.DH.GENERAL.refreshTypes.longRest.id
            );
        default:
            return false;
    }
}

function expireActiveEffectIsAllowed(allowedTypes, typeToCheck) {
    if (typeToCheck === CONFIG.DH.EFFECTS.activeEffectDurations.act.id) return true;

    return refreshIsAllowed(allowedTypes, typeToCheck);
}

export function expireActiveEffects(actor, allowedTypes = null) {
    const shouldExpireEffects = game.settings.get(
        CONFIG.DH.id,
        CONFIG.DH.SETTINGS.gameSettings.Automation
    ).autoExpireActiveEffects;
    if (!shouldExpireEffects) return;

    const effectsToExpire = actor
        .getActiveEffects()
        .filter(effect => {
            if (!effect.system?.duration.type) return false;

            const { temporary, custom } = CONFIG.DH.EFFECTS.activeEffectDurations;
            if ([temporary.id, custom.id].includes(effect.system.duration.type)) return false;

            return expireActiveEffectIsAllowed(allowedTypes, effect.system.duration.type);
        })
        .map(x => x.id);

    actor.deleteEmbeddedDocuments('ActiveEffect', effectsToExpire);
}

export function getCritDamageBonus(terms) {
    if (terms.length === 0) return 0;

    const critRoll = Roll.fromTerms(terms);

    const modifiers = game.system.api.dice.BaseDie.MODIFIERS;
    const modifierUnion = Object.keys(modifiers).sort((a, b) => b.length - a.length).join('|');
    const modifierRegexp = String.raw`[^A-z\s()+\-*/]*`;
    const modifierPattern = new RegExp(String.raw`(${modifierUnion})${modifierRegexp}`, 'gi');

    return critRoll.dice.reduce((acc, dice) => {
        if (dice._evaluated) {
            acc += dice.faces * dice.results.filter(r => r.active).length
        } else {
            let nrDice = dice.number;
            let numericalChange = 0;
            for (const sequence of dice.modifiers) {
                for (const [modifier, command] of sequence.matchAll(modifierPattern)) {
                    const modifierParsed = Number.parseInt(modifier.substring(command.length));
                    const modifierValue = Number.isNaN(modifierParsed) ? 0 : modifierParsed;
                    switch (command) {
                        case 'k':
                        case 'kh':
                        case 'kl':
                            nrDice = Math.min(nrDice, modifierValue);
                            break;
                        case 'd':
                        case 'dh':
                        case 'dl':
                            numericalChange -= 1;
                            break;
                        case 'c':
                        case 'x':
                        case 'xo':
                            return 0;  
                    }

                    nrDice += numericalChange;
                }
            }

            acc += dice.faces * nrDice;
        }

        return acc;
    }, 0);
}

export function htmlToText(html) {
    var tempDivElement = document.createElement('div');
    tempDivElement.innerHTML = html;

    return tempDivElement.textContent || tempDivElement.innerText || '';
}

export function getIconVisibleActiveEffects(effects) {
    return effects.filter(effect => {
        if (!(effect instanceof game.system.api.documents.DhActiveEffect)) return true;

        const alwaysShown = effect.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS;
        const conditionalShown = effect.showIcon === CONST.ACTIVE_EFFECT_SHOW_ICON.CONDITIONAL && !effect.transfer; // TODO: system specific logic

        return !effect.disabled && (alwaysShown || conditionalShown);
    });
}

export async function getFeaturesHTMLData(features, options = {}) {
    if (!features) return [];

    const result = [];
    for (const feature of features) {
        if (!feature) continue;
        
        const base = feature.item ?? feature;
        const item = base.system ? base : await foundry.utils.fromUuid(typeof base === 'string' ? base : base.uuid);
        if (item) {
            result.push({
                name: item.name,
                label: item.name, 
                description: await foundry.applications.ux.TextEditor.implementation.enrichHTML(
                    item.system.description,
                    { ...options, rollData: item.getRollData() }
                )
            });
        } else {
            result.push({
                name: _loc('DAGGERHEART.GENERAL.missingX', { x: _loc('TYPES.Item.feature')}),
                label: _loc('DAGGERHEART.GENERAL.missingX', { x: _loc('TYPES.Item.feature')}),
                description: _loc('DAGGERHEART.GENERAL.missingItemDescription')
            })
        }
    }

    return result;
}

/**
 * Given a simple flavor-less formula with only +/- operators, returns a list of damage partial terms.
 * All subtracted terms become negative terms.
 * If there are no dice, it returns 0d1 for that term.
 * @returns {{ bonus: number; diceQuantity: number; faces: number }[]}
 */
export function parseTermsFromSimpleFormula(formula) {
    const roll = formula instanceof Roll ? formula : new Roll(formula);

    // Parse from right to left so that when we hit an operator, we already have the term.
    return roll.terms.reduceRight((result, term) => {
        // Ignore + terms, we assume + by default
        if (term.expression === ' + ') return result;

        // - terms modify the last term we parsed
        if (term.expression === ' - ') {
            const termToModify = result[0];
            if (termToModify) {
                if (termToModify.bonus) termToModify.bonus *= -1;
                if (termToModify.dice) termToModify.dice *= -1;
            }
            return result;
        }

        result.unshift({
            bonus: term instanceof foundry.dice.terms.NumericTerm ? term.number : 0,
            diceQuantity: term instanceof foundry.dice.terms.Die ? term.number : 0,
            faces: term.faces ?? 1
        });

        return result;
    }, []);
}

/** 
 * Given a formula, returns a new formula where adjacent modifiers have been merged.
 * Does not currently merge equivalent dice terms or work on parentheticals.
 * It may also run into issues with negative die terms when attempting sign flips, those cases need testing
 */
export function simplifyFormula(formula) {
    // todo: support merging dice terms, but not if they have different modifiers (like h/f/c)
    if (Number.isNumeric(formula)) return String(formula); // nothing to do
    
    const ast = foundry.dice.RollGrammar.parse(String(formula));
    function simplifyNode(node) {
        if (node.class !== 'Node') return node;

        node.operands = node.operands.map(n => simplifyNode(n));
        const isAllNumbers = node.operands.length && node.operands.every(o => o.class === 'NumericTerm');
        const isPlusMinus = ['+', '-'].includes(node.operator);
        if (node.operands.length !== 2) return node;

        // If both sides are numbers, this is simple: merge both
        if (isAllNumbers && (isPlusMinus || ['*', '/'].includes(node.operator))) {
            const number = node.operands.slice(1).reduce((r, o) => {
                switch (node.operator) {
                    case '+':
                        return r + o.number;
                    case '-':
                        return r - o.number;
                    case '*':
                        return r * o.number;
                    case '/':
                        return r / o.number;
                }
                return r;
            }, node.operands[0].number);
            return {
                ...node.operands[0],
                number,
                formula: String(number)
            }
        }

        // From here on, only +/- operator nodes can be simplified
        if (!isPlusMinus) return node;

        // We want numbers to be on the right side, and non-numbers (like dice) to be on the left
        // This also reduces the amount of edge cases we need to handle
        // However, we can't do this if the sign is negative (-3d4). Fix that in the future...
        // To do so, we have to conver the -3d4 to a parenthetical, then merge dice to clean that up
        if (node.operands[0].class === 'NumericTerm' && node.operands[1].class !== 'NumericTerm' && node.operator === '+') {
            const left = node.operands[0];
            node.operands[0] = node.operands[1];
            node.operands[1] = left;
        }

        if (node.operands.some(o => o.class === 'NumericTerm' && o.number === 0)) {
            // If an expression is "X + 0" or "0 + X", and one side isn't a number, simply to the non-zero
            return node.operands.find(o => o.class !== 'NumericTerm' || o.number !== 0);
        } else if (['+', '-'].includes(node.operands[0]?.operator) && node.operands[0].operands[1].class === 'NumericTerm') {
            // This is a case where we can rotate the tree so that it can become simplifyable
            // If this is minus, convert to + first so that it doesn't math out wrong
            // ex: (2d4 - 2) - (2) -> (2d4) + (-2 - 2).
            const newRoot = node.operands[0];
            if (newRoot.operator === '-') {
                newRoot.operator = '+';
                newRoot.operands[1].number *= -1;
                newRoot.operands[1].formula = String(newRoot.operands[1].number);
            }
            node.operands[0] = newRoot.operands[1];
            newRoot.operands[1] = node;
            return simplifyNode(newRoot); // try again
        } else if (['+', '-'].includes(node.operands[1]?.operator) && node.operands[1].operands[1].class === 'NumericTerm') {
            // ex: 1d4 + (2d4 + 3) -> (1d4 + 2d4) + 3
            // ex: 1d4 - (2d4 + 3) -> (1d4 - 2d4) - 3
            // ex: 1d4 + (2d4 - 3) -> (1d4 + 2d4) - 3
            const flipRight = node.operator === '-';
            const newRoot = node.operands[1];
            node.operands[1] = newRoot.operands[0];
            newRoot.operands[0] = node;
            if (flipRight) {
                // This handles the 1d4 - (2d4 + 3) case.
                // The new root needs to flip its sign due to distribution
                newRoot.operator = newRoot.operator === '+' ? '-' : '+';
            }
            return simplifyNode(newRoot); // try again
        }

        // If the second number is negative, flip the sign and make positive
        const secondNumber = node.operands[1]?.class === 'NumericTerm' ? node.operands[1].number : null;
        if (secondNumber < 0 && isPlusMinus) {
            node.operands[1].number = Math.abs(secondNumber);
            node.operands[1].formula = node.operands[1].number;
            node.operator = node.operator === '+' ? '-' : '+';
        }

        node.formula = `${node.operands[0].formula} ${node.operator} ${node.operands[1].formula}`;
        return node;
    }

    // Note that Roll.simplifyTerms() only deals with duplicate operators, and doesn't merge like terms together
    const simplified = simplifyNode(ast);
    return Roll.fromTerms(Roll.instantiateAST(simplified)).formula;
}

/**
 * Calculates the expectede value from a formula or the results of parseTermsFromSimpleFormula.
 * @returns {number} the average result of rolling the given dice
 */
export function calculateExpectedValue(formulaOrTerms) {
    const terms = Array.isArray(formulaOrTerms)
        ? formulaOrTerms
        : typeof formulaOrTerms === 'string'
            ? parseTermsFromSimpleFormula(formulaOrTerms)
            : [formulaOrTerms];
    return terms.reduce((r, t) => r + (t.bonus ?? 0) + (t.diceQuantity ? (t.diceQuantity * (t.faces + 1)) / 2 : 0), 0);
}

export function parseRallyDice(value, effect) {
    const legacyStartsWithPrefix = value.toLowerCase().startsWith('d');
    const workingValue = legacyStartsWithPrefix ? value.slice(1) : value;
    const dataParsedValue = itemAbleRollParse(workingValue, effect.parent);

    return `d${game.system.api.documents.DhActiveEffect.effectSafeEval(dataParsedValue)}`;
}
/**
 * Refreshes character and/or adversary resources.
 * @param { string[] } refreshTypes Which type of features to refresh using IDs from CONFIG.DH.GENERAL.refreshTypes
 * @param { string[] = ['character', 'adversary'] } actorTypes Which actor types should refresh their features. Defaults to character and adversary.
 * @param { boolean = true } sendRefreshMessage If a chat message should be created detailing the refresh
 * @return { Actor[] } The actors that had their features refreshed
 */
export async function RefreshFeatures(
    refreshTypes = [],
    actorTypes = ['character', 'adversary'],
    sendNotificationMessage = true,
    sendRefreshMessage = true
) {
    const refreshedActors = {};
    for (let actor of game.actors) {
        if (actorTypes.includes(actor.type) && actor.prototypeToken.actorLink) {
            expireActiveEffects(actor, refreshTypes);

            const updates = {};
            for (const item of actor.items) {
                if (item.metadata?.hasResource && refreshIsAllowed(refreshTypes, item.system.resource?.recovery)) {
                    if (!refreshedActors[actor.id])
                        refreshedActors[actor.id] = { name: actor.name, img: actor.img, refreshed: new Set() };
                    refreshedActors[actor.id].refreshed.add(
                        game.i18n.localize(CONFIG.DH.GENERAL.refreshTypes[item.system.resource.recovery].label)
                    );

                    if (!updates[item.id]?.system) updates[item.id] = { system: {} };

                    const increasing =
                        item.system.resource.progression === CONFIG.DH.ITEM.itemResourceProgression.increasing.id;
                    updates[item.id].system = {
                        ...updates[item.id].system,
                        'resource.value': increasing
                            ? 0
                            : game.system.api.documents.DhActiveEffect.effectSafeEval(
                                Roll.replaceFormulaData(item.system.resource.max, actor.getRollData())
                            )
                    };
                }
                if (item.metadata?.hasActions) {
                    const usedTypes = new Set();
                    const actions = item.system.actions.filter(action => {
                        if (refreshIsAllowed(refreshTypes, action.uses.recovery)) {
                            usedTypes.add(action.uses.recovery);
                            return true;
                        }

                        return false;
                    });
                    if (actions.length === 0) continue;

                    if (!refreshedActors[actor.id])
                        refreshedActors[actor.id] = { name: actor.name, img: actor.img, refreshed: new Set() };
                    refreshedActors[actor.id].refreshed.add(
                        ...usedTypes.map(type => game.i18n.localize(CONFIG.DH.GENERAL.refreshTypes[type].label))
                    );

                    if (!updates[item.id]?.system) updates[item.id] = { system: {} };

                    updates[item.id].system = {
                        ...updates[item.id].system,
                        ...actions.reduce(
                            (acc, action) => {
                                acc.actions[action.id] = { 'uses.value': 0 };
                                return acc;
                            },
                            { actions: updates[item.id].system.actions ?? {} }
                        )
                    };
                }
            }

            for (let key in updates) {
                const update = updates[key];
                await actor.items.get(key).update(update);
            }
        }
    }

    const types = refreshTypes.map(x => game.i18n.localize(CONFIG.DH.GENERAL.refreshTypes[x].label)).join(', ');

    if (sendNotificationMessage) {
        ui.notifications.info(
            game.i18n.format('DAGGERHEART.UI.Notifications.gmMenuRefresh', {
                types: `[${types}]`
            })
        );
    }

    if (sendRefreshMessage) {
        const cls = getDocumentClass('ChatMessage');
        const msg = {
            user: game.user.id,
            content: await foundry.applications.handlebars.renderTemplate(
                'systems/daggerheart/templates/ui/chat/refreshMessage.hbs',
                {
                    types: types
                }
            ),
            title: game.i18n.localize('DAGGERHEART.UI.Chat.refreshMessage.title'),
            speaker: cls.getSpeaker()
        };

        cls.create(msg);
    }

    return refreshedActors;
}

/** Returns resolved armor sources ordered by application order */
export function getArmorSources(actor) {
    const rawArmorSources = Array.from(actor.allApplicableEffects()).filter(x => x.system.armorData);
    if (actor.system.armor) rawArmorSources.push(actor.system.armor);

    const data = rawArmorSources.map(doc => {
        // Get the origin item. Since the actor is already loaded, it should already be cached
        // Consider the relative function versions if this causes an issue
        const origin = doc.origin ? foundry.utils.fromUuidSync(doc.origin) : doc;
        const useParentName = doc.parent && !(doc.parent instanceof Actor) && doc.parent.type !== 'armor';
        const name = doc.origin || !useParentName ? doc.name : doc.parent.name;

        return {
            origin,
            name,
            document: doc,
            data: doc.system.armor ?? doc.system.armorData,
            disabled: !!doc.disabled || !!doc.isSuppressed
        };
    });

    return sortBy(data, ({ origin }) => {
        switch (origin?.type) {
            case 'class':
            case 'subclass':
            case 'ancestry':
            case 'community':
            case 'feature':
            case 'domainCard':
                return 2;
            case 'loot':
            case 'consumable':
                return 3;
            case 'character':
                return 4;
            case 'weapon':
                return 5;
            case 'armor':
                return 6;
            default:
                return 1;
        }
    });
}

/**
 * Triggers a reset and non-forced re-render on all given actors (if given)
 * or all world actors and actors in all scenes to show immediate results for a changed setting.
 */
export function resetAndRerenderActors(actors) {
    actors ??= new Set(
        [game.actors.contents, game.scenes.contents.flatMap(s => s.tokens.contents).flatMap(t => t.actor ?? [])].flat()
    );
    for (const actor of actors) {
        for (const app of Object.values(actor.apps)) {
            for (const element of app.element?.querySelectorAll('prose-mirror.active') ?? []) {
                element.open = false; // This triggers a save
            }
        }

        actor.reset();
        actor.render();
    }
}

/**
 * Creates a proxy that allows retrieval of top data but diverts updates to a different object.
 * Generally used for roll data
 */
export function createShallowProxy(obj) {
    if (obj._isShallowProxy) return obj;

    const overrides = {};

    // override any wrapped data models to return non-source data instead of source data
    if (typeof obj.toObject === 'function' && obj.toJSON) {
        overrides.toJSON = undefined;
    }

    return new Proxy(obj, {
        get(target, prop, receiver) {
            if (prop === '_isShallowProxy') return true;
            if (prop in overrides) return overrides[prop];
            return Reflect.get(target, prop, receiver);
        },
        set(_target, prop, newValue) {
            overrides[prop] = newValue;
            return true;
        },
        deleteProperty(_target, prop) {
            delete overrides[prop];
            return true;
        },
        has(target, key) {
            return key in overrides || key in target;
        },
        getOwnPropertyDescriptor(target, p) {
            return Reflect.getOwnPropertyDescriptor(overrides, p) ?? Reflect.getOwnPropertyDescriptor(target, p);
        },
        ownKeys(target) {
            const baseKeys = Reflect.ownKeys(target);
            const bonusKeys = Object.keys(overrides);
            return [...new Set([...baseKeys, ...bonusKeys])];
        }
    });
}

export function camelize(str) {
    return str
        .replace(/(?:^\w|[A-Z]|\b\w)/g, (part, index) => {
            return index === 0 ? part.toLowerCase() : part.toUpperCase();
        })
        .replace(/\s+/g, '');
}

/** 
 * Bulk load a list of documents using uuids. Returns the documents in the same order.
 * @param {(string | { uuid: string } | { item: string })[]} uuids
 * @returns {Promise<foundry.abstract.Document[]>}
 */
export async function fromUuids(uuids) {
    // Set up base entries. Each step works on a sublist of these objects
    // Certain feature objects have an item prop and or a compatibility uuid prop. We fetch from there too
    const entries = uuids
        .map(uuidOrObj => {
            const isObject = !!uuidOrObj && typeof uuidOrObj === 'object';
            const uuid = isObject ? uuidOrObj.uuid ?? uuidOrObj.item : uuidOrObj;
            if (typeof uuid !== 'string') return null;
            return {
                uuid,
                parsed: foundry.utils.parseUuid(uuid),
                value: foundry.utils.fromUuidSync(uuid)
            };
        })
        .filter(Boolean);

    // Handle missing uuids for embedded documents first
    // A value may be index data, so we check if its a document
    const packEmbeddedEntries = entries.filter(
        e =>
            !(e.value instanceof Document) &&
            e.parsed &&
            e.parsed.collection instanceof foundry.documents.collections.CompendiumCollection &&
            e.parsed.embedded.length > 0
    );
    await Promise.all(
        packEmbeddedEntries.map(async e => {
            e.value = await fromUuid(e.uuid);
            return true;
        })
    );

    // Handle missing top level pack stuff, by batching per pack
    const missingTopLevel = entries.filter(e => !(e.value instanceof Document) && e.value?.pack);
    for (const packGroup of Object.values(Object.groupBy(missingTopLevel, e => e.value.pack))) {
        const pack = game.packs.get(packGroup[0].value.pack);
        if (!pack) continue;

        const ids = packGroup.map(p => p.parsed?.id).filter(id => !!id);
        const documents = await pack.getDocuments({ _id__in: ids });
        for (const p of packGroup) {
            p.value = documents.find(d => d.id === p.parsed.id) ?? p.value;
        }
    }

    return entries.map(e => e.value);
}
/**
 * Triggers DiceSoNice rolls or dice roll audio for rolls. Not used for duality rolls.
 * @param { Roll[] } rolls
 * @return { void }
 */
export async function triggerChatRollFx(rolls, options = { whisper: false, blind: false }) {
    const { whisper, blind } = options;
    if (game.dice3d) {
        const rerollPromises = rolls.map(roll => game.dice3d.showForRoll(roll, game.user, true, whisper, blind));
        await Promise.allSettled(rerollPromises);
    } else {
        foundry.audio.AudioHelper.play({ src: CONFIG.sounds.dice });
    }
}

export function shouldUseHopeFearAutomation(options = { gmAsPlayer: true }) {
    const { hopeFear } = game.system.settings.automation;
    return (!game.user.isGM || options.gmAsPlayer) ? hopeFear.players : hopeFear.gm; 
}

/**
 * Returns the given actor if its a world actor, 
 * finds a world actor equivalent, 
 * or imports the actor and returns the imported actor.
 * @param {DhActor} baseActor 
 * @returns {Promise<DhActor>} a world actor
 */
export async function getWorldActor(baseActor) {
    if (baseActor.inCompendium) {
        const worldActorCandidates = game.actors.filter(x =>
            x._stats.compendiumSource === baseActor.uuid &&
            x.prototypeToken.actorLink === baseActor.prototypeToken.actorLink
        );
        const worldActorCopy = worldActorCandidates.find(a => a.name === baseActor.name) ?? worldActorCandidates[0];
        if (worldActorCopy) return worldActorCopy;

        const baseActorData = baseActor;
        return await game.system.api.documents.DhActor.create({ 
            ...baseActorData, 
            _stats: { 
                ...baseActorData._stats, 
                compendiumSource: baseActor.uuid 
            } 
        });
    }

    return baseActor;
}

export function evaluateFormula(evaluateValue, { rollData }) {
    const value = Roll.replaceFormulaData(evaluateValue, rollData);
    try {
        return Roll.safeEval(value);
    } catch (ex) {
        console.warn(ex);
        return value;
    }
}

/**
 * Get all possible resources. 
 * This combines the possible resources for all actor types and adds both optional resources and homebrew resources.
 * @returns { Map<string, Object> } 
 */
export function getAllResources() {
    const actorResources = {
        ...CONFIG.DH.RESOURCE.companion.all,
        ...CONFIG.DH.RESOURCE.adversary.all,
        ...CONFIG.DH.RESOURCE.character.all
    }

    const additionalResources = {
        armor: {
            id: 'armor',
            label: 'DAGGERHEART.CONFIG.HealingType.armor.name',
            group: 'TYPES.Actor.character',
            fullClearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.fullClear',
            markVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.mark',
            clearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.clear'
        },
        fear: {
            id: 'fear',
            label: 'DAGGERHEART.CONFIG.HealingType.fear.name',
            group: 'TYPES.Actor.adversary',
            fullClearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.fullGain',
            markVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.lose',
            clearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.gain'
        },
        resource: {
            id: 'resource',
            label: 'DAGGERHEART.GENERAL.Resource.single',
            fullClearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.fullClear',
            markVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.mark',
            clearVerbage: 'DAGGERHEART.GENERAL.MarkVerbage.clear'
        }
    }

    const homebrew = game.system.settings.homebrew.toObject();
    const homebrewResources = Object.values(homebrew.resources).reduce((acc, category) => {
        for (const [key, resource] of Object.entries(category.resources)) {
            acc[key] = resource;
            // TODO allow homebrew to define what verbage to use
            acc[key].fullClearVerbage = 'DAGGERHEART.GENERAL.MarkVerbage.fullClear';
            acc[key].markVerbage = 'DAGGERHEART.GENERAL.MarkVerbage.mark';
            acc[key].clearVerbage = 'DAGGERHEART.GENERAL.MarkVerbage.clear';
        }

        return acc;
    }, {});

    return {
        ...actorResources,
        ...additionalResources,
        ...homebrewResources,
        ...CONFIG.DH.RESOURCE.optionalResources
    }
}

export function getAllResourceLabels() {
    return Object.entries(getAllResources()).reduce((acc, [key, data]) => {
        const configData = CONFIG.DH.GENERAL.healingTypes[key];
        acc[key] = {
            ...data,
            inChatRoll: configData ? _loc(`DAGGERHEART.CONFIG.HealingType.${key}.inChatRoll`) : data.label,
            label: _loc(configData?.label ?? data.label),
            clear: data.clearVerbage,
            mark: data.markVerbage
        };
        return acc;
    }, {});
}

/** 
 * Performs a replace data that reruns if the new result includes @ strings.
 * It only repeats once for efficiency, full recursion would need to track previous results.
 * This handles the case where lookup looks up a damage formula that also needs to be resolved.
 * @param {string} formula
 * @param {object} rollData
 * @returns {string}
 */
export function nestedReplaceFormulaData(formula, rollData) {
    const replacement = Roll.replaceFormulaData(formula, rollData);
    return replacement !== formula && replacement.includes('@') 
        ? Roll.replaceFormulaData(replacement, rollData)
        : replacement;
}

/** 
 * Measures an exact distance between two parts of x/y/z coords.
 * @param {{x?: number; y?: number; z?: number}} pointA
 * @param {{x?: number; y?: number; z?: number}} pointB
 * @param {object} [options]
 * @param {foundry.grid.BaseGrid} [options.grid] If given, convert to units for this grid
 * @returns {number} the exact distance between two points ignoring diagonal settings 
 */
export function measureExact(pointA, pointB, { grid = null } = {}) {
    const size = grid?.size ?? 1;
    const cost = grid?.distance ?? 1;

    return Math.sqrt(
        Math.pow(((pointA.x ?? 0) - (pointB.x ?? 0)) / size, 2) +
        Math.pow(((pointA.y ?? 0) - (pointB.y ?? 0)) / size, 2) +
        Math.pow((pointA.z ?? 0) - (pointB.z ?? 0), 2)
    ) * cost;
}

/** 
 * Recursively finds the first parent document of the given object.
 * Similar to data.getNearestDocument(), but with a filter and works on the ever outdated forge.
 * @template T
 * @param {object} model
 * @param {T} [documentClass]
 * @returns {(T extends foundry.abstract.Document ? DhActor : T) | null}
 */
export function resolveNearestDocument(model, documentClass = foundry.abstract.Document) {
    if (!model) return null;
    return model instanceof documentClass
        ? model
        : model.parent
            ? resolveNearestDocument(model.parent, documentClass)
            : null;
}

/**
 * Returns calculated positions for token depositing. The algorithm could stand to be better.
 * Original comment: This is an overcomplicated mess, but I'm stupid
 * @returns {{x: number; y: number }[]}
 */
export function calculateDepositLocations(tokenDocument, newTokens) {
    const activeScene = game.scenes.viewed;
    const nrRandomPositions = Math.ceil(newTokens.length / 8) * 8;
    const { x: actorX, y: actorY } = tokenDocument;
    const { sizeX, sizeY } = activeScene.grid;

    return shuffleArray(
        [...Array(nrRandomPositions).keys()].map((_, index) => {
            const nonZeroIndex = index + 1;
            const indexFloor = Math.floor(index / 8);
            const distanceCoefficient = indexFloor + 1;
            const side = 3 + indexFloor * 2;
            const sideMiddle = Math.ceil(side / 2);
            const inbetween = 1 + indexFloor * 2;
            const inbetweenMiddle = Math.ceil(inbetween / 2);

            if (index < side) {
                const distance =
                    nonZeroIndex === sideMiddle
                        ? 0
                        : nonZeroIndex < sideMiddle
                            ? -nonZeroIndex
                            : nonZeroIndex - sideMiddle;
                return { x: actorX - sizeX * distance, y: actorY - sizeY * distanceCoefficient };
            } else if (index < side + inbetween) {
                const inbetweenIndex = nonZeroIndex - side;
                const distance =
                    inbetweenIndex === inbetweenMiddle
                        ? 0
                        : inbetweenIndex < inbetweenMiddle
                            ? -inbetweenIndex
                            : inbetweenIndex - inbetweenMiddle;
                return { x: actorX + sizeX * distanceCoefficient, y: actorY + sizeY * distance };
            } else if (index < 2 * side + inbetween) {
                const sideIndex = nonZeroIndex - side - inbetween;
                const distance =
                    sideIndex === sideMiddle
                        ? 0
                        : sideIndex < sideMiddle
                            ? sideIndex
                            : -(sideIndex - sideMiddle);
                return { x: actorX + sizeX * distance, y: actorY + sizeY * distanceCoefficient };
            } else {
                const inbetweenIndex = nonZeroIndex - 2 * side - inbetween;
                const distance =
                    inbetweenIndex === inbetweenMiddle
                        ? 0
                        : inbetweenIndex < inbetweenMiddle
                            ? inbetweenIndex
                            : -(inbetweenIndex - inbetweenMiddle);
                return { x: actorX - sizeX * distanceCoefficient, y: actorY + sizeY * distance };
            }
        })
    );
}

export function addDefaultRollDataProps(rollData = {}) {
    for (const entry of Object.keys(CONFIG.DH.GENERAL.multiplierTypes)) {
        rollData[entry] ??= 1;
    }
    rollData.fear ??= game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Resources.Fear);
    rollData.partySize ??= game.actors?.party?.system.partyMembers.length ?? 0;
    return rollData;
}