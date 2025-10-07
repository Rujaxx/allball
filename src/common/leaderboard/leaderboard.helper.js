const StatTypeModel = require("../../v7/modules/scoreboard/statType.model");

const getLeaderboardPoints = async () => {
  try {
    const leaderBoardData = await StatTypeModel.aggregate([
      {
        $lookup: {
          from: "statgroups",
          localField: "groupId",
          foreignField: "_id",
          as: "groupData",
        },
      },
      {
        $unwind: {
          path: "$groupData",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            groupId: "$groupId",
            groupName: "$groupData.name",
            groupKey: "$groupData.uniqueKey",
            abbreviation: "$groupData.abbreviation",
          },
          stats: {
            $push: {
              name: "$statAbbreviation",
              value: "$value",
              statKey: "$uniqueKey",
            },
          },
        },
      },
      {
        $match: {
          $or: [
            {
              "_id.groupKey": "points",
            },
            // {
            //   "_id.groupKey": "fouls",
            // },
            {
              "_id.groupKey": "other",
            },
          ],
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id.groupName",
          key: "$_id.groupKey",
          abbreviation: "$_id.abbreviation",
          values: {
            $map: {
              input: "$stats",
              as: "value",
              in: {
                name: "$$value.name",
                key: "$$value.statKey",
                value: "$$value.value",
              },
            },
          },
        },
      },
    ]);

    let othersSection = [];
    let remainingAttributes = [];
    let pointSection = [];
    for (let i = 0; i < leaderBoardData.length; i++) {
      const currentLabel = leaderBoardData[i].key.toLowerCase();
      if (currentLabel === "other") {
        othersSection = leaderBoardData[i].values.map((value) => ({
          name: value.name,
          key: value.key,
          status: true,
        }));
        othersSection.push(
          { name: "FT %", status: true, key: "ftPercentage" },
          { name: "2pt %", status: true, key: "twoPointsPercentage" },
          { name: "3pt %", status: true, key: "thirdPointsPercentage" },
          { name: "FT", status: true, key: "ft" },
          { name: "FG", status: true, key: "fg" }
        );
      } else if (currentLabel === "points") {
        pointSection = leaderBoardData[i].values
          .filter(
            (value) => value.value === "positive" && value.key == "thirdPoints"
          )
          .map((value) => ({
            name: value.name,
            key: value.key,
            status: true,
          }));

        leaderBoardData[i].status = true;
        delete leaderBoardData[i].values;
        leaderBoardData[i].name = leaderBoardData[i].abbreviation;
        delete leaderBoardData[i].abbreviation;
        remainingAttributes.push(leaderBoardData[i]);
      } else {
        delete leaderBoardData[i].values;
        leaderBoardData[i].status = true;
        leaderBoardData[i].name = leaderBoardData[i].abbreviation;
        delete leaderBoardData[i].abbreviation;
        remainingAttributes.push(leaderBoardData[i]);
      }
    }

    const leaderBoardPoints = [
      ...othersSection,
      ...remainingAttributes,
      ...pointSection,
    ];

    // let sorted = [
    //   "ft",
    //   "twoPoints",
    //   "thirdPoints",
    //   "ftPercentage",
    //   "twoPointsPercentage",
    //   "thirdPointsPercentage",
    //   "fouls",
    //   "asst",
    //   "blk",
    //   "offReb",
    //   "defReb",
    //   "stl",
    //   "to",
    //   "points",
    // ];

    let sorted = [
      "Pts",
      "FG",
      "3pt",
      "FT",
      "FT %",
      "2pt %",
      // "2pt",
      "3pt %",
      "OR",
      "DR",
      "Ast",
      "TO",
      "STL",
      "BLK",
      // "fouls"
    ];

    const leaderboardSort = (a, b) => {
      const dayIndexA = sorted.indexOf(a.name);
      const dayIndexB = sorted.indexOf(b.name);

      if (dayIndexA === -1) return 1; // Place unknown values at the end
      if (dayIndexB === -1) return -1; // Place unknown values at the end

      return dayIndexA - dayIndexB;
    };

    const sortedArray = leaderBoardPoints.sort(leaderboardSort);

    return sortedArray;
  } catch (error) {
    throw new Error(error.message || "Something went wrong");
  }
};

module.exports = {
  getLeaderboardPoints,
};
