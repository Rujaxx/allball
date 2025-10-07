import { sendAnnouncement } from "./cometChat.helper";
import TeamModel from "../modules/teams/team.model";
import moment from "moment";

/**
 * @description Sends an announcement to the "psa" chat channel for a team if the team's event name has changed and the event has started
 */
export const sendNameAnnouncement = async (
    checkEvent: {
        startDateTimezone: string,
        exposeRegisterTeamsSelection: number,
        status: string,
        name: string
    }, 
    teamId: string, 
    eventTeamName: string 
) => {
    let eventDisplayDate = moment(checkEvent.startDateTimezone);
    if (checkEvent.exposeRegisterTeamsSelection > 1) {
        // event.exposeRegisterTeamsSelection has a number of options that will do different things to the visibility of teams
        //  - 0 - "Immediately" on the front-end - team registration changes should show to users immediately regardless of event start
        //  - 1 - "First day of the event" - changes should show up on the event start date or after
        //  - 3 - "3 days prior to event start" - changes should show up 3 days before the event start date or after
        //  - 5 - "5 days prior to event start" - changes should show up 5 days before the event start date or after
        //  - 10 - "10 days prior to event start" - changes should show up 10 days before the event start date or after
        eventDisplayDate.subtract(checkEvent.exposeRegisterTeamsSelection, "days");
    }
    const now = moment();
    if (
        eventTeamName && 
        checkEvent.status === "active" && 
        (checkEvent.exposeRegisterTeamsSelection === 0 || eventDisplayDate < now )
    ) {
        const team = await TeamModel.findById(teamId);
        if (team.name !== eventTeamName) {
          sendAnnouncement([`psa${teamId}`], `${checkEvent.name} has changed ${team.name} to be displayed within their event as ${eventTeamName}`);
        }
    }
};