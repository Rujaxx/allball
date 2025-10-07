const BracketModel = require("../bracket.model");
const GameModel = require("../../../../v7/modules/game/game.model").default;

async function insert(table, arg) {
  switch (table) {
    case "stage": {
      const bracket = new BracketModel({
        ...arg,
        divisionId: arg.tournament_id,
      });
      const inserted = await bracket.save();
      return inserted._id.toString();
    }

    // case 'participant': // We assume that teams are always already created.

    case "group": {
      const { stage_id: bracketId, number } = arg;
      const bracket = await BracketModel.findById(bracketId);
      bracket.groups.push({ number });

      const { groups } = await bracket.save();
      return groups.at(-1)._id;
    }

    case "round": {
      const { stage_id: bracketId, group_id, number } = arg;
      const bracket = await BracketModel.findById(bracketId);
      bracket.rounds.push({ groupId: group_id, number });

      const { rounds } = await bracket.save();
      return rounds.at(-1)._id;
    }

    case "match": {
      const {
        stage_id: bracketId,
        group_id: groupId,
        round_id: roundId,
        number,
        status,
        opponent1,
        opponent2,
      } = arg;

      const game = new GameModel({
        bracketId,
        groupId,
        roundId,
        number,
        status,
        opponent1,
        opponent2,
        homeTeam: opponent1?.id,
        opponentTeam: opponent2?.id,
      });

      const inserted = await game.save();
      return inserted._id.toString();
    }
  }
}

module.exports = insert;
