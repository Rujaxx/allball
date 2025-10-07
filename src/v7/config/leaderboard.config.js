const LEADERBOARD_STATIC_DATA = {
  leaderboardPoints: [
    { name: "Points", status: true, key: "points" },
    { name: "Free throws", status: true, key: "ft" },
    { name: "2 pt shot", status: true, key: "twoPoints" },
    { name: "3 pt shot", status: true, key: "thirdPoints" },
    { name: "FT %", status: true, key: "ftPercentage" },
    { name: "2pt %", status: true, key: "twoPointsPercentage" },
    { name: "3pt %", status: true, key: "thirdPointsPercentage" },
    { name: "Fouls", status: true, key: "fouls" },
    { name: "Assists", status: true, key: "asst" },
    { name: "Block", status: true, key: "blk" },
    { name: "Off rebound", status: true, key: "offReb" },
    { name: "Def rebound", status: true, key: "defReb" },
    { name: "Steal", status: true, key: "stl" },
    { name: "Turnover", status: true, key: "to" },
  ],
};

module.exports = { LEADERBOARD_STATIC_DATA };
