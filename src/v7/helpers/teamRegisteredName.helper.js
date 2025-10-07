exports.teamRegisteredName = (
  as = "eventRegisterData",
  $let = {
    teamId: "$_id",
  }
) => {
  return [
    {
      $lookup: {
        from: "eventregistrations",
        let: $let,
        as,
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  {
                    $eq: ["$team", "$$teamId"],
                  },
                  {
                    $eq: ["$event", "$$eventId"],
                  },
                ],
              },
            },
          },
          {
            $project: {
              registeredName: {
                $ifNull: ["$registeredName", ""],
              },
              paid: 1,
              minimumGamePerteam: 1,
            },
          },
        ],
      },
    },
    {
      $unwind: {
        path: `$${as}`,
        preserveNullAndEmptyArrays: true,
      },
    },
  ];
};

exports.projectTeamRegisteredName = () => {
  return {
    name: {
      $ifNull: ["$eventRegisterData.registeredName", "$name"],
    },
    eventRegisterName: {
      $ifNull: ["$eventRegisterData.registeredName", ""],
    },
  };
};
