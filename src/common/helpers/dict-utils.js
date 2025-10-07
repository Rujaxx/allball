/**
 * If the getter is not specified, create a dict of `{ [x._id]: x }`
 * for each x in l.
 *
 * If the getter is specified, create a dict of `{ [getter(x)]: x }`
 * for each x in l.
 *
 * @param l {any[]|null|undefined}
 * @param getter {((x: any) => string)|undefined}
 * @return {{[k: string]: any}}
 */
function indexById(l, getter = undefined) {
  const g = getter || ((x) => x._id);
  return Object.fromEntries(l?.map((x) => [g(x), x]) || []);
}

/**
 * Create a dict that has the keys given by the getter, and the values
 * are lists of all entries in l for that value.
 *
 * @param l {any[]|null|undefined}
 * @param getter {((x: any) => string)}
 * @return {{[k: string]: any[]}}
 */
function indexByProperty(l, getter) {
  const result = {};
  for (const x of l || []) {
    const v = getter(x);
    const l = result[v] || [];
    l.push(x);
    result[v] = l;
  }
  return result;
}

/**
 * Merge the given `d1` and `d2` so that all the keys are present, and
 * the lists in the values are concatenated.
 *
 * @param {{[k: string]: any[]}} d1
 * @param {{[k: string]: any[]}} d2
 * @return {{[k: string]: any[]}}
 */
function mergeDictOfLists(d1, d2) {
  const result = {};
  const keys = [...new Set([...Object.keys(d1), ...Object.keys(d2)])];
  for (const k of keys) {
    result[k] = [...(d1[k] || []), ...(d2[k] || [])];
  }
  return result;
}

module.exports = {
  indexById,
  indexByProperty,
  mergeDictOfLists,
};
