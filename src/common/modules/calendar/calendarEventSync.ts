import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { Types } from "mongoose";

const client = new SQSClient({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
  },
});

// this can sync calendars based on either a userProfileId or
// an eventId, which can be a schedulegame or coachevent (not an event event)
export const syncGameDetailsToCalendars = async ({ userProfileId, eventId, teamId }: { userProfileId?: string | Types.ObjectId, eventId?: string | Types.ObjectId, teamId?: string | Types.ObjectId}) => {
  const params = {
    MessageBody: JSON.stringify({ userProfileId, eventId, teamId }),
    QueueUrl: process.env.SQS_GAME_QUEUE_URL,
  };
  const data = await client.send(new SendMessageCommand(params));
  return data;
};

export const syncGamesToCalendar = async (games: string[] | Types.ObjectId[]) => {
  games.forEach((game) => {
    syncGameDetailsToCalendars({ eventId: game });
  });
};

export const syncTeamsToCalendar = async (teamIds: string[] | Types.ObjectId[]) => {
  teamIds.forEach((teamId) => {
    syncGameDetailsToCalendars({ teamId });
  });
}