import { SYSTEM } from './module/config/system.mjs';
import * as applications from './module/applications/_module.mjs';
import * as data from './module/data/_module.mjs';
import * as models from './module/data/_module.mjs';
import * as documents from './module/documents/_module.mjs';
import { macros } from './module/_module.mjs';
import * as collections from './module/documents/collections/_module.mjs';
import * as dice from './module/dice/_module.mjs';
import * as die from './module/dice/die/_module.mjs';
import * as fields from './module/data/fields/_module.mjs';
import RegisterHandlebarsHelpers from './module/helpers/handlebarsHelper.mjs';
import { enricherConfig, enricherRenderSetup } from './module/enrichers/_module.mjs';
import { BaseRoll, DHRoll, DualityRoll, D20Roll, DamageRoll, FateRoll } from './module/dice/_module.mjs';
import {
    handlebarsRegistration,
    runMigrations,
    settingsRegistration,
    socketRegistration
} from './module/systemRegistration/_module.mjs';
import { placeables, DhTokenLayer } from './module/canvas/_module.mjs';
import './node_modules/@yaireo/tagify/dist/tagify.css';
import TokenManager from './module/documents/tokenManager.mjs';
import { createHtmlElement, pick } from './module/helpers/utils.mjs';
import { dhTriggers, dhColorsets, getDiceRoles } from './module/config/dsnConfig.mjs';
import { createArmorFeatures, createWeaponFeatures } from './module/config/itemFeatures.mjs';

CONFIG.DH = SYSTEM;
foundry.utils.mergeObject(CONFIG.DH.ITEM.armorFeatures, createArmorFeatures(), { overwrite: true, recursive: false });
foundry.utils.mergeObject(CONFIG.DH.ITEM.weaponFeatures, createWeaponFeatures(), { overwrite: true, recursive: false });
CONFIG.TextEditor.enrichers.push(...enricherConfig);

globalThis.Roll = BaseRoll;
CONFIG.Dice.rolls = [BaseRoll, DHRoll, DualityRoll, D20Roll, DamageRoll, FateRoll];
CONFIG.Dice.daggerheart = {
    DHRoll: DHRoll,
    DualityRoll: DualityRoll,
    D20Roll: D20Roll,
    DamageRoll: DamageRoll,
    FateRoll: FateRoll
};

CONFIG.RegionBehavior.dataModels = {
    ...CONFIG.RegionBehavior.dataModels,
    ...data.regionBehaviors
};

Object.assign(CONFIG.Dice.termTypes, dice.diceTypes);
CONFIG.Dice.terms.d = die.BaseDie;
CONFIG.Dice.types = [die.BaseDie, CONFIG.Dice.terms.f];

CONFIG.Folder.documentClass = documents.DhFolder;

CONFIG.Actor.documentClass = documents.DhActor;
CONFIG.Actor.dataModels = models.actors.config;
CONFIG.Actor.collection = collections.DhActorCollection;

CONFIG.Item.documentClass = documents.DhItem;
CONFIG.Item.dataModels = models.items.config;

CONFIG.ActiveEffect.documentClass = documents.DhActiveEffect;
CONFIG.ActiveEffect.dataModels = models.activeEffects.config;
CONFIG.ActiveEffect.changeTypes = { ...CONFIG.ActiveEffect.changeTypes, ...models.activeEffects.changeEffects };

CONFIG.Combat.documentClass = documents.DhpCombat;
CONFIG.Combat.dataModels = { base: models.DhCombat };
CONFIG.Combatant.documentClass = documents.DHCombatant;
CONFIG.Combatant.dataModels = { base: models.DhCombatant };

CONFIG.ChatMessage.dataModels = models.chatMessages.config;
CONFIG.ChatMessage.documentClass = documents.DhChatMessage;
CONFIG.ChatMessage.template = 'systems/daggerheart/templates/ui/chat/chat-message.hbs';

CONFIG.Canvas.rulerClass = placeables.DhRuler;
CONFIG.Canvas.layers.regions.layerClass = placeables.DhRegionLayer;
CONFIG.Canvas.layers.tokens.layerClass = DhTokenLayer;

CONFIG.MeasuredTemplate.objectClass = placeables.DhMeasuredTemplate;

CONFIG.Region.objectClass = placeables.DhRegion;

