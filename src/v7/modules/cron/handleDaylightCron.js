const moment = require("moment-timezone");
const cron = require("node-cron");
const EventModel = require("../event/event.model").default;
const ScheduleGamesModel =
  require("../schedulegames/schedulegames.model")?.default;
const CoachEventModel = require("../coachEvent/coachEvent.model").default;
const logger = require("../../../../app-config/utills/winston.util");
const { DEFAULT_TIMEZONE_OBJECT } = require("../../config/constants");
const { getTimezoneValues } = require("../../helpers/timezone.helper");

const updateEventTimezone = async () => {
  try {
    let allEvents = await EventModel.find({
      isDeleted: false,
      endDate: { $gte: new Date(new Date().toISOString().split("T")[0] + "z") },
    })
      .select(["timezone"])
      .lean();

    for (let event of allEvents) {
      if (event.timezone?.value) {
        let result = await getTimezoneValues(
          event.timezone.value,
          moment.tz(new Date(), DEFAULT_TIMEZONE_OBJECT.value)
        );

        if (result.offset != event.timezone?.offset) {
          //update event
          if (event.timezone?.label) {
            let label = `(GMT${result.gmtOffset})${
              event.timezone?.label?.split(")")[1]
            }`;
            await EventModel.findByIdAndUpdate(event._id, {
              $set: {
                "timezone.label": label,
                "timezone.offset": result.offset,
                "timezone.abbrev": result.abbrev,
              },
            });
          }
        }
      }
    }
  } catch (err) {
    logger.error("cron.handleDaylightCron.updateEventTimezone", err);
  }
};

const updateScheduledGamesTimezone = async () => {
  try {
    let allGames = await ScheduleGamesModel.find({
      date: { $gte: new Date(new Date().toISOString().split("T")[0] + "z") },
    }).select([
      "timezone",
      "date",
      "timestampDate",
      "endTimestamp",
      "startTimestamp",
      "startTime",
      "endTime",
    ]);

    for (let game of allGames) {
      if (game.timezone?.value) {
        //this will return timezone values like offset, abbrev according to current date and game timezone
        let result = await getTimezoneValues(
          game.timezone.value,
          moment.tz(new Date(), DEFAULT_TIMEZONE_OBJECT.value) //passing current date, because of if we pass game future date and future date offset != current date offset, we cant update that till current date offset == game date offset
        ); // this will cause issue if we update timestamp dates before daylight saving starts
        //on mobile end also they are +/- offsets according to current date of selected timezone, not from object we are returning
        if (result.offset != game.timezone?.offset) {
          //update scheduled game timezone and timestamp dates as per new offset

          if (game.timezone?.label) {
            let label = `(GMT${result.gmtOffset})${
              game.timezone?.label?.split(")")[1]
            }`;

            //adjust timestamp dates according to new offset, if changes due to daylight saving
            let step = moment(game.endTime, ["hh:mm a"]).format("HH:mm");
            let startTime = moment(game.startTime, ["hh:mm a"]).format("HH:mm");

            const startTimeConvert =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              startTime +
              ":00 " +
              result.gmtOffset;

            const endTimeConvert =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              step +
              ":00 " +
              result.gmtOffset;

            let changedDate =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              startTime +
              ":00 " +
              result.gmtOffset;

            let timestampDate = new Date(changedDate).toISOString();
            let timeslotTimestamp = new Date(startTimeConvert).toISOString();
            let startTimestamp = timeslotTimestamp;
            let endTimestamp = new Date(endTimeConvert).toISOString();

            if (timestampDate && timeslotTimestamp && endTimestamp) {
              await ScheduleGamesModel.findByIdAndUpdate(game._id, {
                $set: {
                  "timezone.label": label,
                  "timezone.offset": result.offset,
                  "timezone.abbrev": result.abbrev,
                  timestampDate,
                  timeslotTimestamp,
                  endTimestamp,
                  startTimestamp,
                },
              });
            }
          }
        }
      }
    }
  } catch (err) {
    logger.error("cron.handleDaylightCron.updateScheduledGamesTimezone", err);
  }
};

const updateCoachEventsTimezone = async () => {
  try {
    let allGames = await CoachEventModel.find({
      date: { $gte: new Date(new Date().toISOString().split("T")[0] + "z") },
    }).select([
      "timezone",
      "date",
      "timestampDate",
      "endTimestamp",
      "startTimestamp",
      "startTime",
      "endTime",
    ]);

    for (let game of allGames) {
      if (game.timezone?.value) {
        //this will return timezone values like offset, abbrev according to current date and game timezone
        let result = await getTimezoneValues(
          game.timezone.value,
          moment.tz(new Date(), DEFAULT_TIMEZONE_OBJECT.value) //passing current date, because of if we pass game future date and future date offset != current date offset, we cant update that till current date offset == game date offset
        ); // this will cause issue if we update timestamp dates before daylight saving starts
        //on mobile end also they are +/- offsets according to current date of selected timezone, not from object we are returning
        if (result.offset != game.timezone?.offset) {
          //update scheduled game timezone and timestamp dates as per new offset

          if (game.timezone?.label) {
            let label = `(GMT${result.gmtOffset})${
              game.timezone?.label?.split(")")[1]
            }`;

            //adjust timestamp dates according to new offset, if changes due to daylight saving
            let step = moment(game.endTime, ["hh:mm a"]).format("HH:mm");
            let startTime = moment(game.startTime, ["hh:mm a"]).format("HH:mm");

            const startTimeConvert =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              startTime +
              ":00 " +
              result.gmtOffset;

            const endTimeConvert =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              step +
              ":00 " +
              result.gmtOffset;

            let changedDate =
              moment(game.date).format("YYYY-MM-DD") +
              " " +
              startTime +
              ":00 " +
              result.gmtOffset;

            let timestampDate = new Date(changedDate).toISOString();
            let startTimestamp = new Date(startTimeConvert).toISOString();
            let endTimestamp = new Date(endTimeConvert).toISOString();

            if (timestampDate && startTimestamp && endTimestamp) {
              await CoachEventModel.findByIdAndUpdate(game._id, {
                $set: {
                  "timezone.label": label,
                  "timezone.offset": result.offset,
                  "timezone.abbrev": result.abbrev,
                  timestampDate,
                  endTimestamp,
                  startTimestamp,
                  date: timestampDate,
                },
              });
            }
          }
        }
      }
    }
  } catch (err) {
    logger.error("cron.handleDaylightCron.updateCoachEventsTimezone", err);
  }
};

//cron to run each morning at 2:00 a.m
cron.schedule(
  "0 2 * * *",
  () => {
    try {
      logger.info(`Running a job at 02:00 at ${DEFAULT_TIMEZONE_OBJECT.value}`);
      updateEventTimezone();
      updateScheduledGamesTimezone();
      updateCoachEventsTimezone();
    } catch (err) {
      logger.error("cron.handleDaylightCron.schedule", err);
    }
  },
  {
    scheduled: true,
    timezone: DEFAULT_TIMEZONE_OBJECT.value, //scheduled cron at exact 2 am in America/Boise time
  }
);
