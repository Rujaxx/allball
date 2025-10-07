import UserCalendarEventModel from "./userCalendarEvent.model.js";
import CoachEventInviteModel from "../coachEvent/coachEvent.model.js";
import GameInviteModel from "../coachEvent/gameEventInvitation.model.js";
import mongoose from "mongoose";

export const createUserCalendarEventsForCoachInvites = async (events: string[]) => {
  const coachEventInvites = await CoachEventInviteModel.aggregate([
    {
      $match: {
        coachEvent: {
          $in: events.map((eventId) => new mongoose.Types.ObjectId(eventId)),
        },
        status: "Going",
      },
    },
  ]);
  const calendarEvents = coachEventInvites.map((coachEvent) => {
    return {
      eventId: coachEvent.coachEvent,
      userProfileId: coachEvent.recipient,
    };
  });
  UserCalendarEventModel.insertMany(calendarEvents);
  return;
};

export const createUserCalendarEventsForGameInvites = async (events: string[]) => {
  const gameInvites = await GameInviteModel.aggregate([
    {
      $match: {
        calendarEventId: {
          $in: events.map((eventId) => new mongoose.Types.ObjectId(eventId)),
        },
        status: "Going",
      },
    },
  ]);
  const calendarEvents = gameInvites.map((gameEvent) => {
    return {
      eventId: gameEvent.calendarEventId,
      userProfileId: gameEvent.recipient,
    };
  });
  UserCalendarEventModel.insertMany(calendarEvents);
  return;
};