CONFIG.RollTable.documentClass = documents.DhRollTable;
CONFIG.RollTable.resultTemplate = 'systems/daggerheart/templates/ui/chat/table-result.hbs';

CONFIG.Scene.documentClass = documents.DhScene;

CONFIG.Token.documentClass = documents.DhTokenDocument;
CONFIG.Token.prototypeSheetClass = applications.sheetConfigs.DhPrototypeTokenConfig;
CONFIG.Token.objectClass = placeables.DhTokenPlaceable;
CONFIG.Token.rulerClass = placeables.DhTokenRuler;
CONFIG.Token.hudClass = applications.hud.DHTokenHUD;
CONFIG.Token.barConfig = {
    bar1: {
        colors: {
            full: Color.fromRGB([1, 0, 0]),
            empty: Color.fromRGB([0, 0, 0])
        }
    },
    bar2: {
        colors: {
            full: Color.fromString('#0032b1'),
            empty: Color.fromRGB([0, 0, 0])
        }
    }
};

CONFIG.ui.combat = applications.ui.DhCombatTracker;
CONFIG.ui.nav = applications.ui.DhSceneNavigation;
CONFIG.ui.chat = applications.ui.DhChatLog;
CONFIG.ui.effectsDisplay = applications.ui.DhEffectsDisplay;
CONFIG.ui.hotbar = applications.ui.DhHotbar;
CONFIG.ui.sidebar = applications.sidebar.DhSidebar;
CONFIG.ui.actors = applications.sidebar.DhActorDirectory;
CONFIG.ui.daggerheartMenu = applications.sidebar.DaggerheartMenu;
CONFIG.ui.settings = applications.sidebar.DhSettings;
CONFIG.ui.resources = applications.ui.DhFearTracker;
CONFIG.ui.countdowns = applications.ui.DhCountdowns;
CONFIG.ux.ContextMenu = applications.ux.DHContextMenu;
CONFIG.ux.TooltipManager = documents.DhTooltipManager;
CONFIG.ux.TokenManager = new TokenManager();
CONFIG.debug.triggers = false;

// Fix on Foundry native formula replacement for DH
// @todo: this should maybe be roll data bolt ons
const nativeReplaceFormulaData = Roll.replaceFormulaData;
Roll.replaceFormulaData = function (formula, data = {}, { missing, warn = false } = {}) {
    /* Inserting global data */
    const defaultingTypes = [
        ...Object.keys(CONFIG.DH.GENERAL.multiplierTypes).map(x => ({ term: x, default: 1 })),
        { term: 'partySize', default: game.actors?.party?.system.partyMembers.length ?? 0 }
    ];

    formula = defaultingTypes.reduce((a, c) => a.replaceAll(`@${c.term}`, data[c.term] ?? c.default), formula);
    return nativeReplaceFormulaData(formula, data, { missing, warn });
};

