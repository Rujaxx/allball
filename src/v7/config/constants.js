require("dotenv").config();
const roles = {
  coach: "coach",
  player: "player",
  admin: "admin",
  parent: "parent",
  gameStaff: "gameStaff",
  programStaff: "programStaff",
  guestPlayer: "guestPlayer",
  guardian: "guardian",
  manager: "manager",
};

const superAdminUseRoles = [
  "coach",
  "player",
  "admin",
  "parent",
  "gameStaff",
  "programStaff",
  "manager",
  "fan",
  "referee",
];

const allowedExtension = [
  ".png",
  ".jpg",
  ".JPG",
  ".jpeg",
  ".JPEG",
  ".jfif",
  ".JFIF",
  ".pjpeg",
  ".PJPEG",
  ".pjp",
  ".PJP",
  ".AVIF",
  ".avif",
  ".csv",
  ".CSV",
  ".pdf",
  ".PDF",
  ".xlsx",
  ".XLSX",
  ".PNG",
  ".mp4",
  ".MP4",
  ".MOV",
  ".mov",
  ".MKV",
  ".mkv",
  ".WebM",
  ".WEBM",
  ".json",
  ".JSON",
  ".webp",
  ".WEBP",
];
let CODES = [
  "+93",
  "+358-18",
  "+355",
  "+213",
  "+1-684",
  "+376",
  "+244",
  "+1-264",
  "+1-268",
  "+54",
  "+374",
  "+297",
  "+61",
  "+43",
  "+994",
  "+1-242",
  "+973",
  "+880",
  "+1-246",
  "+375",
  "+32",
  "+501",
  "+229",
  "+1-441",
  "+975",
  "+58",
  "+591",
  "+599",
  "+387",
  "+267",
  "+55",
  "+246",
  "+673",
  "+359",
  "+226",
  "+257",
  "+238",
  "+855",
  "+237",
  "+1",
  "+1-345",
  "+236",
  "+235",
  "+56",
  "+86",
  "+61",
  "+61",
  "+57",
  "+269",
  "+242",
  "+243",
  "+682",
  "+506",
  "+225",
  "+385",
  "+53",
  "+599",
  "+357",
  "+420",
  "+670",
  "+45",
  "+253",
  "+1-767",
  "+1-809 and 1-829",
  "+593",
  "+20",
  "+503",
  "+240",
  "+291",
  "+372",
  "+251",
  "+500",
  "+298",
  "+679",
  "+358",
  "+33",
  "+594",
  "+689",
  "+241",
  "+220",
  "+995",
  "+49",
  "+233",
  "+350",
  "+30",
  "+299",
  "+1-473",
  "+590",
  "+1-671",
  "+502",
  "+44-1481",
  "+224",
  "+245",
  "+592",
  "+509",
  "+504",
  "+852",
  "+36",
  "+354",
  "+91",
  "+62",
  "+98",
  "+964",
  "+353",
  "+972",
  "+39",
  "+1-876",
  "+47",
  "+81",
  "+44-1534",
  "+962",
  "+7",
  "+254",
  "+686",
  "+82",
  "+965",
  "+996",
  "+856",
  "+371",
  "+961",
  "+266",
  "+231",
  "+218",
  "+423",
  "+370",
  "+352",
  "+853",
  "+389",
  "+261",
  "+265",
  "+60",
  "+960",
  "+223",
  "+356",
  "+44-1624",
  "+692",
  "+596",
  "+222",
  "+230",
  "+262",
  "+52",
  "+691",
  "+373",
  "+377",
  "+976",
  "+382",
  "+1-664",
  "+212",
  "+258",
  "+95",
  "+264",
  "+674",
  "+977",
  "+31",
  "+687",
  "+64",
  "+505",
  "+227",
  "+234",
  "+683",
  "+672",
  "+850",
  "+1-670",
  "+47",
  "+968",
  "+92",
  "+680",
  "+970",
  "+507",
  "+675",
  "+595",
  "+51",
  "+63",
  "+870",
  "+48",
  "+351",
  "+1-787 and 1-939",
  "+974",
  "+262",
  "+40",
  "+7",
  "+250",
  "+590",
  "+290",
  "+1-869",
  "+1-758",
  "+590",
  "+508",
  "+1-784",
  "+685",
  "+378",
  "+239",
  "+966",
  "+221",
  "+381",
  "+248",
  "+232",
  "+65",
  "+599",
  "+421",
  "+386",
  "+677",
  "+252",
  "+27",
  "+211",
  "+34",
  "+94",
  "+249",
  "+597",
  "+47",
  "+268",
  "+46",
  "+41",
  "+963",
  "+886",
  "+992",
  "+255",
  "+66",
  "+228",
  "+690",
  "+676",
  "+1-868",
  "+216",
  "+90",
  "+993",
  "+1-649",
  "+688",
  "+1",
  "+256",
  "+380",
  "+971",
  "+44",
  "+1",
  "+598",
  "+998",
  "+678",
  "+379",
  "+84",
  "+1-340",
  "+1-284",
  "+681",
  "+967",
  "+260",
  "+263",
];
const allowedVideoExtension = [
  ".mp4",
  ".MP4",
  ".MOV",
  ".mov",
  ".MKV",
  ".mkv",
  ".WebM",
];

const allowedAudioExtension = [".mp3", ".Wav", ".wav", ".flac", ".m4a"];
const eventTypes = [
  "Junior Varsity",
  "varsity",
  "Freshman",
  "Invite only",
  "School",
  "High School",
  "Middle School",
  "Elementary School",
  "Travel",
];
const eventStatus = ["active", "inactive"];

const USER_DOCUMENT_TYPES = [
  "birthCertificate",
  "gradeVerfication",
  "permissionSlip",
  "auuCard",
  "waiver",
  "vaccineCard",
];

const USER_ROLES = [
  { value: "Program Manager", key: "programManager" },
  { value: "Coach", key: "coach" },
  { value: "Assistant Coach", key: "assistantCoach" },
  { value: "Manager", key: "manager" },
  { value: "Player", key: "player" },
  { value: "Guardian", key: "guardian" },
];

const GAME_STAFF_USER_ROLES = [
  { value: "Referee", key: "Referee" },
  // { value: "Stat Manager", key: "StatManager" }, https://trello.com/c/Tc0jlSK4/133-referee-stats-manager-score-keeper-are-not-same-because-of-this-filters-on-game-schedule-screen-pay-tab-are-affecting-as-discuss
  { value: "Clock Manager", key: "ClockManager" },
  { value: "Scorekeeper", key: "Scorekeeper" },
];

const GAME_STAFF_ROLES = [
  "Referee",
  // "StatManager",
  "ClockManager",
  "Scorekeeper",
];

const EVENT_FILTER_DEFAULT = [
  { name: "male", status: false, key: "gender" },
  { name: "female", status: false, key: "gender" },
  { name: "league", status: false, key: "eventType" },
  { name: "clinic", status: false, key: "eventType" },
  { name: "camp", status: false, key: "eventType" },
  { name: "tournament", status: false, key: "eventType" },
  { name: "individual", status: false, key: "format" },
  { name: "team", status: false, key: "format" },
];

const EVENT_FILTER_FOR_GAME_STAFF = [
  { name: "distance", key: "distance", status: false, value: 0 },
];

