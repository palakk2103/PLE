/**
 * Comparison key for category names, so spellings of one name count as the same:
 * "Foot Wear" / "Footwear", "Gadget" / "Gadgets", "Men" / "Men's", "A & B" / "A and B".
 */
export const categoryKey = (name) =>
    String(name || '')
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^\p{L}\p{N}]/gu, '')
        .replace(/(?<=.{2})s$/, '');

/**
 * The category whose name has the same key, if any. parentId: an id looks under that parent,
 * null looks among the top level, undefined looks everywhere.
 */
export const findSameNamedCategory = async (Category, { name, parentId, excludeId = null }) => {
    const key = categoryKey(name);
    if (!key) return null;
    const siblings = await Category.find({
        ...(parentId !== undefined ? { parentId: parentId || null } : {}),
        ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    });
    return siblings.find((c) => categoryKey(c.name) === key) || null;
};
