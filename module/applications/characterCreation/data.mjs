import { attributeField } from '../../data/fields/actorField.mjs';
import { omit } from '../../helpers/functional.mjs';

const fields = foundry.data.fields;

export class CharacterCreatorData extends foundry.abstract.DataModel {
    static defineSchema() {
        const createDocumentField = () => new fields.SchemaField({ 
            uuid: new fields.StringField({ nullable: true, initial: null })
        }, { nullable: true, initial: null });

        return {
            // Character Options
            class: createDocumentField(),
            subclass: createDocumentField(),
            ancestry: createDocumentField(),
            ancestryName: new fields.StringField({ blank: false, nullable: true }),
            mixedAncestry: new fields.SchemaField({
                second: createDocumentField(),
                selected: new fields.ArrayField(new fields.StringField())
                // todo: reimplement name override. It was broken before this release anyways
            }, { nullable: true, initial: null }),
            community: createDocumentField(),
            // Char Data
            traits: new fields.SchemaField({
                agility: attributeField('DAGGERHEART.CONFIG.Traits.agility.name'),
                strength: attributeField('DAGGERHEART.CONFIG.Traits.strength.name'),
                finesse: attributeField('DAGGERHEART.CONFIG.Traits.finesse.name'),
                instinct: attributeField('DAGGERHEART.CONFIG.Traits.instinct.name'),
                presence: attributeField('DAGGERHEART.CONFIG.Traits.presence.name'),
                knowledge: attributeField('DAGGERHEART.CONFIG.Traits.knowledge.name')
            }),
            experiences: new fields.TypedObjectField(
                new fields.SchemaField({
                    name: new fields.StringField({ blank: true, initial: '' }),
                    value: new fields.NumberField({ initial: 2, integer: true }),
                    description: new fields.StringField(),
                    core: new fields.BooleanField({ initial: true })
                })
            ),
            domainCards: new fields.ArrayField(
                createDocumentField()
            ),
            equipment: new fields.SchemaField({
                armor: createDocumentField(),
                primaryWeapon: createDocumentField(),
                secondaryWeapon: createDocumentField(),
                inventory: new fields.SchemaField({
                    choiceA: createDocumentField(),
                    choiceB: createDocumentField()
                })
            })
        }
    }

    static createDefaultData(character) {
        return new CharacterCreatorData({
            traits: Object.keys(character.system.traits).reduce((acc, key) => {
                acc[key] = { value: null };
                return acc;
            }, {}),
            ancestry: character.system.ancestry ?? null,
            community: character.system.community ?? null,
            class: character.system.class?.value ?? null,
            subclass: character.system.class?.subclass ?? null,
            experiences: {
                [foundry.utils.randomID()]: { name: '', value: 2, core: true },
                [foundry.utils.randomID()]: { name: '', value: 2, core: true }
            },
            domainCards: [],
            equipment: {
                armor: null,
                primaryWeapon: null,
                secondaryWeapon: null,
                inventory: {
                    choiceA: null,
                    choiceB: null
                }
            }
        }, character);
    }

    constructor(data, character) {
        super(data);
        this.character = character;
        if (!this.character) {
            throw new Error('This data cannot work without a character');
        }
    }

    /** @returns {string[]} */
    get selectedAncestryUuids() {
        return [this.ancestry?.uuid, this.mixedAncestry?.second?.uuid].filter(Boolean)
    }

    get defaultAncestryName() {
        const primaryAncestry = this.ancestry;
        const secondaryAncestry = this.mixedAncestry?.second;
        return [primaryAncestry?.name, secondaryAncestry?.name].filter(Boolean).join('/')
    }