const OTP_FILTER = [
  { name: "league", status: false, key: "eventType" },
  { name: "clinic", status: false, key: "eventType" },
  { name: "camp", status: false, key: "eventType" },
  { name: "tournament", status: false, key: "eventType" },
  { name: "male", status: false, key: "gender" },
  { name: "female", status: false, key: "gender" },
  { name: "individual", status: false, key: "format" },
  { name: "team", status: false, key: "format" },
  { name: "distance", key: "distance", value: 0, status: false },
];

const OTW_FILTER = [
  { name: "league", status: false, key: "eventType" },
  { name: "clinic", status: false, key: "eventType" },
  { name: "camp", status: false, key: "eventType" },
  { name: "tournament", status: false, key: "eventType" },
  { name: "male", status: false, key: "gender" },
  { name: "female", status: false, key: "gender" },
  { name: "individual", status: false, key: "format" },
  { name: "team", status: false, key: "format" },
  { name: "distance", key: "distance", value: 0, status: false },
];

const GAME_POINTS = [
  { name: "3", status: false },
  { name: "3", status: true },
  { name: "2", status: false },
  { name: "2", status: true },
  { name: "1", status: false },
  { name: "1", status: true },
];

const GAME_POINTS_ATTRIBUTES = [
  { name: "Ast", key: "asst", fullName: "Assist", shortName: "Ast" },
  { name: "BLK", key: "blk", fullName: "Block", shortName: "Blk" },
  {
    name: "Off Reb",
    key: "offReb",
    fullName: "Offensive Rebound",
    shortName: "OR",
  },
  {
    name: "Def Reb",
    key: "defReb",
    fullName: "Defensive Rebound",
    shortName: "DR",
  },
  { name: "STL", key: "stl", fullName: "Steal", shortName: "Stl" },
  { name: "TO", key: "to", fullName: "Turnover", shortName: "TO" },
  {
    name: "Foul",
    key: "fouls",
    fullName: "fouls",
    values: [
      {
        name: "Technical Foul",
        key: "technicalFoul",
        fullName: "Technical Foul",
        shortName: "PF",
      },
      {
        name: "Flagrant Foul",
        key: "flagrantFoul",
        fullName: "Flagrant Foul",
        shortName: "PF",
      },
      {
        name: "Personal Foul",
        key: "personalFoul",
        fullName: "Personal Foul",
        shortName: "PF",
      },
    ],
  },
  { name: "Sub", key: "sub", fullName: "Substitute", shortName: "Sub" },
  { name: "Undo", key: "undo", fullName: "Undo", shortName: "Undo" },
  {
    name: "Advanced",
    key: "advanced",
    fullName: "",
    values: [
      {
        name: "Caused Jump Ball",
        key: "jumpBall",
        fullName: "Caused Jump Ball",
        color: "#2ECC71",
        shortName: "JB",
      },
      // {
      //   name: "Touched pass",
      //   key: "touchedPass",
      //   fullName: "Touched pass",
      //   color: "#E3584A",
      //   shortName: "TP",
      // },
      {
        name: "Tipped ball",
        key: "tippedBall",
        fullName: "Tipped ball",
        color: "#E3584A",
        shortName: "TP",
      },
      {
        name: "Deflection",
        key: "deflection",
        fullName: "Deflection",
        color: "#2ECC71",
        shortName: "DEF",
      },
      {
        name: "Missed off. assignment",
        key: "missedOff",
        fullName: "Missed off. assignment",
        color: "#E3584A",
        shortName: "MOA",
      },
      {
        name: "Missed def. assignment",
        key: "missedDef",
        fullName: "Missed def. assignment",
        color: "#E3584A",
        shortName: "MDA",
      },
      {
        name: "Poor shot decision",
        key: "poorShotDecision",
        fullName: "Poor shot decision",
        color: "#E3584A",
        shortName: "PSD",
      },
      {
        name: "Charge Taken",
        key: "chargeTaken",
        fullName: "Charge Taken",
        color: "#2ECC71",
        shortName: "CT",
      },
      {
        name: "50/50 ball won",
        key: "ballWon",
        fullName: "50/50 ball won",
        color: "#2ECC71",
        shortName: "50W",
      },
      {
        name: "50/50 ball lost",
        key: "ballLost",
        fullName: "50/50 ball lost",
        color: "#E3584A",
        shortName: "50L",
      },
      {
        name: "Missed pass",
        key: "missedPass",
        fullName: "Missed pass",
        color: "#E3584A",
        shortName: "MP",
      },
      {
        name: "Strong boxout",
        key: "strongBoxout",
        fullName: "Strong boxout",
        color: "#2ECC71",
        shortName: "SB",
      },
      {
        name: "Missed boxout",
        key: "missedBoxout",
        fullName: "Missed boxout",
        color: "#E3584A",
        shortName: "MB",
      },
      {
        name: "Failed crash",
        key: "failedCrash",
        fullName: "Failed crash",
        color: "#E3584A",
        shortName: "FC",
      },
      {
        name: "Ball stoppage",
        key: "ballStoppage",
        fullName: "Ball stoppage",
        color: "#2ECC71",
        shortName: "BS",
      },
    ],
  },
];

const EVENT_QUARTERS = [
  { name: "1Q", key: "1qt" },
  { name: "2Q", key: "2qt" },
  { name: "3Q", key: "3qt" },
  { name: "4Q", key: "4qt" },
  { name: "OT", key: "ot1" },
];

const EVENT_QUARTERS_ONE_PERIOD = [
  { name: "1P", key: "1p" },
  { name: "OT", key: "ot1" },
];

const EVENT_QUARTERS_TWO_HALF = [
  { name: "1H", key: "1hf" },
  { name: "2H", key: "2hf" },
  { name: "OT", key: "ot1" },
];

const TIMEOUT_EVENT_QUARTERS = [
  { quarter: "1qt", full: 0, thirtySecond: 0 },
  { quarter: "2qt", full: 0, thirtySecond: 0 },
  { quarter: "3qt", full: 0, thirtySecond: 0 },
  { quarter: "4qt", full: 0, thirtySecond: 0 },
  { quarter: "ot1", full: 0, thirtySecond: 0 },
];

const TIMEOUT_EVENT_QUARTERS_ONE_PERIOD = [
  { quarter: "1p", full: 0, thirtySecond: 0 },
  { quarter: "ot1", full: 0, thirtySecond: 0 },
];

const TIMEOUT_EVENT_QUARTERS_TWO_HALF = [
  { quarter: "1hf", full: 0, thirtySecond: 0 },
  { quarter: "2hf", full: 0, thirtySecond: 0 },
  { quarter: "ot1", full: 0, thirtySecond: 0 },
];

const BOX_SCORES_KEYS = [
  { name: "Player", key: "name" },
  { name: "Pts", key: "points" },
  { name: "Fouls", key: "fouls" },
  { name: "FG", key: "fg" },
  { name: "3pt", key: "thirdPoints" },
  { name: "FT", key: "ft" },
  { name: "Off Reb", key: "offReb" },
  { name: "Def Reb", key: "defReb" },
  { name: "Asst", key: "asst" },
  { name: "TO", key: "to" },
  { name: "BLK", key: "blk" },
];

