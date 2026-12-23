/** @import { DhAdversary } from "./actor/_module.mjs"; */

/** Main cache for shared tags, as well as general pool management */
export default class TagManager {
    /** @type {Map<string, Record<string, { label: string }>>} */
    #tags = new Map();

    /**
     * Retrieve all tags from a given category
     * @param {string} category 
     * @returns { [identifier: string]: { label: string } }
     */
    getCategory(category) {
        return this.#tags.get(category);
    }

    /**
     * Register all Actor tags of a given category
     * @param {string} category
     */
    async registerAllActorCategoryTags(category) {
        for (const pack of game.packs.filter(x => x.metadata.type === 'Actor')) {
            for (const index of await pack.getIndex({ fields: ['system.tags'] }))
                this.registerActorTags(category, index);
        }

        for (const actor of game.actors) 
            this.registerActorTags(category, actor);
    }

    /**
     * Register all tags for an actor 
     * @param {string} category 
     * @param {Actor} actor 
     */
    registerActorTags(category, actor) {
        const tags = actor.system.tags;
        if (!tags) return;
        const categoryData = this.#tags.get(category);
        const data = categoryData ?? {};

        for (const [identifier, tag] of Object.entries(tags ?? {})) {
            data[identifier] = { label: tag.label };
        }

        this.#tags.set(category, data);
    }

    /**
     * Remove tags that no longer exist on any actors
     * @param {string} category 
     * @param {string[]} identifiers 
     */
    async cleanTags(category, identifiers) {
        if (identifiers.length === 0) return;
        const identifiersToRemove = identifiers.reduce((acc, x) => {
            acc[x] = true;
            return acc;
        }, {});
        const updateIdentifiers = collection => {
            for (const actor of collection) {
                for (const identifier of Object.keys(actor.system.tags ?? {})) 
                    if (identifiersToRemove[identifier])
                        identifiersToRemove[identifier] = false;
            }
        };

        updateIdentifiers(game.actors);
        updateIdentifiers(canvas.scene.tokens.map(t => t.actor).filter(Boolean));
        for (const pack of game.packs.filter(x => x.metadata.type === 'Actor')) {
            const index = await pack.getIndex({ fields: ['system.tags'] });
            updateIdentifiers(index);
        }

        const data = this.#tags.get(category);
        for (const identifier in identifiersToRemove) {
            if (!identifiersToRemove[identifier]) continue;
            delete data[identifier];
        }

        this.#tags.set('adversary', data);
    }

    /**
     * Sync all the pool values for tags on actors in the initiating actors scene.
     * @param {DhActor<DhAdversary>} initiatingActor 
     * @param {*} tags 
     */
    syncAdversaryPools(initiatingActor) {
        const tags = initiatingActor.system.tags;
        const syncScene = initiatingActor.token?.scene ?? initiatingActor.getActiveTokens()?.[0]?.scene;
        if (!syncScene) return;

        for (const [key, data] of Object.entries(tags)) {
            const { pool } = data;
            for (const token of syncScene.tokens) {
                const actor = token.actor;
                if (!actor || actor.type !== 'adversary' || actor.id === initiatingActor) continue;

                let hasIdentifier = false;
                const tags = Object.entries(actor.system.tags).reduce((acc, [actorTagKey, tag]) => {
                    if (actorTagKey === key) {
                        hasIdentifier = true;
                        tag.pool = pool;    
                    }

                    acc[actorTagKey] = tag;
                    return acc;
                }, {});
                
                if (hasIdentifier) actor.update({ 'system.tags': tags });
            }
        }
    }

    /**
     * Sync the pool values for tags on an actor to the active one in the scene.
     * @param {*} actor 
     */
    syncNewAdversaryPools(actor) {
        const syncScene = actor.token?.scene ?? actor.getActiveTokens()?.[0]?.scene;
        if (!syncScene) return;

        let needsUpdate = false;
        const tags = {};
        for (const [key, tag] of Object.entries(actor.system.tags)) {
            const newTag = foundry.utils.deepClone(tag);
            const valueSource = syncScene.tokens
                .filter(x => 
                    x.actor?.type === 'adversary' &&
                    x.actor?.system.tags[key])
                .sort((a, b) => a.pool - b.pool)[0];
            const tagSource = valueSource?.actor.system.tags[key];
            if (tagSource) {
                newTag.pool = tagSource.pool;
                needsUpdate = true;
            }

            tags[key] = newTag;
        }

        if (needsUpdate)
            actor.update({ 'system.tags': tags });
    }

    /**
     * Refresh any open adversary sheets as needed when the presence of a pool might've changed.
     * @param {*} sourceToken 
     */
    refreshPoolActors(sourceToken) {
        const actor = sourceToken.actor;
        if (!actor) return;

        const category = actor.type;
        const pools = actor.system.featurePools;
        const categoryData = this.#tags.get(category);

        if (!categoryData || !pools?.length) return;

        const tags = pools.map(x => x.tag);
        const sceneActors = sourceToken.scene.tokens.map(x => x.actor).filter(x => Boolean(x) && x.type === 'adversary');
        for (const actor of sceneActors) {
            if (tags.some(x => Boolean(actor.system.tags[x])))
                actor.sheet.render();
        }
    }
}