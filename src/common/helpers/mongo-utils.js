const mongoose = require("mongoose");
const { isValidObjectId } = require("mongoose");
const { ObjectId } = mongoose.Types;

/**
 * Make a $lookup.
 *
 * @param {string} from
 * @param {string} localField
 * @param {string} foreignField
 * @param {string} as
 * @param {object} [lookupOpts={}]
 * @return {{$lookup: {localField, as, foreignField, from}}}
 */
function makeLookup(from, localField, foreignField, as, lookupOpts = {}) {
  return {
    $lookup: {
      from,
      localField,
      foreignField,
      as,
      ...lookupOpts,
    },
  };
}

/**
 * Make a $set of the first value in the given array field.
 * Use this if you've done a lookup and you know that the referent is
 * unique.
 *
 * @param fieldName
 * @return {object}
 */
function makeSetArrayElem0(fieldName) {
  return {
    $set: {
      [fieldName]: {
        $arrayElemAt: [`$${fieldName}`, 0],
      },
    },
  };
}

/**
 * Make a $lookup followed by a $set of the first value in that array.
 * Use this when you're looking up an object and the referent is expected
 * to be unique.
 *
 * @param {string} from
 * @param {string} localField
 * @param {string} foreignField
 * @param {string} as
 * @param {object} [lookupOpts={}]
 * @return {[{$lookup: {localField, as, foreignField, from}},{$set: {}}]}
 */
function makeLookupUnique(from, localField, foreignField, as, lookupOpts = {}) {
  return [
    makeLookup(from, localField, foreignField, as, lookupOpts),
    makeSetArrayElem0(as),
  ];
}

/**
 * Make a $lookup followed by an $unwind of what was looked up.
 *
 * @param {string} from
 * @param {string} localField
 * @param {string} foreignField
 * @param {string} as
 * @param {object} [unwindOpts={}]
 * @return {[{$lookup: {localField, as, foreignField, from}},{$unwind: {path: string}}]}
 */
function makeLookupUnwind(from, localField, foreignField, as, unwindOpts = {}) {
  return [
    makeLookup(from, localField, foreignField, as),
    {
      $unwind: {
        path: `$${as}`,
        ...unwindOpts,
      },
    },
  ];
}

/**
 * Make a MongoDB filter, for use in a findX() call or a $match pipeline stage.
 * Understands that fields that end with "Id" or "Ids" are ObjectIds, and
 * will split a string value on `,` and check that all entries are valid
 * ObjectIds (silently discarding any invalid ones).  If more than one ID
 * is provided then will return a `$in` clause for the match, otherwise will
 * return a simple equality.
 *
 * @param {{[k: string]: any}|null|undefined}params
 * @return {{[k: string]: any}}
 */
function makeConditionFromQueryParams(params) {
  const condition = {};

  for (const [k, v] of Object.entries(params || {})) {
    if (k.endsWith("Id") || k.endsWith("Ids")) {
      const field = k.endsWith("Ids") ? k.slice(0, k.length - 1) : k;
      const arr = makeObjectIdArray(v);
      if (arr.length === 1) {
        condition[field] = arr[0];
      } else if (arr.length > 1) {
        condition[field] = { $in: arr };
      }
    } else {
      condition[k] = v;
    }
  }

  return condition;
}

/**
 * Take the given query, and if it is an array validate that they're all
 * IDs, or if it's a string split on "," and validate that those are all
 * IDs.
 *
 * After validation, if the list is length 1 then return an $eq condition,
 * if it's more than 1 then return an $in condition, and if it's empty then
 * return an empty dictionary.
 */
function makeInOrEqForIds(comparand, query) {
  const ids = (
    Array.isArray(query)
      ? query
      : typeof query === "string"
      ? query.split(",")
      : []
  )
    .filter(isValidObjectId)
    .map(ObjectId);

  return ids.length === 1
    ? { $eq: [comparand, ids[0]] }
    : ids.length > 1
    ? { $in: [comparand, ids] }
    : {};
}

/**
 * @param keys {string[]}
 * @returns {{[k: string]: {$first: string}}} A dict with {k: $first: "$k" }
 * for each k in the given keys.  Use this as part of a $group clause to
 * fold all the specified fields down.
 */
function makeGroupFirst(keys) {
  return Object.fromEntries((keys || []).map((k) => [k, { $first: `$${k}` }]));
}

/**
 * Convert the given string or array to an array of IDs.  This splits the
 * string on `,` and validates that all the entries are valid ObjectIds.
 * Returns the empty list if no valid IDs can be formed (including if `v`
 * is null or undefined).
 *
 * @param {string|string[]|ObjectId|ObjectId[]|null|undefined} v
 * @return {ObjectId[]}
 */
function makeObjectIdArray(v) {
  return (
    Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : v ? [v] : []
  )
    .filter(isValidObjectId)
    .map(ObjectId);
}

/**
 * @param keys {string[]}
 * @returns {{[k: string]: boolean}} A dict with { k: true }
 * for each k in the given keys.  Use this as part of a $project stage to
 * simply project those fields.
 */
function makeSimpleProject(keys) {
  return Object.fromEntries((keys || []).map((k) => [k, true]));
}

/**
 * @param keys {string[]}
 * @returns {{[k: string]: string}} A dict with { k: "$k" }
 * for each k in the given keys.  Use this as part of a stage
 * that is copying fields forward.
 */
function makeProjectByFieldName(keys) {
  return Object.fromEntries((keys || []).map((k) => [k, `$${k}`]));
}

/**
 * Map the given getter over the given objs, make a unique set of the results,
 * and map the results to ObjectId.
 *
 * Use this if you have a list of objects (e.g. EventRegistrationModel) and
 * you want to get IDs from it (e.g. EventRegistrationModel.event) and you
 * want to de-dupe that list of IDs.
 *
 * @param {object[]} objs
 * @param {(x) => ObjectId|string} [getter] Defaults to `(x) => x._id`.
 * @return {ObjectId[]}
 */
function getUniqueIDs(objs, getter = undefined) {
  const f = getter || ((x) => x._id);
  return [
    ...new Set(
      objs
        .map((obj) => {
          const id = f(obj);
          return typeof id === "object" ? id.toString() : id;
        })
        .filter(Boolean)
    ),
  ].map(ObjectId);
}

function makeSetUnset(params) {
  const s = {};
  const u = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === null) {
      u[k] = true;
    } else {
      s[k] = v;
    }
  }
  return [s, u];
}

/**
 * Make stages with $sort, $skip, and $limit.
 *
 * This is used once we have all the data in the pipeline that we're going
 * to need. This might be at the end (e.g. after a $unionWith) but preferably
 * would be before the lookups, because the limit reduces the amount of work
 * done further down the pipeline.
 */
function makeSortSkipLimitStages(sort, skip, limit) {
  return [
    {
      $sort: sort,
    },
    ...(skip ? [{ $skip: skip }] : []),
    { $limit: limit },
  ];
}

const totalCountStage = {
  $setWindowFields: {
    output: {
      totalCount: { $count: {} },
    },
  },
};

module.exports = {
  getUniqueIDs,
  makeConditionFromQueryParams,
  makeGroupFirst,
  makeInOrEqForIds,
  makeLookup,
  makeLookupUnique,
  makeLookupUnwind,
  makeObjectIdArray,
  makeProjectByFieldName,
  makeSimpleProject,
  makeSetArrayElem0,
  makeSetUnset,
  makeSortSkipLimitStages,
  totalCountStage,
};
