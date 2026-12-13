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

        const startingAmounts = identifiers.reduce((acc, x) => {
            acc[x] = -1;
            return acc;
        }, {});
        const existingTagAmounts = actors.reduce((acc, x) => {
            for (const tag of x.system.tags ?? []) {
                if (acc[tag.identifier] === undefined) continue;
                acc[tag.identifier] += 1;
            }
            
            return acc;
        }, startingAmounts);

        const identifiersToRemove = Object.entries(existingTagAmounts).reduce((acc, [key, amount]) => {
            if (!amount) acc.push(key);
            return acc;
        }, []);

        if (!identifiersToRemove.length) return;
        
        const data = this.get(category);
        for (const identifier of identifiersToRemove) {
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