const ALL_BOX_SCORES_KEYS = [
  { name: "Player", key: "name", shortName: "Player", fullName: "Player" },
  { name: "Pts", key: "points", shortName: "Pts", fullName: "Points" },
  { name: "FG", key: "fg", shortName: "FG", fullName: "Field Goals" },
  { name: "3pt", key: "thirdPoints", shortName: "3pt", fullName: "3 Pt Shot" },
  { name: "FT", key: "ft", shortName: "FT", fullName: "Free Throw" },
  {
    name: "Off Reb",
    key: "offReb",
    shortName: "OR",
    fullName: "Offensive Rebounds",
  },
  { name: "Reb", key: "rbnd", shortName: "REB", fullName: "All Rebounds" },
  // { name: "Def Reb", key: "defReb", shortName: "DR" }, all reb
  { name: "Asst", key: "asst", shortName: "Ast", fullName: "Assists" },
  { name: "TO", key: "to", shortName: "TO", fullName: "Turnovers" },
  { name: "STL", key: "stl", shortName: "STL", fullName: "Steal" },
  { name: "BLK", key: "blk", shortName: "Blk", fullName: "Blocks" },
  { name: "Fouls", key: "fouls", shortName: "PF", fullName: "All Fouls" },
  {
    name: "Advanced",
    key: "advanced",
    fullName: "",
    values: [
      {
        name: "Tie Up",
        key: "tieUp",
        fullName: "Tie Up",
        color: "#2ECC71",
        shortName: "TU",
      },
      {
        name: "Tipped ball",
        key: "tippedBall",
        fullName: "Tipped Ball",
        color: "#2ECC71",
        shortName: "TB",
      },
      {
        name: "Charge Taken",
        key: "chargeTaken",
        fullName: "Charge Taken",
        color: "#2ECC71",
        shortName: "CT",
      },
      {
        name: "Strong boxout",
        key: "strongBoxout",
        fullName: "Strong Box Out",
        color: "#2ECC71",
        shortName: "SB",
      },
      {
        name: "Ball stoppage",
        key: "ballStoppage",
        fullName: "Ball Stoppage",
        color: "#2ECC71",
        shortName: "BS",
      },
      {
        name: "50/50 ball won",
        key: "ballWon",
        fullName: "50/50 Won",
        color: "#2ECC71",
        shortName: "50W",
      },
      {
        name: "50/50 ball lost",
        key: "ballLost",
        fullName: "50/50 Lost",
        color: "#E3584A",
        shortName: "50L",
      },
      {
        name: "Failed crash",
        key: "failedCrash",
        fullName: "Failed Crash",
        color: "#E3584A",
        shortName: "FC",
      },
      // {
      //   name: "Touched pass",
      //   key: "touchedPass",
      //   fullName: "Touched Pass",
      //   color: "#E3584A",
      //   shortName: "TP",
      // },
      {
        name: "Tipped pass",
        key: "tippedPass",
        fullName: "Tipped Pass",
        color: "#E3584A",
        shortName: "TP",
      },
      {
        name: "Missed def. assignment",
        key: "missedDef",
        fullName: "Missed Defensive Assignment",
        color: "#E3584A",
        shortName: "MDA",
      },
      {
        name: "Missed off. assignment",
        key: "missedOff",
        fullName: "Missed Offensive Assignment",
        color: "#E3584A",
        shortName: "MOA",
      },
      {
        name: "Poor shot decision",
        key: "poorShotDecision",
        fullName: "Poor Shot Decision",
        color: "#E3584A",
        shortName: "PSD",
      },
      {
        name: "Missed pass",
        key: "missedPass",
        fullName: "Missed Pass",
        color: "#E3584A",
        shortName: "MP",
      },
      {
        name: "Missed boxout",
        key: "missedBoxout",
        fullName: "Missed Boxout",
        color: "#E3584A",
        shortName: "MB",
      },
      {
        name: "Caused Jump Ball",
        key: "jumpBall",
        fullName: "Caused Jump Ball",
        color: "#E3584A",
        shortName: "JB",
      },
      {
        name: "Deflection",
        key: "deflection",
        fullName: "Deflection",
        color: "#E3584A",
        shortName: "DEF",
      },
    ],
  },
];

const GAME_TIMEOUTS_SETTING = [
  { name: "Full", key: "full" },
  { name: "Full", key: "full" },
  { name: "30s", key: "thirtySecond" },
  { name: "30s", key: "thirtySecond" },
  { name: "30s", key: "thirtySecond" },
];

const EVENT_SKILL_ALL_LEVELS = [
  "Elite",
  "Competitive",
  "Developmental",
  "Learning",
];

const dist = process.env.APP_ENV !== "local" ? "/dist" : "";
const WORKER_THREADS_HANDLER = {
  unchedulepairs: `.${dist}/src/v7/workerthreads/unchedulepairs.js`,
  unchedulepairup: `.${dist}/src/v7/workerthreads/unchedulepairup.js`,
  generateMatchups: `.${dist}/src/v7/workerthreads/generateMatchups.js`,
  dbBasedPairs: `.${dist}/src/v7/workerthreads/dbBasedPairs.js`,
  exportExcelData: `.${dist}/src/v7/workerthreads/exportExcelData.js`,
  publishPushNotification: `.${dist}/src/v7/workerthreads/publishPushNotification.js`,
  countBasedRestrictionUpdates: `.${dist}/src/v7/workerthreads/countBasedRestrictionUpdate.js`,
  offline: `.${dist}/src/v7/workerthreads/offline.js`,
  bucket2Events: `.${dist}/src/v7/workerthreads/bucket2Events.workerthread.js`,
};

const GAURDIAN_MSG =
  "Your child has requested to join the All Ball app! Your authorization is required for them to join. All Ball allows you and your child to join a team, see game and practice schedules and chat with the coach and teammates all for free! Please select the link to proceed!";
const GAURDIAN_INVITATION_MSG =
  "Join All Ball! See opportunities for your child to play, join a team, see game and practice schedules and chat with other parents and your coach!";
const CHILD_REMINDER_MSG =
  "We sent a message to your guardian inviting them to approve your request to join All Ball. Please remind them that you can't start until they approve your account!";
const CHILDREN_APPROVED_MSG = `Congratulations! Your guardian approved your request to use the All Ball app! Open All Ball by selecting the link below:${process.env.UNIVERSAL_LINK}`;

const STATIC_TEAM_HOOP_DATA = {
  _id: "634e489f1a0aeed4736a0f61",
  teamId: {
    _id: "634e48d4c5dbb6dd91d01775",
    name: "Team All Ball",
    logo: "teamLogo/1666435501075-87.png",
    primaryTeamColor: "#FF923D",
    secondaryTeamColor: "#FF923D",
    tertiaryTeamColor: "#FF923D",
    colorCode: "#FF923D",
  },
  role: "coach",
};

const USER_ROLES_VALUE = [
  "programManager",
  "coach",
  "assistantCoach",
  "player",
  "guardian",
  "Referee",
  "StatManager",
  "ClockManager",
  "Scorekeeper",
  "manager",
];

