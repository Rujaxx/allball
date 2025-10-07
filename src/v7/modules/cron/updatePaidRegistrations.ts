import cron from "node-cron";
import EventRegistrationModel from "../eventRegistration/eventRegistration.model";
import JobModel from "../eventRegistration/job.model";

/**
 * Every hour check for event registrations that have been paid via Stripe but have not been update
 * 
 * Stripe is used to process credit card and Automated Clearing House (ACH) payments.
 * Sometimes Stripe payments come through while registrations are still being created.  This can lead to
 * a scenario where the event registration record exists but it is not linked to the appropriate Stripe record.
 * To fix this, we will run a cleanup operation on all event registrations created in the last hour to check
 * for Stripe payments and update the registrations if a stripe payment is found.
 */
cron.schedule("0 * * * *", async () => {
  const eventRegistrations = await EventRegistrationModel.find({
    paid: false,
    paymentOption: { $in: [ "credit", "ach" ] },
    createdAt: { $gte: (new Date().getTime() - 3600000) }
  })
    .select(
      "_id" +
      " event" +
      " team"
    )
    .lean();

  if ( eventRegistrations.length === 0 ) {
    return;
  }

  let eventIds = new Set();
  eventRegistrations.forEach(registration => {
    if (registration.event) {
      eventIds.add(registration.event.toString());
    }
  });

  const relatedJobs = await JobModel.find({
    "message.data.object.metadata.event" : { $in: [...eventIds] }
  })
    .select(
      "_id" +
      " message.data.object.metadata.event" +
      " message.data.object.metadata.teams" +
      " createdAt"
    )
    .lean();
  
  let jobsByEvent: any = {};

  relatedJobs.forEach(job => {
    let teamIds : string[] = [];
    try {
      // The "teams" field is a stringified array of team IDs 
      teamIds = JSON.parse(job.message?.data?.object?.metadata?.teams);
    } catch {}
    const jobDetails = {
      _id: job._id,
      event: job.message?.data?.object?.metadata?.event || "",
      teams: teamIds,
      createdAt: job.createdAt
    };
    
    if (!jobDetails.event || jobDetails.teams.length == 0) {
      return;
    }
        
    if (!(jobDetails.event in jobsByEvent)) {
      jobsByEvent[jobDetails.event] = {};
    }
    jobDetails.teams.forEach(teamId => {
      if (
        teamId &&
        !(teamId in jobsByEvent[jobDetails.event])
      ) {
        jobsByEvent[jobDetails.event][teamId] = jobDetails;
      }
    });
  });

  for ( const registration of eventRegistrations ) {
    const eventId = registration.event.toString();
    const teamId = registration.team.toString();
    if (
      eventId in jobsByEvent &&
      teamId in jobsByEvent[eventId]
    ) {
      // This registration has a corresponding job, so both can be marked as "paid"
      const job = jobsByEvent[eventId][teamId];
      
      await EventRegistrationModel.findByIdAndUpdate(
        registration._id,
        {
          $set: {
            paid: true,
            paidDate: job.createdAt,
            status: "paid",
            sendPaymentEmail: true,
            paymentStatus: "paid",
          }
        }
      );
      await JobModel.findByIdAndUpdate(
        job._id,
        {
          $set: {
            status: "complete"
          }
        }
      );
    }
  }
});