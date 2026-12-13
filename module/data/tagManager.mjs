export default class TagManager extends Map { 
    registerTags(category, tags) {
        const categoryData = this.get(category);
        const data = categoryData ?? {};

        for (const tag of tags) this._addCategoryTag(data, tag);
        this.set(category, data);
    }

    async cleanTags(category, identifiers) {
        const actors = [...game.actors]; 
        for (const pack of game.packs.filter(x => x.metadata.type === 'Actor')) {
            actors.push(...await pack.getIndex({ fields: ['system.tags'] }));
        }

        const identifiersToRemove = identifiers.reduce((acc, x) => {
            acc[x] = true;
            return acc;
        }, {});

        for (const actor of actors) {
            for (const tag of actor.system.tags ?? []) 
                if (identifiersToRemove[tag.identifier])
                    identifiersToRemove[tag.identifier] = false;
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
        const syncScene = initiatingActor.token?.scene;
        if (!syncScene) return;

        for (const tag of tags) {
            const { identifier, value } = tag;
            for (const token of syncScene.tokens) {
                const actor = token.actor;
                if (!actor || actor.type !== 'adversary' || actor.id === initiatingActor) continue;

                let hasIdentifier = false;
                const tags = actor.system.tags.reduce((acc, tag) => {
                    if (tag.identifier === identifier) {
                        hasIdentifier = true;
                        tag.value = value;    
                    }

                    acc.push(tag);
                    return acc;
                }, []);
                
                if (hasIdentifier) actor.update({ 'system.tags': tags });
            }
        }
    }

    syncNewAdversaryPools(actor) {
        const syncScene = actor.token?.scene;
        if (!syncScene) return;

        let needsUpdate = false;
        const tags = [];
        for (const tag of actor.system.tags) {
            const newTag = foundry.utils.deepClone(tag);
            const valueSource = syncScene.tokens.find(x => 
                x.id !== actor.token.id &&
                x.actor?.type === 'adversary' &&
                x.actor?.system.tags.some(t => t.identifier === newTag.identifier));
            const tagSource = valueSource?.actor.system.tags.find(x => x.identifier === newTag.identifier);
            if (tagSource) {
                newTag.value = tagSource.value;
                needsUpdate = true;
            }

            tags.push(newTag);
        }

        if (needsUpdate)
            actor.update({ 'system.tags': tags });
    }

    _addCategoryTag(categoryData, tag) {
        const { identifier, label, value } = tag;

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