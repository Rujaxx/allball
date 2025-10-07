import cron from "node-cron";
import EventModel from "../event/event.model";
import EventRegistrationModel from "../eventRegistration/eventRegistration.model";
import { sendAnnouncement } from "../../helpers/cometChat.helper";

// Every hour check for events starting today at 9:00 AM and send out an announcement for
// new event team names to all teams that have event names different from their team names
cron.schedule("0 * * * *", async () => {
  const events = await getEventsStartingTodayAtNine();
  for (let event of events) {
    await notifyTeamsForEvent(event);
  }
});

const getEventsStartingTodayAtNine = async () => {
  const events = await EventModel.aggregate([
      {
        $addFields: {
          // Compute the current hour in the event's timezone
          currentHourInTZ: {
            $hour: {
              date: "$$NOW",
              timezone: "$timezone.value"
            }
          },
          // Get the current date in the event's timezone in 'YYYY-MM-DD' format
          currentDateInTZ: {
            $dateToString: {
              date: "$$NOW",
              format: "%Y-%m-%d",
              timezone: "$timezone.value"
            }
          },
          // Compute the target date by subtracting 'exposeRegisterTeamsSelection' from '$startDate' in the event's timezone if 'exposeRegisterTeamsSelection' is greater than 1.
          targetDateInTZ: {
            $dateToString: {
              date: {
                $dateSubtract: {
                  startDate: "$startDateTimezone",
                  unit: "day",
                  amount: { 
                    $cond: [
                      { 
                        $gt: [
                          "$exposeRegisterTeamsSelection", 
                          1
                        ]
                      }, 
                      "$exposeRegisterTeamsSelection", 
                      0
                    ]
                  },
                  timezone: "$timezone.value"
                }
              },
              format: "%Y-%m-%d",
              timezone: "$timezone.value"
            }
          }
        }
      },
      {
        $match: {
          // Filter events where the current hour is 9 AM in the event's timezone
          currentHourInTZ: 9,
          // Ensure the current date matches the target date in the event's timezone
          $expr: {
            $eq: ["$currentDateInTZ", "$targetDateInTZ"]
          }
        }
      }
  ]);
  return events;
}

const notifyTeamsForEvent = async (event: { _id: string, name: string }) => {
  const eventRegistrations = await EventRegistrationModel.find({
    event: event._id.toString()
  }).populate({ path: "team", select: ["name"] });
  for (let eventRegistration of eventRegistrations) {
    if (eventRegistration.registeredName !== eventRegistration.team.name) {
      await sendAnnouncement([`psa${eventRegistration.team._id}`], `${event.name} has changed ${eventRegistration.team.name} to be displayed within their event as ${eventRegistration.registeredName}`);
    }
  }
}