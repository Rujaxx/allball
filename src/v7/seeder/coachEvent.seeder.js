let COACH_EVENT_DATA = [
  {
    _id: "6311cc2f86f9bba4817f340f",
    name: "springville vs provo updated",
    eventType: "game",
    myTeam: "6310f148f741106a60594a86",
    opponantTeam: "6310f148f741106a60594a86",
    going: [],
    mayBe: [],
    date: "2022-09-01T08:00:00.000+05:30",
    arrivalTime: "12:00 pm",
    startTime: "02:00 pm",
    endTime: "04:00 pm",
    location: {
      type: "Point",
      coordinates: [19.076, 72.8777],
    },
    address: "abc road pune",
    pushNotification: true,
    createdBy: "62fb652c79c51a1e07e9af18",
    isDeleted: false,
    notGoing: [],
  },

  {
    _id: "63106c87db832c27e7346cb9",
    name: "springville vs provo",
    eventType: "game",
    myTeam: "6304b10244cae324b011e1b5",
    opponantTeam: "6304b10244cae324b011e1b5",
    going: [],
    mayBe: [],
    date: "2022-09-05T08:00:00.000+05:30",
    arrivalTime: "10:00 am",
    startTime: "08:23 am",
    endTime: "08:24 am",
    location: {
      type: "Point",
      coordinates: [19.076, 72.8777],
    },
    address: "abc road pune",
    pushNotification: true,
    createdBy: "6304aed244cae324b011e1aa",
    isDeleted: false,
    notGoing: [
      {
        id: "62fb652c79c51a1e07e9af18",
        reason:
          "Lorem Ipsum is simply dummy text of the printing and typesetting industry.",
        _id: "6310908283c27940d093bfb5",
      },
    ],
  },
];

module.exports = COACH_EVENT_DATA;