const STATS_ROLE_PICKER = [
  {
    mainTitle: "What Stats Would you like to take?",
    subItem: [
      {
        title: "Primary Stats",
        key: "primaryStats",
        subTitle: "Only the live game essential stats",
        keyPoints: [
          "Points",
          "Timeouts",
          "Fouls",
          "Possession",
          "Subs",
          "Undo",
        ],
        descritpion: [
          {
            title: "What Stats Would you like to take?",
            heading: "Primary Stats",
            keyPoints: [
              "Only one person can take Primary Stats from each team. If you don't intent to take stats for the entire game, select back and allow someone else to do so.",
              "Make sure to ask someone else to take the Secondary Stats so your team captures every stat.",
            ],
          },
        ],
      },
      {
        title: "Secondary Stats",
        key: "secondaryStats",
        subTitle:
          "Not required for in-game management but great for post game review",
        keyPoints: [
          "Rebounds",
          "Steals",
          "Subs",
          "Assist",
          "Block",
          "Turn Overs",
          "Undo",
          "Advanced",
        ],
        descritpion: [
          {
            title: "What Stats Would you like to take?",
            heading: "Secondary Stats",
            keyPoints: [
              "Only one person can take Secondary stats from each team. If you don't intend to take stats for the entire game, select back and allow someone to do so.",
            ],
          },
        ],
      },
      {
        title: "All Stats",
        key: "allStats",
        subTitle:
          "Taking all stats during a game is difficult! Only select this option if you are a seasoned pro!",
        keyPoints: [
          "Points",
          "Assist",
          "Fouls",
          "Possession",
          "Steals",
          "Turn Overs",
          "Timeouts",
          "Block",
          "Rebounds",
          "Subs",
          "Advanced",
          "Undo",
        ],
        descritpion: [
          {
            title: "What Stats Would you like to take?",
            heading: "All Stats",
            keyPoints: [
              "Your stats will be displayed within the app for the benefit of other users.",
              "Only one person can take All Stats from each team. If you don't intend to take stats for the entire game, select back and allow someone else to do so.",
              "Taking All Stats should only be completed by experienced users as it is difficult to capture all stats accurately in real time. It is recommended that one person take Primary Stats and another take Secondary Stats. Stats will be more accurate and everyone can enjoy the game!",
            ],
          },
        ],
      },
      {
        title: "Test Stats",
        key: "testStats",
        subTitle: "I'm not ready to take stats! I just want to try it out!",
        keyPoints: ["Points", "Timeouts", "Fouls", "Possession", "Subs"],
        descritpion: [
          {
            title: "What Stats Would you like to take?",
            heading: "Test Stats",
            keyPoints: [
              "Test stats doesn't record any stats and is just available for users to experience the stat taking functionality.",
              "Test Stats allows you to test All Stats but it is recommended that you only take Primary or Secondary stats during a live game until you have more experience.",
            ],
          },
        ],
      },
    ],
  },
];

const COACH_PRACTICE_GAME_EVENT = {
  name: "coachPracticeEvent",
  logo: "eventImage/1673418902908-cf.png",
  divisionsId: [],
  venuesId: [],
  courtId: [],
  teamsId: [],
  refereesId: [],
  eventType: "coachPracticeGameEvent",
  // "gameDuration": 60,
  format: "Team",
  openTo: "Public",
  // "startDate": ,
  // "endDate": ,
  minNumberOfGamesPerTeam: 1,
  blockoutsDates: [],
  locationDesc: "LD",
  location: {
    types: "pont",
    coordinates: [0, 0],
  },
  timezone: {},
  address: "DFO Homebush, Underwood Road, Homebush NSW, Australia",
  city: "Homebush",
  state: "New South Wales",
  zip: "2140",
  eventShortDescription: "SD",
  eventGeneralInfo: "GI",
  skillLevel: ["Elite"],
  participation: {
    type: "age",
    boysMin: "9",
    boysMax: "9",
  },
  periods: "2 Halves",
  freeThrows: "Standard",
  timeouts: "6",
  clockStoppage: "cs",
  halftimeLength: 3,
  shotClock: "35 seconds",
  foulingOut: 5,
  fullCourtPress: "BP",
  technicalFouls: "TF",
  coachRules: "CR",
  forfeitRules: "FR",
  otherRules: "OR",
  referees: "Provided by Event Operator",
  statMgrs: "Provided by Event Operator",
  clockMgrs: "Provided by Event Operator",
  birthCertificate: false,
  permissionSlips: false,
  gradeVerification: false,
  AAUcard: false,
  vaccineCards: false,
  waiver: false,
  typeOfWaiver: "",
  isDeleted: true,
  status: "inactive",
  isHiringStaff: false,
  stats: {
    teamReg: 0,
    teamsPaid: 0,
    referees: 0,
    courts: 0,
  },
  isHiringEventStaff: false,
  cash: false,
  check: false,
  venmo: false,
  squareCash: false,
  elle: false,
  applePay: false,
  googlePay: false,
  basePay: [],
};

const SPECIFIC_RESTRICTION_TYPES = [
  "dateTime",
  "venue",
  "games",
  "referees",
  "timeLimit",
  "highestRatedCourt",
];
const SPECIFIC_OTHER_RESTRICTION_TYPES = ["matchup", "team"];