    /** Replaces all prepared data with actual loaded objects asynchronously */
    async initialize() {
        const source = this._source;
        this.class = await fromUuid(source.class?.uuid) ?? null;
        this.subclass = await fromUuid(source.subclass?.uuid) ?? null;
        this.ancestry = await fromUuid(source.ancestry?.uuid) ?? null;
        if (this.mixedAncestry) {
            this.mixedAncestry.second = await fromUuid(source.mixedAncestry.second?.uuid) ?? null;
        }
        this.community = await fromUuid(source.community?.uuid) ?? null;
        this.domainCards = [];
        this.totalDomainCards = 2; // support adding more
        for (const value of source.domainCards) {
            const card = await fromUuid(value.uuid) ?? null;
            if (card) this.domainCards.push(card);
        }
        this.equipment.armor = await fromUuid(source.equipment.armor?.uuid) ?? null;
        this.equipment.primaryWeapon = await fromUuid(source.equipment.primaryWeapon?.uuid) ?? null;
        this.equipment.secondaryWeapon = await fromUuid(source.equipment.secondaryWeapon?.uuid) ?? null;
        this.equipment.inventory.choiceA = await fromUuid(source.equipment.inventory.choiceA?.uuid) ?? null;
        this.equipment.inventory.choiceB = await fromUuid(source.equipment.inventory.choiceB?.uuid) ?? null;

        return this;
    }

    checkCompletionStatus() {
        const inventory = this.equipment.inventory;
        const hasChoiceA = this.class?.system?.inventory.choiceA.length;
        const hasChoiceB = this.class?.system?.inventory.choiceB.length;
        const bothChoicesMade = (!hasChoiceA || inventory?.choiceA) && (!hasChoiceB || inventory?.choiceB);
        const steps = {
            class: this.class && this.subclass,
            ancestry: this.ancestry && (!this.mixedAncestry || this.mixedAncestry?.second),
            community: this.community,
            traits: this.getNrSelectedTrait() === Object.keys(this.traits).length,
            experience: Object.values(this.experiences).every(e => e.name),
            domainCards: this.domainCards.length >= this.totalDomainCards,
            equipment: this.class && bothChoicesMade && this.equipment?.armor && this.equipment?.primaryWeapon
        };

        const equipmentCanFinish = this.character.items.some(i => i.metadata?.isInventoryItem) || steps.equipment;

        return {
            steps,
            isCompletelyFinished: Object.values(steps).every(Boolean),
            canFinish: Object.values(omit(steps, ['experience', 'equipment'])).every(Boolean) && equipmentCanFinish
        };
    }

    getNrSelectedTrait() {
        const traitCompareArray = [
            ...game.settings.get(CONFIG.DH.id, CONFIG.DH.SETTINGS.gameSettings.Homebrew).traitArray
        ];
        return Object.values(this.traits).reduce((acc, x) => {
            const index = traitCompareArray.indexOf(x.value);
            if (index === -1) return acc;

            traitCompareArray.splice(index, 1);
            acc += 1;
            return acc;
        }, 0);
    }

    createAncestryItem() {
        const primaryAncestry = this.ancestry;
        const secondaryAncestry = this.mixedAncestry?.second;
        const object = primaryAncestry?.toObject();
        if (!object) return null;

        const name = this.ancestryName || this.defaultAncestryName;

        if (secondaryAncestry) {
            return foundry.utils.mergeObject(object, {
                name,
                type: 'ancestry',
                _id: foundry.utils.randomID(),
                system: {
                    ...object.system,
                    features: [
                        this.mixedAncestry.selected[0] ? { type: 'primary', item: this.mixedAncestry.selected[0] } : null,
                        this.mixedAncestry.selected[1] ? { type: 'secondary', item: this.mixedAncestry.selected[1] } : null
                    ].filter(Boolean)
                },
                _stats: this.#resolveStatSource(primaryAncestry.uuid)
            });
        } else {
            return foundry.utils.mergeObject(object, {
                name,
                _id: foundry.utils.randomID(),
                _stats: this.#resolveStatSource(primaryAncestry.uuid)
            })
        }
    }

    clone(...args) {
        const clone = super.clone(...args);
        clone.character = this.character;
        return clone;
    }

    #resolveStatSource(uuid) {
        return uuid.startsWith('Compendium.') ? { compendiumSource: uuid } : { duplicateSource: uuid };
    }
}