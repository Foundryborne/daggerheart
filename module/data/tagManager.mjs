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