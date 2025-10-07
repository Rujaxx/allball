class BracketNotFilledError extends Error {
  constructor(bracketId) {
    super(`Bracket ${bracketId} was not filled. Fill it before displaying it.`);
  }
}

module.exports.BracketNotFilledError = BracketNotFilledError;
