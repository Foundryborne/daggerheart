import { calculateDepositLocations } from '../../helpers/utils.mjs';

export default class DHTokenHUD extends foundry.applications.hud.TokenHUD {
    static DEFAULT_OPTIONS = {
        classes: ['daggerheart'],
        actions: {
            combat: DHTokenHUD.#onToggleCombat,
            togglePartyTokens: DHTokenHUD.#onTogglePartyTokens,
            toggleCompanions: DHTokenHUD.#onToggleCompanions,
            toggleColossi: DHTokenHUD.#onToggleColossi
        }
    };

    /** @override */
    static PARTS = {
        hud: {
            root: true,
            template: 'systems/daggerheart/templates/hud/tokenHUD.hbs'
        }
    };

    static #nonCombatTypes = ['environment', 'companion', 'party'];

    /** @type {DhActor} */
    get actor() {
        return super.actor;
    }

    async _prepareContext(options) {
        const context = await super._prepareContext(options);
        if (!this.actor) return context;

        context.partyOnCanvas =
            this.actor.type === 'party' &&
            this.actor.system.partyMembers.some(member => member.getActiveTokens().length > 0);
        context.icons.toggleClowncar = 'systems/daggerheart/assets/icons/arrow-dunk.png';
        context.actorType = this.actor.type;
        context.usesEffects = this.actor.type !== 'party';
        context.canToggleCombat = DHTokenHUD.#nonCombatTypes.includes(this.actor.type)
            ? false
            : context.canToggleCombat;

        context.systemStatusEffects = Object.keys(context.statusEffects).reduce((acc, key) => {
            const effect = context.statusEffects[key];
            if (effect.systemEffect) {
                const disabled = !effect.isActive && this.actor.system.rules?.conditionImmunities?.[key];
                acc[key] = { ...effect, disabled };
            }

            return acc;
        }, {});

        const useGeneric = game.settings.get(
            CONFIG.DH.id,
            CONFIG.DH.SETTINGS.gameSettings.appearance
        ).showGenericStatusEffects;
        context.genericStatusEffects = useGeneric
            ? Object.keys(context.statusEffects).reduce((acc, key) => {
                const effect = context.statusEffects[key];
                if (!effect.systemEffect) acc[key] = effect;

                return acc;
            }, {})
            : null;

        context.hasCompanion = this.actor.system.companion;
        context.companionOnCanvas = context.hasCompanion && this.actor.system.companion.getActiveTokens().length > 0;

        const isColossus = this.actor?.type === 'adversary' && this.actor.system.type === 'colossus';
        if (isColossus && this.actor.system.typeData?.role === 'framework') {
            context.isColossusFramework = true;
            context.colossiPartsOnCanvas = Boolean(this.actor.system.typeData.partActors?.length);
        }

        return context;
    }

    static async #onToggleCombat() {
        const tokensWithoutActors = canvas.tokens.controlled.filter(t => !t.actor);
        const warning =
            tokensWithoutActors.length === 1
                ? game.i18n.format('DAGGERHEART.UI.Notifications.tokenActorMissing', {
                    name: tokensWithoutActors[0].name
                })
                : game.i18n.format('DAGGERHEART.UI.Notifications.tokenActorsMissing', {
                    names: tokensWithoutActors.map(x => x.name).join(', ')
                });

        const tokens = canvas.tokens.controlled
            .filter(t => t.actor && !DHTokenHUD.#nonCombatTypes.includes(t.actor.type))
            .map(t => t.document);
        if (!this.object.controlled && this.document.actor) tokens.push(this.document);

        try {
            if (this.document.inCombat) {
                const tokensInCombat = tokens.filter(t => t.inCombat);
                await TokenDocument.implementation.deleteCombatants([...tokensInCombat, ...tokensWithoutActors]);
            } else {
                if (tokensWithoutActors.length) {
                    ui.notifications.warn(warning);
                }

                const tokensOutOfCombat = tokens.filter(t => !t.inCombat);
                await TokenDocument.implementation.createCombatants(tokensOutOfCombat);
            }
        } catch (err) {
            ui.notifications.warn(err.message);
        }
    }

    flipClowncarIcon(button, retrieveText, depositText) {
        const icon = button.querySelector('img');
        icon.classList.toggle('flipped');
        button.dataset.tooltip = _loc(icon.classList.contains('flipped') ? retrieveText : depositText);
    }

