/**
 * Checks if the first character of a string represents "Yes" in various formats.
 * @param {string} s - The input string to check.
 * @returns {boolean} - Returns true if the first character of the string is any of these: "Y", "y", "T", "t", "1", "+", "✓"; otherwise, returns false.
 */
exports.stringIsYes = (s) => {
  return s && ["Y", "y", "T", "t", "1", "+", "✓"].includes(s[0]);
};

/**
 * Removes characters from the middle of a string and replaces them with "..." if the string is longer than a certain length.
 * @param {string} s - The input string to modify.
 * @param {number} [prefixLen=8] - The length of the prefix to keep unchanged.
 * @param {number} [suffixLen=8] - The length of the suffix to keep unchanged.
 * @returns {string} - Returns the modified string with characters replaced in the middle by "...".
 */
exports.stringRemoveMiddle = (s, prefixLen = 8, suffixLen = 8) => {
  if (!s || s?.length <= prefixLen + suffixLen + 3) {
    return s;
  }
  return `${s.slice(0, prefixLen)}...${s.slice(s.length - suffixLen)}`;
};

/**
 * Capitalizes the first letter of a string.
 * @param {string} s - The input string to capitalize.
 * @returns {string} - Returns the modified string with the first letter capitalized.
 */
exports.capitalizeFirstLetter = (s) => {
  if (!s) {
    return "";
  }
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/**
 * Concatenates two team names, capitalizing the first letter of each.

 * If both team names are identical after trimming and lowercasing, the function returns the capitalized first letter of the first team name.
 * Otherwise, it returns a concatenated string with the first team name capitalized, followed by the second team name in parentheses and also capitalized.

 * @param {string} appTeamName - The app team name.
 * @param {string} eventTeamName - The event team name.
 * @returns {string} The concatenated team name.
 */
exports.notificationTeamName = (appTeamName, eventTeamName) => {
  if (!eventTeamName) {
    return this.capitalizeFirstLetter(appTeamName);
  }
  const normalizedStr1 = appTeamName.trim().toLowerCase();
  const normalizedStr2 = eventTeamName.trim().toLowerCase();

  if (normalizedStr1 === normalizedStr2) {
    return this.capitalizeFirstLetter(appTeamName);
  } else {
    return `${this.capitalizeFirstLetter(
      eventTeamName
    )} (${this.capitalizeFirstLetter(appTeamName)})`;
  }
};

/**
 * Replaces special characters and strings with underscore (except .).
 * @param {string} s - The input string.
 * @returns {string} - Returns the modified string with special characters and strings replaced with underscore.
 */
exports.replaceSpecialChar = (s) => {
  return s.replace(/[^A-Z0-9.]/gi, "_");
};
