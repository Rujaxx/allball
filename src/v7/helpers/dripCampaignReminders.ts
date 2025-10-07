
import { sendSms } from "../utils/twilio.util";
import mongoose from "mongoose";
import TeamRoleModel from "../modules/teams/teamRole.model";

export async function getRemindersForTeamEventsCreatedToday() {
    const timeAgo = new Date(new Date().getTime() - 24 * 60 * 60 * 1000);
    const rolesToNotify = await dripCampaignQuery({
        createdAt: { $gte: timeAgo }
    }, "dayEventIsCreated")
    const smsPromises = rolesToNotify.map(role => {
        const message = `Hello ${role.name}! A practice or game has just been scheduled for your team ${role.teamData.name}. Download the All Ball App now to view the schedule

Reply "STOP" to opt out`
        return sendSms(role.mobileNumber, message, "Drip campaign reminder getRemindersForTeamEventsCreatedToday", "getRemindersForTeamEventsCreatedToday")
    })
}

export async function getRemindersForTeamEventsHappeningTomorrow() {
    const timeNext = new Date(new Date().getTime() + 24 * 60 * 60 * 1000);
    const timeAgo = new Date();
    const rolesToNotify = await dripCampaignQuery({
        startTimestamp: {
            $gte: timeAgo,
            $lte: timeNext
        }
    }, "dayPriorToEvent")
    const smsPromises = rolesToNotify.map(role => {
        const message = `Hello ${role.name}! You have a practice or game tomorrow with the ${role.teamData.name}. Download the All Ball App Now to view the schedule.

Reply "STOP" to opt out`
        return sendSms(role.mobileNumber, message, "Drip campaign reminder getRemindersForTeamEventsHappeningTomorrow", "getRemindersForTeamEventsHappeningTomorrow")
    })
}

export async function getRemindersForTeamEventsHappeningYesterday() {
    const timeAgo = new Date(new Date().getTime() - 24 * 60 * 60 * 1000);
    const timeNext = new Date();
    const rolesToNotify = await dripCampaignQuery({
        startTimestamp: {
            $gte: timeAgo,
            $lte: timeNext,
        },
        "eventType": { $nin: ["practice", "activity"]} // Force only games
    }, "dayAfterFirstGame")
    const smsPromises = rolesToNotify.map(role => {
        const message = `Hello ${role.name}! Download the All Ball App Now to view game results from your ${role.teamData.name} team.

Reply "STOP" to opt out`
        return sendSms(role.mobileNumber, message, "Drip campaign reminder getRemindersForTeamEventsHappeningYesterday", "getRemindersForTeamEventsHappeningYesterday")
    })
}

export const dripCampaignQuery = async (filterQuery: mongoose.FilterQuery<any>, dripCampaignName: string) => {
    const teamRolesResponse = await TeamRoleModel.aggregate([
        { $match: {
            [`dripCampaign.${dripCampaignName}`]: false,
            status: "Pending"
        }},

        { $lookup: {
            from: 'user',
            localField: 'mobilePhone',
            foreignField: 'phone',
            as: 'user',
        }},
        { $match: { "user": []}}, // Filter out invites that have a user
        { $lookup: {
            from: 'teams',
            localField: 'teamId',
            foreignField: '_id',
            as: 'teamData',
        }},
        { $unwind: "$teamData" },
        { $lookup: {
            from: 'schedulegames',
            localField: 'teamId',
            foreignField: 'teams.teamid',
            as: 'games',
            pipeline: [
              {
                $match: {
                  ...filterQuery
                }
              },
            ]
        }},
        { $lookup: {
            from: 'coachevents',
            localField: 'teamId',
            foreignField: 'myTeam',
            as: 'coachEvents',
            pipeline: [
              {
                $match: {
                  ...filterQuery
                }
              },
            ]
        }},
    ])
    const teamRoles = teamRolesResponse.filter(tr => {
        return tr.coachEvents?.length > 0 || tr.games?.length > 0
    })

    if (teamRoles.length > 0) {
        const update = await TeamRoleModel.updateMany({
            _id: { $in: teamRoles.map(tr => tr._id) }
        }, {
            $set: {
                [`dripCampaign.${dripCampaignName}`]: true
            }
        })
    }
    return teamRoles
}
