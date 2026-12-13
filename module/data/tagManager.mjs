export default class TagManager extends Map { 
    registerTags(category, tags) {
        const categoryData = this.get(category);
        const data = categoryData ?? {};

        for (const [identifier, tag] of Object.entries(tags ?? {})) this._addCategoryTag(data, identifier, tag);
        this.set(category, data);
    }

    async cleanTags(category, identifiers) {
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
        for (const pack of game.packs.filter(x => x.metadata.type === 'Actor')) {
            const index = await pack.getIndex({ fields: ['system.tags'] });
            updateIdentifiers(index);
        }

        const data = this.get(category);
        for (const identifier in identifiersToRemove) {
            if (!identifiersToRemove[identifier]) continue;
            delete data[identifier];
        }

        this.set('adversary', data);
    }

    /* Does not sync to prototype actors */
    syncAdversaryPools(initiatingActor, tags) {
        const syncScene = initiatingActor.token?.scene ?? initiatingActor.getActiveTokens()?.[0]?.scene;
        if (!syncScene) return;

        for (const [key, data] of Object.entries(tags)) {
            const { value } = data;
            for (const token of syncScene.tokens) {
                const actor = token.actor;
                if (!actor || actor.type !== 'adversary' || actor.id === initiatingActor) continue;

                let hasIdentifier = false;
                const tags = Object.entries(actor.system.tags).reduce((acc, [actorTagKey, tag]) => {
                    if (actorTagKey === key) {
                        hasIdentifier = true;
                        tag.value = value;    
                    }

                    acc[actorTagKey] = tag;
                    return acc;
                }, {});
                
                if (hasIdentifier) actor.update({ 'system.tags': tags });
            }
        }
    }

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
                .sort((a, b) => a.value - b.value)[0];
            const tagSource = valueSource?.actor.system.tags[key];
            if (tagSource) {
                newTag.value = tagSource.value;
                needsUpdate = true;
            }

            tags[key] = newTag;
        }

        if (needsUpdate)
            actor.update({ 'system.tags': tags });
    }

    _addCategoryTag(categoryData, identifier, tag) {
        const { label, value } = tag;

        categoryData[identifier] = {
            label,
            value: Math.max((categoryData[identifier]?.value ?? 0), value)
        };
        
        return categoryData;
    }

    fetchCategory(category) {
        return this.get(category);
    }
}