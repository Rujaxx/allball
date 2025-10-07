const BracketType = require("../modules/brackets/bracketType");
const GrandFinalType = require("../modules/brackets/grandFinaleType");

const Joi = require("joi");

const PopulateFrom = require("../modules/brackets/PopulateFrom");

const createBracketSchema = Joi.object({
  name: Joi.string().required(),
  eventId: Joi.string().required(),
  divisionId: Joi.string().required(),
  seedCount: Joi.number().required().positive().allow(-1),
  bracketType: Joi.string()
    .required()
    .valid(...Object.values(BracketType)),
  grandFinalType: Joi.string()
    .valid(...Object.values(GrandFinalType))
    .default(GrandFinalType.none)
    .when("bracketType", {
      is: BracketType.double_elimination,
      then: Joi.required(),
    }),
  seedType: Joi.string()
    .required()
    .valid(...Object.values(PopulateFrom)),
  divisionSeedSelection: Joi.array()
    .items(Joi.number().integer().required())
    .optional(),
  poolSeedSelection: Joi.object()
    .pattern(
      Joi.string(),
      Joi.array().items(Joi.number().integer().required()).required()
    )
    .optional(),

  /**
   * True if the pools / divisions team assignments are all ready to go.
   *
   * This means that we know the size of the bracket, and can set it up
   * accordingly.
   *
   * If not, you are going to have to call /bracket/:id/finalizeStructure
   * later.
   */
  isBracketSizeReady: Joi.boolean().optional(),

  /**
   * True if the pools / divisions standings are all finalized and any
   * overrides have been done.
   *
   * This means we know the teams in the bracket and can fill the first
   * round.
   *
   * If not, you are going to have to call /bracket/:id/fill later.
   *
   * isSeedingReady === true implies isBracketSizeReady === true, so you don't
   * need to specify both.
   */
  isSeedingReady: Joi.boolean().optional(),

  /**
   * Whether to autofill the bracket. If this is set to auto then
   * we will populate the bracket from the standings once all the scores
   * in the non-bracket games in the division have been entered.
   * If it is set to manual then the user will trigger it with
   * /bracket/:id/fill.
   *
   * If isSeedingReady is set then this is meaningless because the bracket
   * is going to be filled immediately.
   */
  autofillBracket: Joi.string().optional().valid("auto", "manual"),

  /**
   * Enables a consolation final (3rd/4th place game).
   */
  consolationFinal: Joi.boolean().optional(),
});

const changeTeamSchema = Joi.object({
  slot: Joi.number().required().valid(0, 1),
  isBye: Joi.boolean().optional(),
  teamId: Joi.string().when("isBye", {
    is: true,
    then: Joi.forbidden(),
    otherwise: Joi.required(),
  }),
});

const editMatchupSchema = Joi.object({
  matchName: Joi.string().optional(),
  team1: Joi.object().keys({
    teamId: Joi.string().optional().allow(""),
    isBye: Joi.boolean().optional(),
    metaType: Joi.string().optional(),
    seedNumber: Joi.number().optional(),
    poolId: Joi.string().optional(),
    matchId: Joi.string().optional(),
    temporalName: Joi.string().optional(),
  }),
  team2: Joi.object().keys({
    teamId: Joi.string().optional().allow(""),
    isBye: Joi.boolean().optional(),
    metaType: Joi.string().optional(),
    seedNumber: Joi.number().optional(),
    poolId: Joi.string().optional(),
    matchId: Joi.string().optional(),
    temporalName: Joi.string().optional(),
  }),
});

const getUnscheduledMatchesSchema = Joi.object({
  status: Joi.string().optional().valid("paid", "registered"),
  gender: Joi.string().optional().valid("Male", "Female"),
  divisionIds: Joi.string().optional(),
  teamIds: Joi.string().optional(),
  venueId: Joi.string().optional(),
  bracketId: Joi.string().optional(),
  round: Joi.number().min(1).optional(),
});

const patchBracketSchema = Joi.object({
  name: Joi.string().optional(),
  notes: Joi.string().optional(),
  matchOverride: Joi.array().optional(),
});

const postAddConsolationGame = Joi.object({
  matchName: Joi.string().required(),
  opponentType1: Joi.string().valid("loser", "winner").required(),
  matchOpponent1: Joi.string().required(),
  temporalName1: Joi.string().required(),
  opponentType2: Joi.string().valid("loser", "winner").required(),
  matchOpponent2: Joi.string().required(),
  temporalName2: Joi.string().required(),
});

module.exports = {
  changeTeamSchema,
  editMatchupSchema,
  createBracketSchema,
  getUnscheduledMatchesSchema,
  patchBracketSchema,
  postAddConsolationGame,
};