Hooks.once('init', () => {
    game.system.api = {
        applications,
        data,
        models,
        documents,
        macros,
        dice,
        fields
    };

    game.system.tagManager = new data.TagManager();
    game.system.registeredTriggers = new game.system.api.data.RegisteredTriggers();

    const { DocumentSheetConfig } = foundry.applications.apps;
    DocumentSheetConfig.unregisterSheet(TokenDocument, 'core', foundry.applications.sheets.TokenConfig);
    DocumentSheetConfig.registerSheet(TokenDocument, SYSTEM.id, applications.sheetConfigs.DhTokenConfig, {
        makeDefault: true
    });

    DocumentSheetConfig.unregisterSheet(foundry.documents.Folder, 'core', foundry.applications.sheets.FolderConfig);
    DocumentSheetConfig.registerSheet(foundry.documents.Folder, SYSTEM.id, applications.sheetConfigs.DhFolderConfig);

    const sheetLabel = typePath => () =>
        game.i18n.format('DAGGERHEART.GENERAL.typeSheet', {
            type: game.i18n.localize(typePath)
        });

    const { Items, Actors, RollTables } = foundry.documents.collections;
    Items.unregisterSheet('core', foundry.applications.sheets.ItemSheetV2);
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Ancestry, {
        types: ['ancestry'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.ancestry')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Community, {
        types: ['community'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.community')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Class, {
        types: ['class'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.class')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Subclass, {
        types: ['subclass'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.subclass')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Feature, {
        types: ['feature'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.feature')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.DomainCard, {
        types: ['domainCard'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.domainCard')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Loot, {
        types: ['loot'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.loot')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Consumable, {
        types: ['consumable'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.consumable')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Weapon, {
        types: ['weapon'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.weapon')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Armor, {
        types: ['armor'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.armor')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Beastform, {
        types: ['beastform'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.beastform')
    });
    Items.registerSheet(SYSTEM.id, applications.sheets.items.Transformation, {
        types: ['transformation'],
        makeDefault: true,
        label: sheetLabel('TYPES.Item.transformation')
    });

    Actors.unregisterSheet('core', foundry.applications.sheets.ActorSheetV2);
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.Character, {
        types: ['character'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.character')
    });
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.Companion, {
        types: ['companion'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.companion')
    });
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.Adversary, {
        types: ['adversary'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.adversary')
    });
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.Environment, {
        types: ['environment'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.environment')
    });
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.NPC, {
        types: ['npc'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.npc')
    });
    Actors.registerSheet(SYSTEM.id, applications.sheets.actors.Party, {
        types: ['party'],
        makeDefault: true,
        label: sheetLabel('TYPES.Actor.party')
    });

    RollTables.unregisterSheet('core', foundry.applications.sheets.RollTableSheet);
    RollTables.registerSheet(SYSTEM.id, applications.sheets.rollTables.RollTableSheet, {
        types: ['base'],
        makeDefault: true
    });

    DocumentSheetConfig.unregisterSheet(
        CONFIG.ActiveEffect.documentClass,
        'core',
        foundry.applications.sheets.ActiveEffectConfig
    );
    DocumentSheetConfig.registerSheet(
        CONFIG.ActiveEffect.documentClass,
        SYSTEM.id,
        applications.sheetConfigs.ActiveEffectConfig,
        {
            types: ['base', 'beastform'],
            makeDefault: true,
            label: sheetLabel('DOCUMENT.ActiveEffect')
        }
    );

    game.socket.on(`system.${SYSTEM.id}`, socketRegistration.handleSocketEvent);

    // Make Compendium Dialog resizable
    foundry.applications.sidebar.apps.Compendium.DEFAULT_OPTIONS.window.resizable = true;

    DocumentSheetConfig.unregisterSheet(foundry.documents.Scene, 'core', foundry.applications.sheets.SceneConfig);
    DocumentSheetConfig.registerSheet(foundry.documents.Scene, SYSTEM.id, applications.scene.DhSceneConfigSettings, {
        makeDefault: true,
        label: sheetLabel('DOCUMENT.Scene')
    });

    settingsRegistration.registerDHSettings();
    RegisterHandlebarsHelpers.registerHelpers();
    handlebarsRegistration();
    
    // Firefox can't handle mixed unit calcs until 159
    const userAgent = navigator.userAgent ?? '';
    const firefoxVersionMatch = userAgent.match(/\bFirefox\/(\d+\.\d+)\b/);
    if (firefoxVersionMatch) {
        const version = Number(firefoxVersionMatch[1]);
        if (version < 159) document.body.classList.add('dh-old-firefox-cards');
    }
});

Hooks.on('i18nInit', () => {
    // Setup references to avoid continual recreation every access, and also simplify access
    // These are updated in the onChange events.
    // Occurs in i18nInit so that localization in default values work correctly
    game.system.settings = {
        appearance: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.appearance),
        automation: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Automation),
        homebrew: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew),
        variantRules: game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.variantRules)
    };

    // Setup homebrew resources
    game.system.settings.homebrew.refreshConfig();
});

Hooks.on('setup', () => {
    if (game.user.isGM) {
        document.body.dataset.gm = true;
    }

    CONFIG.statusEffects = [
        ...CONFIG.statusEffects.filter(x => !['dead', 'unconscious'].includes(x.id)),
        ...Object.values(SYSTEM.GENERAL.conditions()).map(x => ({
            ...x,
            name: game.i18n.localize(x.name),
            systemEffect: true
        }))
    ];

    const damageThresholds = ['damageThresholds.major', 'damageThresholds.severe'];
    const traits = Object.keys(CONFIG.Actor.dataModels.character.schema.fields.traits.fields).map(
        trait => `traits.${trait}.value`
    );
    const resistance = Object.values(CONFIG.Actor.dataModels.character.schema.fields.resistance.fields).flatMap(
        type => Object.keys(type.fields).map(x => `resistance.${type.name}.${x}`)
    );
    const actorCommon = {
        bar: ['resources.stress'],
        value: [...resistance, 'advantageSources', 'disadvantageSources']
    };
    CONFIG.Actor.trackableAttributes = {
        character: {
            bar: [...actorCommon.bar, 'resources.hitPoints', 'resources.hope', 'resources.armor'],
            value: [
                ...actorCommon.value,
                ...traits,
                ...damageThresholds,
                'proficiency',
                'evasion',
                'scars',
                'levelData.level.current'
            ]
        },
        adversary: {
            bar: [...actorCommon.bar, 'resources.hitPoints'],
            value: [...actorCommon.value, ...damageThresholds, 'criticalThreshold', 'difficulty']
        },
        companion: {
            bar: [...actorCommon.bar],
            value: [...actorCommon.value, 'evasion', 'levelData.level.current']
        }
    };

    // Setup enricher on window
    enricherRenderSetup(window.document);
});

Hooks.on('ready', async () => {
    // Check for outdated modules. We don't use ui.notifications so that the notification sticks permanently
    // Even the "permanent" flag isn't fully permanent, and a user might just click through and not read them
    const checkedOutdatedIds = ['daggerheart-plus'];
    const outOfDate = game.modules.filter(
        m => m.active && checkedOutdatedIds.includes(m.id) && !foundry.utils.isNewerVersion(m.compatibility?.verified, '13.99999')
    );
    if (outOfDate.length) {
        const modules = game.i18n.getListFormatter({ type: 'disjunction' }).format(outOfDate.map(m => m.title ?? m.id));
        const element = document.getElementById('notifications');
        const paragraph = createHtmlElement('p', { text: _loc('DAGGERHEART.UI.Notifications.outdatedModules', { modules })})
        const notification = createHtmlElement('li', { className: 'notification error', html: paragraph });
        element.append(notification);
    }

    const appearanceSettings = game.settings.get(SYSTEM.id, SYSTEM.SETTINGS.gameSettings.appearance);
    const homebrewSettings = game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew);
    ui.resources = new CONFIG.ui.resources();
    if (appearanceSettings.displayFear !== 'hide') ui.resources.render({ force: true });

    if (appearanceSettings.displayCountdownUI) {
        ui.countdowns = new CONFIG.ui.countdowns();
        ui.countdowns.render({ force: true });
    }

    ui.effectsDisplay = new CONFIG.ui.effectsDisplay();
    ui.effectsDisplay.render({ force: true });

    // Create Scene Darkness slider and add to `Scenes` apps list so that it will re-render on scene update
    ui.sceneDarknessSlider = new applications.ui.SceneDarknessSlider();
    game.scenes.apps.push(ui.sceneDarknessSlider);

    if (!(ui.compendiumBrowser instanceof applications.ui.ItemBrowser))
        ui.compendiumBrowser = new applications.ui.ItemBrowser();

    socketRegistration.registerSocketHooks();
    socketRegistration.registerUserQueries();

    if (!game.user.getFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.userFlags.welcomeMessage)) {
        const welcomeMessage = await foundry.utils.fromUuid(CONFIG.DH.GENERAL.compendiumJournals.welcome);
        if (welcomeMessage) {
            welcomeMessage.sheet.render({ force: true });
            game.user.setFlag(CONFIG.DH.id, CONFIG.DH.FLAGS.userFlags.welcomeMessage, true);
        }
    }

    // Remove any homebrew domains that is a core domain (or at least any configured as such)
    const coreDomains = Object.keys(CONFIG.DH.DOMAIN.domains);
    const homebrewDomains = Object.keys(homebrewSettings.domains);
    if (homebrewDomains.some(d => coreDomains.includes(d))) {
        const validKeys = homebrewDomains.filter(d => !coreDomains.includes(d));
        game.settings.set(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew, {
            ...homebrewSettings.toObject(true),
            domains: pick(homebrewSettings.domains, validKeys)
        });
    }

    // Register artist fields for compendium art. These are used in _preUpdate when changing images.
    // First time application occurs in the applyCompendiumArt hook
    for (const entry of game.compendiumArt.values()) {
        if (entry.artist && entry.img?.startsWith('modules/')) {
            CONFIG.DH.artistMap[entry.img] ||= entry.artist;
        }
    }

    runMigrations();
});

Hooks.once('diceSoNiceReady', dice3d => {
    for (const trigger of dhTriggers) {
        dice3d.addSFXTrigger(trigger.name, _loc(trigger.label), trigger.ids.map(x => ({ ...x, name: _loc(x.name) })));
    }

    for (const colorset of dhColorsets) {
        dice3d.addColorset(colorset);
    }

    for (const diceRole of getDiceRoles()) {
        dice3d.addRole(diceRole, { package: CONFIG.DH.id });
    }
});

Hooks.on('openDetachedWindow', (_, window) => {
    enricherRenderSetup(window.document);
})

Hooks.on(CONFIG.DH.HOOKS.hooksConfig.tagTeamStart, async data => {
    if (data.openForAllPlayers && data.partyId) {
        const party = game.actors.get(data.partyId);
        if (!party) return;

        const TagTeamDialog = game.system.api.applications.dialogs.TagTeamDialog;
        const dialog = foundry.applications.instances.get(`TagTeamDialog-${party.id}`) ?? new TagTeamDialog(party);
        dialog.tabGroups.application = 'tagTeamRoll';
        await dialog.render({ force: true });
    }
});

Hooks.on(CONFIG.DH.HOOKS.hooksConfig.groupRollStart, async data => {
    if (data.openForAllPlayers && data.partyId) {
        const party = game.actors.get(data.partyId);
        if (!party) return;

        const GroupRollDialog = game.system.api.applications.dialogs.GroupRollDialog;
        const dialog = foundry.applications.instances.get(`GroupRollDialog-${party.id}`) ?? new GroupRollDialog(party);
        dialog.tabGroups.application = 'groupRoll';
        await dialog.render({ force: true });
    }
});

Hooks.on(CONFIG.DH.HOOKS.hooksConfig.downtimeTrigger, applications.sheets.actors.Party.downtimeMoveQuery);

const updateActorsRangeDependentEffects = async token => {
    if (!token) return;

    const rangeMeasurement = game.settings.get(
        CONFIG.DH.id,
        CONFIG.DH.SETTINGS.gameSettings.variantRules
    ).rangeMeasurement;

    for (let effect of token.actor?.allApplicableEffects() ?? []) {
        if (!effect.system.rangeDependence) continue;
        const { target, range, type } = effect.system.rangeDependence;

        // If there are no targets, assume false. Otherwise, start with the effect enabled.
        let enabledEffect = game.user.targets.size !== 0;
        // Expect all targets to meet the rangeDependence requirements
        for (let userTarget of game.user.targets) {
            const disposition = userTarget.document.disposition;
            if ((target === 'friendly' && disposition !== 1) || (target === 'hostile' && disposition !== -1)) {
                enabledEffect = false;
                break;
            }

            // Get required distance and special case 5 feet to test adjacency
            const required = rangeMeasurement[range];
            const reverse = type === CONFIG.DH.GENERAL.rangeInclusion.outsideRange.id;
            const inRange = userTarget.distanceTo(token.object) <= required;
            if (reverse ? inRange : !inRange) {
                enabledEffect = false;
                break;
            }
        }

        await effect.update({ disabled: !enabledEffect });
    }
};

const updateAllRangeDependentEffects = async () => {
    const effectsAutomation = game.system.settings.automation.effects;
    if (!effectsAutomation.rangeDependent) return;

    const tokens = canvas.scene?.tokens;
    if (!tokens) return;

    if (game.user.character) {
        // The character updates their character's token. There can be only one token.
        const characterToken = tokens.find(x => x.actor === game.user.character);
        updateActorsRangeDependentEffects(characterToken);
    } else if (game.user.isActiveGM) {
        // The GM is responsible for all other tokens.
        const playerCharacters = game.users.players.filter(x => x.active).map(x => x.character);
        for (const token of tokens.filter(x => !playerCharacters.includes(x.actor))) {
            updateActorsRangeDependentEffects(token);
        }
    }
};

const debouncedRangeEffectCall = foundry.utils.debounce(updateAllRangeDependentEffects, 50);

Hooks.on('targetToken', () => {
    debouncedRangeEffectCall();
});

Hooks.on('refreshToken', (token, options) => {
    if (options.refreshPosition && !token._original) {
        debouncedRangeEffectCall();
    }
});

Hooks.on('renderCompendiumDirectory', (app, html) => applications.ui.ItemBrowser.injectSidebarButton(html));
Hooks.on('renderDocumentDirectory', (app, html) => applications.ui.ItemBrowser.injectSidebarButton(html));

/* Non actor-linked Actors should unregister the triggers of their tokens if a scene's token layer is torn down */
Hooks.on('canvasTearDown', canvas => {
    game.system.registeredTriggers.unregisterSceneTriggers(canvas.scene);
});

/* Non actor-linked Actors should register the triggers of their tokens on a readied scene */
Hooks.on('canvasReady', canas => {
    game.system.registeredTriggers.registerSceneTriggers(canvas.scene);
});

Hooks.on('getSceneControlButtons', controls => {
    const sceneDarknessTool = {
        name: 'changeSceneDarknessLevel',
        title: 'CONTROLS.ChangeSceneDarknessLevel',
        icon: 'fa-solid fa-circle-half-stroke',
        visible: game.user.isGM && !canvas.scene?.environment.darknessLock,
        toggle: true,
        active: false,
        onChange: () => {
            ui.sceneDarknessSlider.toggleVisibility();
        }
    }
    
    const lightingControls = controls.lighting;
    const newLightingTools = {};
    for (const [key, value] of Object.entries(lightingControls.tools)) {
        if (key === 'day') {
            newLightingTools[sceneDarknessTool.name] = sceneDarknessTool;
        }
        newLightingTools[key] = value;
    }
    
    controls.lighting.tools = newLightingTools;
});

Hooks.on('activateSceneControls', controls => {
    if (controls.control.name !== 'lighting') {
        ui.sceneDarknessSlider.close();
    }
});

/** Make the user to select a document type, instead of having a default doc type for them to accidentally keep */
Hooks.on('renderDialogV2', (dialog, html) => {
    if (!html.classList.contains('dialog')) return;
    const cls = html.classList.contains('item-create')
        ? documents.DhItem.implementation
        : html.classList.contains('actor-create')
            ? documents.DhActor.implementation
            : null;
    if (!cls) return;

    const form = html.querySelector('form');
    const submit = html.querySelector('button[type=submit]');
    const select = html.querySelector('select[name=type]');
    const nameInput = html.querySelector('input[name=name]');
    if (!form || !select || !submit || !nameInput) return;

    const defaultEntity = dialog.options.defaultEntity;
    if (!defaultEntity) {
        nameInput.placeholder = cls.defaultName({});
        const emptyOption = document.createElement('option');
        emptyOption.selected = true;
        select.required = true;
        select.prepend(emptyOption);
        submit.addEventListener('click', event => {
            if (!form.reportValidity()) {
                event.preventDefault();
                event.stopPropagation();
            }
        });
    } else {
        const { pack, parent } = dialog.options;
        nameInput.placeholder = cls.defaultName({ type: defaultEntity, pack, parent });
        select.querySelector(`option[value=${defaultEntity}]`).selected = true;
    }
});

Hooks.on('renderRollResolver', (document, html) => {
    for (const [termId, data] of document.fulfillable) {
        const dualityLabel = 
            data.term.modifiers.includes('h') ? _loc(`DAGGERHEART.GENERAL.rollWith`, { roll: _loc(`DAGGERHEART.GENERAL.hope`) }) : 
                data.term.modifiers.includes('f') ? _loc(`DAGGERHEART.GENERAL.rollWith`, { roll: _loc(`DAGGERHEART.GENERAL.fear`) }) : 
                    null;

        if (!dualityLabel) continue;
        
        const legend = html.querySelector(`.input-grid[data-term-id=${termId}] legend`);
        if (!legend) continue;
        
        legend.childNodes[0].nodeValue = `${dualityLabel} `;
    }
});

// Apply compendium art to new ones
Hooks.on('applyCompendiumArt', (_cls, source, _pack, art) => {
    if (art?.artist && source.system?.attribution) {
        source.system.attribution.artist = art.artist;
    }
});