import mongoose from "mongoose";

import GameModel from "../../../v7/modules/game/game.model";
import {
  gameModelBaseFields,
  gameModelTournamentsFields,
} from "../../../v7/modules/game/game-model-helpers";

import {
  addBracketFieldsToGames,
  lookupBracketStages,
} from "../brackets/bracketLookups";
import {
  makeLookup,
  makeLookupUnique,
  makeSimpleProject,
} from "../../helpers/mongo-utils";

export async function getGameById(id: string, withDetail: boolean) {
  const pipeline = [
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id),
      },
    },
    ...lookupBracketStages,
    ...(withDetail ? makeLookupHomeAndOpponentTeamStages() : []),
    {
      $project: makeSimpleProject([
        "bracket",
        "teams",
        ...gameModelBaseFields,
        ...gameModelTournamentsFields,
      ]),
    },
  ];
  const games = await GameModel.aggregate(pipeline);
  await addBracketFieldsToGames(games, { deleteBracketFieldAfterwards: true });
  return games.length > 0 ? games[0] : null;
}

/**
 * Make pipeline stages to lookup the game given a scheduleGame, and
 * take the opponent1 and opponent2 fields from them.
 *
 * Use this if you are populating a scheduleGame and you need the opponentN
 * fields to set the placeholder names like "Seed #1".  This would be done
 * by calling addBracketFieldsToGames on the result of this pipeline.
 *
 * This $unsets the game field afterward. If you need the game for other
 * reasons then you probably just want to take the makeLookup call from here.
 */
export function makeLookupOpponentsStages(as = "game") {
  return [
    makeLookup("games", "gameId", "_id", as),
    {
      $set: {
        opponent1: { $first: "$game.opponent1" },
        opponent2: { $first: "$game.opponent2" },
      },
    },
    {
      $unset: [as],
    },
  ];
}

export function makeLookupHomeAndOpponentTeamStages() {
  const lookupOpts = {
    pipeline: [
      {
        $project: makeSimpleProject(["name", "logo"]),
      },
    ],
  };
  return [
    ...makeLookupUnique("teams", "homeTeam", "_id", "homeTeamData", lookupOpts),
    ...makeLookupUnique(
      "teams",
      "opponentTeam",
      "_id",
      "opponentTeamData",
      lookupOpts
    ),
    ...makeLookupCoachStages("homeTeam", "homeCoachData"),
    ...makeLookupCoachStages("opponentTeam", "opponentCoachData"),
    {
      $set: {
        teams: [
          { $mergeObjects: ["$homeTeamData", "$homeCoachData"] },
          { $mergeObjects: ["$opponentTeamData", "$opponentCoachData"] },
        ],
      },
    },
  ];
}

export function makeLookupCoachStages(localField: string, as: string) {
  return makeLookupUnique("teamroles", localField, "teamId", as, {
    pipeline: [
      {
        $match: {
          isDeleted: false,
          status: "Accepted",
          role: "coach",
          profileId: { $exists: true },
        },
      },
      ...makeLookupUnique("profiles", "profileId", "_id", "profile"),
      {
        $project: {
          coachFirstName: "$profile.firstName",
          coachLastName: "$profile.lastName",
        },
      },
    ],
  });
}