const POTENTIALDAYS = [
  {
    day: "mon",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "thu",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "fri",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "sat",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "sun",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "wed",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
  {
    day: "tue",
    earliestStartTime: "7:00 AM",
    latestStartTime: "11:00 PM",
  },
];

const ENCRYPT_DECRYPT = {
  key: "reset-web-password-security-shei",
  algorithm: "aes-256-cbc",
};

const schema = {
  venue: {
    prop: "venue",
    // required: true,
  },
  court: {
    prop: "court",
    // required: true,
  },
  date: {
    prop: "date",
    // type: Date,
    // required: true,
  },
  time: {
    prop: "time",
    type: (value) => {
      const number = parseTimeSlot(value);
      if (!number) {
        throw new Error("invalid");
      }
      return number;
    },
    // required: true,
  },
  teams: {
    prop: "teams",
    type: {
      homeTeam: {
        prop: "homeTeam",
        required: true,
      },
      awayTeam: {
        prop: "awayTeam",
        required: true,
      },
    },
    // required: true,
  },
  eventid: {
    prop: "eventid",
    type: (value) => {
      const number = isValidObjectId(value);
      if (!number) {
        throw new Error("invalid mongoId");
      }
      return number;
    },
    required: false,
  },
};

const ObjectId = require("mongoose").Types.ObjectId;
function isValidObjectId(id) {
  if (ObjectId.isValid(id)) {
    if (String(new ObjectId(id)) === id) return id;
    return false;
  }
  return false;
}
function parseTimeSlot(timeSlot) {
  const moment = require("moment");
  let formated = timeSlot.toISOString().split("T")[1];
  let formatteddata = moment(formated, "hh:mm a");
  return moment(formatteddata).format("hh:mm a");
}

const upperTimeLimit = "6:00 am";

const MUSIC_LIST_FOR_REELS = [
  {
    musicURL:
      ".mp3/1692251126755-2-1111_Yummy_Sounds_-_Ikoliks_Live_In_The_Dark.Wav",
    name: "Live In The Dark",
    artist: "Ikoliks",
    duration: "2:05",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251283384-2-1100_Yummy_Sounds_-_Ikoliks_Finger_On_The_Trigger.Wav",
    name: "Finger On The Trigger",
    artist: "Ikoliks",
    duration: "2:32",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251329625-2-0840_Yummy_Sounds_-_Ikoliks_Chasing_The_Wild_Wind.Wav",
    name: "Chasing The Wild Wind",
    artist: "Ikoliks",
    duration: "1:50",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251363617-2-0786_Yummy_Sounds_-_Ikoliks_Back_From_The_Edge.Wav",
    name: "Back From The Edge",
    artist: "Ikoliks",
    duration: "1:18",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251601357-2-1008_Yummy_Sounds_-_SoundTrickz_Electro_Swing_Fever.wav",
    name: "Electro_Swing_Fever",
    artist: "SoundTrickz",
    duration: "2:00",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL: ".mp3/1692251633102-2-0920_Yummy_Sounds_-_Wes_Harris_Pace.wav",
    name: "Pace",
    artist: "Wes Harris",
    duration: "2:35",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL: ".mp3/1692251457307-2-0912_Yummy_Sounds_-_Wes_Harris_Boxes.wav",
    name: "Boxes",
    artist: "Wes Harris",
    duration: "2:49",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251667455-2-1142_Yummy_Sounds_-_SoundTrickz_Jump_and_Hit.wav",
    name: "Jump and Hit",
    artist: "SoundTrickz",
    duration: "1:40",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251700737-2-1061_Yummy_Sounds_-_Marco_Belloni_Epic_Winners.wav",
    name: "Epic Winners",
    artist: "Marco Belloni",
    duration: "1:44",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251742514-2-0790_Yummy_Sounds_-_Evgeny_Bardyuzha_Assemble_Me.wav",
    name: "Assemble Me",
    artist: "Evgeny Bardyuzha",
    duration: "1:02",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251767066-2-0828_Yummy_Sounds_-_Evgeny_Bardyuzha_Daredevil.wav",
    name: "Daredevil",
    artist: "Evgeny Bardyuzha",
    duration: "1:39",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251796133-2-0827_Yummy_Sounds_-_Evgeny_Bardyuzha_Dangerous_District.wav",
    name: "Dangerous District",
    artist: "Evgeny Bardyuzha",
    duration: "2:09",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251827546-2-0974_Yummy_Sounds_-_Jonezen_What_You_are_Made_of.wav",
    name: "What You are Made of",
    artist: "Jonezen",
    duration: "1:48",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251865347-2-0972_Yummy_Sounds_-_Jonezen_This_is_My_Time.wav",
    name: "This is My Time",
    artist: "Jonezen",
    duration: "2:04",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL: ".mp3/1692251912387-2-0973_Yummy_Sounds_-_Jonezen_We_Ready.wav",
    name: "We Ready",
    artist: "Jonezen",
    duration: "1:57",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL: ".mp3/1692251947678-2-0971_Yummy_Sounds_-_Jonezen_On_a_Roll.wav",
    name: "On_a_Roll",
    artist: "Jonezen",
    duration: "2:20",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251996974-2-1124_Yummy_Sounds_-_SimonArmitage_SportingLegends.wav",
    name: "SportingLegends",
    artist: "Simon Armitage",
    duration: "1:16",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692252040944-2-0970_Yummy_Sounds_-_Jonezen_Last_One_Standing.wav",
    name: "Last One Standing",
    artist: "Jonezen",
    duration: "1:47",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251557921-2-1083_Yummy_Sounds_-_Ikoliks_Come_With_Me.Wav",
    name: "Come With Me",
    artist: "Ikoliks",
    duration: "2:53",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },

  {
    musicURL:
      ".mp3/1692251504200-2-1099_Yummy_Sounds_-_Ikoliks_Father_Of_The_Four_Winds.Wav",
    name: "Father Of The Four Wind",
    artist: "Ikoliks",
    duration: "2:08",
    thumbnail:
      "https://res.cloudinary.com/dnfoxbjnw/image/upload/v1688458224/download_mfbnqx.jpg",
  },
];
const GSC_CODES = {
  sameCityOn: { code: "sameCityGsc", descritpion: "Same city restriction." },
  sameOrganizationOn: {
    code: "sameOrgGsc",
    descritpion: "Same organization restriction.",
  },
  gamesPerDayOn: {
    code: "perDayGsc",
    description: "Targeted numbers of games each team should play per day.",
  },
  gamesPerWeekOn: {
    code: "perWeekGsc",
    description: "Targeted numbers of games each team should play per week.",
  },
  allowBackToBackOn: {
    code: "b2bGsc",
    description: `Allow teams to play back-to-back games.`,
  },
  homePercentageOn: {
    code: "homePercGsc",
    description: "Desired home game percentage of",
  },
  venueCentralOn: {
    code: "venueCentralGsc",
    description: `Venues should be central to the two teams.`,
  },
  earliestStartTimeUnder12On: {
    code: "youngerStartTimeGsc",
    description: "Earliest start time for kids under",
  },
  latestStartTimeUnder12On: {
    code: "youngerLastTimeGsc",
    description: "Latest start time for kids under",
  },
  adultStartTimeOn: {
    code: "adultStartTimeGsc",
    description: "Earliest start time for adults on weekdays.",
  },
  olderDivisionLatestGamesOn: {
    code: "olderLatestTimeGsc",
    description: "Older divisions take the latest game slots.",
  },
  olderDivisionHighestRatedCourtOn: {
    code: "olderCourtGsc",
    description: "Older divisions take the highest rated courts.",
  },
};

//static courts
const STATIC_COURTS = [
  {
    _id: "646cb7dff0e10fe1da205fa4",
    courtName: "Main Gym",
  },
  {
    _id: "646cb84f8bf34c749e0b2297",
    courtName: "Main Gym North Court",
  },
  {
    _id: "646cb8558e76b7983caca120",
    courtName: "Main Gym South Court",
  },
  {
    _id: "63184730732923d35832ee95",
    courtName: "Main Gym East Court",
  },
  {
    _id: "646cb85b489c57799dfbc6b0",
    courtName: "Main Gym West Court",
  },
  {
    _id: "646cb861e2d43d90bdb6f583",
    courtName: "Main Gym Center Court",
  },
  {
    _id: "646cb86608041ab2008339b8",
    courtName: "Aux Gym 1",
  },
  {
    _id: "646d99f3bc29dbb01f5031bf",
    courtName: "Aux Gym 2",
  },
  {
    _id: "646d9a0023674333086546c3",
    courtName: "Aux Gym 3",
  },
  {
    _id: "64b7c66c752bfd3102befa15",
    courtName: "2nd Floor Gym",
  },
];

const NOTIFICATIONTEMPLATE = [
  {
    notificationTitle: "Event calendar reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "24 hrs team pending invite reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "48 hrs team pending invite reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "144 hrs team pending invite reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "Requirement first reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "Requirement second reminder",
    deliveryType: "inApp",
  },
  {
    notificationTitle: "Requirement third reminder",
    deliveryType: "inApp",
  },
];

const SPORTS = {
  FOOTBALL: "Football",
  BASKETBALL: "Basketball",
  SOCCER: "Soccer",
  BASEBALL: "Baseball",
  HOCKEY: "Hockey",
  RUGBY: "Rugby",
  VOLLEYBALL: "Volleyball",
  HANDBALL: "Handball",
  CRICKET: "Cricket",
  SOFTBALL: "Softball",
  GOLF: "Golf",
  TENNIS: "Tennis",
  BADMINTON: "Badminton",
};

const FAN_POINT_ACTIVITES = {
  RSVP_SUBMISSION: "RSVP_Submission",
  FIRST_RSVP_SUBMISSION: "FirstRSVP_Submission",
  GAME_RECORDING: "GameRecording",
  LIVE_STREAM_BROADCASTING: "LiveStreamBroadcast",
  STAT_TAKING: "StatTaking",
  TEAM_PHOTO_ADDITION: "TeamPhotoAddition",
  TEAM_REEL_ADDITION: "TeamReelAddition",
};

const PLAYER_SCOREBOARD_STAT_TYPES = {
  ASSIST: "asst",
  BLOCK: "blk",
  REBOUND: "rbnd",
  OFFENSIVE_REBOUND: "offReb",
  DEFENSIVE_REBOUND: "defReb",
  TURNOVER: "to",
  STEAL: "stl",
  THREE_POINT: "threePoint",
  FOUL: "fouls",
  PERSONAL_FOUL: "personalFoul",
  FLAGRANT_FOUL: "flagrantFoul",
  TECHNICAL_FOUL: "technicalFoul",
  FREE_THROW: "ft",
  FIELD_GOAL: "fg",
  THREE_POINTS_MADE: "thirdPoints",
  TWO_POINTS_MADE: "twoPoints",
  TWO_POINTS_MISSED: "misstwoPoints",
  FIELD_GOAL_MISSED: "missFg",
  THREE_POINTS_MISSED: "missThirdPoints",
  FREE_THROW_MISSED: "missFt",
  POINTS: "points",
  JUMP_BALL: "jumpBall",
  TIPPED_PASS: "tippedPass",
  TIPPED_BALL: "tippedBall",
  TIE_UP: "tieUp",
  DEFLECTION: "deflection",
  MISSED_OFFENSIVE_REBOUND: "missedOff",
  MISSED_DEFENSIVE_REBOUND: "missedDef",
  POOR_SHOT_DECISION: "poorShotDecision",
  CHARGE_TAKEN: "chargeTaken",
  BALL_WON: "ballWon",
  BALL_LOST: "ballLost",
  MISSED_PASS: "missedPass",
  STRONG_BOXOUT: "strongBoxout",
  MISSED_BOXOUT: "missedBoxout",
  FAILED_CRASH: "failedCrash",
  BALL_STOPPAGE: "ballStoppage",
  QUARTER: "quarter",
  GAME_RECORD_STATUS: "gameRecordStatus",
  USER_CONFIRMED_STATUS: "userConfirmedStatus",
  USER_STATS_COUNT: "userStatsCount",
  IS_ONLY_TEAM: "isOnlyTeam",
};

const clipReduceFromStartTime = "-00:00:10";
const clipAddToEndTime = "00:00:10";

const scheduleDataHeaders = [
  { header: "Match ID", key: "_id", width: 30 },
  { header: "Date", key: "date", width: 20 },
  { header: "Game Time", key: "startTime", width: 20 },
  { header: "Time Slot On Grid", key: "gridTimeSlot", width: 20 },
  // { header: "Time Adjustment for Court", key: "difference", width: 20 },
  // { header: "Mobile Override", key: "mobileOverRide", width: 20 },
  { header: "Gender", key: "gender", width: 10 },
  { header: "Pool Name", key: "poolName", width: 10 },
  { header: "Match Type", key: "matchType", width: 10 },
  { header: "Matchup", key: "pairname", width: 40 },
  { header: "Scheduled Status", key: "status", width: 20 },
  { header: "Published Date", key: "publishedOn", width: 20 },
  { header: "Home Team", key: "homeTeam", width: 20 },
  { header: "Same City", key: "sameCity", width: 10 },
  { header: "Same Org", key: "sameOrg", width: 10 },
  { header: "Matchup Iteration", key: "MatchIterate", width: 10 },
  { header: "Venue", key: "venueName", width: 20 },
  { header: "Court", key: "courtName", width: 20 },
  { header: "Court Rating", key: "courtRating", width: 10 },
  { header: "Team 1 Division Name", key: "leftdivisionName", width: 20 },
  { header: "Team 1 ID", key: "leftTeamId", width: 20 },
  { header: "Name in App (Team 1)", key: "leftTeamName", width: 20 },
  { header: "Event Team Name (Team 1)", key: "leftEventTeamName", width: 20 },
  { header: "Team 1 Coach", key: "leftTeamCoach", width: 20 },
  {
    header: "Team 1 Travel Distance(Miles)",
    key: "teamAdistanceWithVenue",
    width: 10,
  },
  { header: "Team 2 Division Name", key: "rightdivisionName", width: 20 },
  { header: "Team 2 ID", key: "rightTeamId", width: 20 },
  { header: "Name in App (Team 2)", key: "rightTeamName", width: 10 },
  {
    header: "Event Team Name (Team 2)",
    key: "rightEventTeamName",
    width: 20,
  },
  { header: "Team 2 Coach", key: "rightTeamCoach", width: 20 },
  {
    header: "Team 2 Travel Distance(Miles)",
    key: "teamBdistanceWithVenue",
    width: 10,
  },
  {
    header: "Start Distance Between Teams",
    key: "distanceBetweeenTeams",
    width: 10,
  },
  { header: "Coach Pair", key: "coachPair", width: 30 },
  { header: "Referee Needed", key: "refreeNeeded", width: 10 },
  { header: "Referee(s)", key: "refree", width: 30 },
  { header: "Referees RSVP'd", key: "rsvpRefreeNames", width: 30 },
  { header: "Scorekeeper(s)", key: "scoreKeeper", width: 30 },
  { header: "Scorekeeper Needed", key: "scoreKeeperNeeded", width: 10 },
  { header: "Scorekeepers RSVP'd", key: "rsvpScoreKeepersNames", width: 30 },
  { header: "Clock Manager(s)", key: "cloackManager", width: 30 },
  { header: "Clock Manager Needed", key: "cloackManagerNeeded", width: 10 },
  { header: "Clock Managers RSVP'd", key: "rsvpClockMangerNames", width: 30 },
];

const exportExcelHeader = {
  scheduledData: scheduleDataHeaders,
  teamsData: [
    { header: "Team ID", key: "teamId", width: 30 },
    { header: "EVENT TEAM NAME", key: "eventTeamName", width: 20 },
    { header: "TEAM NAME IN APP", key: "teamName", width: 20 },
    { header: "EVENT DIVISION", key: "divisionName", width: 20 },
    { header: "EVENT DIVISION ID", key: "divisionid", width: 20 },
    {
      header: "TEAM REGISTERED DIVISION",
      key: "initialDivisionName",
      width: 20,
    },
    {
      header: "TEAM REGISTERED DIVISION ID",
      key: "initialDivisionid",
      width: 20,
    },
    { header: "Team Coach", key: "teamCoach", width: 20 },
    { header: "Payment Status", key: "paymentStatus", width: 10 },
    {
      header: "Event Operator Payment Notes",
      key: "leagueOperatorNotes",
      width: 20,
    },
    { header: "Team City", key: "city", width: 10 },
    { header: "Team State", key: "state", width: 10 },
    { header: "Team Zip", key: "zip", width: 10 },
    { header: "Latitude", key: "latitude", width: 10 },
    { header: "Longitude", key: "longitude", width: 10 },
    { header: "Registered Min Games", key: "minGames", width: 30 },
    { header: "Registered Max Games", key: "maxGames", width: 30 },
    { header: "UNSCHEDULED GAMES", key: "unscheduledCount", width: 20 },
    {
      header: "SCHEDULED GAMES (UNPUBLISHED)",
      key: "unPublishedScheduledGames",
      width: 30,
    },
    { header: "SCHEDULED GAMES (PUBLISHED)", key: "publishedGames", width: 30 },
    { header: "TOTAL GAMES", key: "totalGames", width: 20 },
    { header: "Over/Under", key: "overUnder", width: 20 },
    { header: "Repeat Matchups", key: "repeatMatchups", width: 20 },
    { header: "Home Game Percentage", key: "homePercentage", width: 20 },
  ],
  teamsDataLite: [
    { header: "Team ID", key: "teamId", width: 30 },
    { header: "EVENT TEAM NAME", key: "registeredName", width: 30 },
    { header: "Event Division Name", key: "divisionName", width: 30 },
    { header: "Coach Name", key: "coachName", width: 30 },
    { header: "Coach Email", key: "coachEmail", width: 30 },
    { header: "Coach Notes", key: "coachNotes", width: 20 },
    { header: "Registrant", key: "registrant", width: 20 },
    { header: "Registrant's Email", key: "registrantEmail", width: 30 },
    { header: "Unavailable Dates", key: "blockOutDates", width: 30 },
    { header: "Games Registered For", key: "minimumGamePerteam", width: 10 },
    { header: "Games Scheduled", key: "gamesCount", width: 10 },
  ],
  importHeaders: [
    { header: "venue", key: "venue", width: 30 },
    { header: "court", key: "court", width: 30 },
    { header: "date", key: "date", width: 30 },
    { header: "time", key: "timeslot", width: 30 },
    { header: "homeTeam", key: "homeTeam", width: 30 },
    { header: "awayTeam", key: "awayTeam", width: 20 },
    { header: "result", key: "status", width: 30 },
    { header: "comments", key: "comments", width: 50 },
  ],
  scheduledDataDraftMode: scheduleDataHeaders,
};

const PLAYER_STATS_SAMPLE_RESPONSE = [
  {
    statTypeId: "64d256931acffc156a8bf0b1",
    orderNo: 2,
    uniqueKey: "twoPoints",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ed",
    groupName: "points",
  },
  {
    statTypeId: "64d256931acffc156a8bf0b4",
    orderNo: 2,
    uniqueKey: "misstwoPoints",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ed",
    groupName: "points",
  },
  {
    statTypeId: "64d256931acffc156a8bf0b5",
    orderNo: 3,
    uniqueKey: "missThirdPoints",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ed",
    groupName: "points",
  },
  {
    statTypeId: "64d256931acffc156a8bf0ba",
    orderNo: 11,
    uniqueKey: "blk",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    statTypeId: "64d256931acffc156a8bf0bc",
    orderNo: 10,
    uniqueKey: "stl",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    statTypeId: "64d256931acffc156a8bf0bb",
    orderNo: 5,
    uniqueKey: "offReb",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    statTypeId: "64d256931acffc156a8bf0bf",
    orderNo: 9,
    uniqueKey: "tippedPass",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0b9",
    orderNo: 8,
    uniqueKey: "asst",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    statTypeId: "64d256931acffc156a8bf0b2",
    orderNo: 3,
    uniqueKey: "thirdPoints",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ed",
    groupName: "points",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c0",
    orderNo: 2,
    uniqueKey: "tippedBall",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c2",
    orderNo: 17,
    uniqueKey: "touchedPass",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c3",
    orderNo: 11,
    uniqueKey: "missedOff",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c1",
    orderNo: 15,
    uniqueKey: "jumpBall",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c4",
    orderNo: 10,
    uniqueKey: "missedDef",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c5",
    orderNo: 12,
    uniqueKey: "poorShotDecision",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c6",
    orderNo: 3,
    uniqueKey: "chargeTaken",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c8",
    orderNo: 7,
    uniqueKey: "ballLost",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c9",
    orderNo: 13,
    uniqueKey: "missedPass",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0c7",
    orderNo: 6,
    uniqueKey: "ballWon",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0cb",
    orderNo: 14,
    uniqueKey: "missedBoxout",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0ca",
    orderNo: 4,
    uniqueKey: "strongBoxout",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0cc",
    orderNo: 8,
    uniqueKey: "failedCrash",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0cd",
    orderNo: 5,
    uniqueKey: "ballStoppage",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0ce",
    orderNo: 0,
    uniqueKey: "substituteIn",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f3",
    groupName: "substitute",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d0",
    orderNo: 0,
    uniqueKey: "full",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f4",
    groupName: "timeouts",
  },
  {
    statTypeId: "64d256931acffc156a8bf0cf",
    orderNo: 0,
    uniqueKey: "substituteOut",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f3",
    groupName: "substitute",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d1",
    orderNo: 0,
    uniqueKey: "thirtySeconds",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f4",
    groupName: "timeouts",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d2",
    orderNo: 0,
    uniqueKey: "possession",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f1",
    groupName: "possession",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d3",
    orderNo: 0,
    uniqueKey: "quarterUpdate",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f2",
    groupName: "quarter",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d5",
    orderNo: 16,
    uniqueKey: "deflection",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0d4",
    orderNo: 1,
    uniqueKey: "tieUp",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26ef",
    groupName: "advanced",
  },
  {
    statTypeId: "64d256931acffc156a8bf0bd",
    orderNo: 9,
    uniqueKey: "to",
    count: 0,
    status: "negative",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    statTypeId: "64d256931acffc156a8bf0be",
    orderNo: 7,
    uniqueKey: "defReb",
    count: 0,
    status: "positive",
    groupId: "6492b082c2a72a71bf0d26f0",
    groupName: "other",
  },
  {
    status: "positive",
    uniqueKey: "points",
    count: 0,
    orderNo: 1,
  },
  {
    status: "positive",
    uniqueKey: "ft",
    count: 0,
    orderNo: 4,
  },
  {
    status: "positive",
    uniqueKey: "fg",
    count: 0,
    orderNo: 2,
  },
  {
    status: "positive",
    uniqueKey: "rbnd",
    count: 0,
    orderNo: 6,
  },
  {
    status: "positive",
    uniqueKey: "fouls",
    count: 0,
    orderNo: 12,
  },
  {
    status: "negative",
    uniqueKey: "missFg",
    count: 0,
    orderNo: 2,
  },
  {
    status: "negative",
    uniqueKey: "missFt",
    count: 0,
    orderNo: 4,
  },
];

const AUDIENCE_TYPE = [
  {
    key: "everyone",
    name: "Everyone",
    members: "",
  },
  {
    key: "allLeadership",
    name: "All Leadership",
    members: "Coaches,Assistant Coaches,Program Managers",
  },
  {
    key: "allGuardians",
    name: "All Guardians",
    members: "",
  },

  {
    key: "allPlayers",
    name: "All Players",
    members: "",
  },
];

const CLIP_BUFFER_TIME = { preBuffer: parseInt(7), postBuffer: parseInt(2) };
const SPORT_ID = "63184730732923d35832ee89";
const NUMBER_OF_THREADS = 3;
const MINIMUM_GAME_LIMIT = 200;
const StatTypesForBoxScores = [
  {
    status: "positive",
    uniqueKey: "points",
    count: "$points",
    orderNo: 1,
  },
  {
    status: "positive",
    uniqueKey: "ft",
    count: "$ft",
    orderNo: 4,
  },
  {
    status: "positive",
    uniqueKey: "fg",
    count: "$fg",
    orderNo: 2,
  },
  {
    status: "positive",
    uniqueKey: "rbnd",
    count: "$rbnd",
    orderNo: 6,
  },
  {
    status: "positive",
    uniqueKey: "fouls",
    count: "$fouls",
    orderNo: 12,
  },
  {
    status: "negative",
    uniqueKey: "missFg",
    count: "$missFg",
    orderNo: 2,
  },
  {
    status: "negative",
    uniqueKey: "missFt",
    count: "$missFt",
    orderNo: 4,
  },
];

const SCORE_APP_SETTING = {
  1: "Do not use stat scores as final game scores",
  2: "Use stat scores as final game score for both tournament and pool play games",
  3: "Use stat scores as final game score for only pool play games",
  4: "Use stat scores as final game score for only tournament games",
  5: "Use stat scores as final game score for both tournament and pool play games, but require coach confirmation",
  6: "Use stat scores as final game score for only pool play games, but require coach confirmation",
  7: "Use stat scores as final game score for only tournament games, but require coach confirmation",
};

/**
 * Default timezone object used in the application.
 * Contains information about the timezone value, label, offset, abbreviation, and alternate name.
 */
const DEFAULT_TIMEZONE_OBJECT = {
  value: "America/Boise",
  label: "(GMT-6:00) Mountain Time",
  offset: -6,
  abbrev: "MDT",
  altName: "Mountain Daylight Time",
};

/**
 * Minimum length of a video (in seconds) to be eligible for a fan award.
 * Videos shorter than this duration will not be considered for the award.
 */
const FAN_AWARD_MIN_VIDEO_LENGTH_SECONDS = 1800;

const EVENT_DELETE_PERMISSION_ROLES = [
  "coach",
  "programManager",
  "assistantCoach",
];

/**
 * Custom order of primary stat types to be displayed on clipbuilder filter by stats screen.
 */
const SORT_ORDER_FOR_PRIMARY_STATS = [
  "3pt make",
  "2pt make",
  "1pt make",
  "3pt miss",
  "2pt miss",
  "1pt miss",
  "Personal Foul",
  "Flagrant Foul",
  "Technical Foul",
];

const CDN = process.env.CDN;

let PERMISSIONS_ORDER = [
  "coach",
  "assistantCoach",
  "programManager",
  "manager",
  "guardian",
  "player",
];

const NOTIFICATION_PREFERENCES = [
  {
    pnType: "events_game",
    title: "New Games",
    helpText: "Notification for all new game events created for your team(s).",
    isActive: true,
  },
  {
    pnType: "events",
    title: "New Practices/Activities",
    helpText:
      "Notification for all new practices/activities events created for your team(s).",
    isActive: true,
  },
  {
    pnType: "game_reminders",
    title: "Game Day Reminders",
    helpText: "Get a reminder at 8 am for upcoming games that day.",
    isActive: true,
  },
  {
    pnType: "event_reminders",
    title: "Practices/Activity Reminders",
    helpText:
      "Get a reminder 2 hours before the start of any practice/activity.",
    isActive: true,
  },
  {
    pnType: "chats",
    title: "Chats",
    helpText: "Notification for all incoming chat messages.",
    isActive: true,
  },
  {
    pnType: "invitation",
    title: "Team Invitations",
    helpText:
      "Get notified when you/your children are invited to join a team/event.",
    isActive: true,
  },
  {
    pnType: "new_event",
    title: "New Event Open for Registration",
    helpText:
      "Notification when there is a new event that your team can register for.",
    isActive: true,
  },
  {
    pnType: "score_entry",
    title: "Score Entry",
    helpText: "Notification when stats are submitted for a game.",
    isActive: true,
  },
  {
    pnType: "liveStream",
    title: "Livestream In Progress",
    helpText:
      "Get notified when someone starts a livestream video at a game for your team.",
    isActive: true,
  },
  {
    pnType: "video_upload",
    title: "Video Uploads",
    helpText:
      "Notification when someone on your team uploads a video to the film library.",
    isActive: true,
  },
  {
    pnType: "picture",
    title: "Photo Uploads",
    helpText:
      "Notification when someone on your team uploads a photo to the photo library.",
    isActive: true,
  },
  {
    pnType: "highlight_reel",
    title: "Highlight Reels",
    helpText:
      "Notification when a highlight reel for your team has been created. ",
    isActive: true,
  },
];

const RSVP_REASONS = [
  {
    text: "Sick",
    checked: false,
    no: 1,
  },
  {
    text: "Out of town",
    checked: false,
    no: 2,
  },
  {
    text: "Family obligation",
    checked: false,
    no: 3,
  },
];

const STANDINGS_SORT_FIELDS = {
  winPercentage: -1,
  wonCount: -1,
  PD: -1,
};

module.exports = {
  NOTIFICATION_PREFERENCES,
  EVENT_DELETE_PERMISSION_ROLES,
  PERMISSIONS_ORDER,
  clipReduceFromStartTime,
  clipAddToEndTime,
  roles,
  superAdminUseRoles,
  allowedExtension,
  allowedAudioExtension,
  eventTypes,
  USER_DOCUMENT_TYPES,
  EVENT_FILTER_DEFAULT,
  EVENT_FILTER_FOR_GAME_STAFF,
  USER_ROLES,
  GAME_STAFF_USER_ROLES,
  GAME_POINTS,
  GAME_POINTS_ATTRIBUTES,
  STATIC_TEAM_HOOP_DATA,
  WORKER_THREADS_HANDLER,
  GAME_STAFF_ROLES,
  USER_ROLES_VALUE,
  eventStatus,
  EVENT_QUARTERS,
  GAURDIAN_MSG,
  CHILD_REMINDER_MSG,
  CHILDREN_APPROVED_MSG,
  GAURDIAN_INVITATION_MSG,
  EVENT_QUARTERS_ONE_PERIOD,
  EVENT_QUARTERS_TWO_HALF,
  BOX_SCORES_KEYS,
  GAME_TIMEOUTS_SETTING,
  TIMEOUT_EVENT_QUARTERS,
  TIMEOUT_EVENT_QUARTERS_ONE_PERIOD,
  TIMEOUT_EVENT_QUARTERS_TWO_HALF,
  allowedVideoExtension,
  STATS_ROLE_PICKER,
  COACH_PRACTICE_GAME_EVENT,
  ALL_BOX_SCORES_KEYS,
  OTP_FILTER,
  OTW_FILTER,
  SPECIFIC_RESTRICTION_TYPES,
  SPECIFIC_OTHER_RESTRICTION_TYPES,
  POTENTIALDAYS,
  EVENT_SKILL_ALL_LEVELS,
  ENCRYPT_DECRYPT,
  schema,
  upperTimeLimit,
  GSC_CODES,
  STATIC_COURTS,
  PLAYER_SCOREBOARD_STAT_TYPES,
  SPORTS,
  MUSIC_LIST_FOR_REELS,
  NOTIFICATIONTEMPLATE,
  FAN_POINT_ACTIVITES,
  exportExcelHeader,
  CODES,
  PLAYER_STATS_SAMPLE_RESPONSE,
  AUDIENCE_TYPE,
  CLIP_BUFFER_TIME,
  SPORT_ID,
  NUMBER_OF_THREADS,
  MINIMUM_GAME_LIMIT,
  StatTypesForBoxScores,
  SCORE_APP_SETTING,
  DEFAULT_TIMEZONE_OBJECT,
  FAN_AWARD_MIN_VIDEO_LENGTH_SECONDS,
  SORT_ORDER_FOR_PRIMARY_STATS,
  CDN,
  RSVP_REASONS,
  STANDINGS_SORT_FIELDS,
};
