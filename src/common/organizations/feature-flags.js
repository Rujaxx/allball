const OrganizationModel = require("../../v7/modules/organization/organization.model").default;
const ProfileModel = require("../../v7/modules/profile/profile.modal");
const UserModel = require("../../v7/modules/userAuth/user.model");

const { APP_URL } = require("../../../app-config/config/app.config");

const logger = require("../../../app-config/utills/winston.util");

const defaultFeatures = Object.freeze(
  APP_URL === "https://www.allballapp.com" ? [] : ["brackets", "pools"]
);

/**
 * @param featureFlags {string[]|null|undefined}
 * @param organizationId {string|ObjectId}
 * @return {string[]}
 */
function getEnabledFeatures(featureFlags, organizationId) {
  const allFeatures = [
    ...new Set([
      ...(featureFlags || []).map((x) => x.slice(1)),
      ...defaultFeatures,
    ]),
  ];
  return allFeatures.filter((featureName) =>
    isFeatureEnabledInFlags(featureName, featureFlags, organizationId)
  );
}

/**
 * @param featureName {string}
 * @param userId {string|ObjectId}
 * @return {Promise<boolean>}
 */
async function isFeatureEnabled(featureName, userId) {
  const profile = await ProfileModel.findById(userId).select("accountId");
  const user = await UserModel.findById(profile?.accountId || userId).select(
    "organizationid"
  );
  if (!user) {
    logger.warn("feature-flags.isFeatureEnabled: failed to find user!", {
      userId,
    });
    return false;
  }
  const org = await OrganizationModel.findById(user.organizationid).select(
    "featureFlags"
  );
  if (!org) {
    // Note, users without organizations don't get the default features.
    // In other words, this mechanism is only active for users in
    // organizations right now.  This could be revised.
    return false;
  }
  return isFeatureEnabledInFlags(featureName, org.featureFlags, org._id);
}

/**
 * @param featureName {string}
 * @param featureFlags {string[]|null|undefined}
 * @param organizationId {string|ObjectId} Only needed for logging.
 * @return {boolean}
 */
function isFeatureEnabledInFlags(featureName, featureFlags, organizationId) {
  const flags = (featureFlags || []).filter((f) => f.slice(1) === featureName);
  if (flags.length > 1) {
    logger.warn(
      "feature-flags.isFeatureEnabled: org has duplicate feature flags; this is invalid and the feature will be disabled",
      { featureName, organizationId }
    );
    return false;
  }
  if (flags.length === 0) {
    return defaultFeatures.includes(featureName);
  }
  const flag = flags[0];
  const flag0 = flag[0];
  if (flag0 === "+") {
    return true;
  }
  if (flag0 === "-") {
    return false;
  }
  logger.warn(
    "feature-flags.isFeatureEnabled: org has invalid feature flag; the feature will be disabled",
    { featureName, organizationId, flag }
  );
  return false;
}

module.exports = {
  getEnabledFeatures,
  isFeatureEnabled,
};