    static async #onTogglePartyTokens(_, button) {
        this.flipClowncarIcon(
            button, 
            'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.retrievePartyTokens', 
            'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.depositPartyTokens');
        await this.toggleClowncar(this.actor.system.partyMembers, this.document);
    }

    static async #onToggleCompanions(_, button) {
        this.flipClowncarIcon(
            button, 
            'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.retrieveCompanionTokens', 
            'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.depositCompanionTokens');
        await this.toggleClowncar([this.actor.system.companion], this.document);
    }

    /** @this DHTokenHUD */
    static async #onToggleColossi(_, button) {
        const actor = this.actor;
        const document = this.document;
        const typeData = this.actor?.system?.typeData;
        const isColossus = actor?.type === 'adversary' && typeData?.type === 'colossus';
        if (!isColossus || typeData?.role !== 'framework') return;

        const retrieveText = 'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.retrieveColossiParts';
        const depositText = 'DAGGERHEART.APPLICATIONS.HUD.tokenHUD.depositColossiParts';
        const missingParts = await typeData.getMissingParts();
        if (missingParts.length) {
            const result = await typeData.placeParts({ token: document, missingParts });
            if (result === false) return;

            this.flipClowncarIcon(button, retrieveText, depositText);
        } else {
            const confirmed = await foundry.applications.api.DialogV2.confirm({
                window: {
                    title: game.i18n.localize(`DAGGERHEART.APPLICATIONS.HUD.tokenHUD.retrieveColossi.title`)
                },
                content: game.i18n.localize('DAGGERHEART.APPLICATIONS.HUD.tokenHUD.retrieveColossi.content')
            });
    
            if (!confirmed) return;

            this.flipClowncarIcon(button, retrieveText, depositText);
            await this.toggleClowncar(typeData.partActors, document);
            await actor.update({ 'system.typeData.partActors': _del });
        }
    }

    async toggleClowncar(actors, document) {
        const animationDuration = 500;
        const scene = game.scenes.get(game.user.viewedScene);
        /* getDependentTokens returns already removed tokens with id = null. Need to filter that until it's potentially fixed from Foundry */
        const activeTokens = actors.flatMap(member =>
            member.getDependentTokens({ scenes: scene }).filter(x => x._id && !x._destroyed)
        );
        const { x: actorX, y: actorY } = document;
        if (activeTokens.length > 0) {
            for (let token of activeTokens) {
                await token.update({ x: actorX, y: actorY, alpha: 0 }, { animation: { duration: animationDuration } });
                setTimeout(() => token.delete(), animationDuration);
            }
        } else {
            const activeScene = game.scenes.viewed;
            const tokenData = [];
            for (let member of actors) {
                const data = await member.getTokenDocument();
                tokenData.push(data.toObject());
            }

            const viewedLevel = game.scenes.get(game.user.viewedScene).levels.get(game.user.viewedLevel);
            const elevation = this.actor.token?.elevation ?? viewedLevel.elevation.bottom;

            const newTokens = await activeScene.createEmbeddedDocuments(
                'Token',
                tokenData.map(tokenData => ({
                    ...tokenData,
                    alpha: 0,
                    level: viewedLevel,
                    elevation: elevation,
                    x: actorX,
                    y: actorY
                }))
            );

            // Reposition created tokens
            const positions = calculateDepositLocations(this.document, newTokens);
            for (const token of newTokens) {
                const position = positions.pop();
                token.update(
                    { x: position.x, y: position.y, alpha: 1 },
                    { animation: { duration: animationDuration } }
                );
            }
        }
    }

    _getStatusEffectChoices() {
        // Include all HUD-enabled status effects
        const choices = {};
        for (const status of CONFIG.statusEffects) {
            if (
                status.hud === false ||
                (foundry.utils.getType(status.hud) === 'Object' &&
                    status.hud.actorTypes?.includes(this.document.actor.type) === false)
            ) {
                continue;
            }
            choices[status.id] = {
                _id: status._id,
                id: status.id,
                systemEffect: status.systemEffect,
                title: game.i18n.localize(status.name ?? /** @deprecated since v12 */ status.label),
                src: status.img ?? /** @deprecated since v12 */ status.icon,
                isActive: false,
                isOverlay: false
            };
        }

        // Update the status of effects which are active for the token actor
        const activeEffects = this.actor?.getActiveEffects() || [];
        for (const effect of activeEffects) {
            for (const statusId of effect.statuses) {
                const status = choices[statusId];
                if (!status) continue;

                status.instances = 1 + (status.instances ?? 0);
                status.locked = status.locked || effect.condition || status.instances > 1;
                if (!status) continue;
                if (status._id) {
                    if (status._id !== effect.id) continue;
                }
                status.isActive = true;
                if (effect.getFlag?.('core', 'overlay')) status.isOverlay = true;
            }
        }

        // Flag status CSS class
        for (const status of Object.values(choices)) {
            status.cssClass = [status.isActive ? 'active' : null, status.isOverlay ? 'overlay' : null].filterJoin(' ');
        }
        return choices;
    }
}
