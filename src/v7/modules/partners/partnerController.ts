import mongoose from "mongoose";

import { ValidatedRequest } from "../../routes";
import { Response, NextFunction } from "express";
import PartnerModel from "./partner.model";
import OrganizationModel from "../organization/organization.model";
import EventModel from "../event/event.model";

import { sendResponse } from "../../helpers/requestHandler.helper";
import validateMongoObjectId from "../../validationSchema/rules/validateMongoObjectId.rule";

import logger from "../../../../app-config/utills/winston.util";

/**
 * @method getOrgPartners
 * @description Returns all the partners that are children of a given organization
 * @returns {Object}
 */
export const getOrgPartners = async (req: ValidatedRequest, res: Response) => {
  try {
    let filter: {
      parentOrgId: String
    } = {
      parentOrgId: ""
    };

    const orgId: String = req?.body?.orgId;
    if (!orgId || typeof orgId !== "string") {
      return sendResponse(res, false, 400, "'orgId' in request body is required and must be a string");
    }
    filter.parentOrgId = orgId;

    const fields: String[] = req?.body?.fields || [];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'fields' in request body must be an array of strings");
    }

    const relatedOrgFields: String[] = req?.body?.relatedOrgFields || [];
    if (!Array.isArray(relatedOrgFields)) {
      return sendResponse(res, false, 400, "'relatedOrgFields' in request body must be an array of strings");
    }

    const partners = await PartnerModel.find(filter)
      .select(fields.length > 0 ? [...fields, "relatedOrgId"] : [])
      .lean();

    // If relatedOrgFields param was provided, query for the requested fields on related orgs as well
    if (relatedOrgFields.length > 0) {
      let relatedOrgIds: any[] = [];
      partners.forEach(partner => {
        if (partner.relatedOrgId) {
          relatedOrgIds.push(partner.relatedOrgId);
        }
      });

      if (relatedOrgIds.length > 0) {
        const relatedOrgs = await OrganizationModel.find({
          _id: {$in: relatedOrgIds}
        })
          .select(relatedOrgFields)
          .lean();

        partners.forEach(partner => {
          if (!partner.relatedOrgId) return;
          const relatedOrg = relatedOrgs.find(org => org._id.toString() === partner.relatedOrgId.toString());
          if (relatedOrg) {
            partner.relatedOrgDetails = relatedOrg;
          }
        });
      }
    }

    return sendResponse(
      res,
      true,
      200,
      "Partners returned",
      partners,
      partners.length
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

/**
 * @method addPartner
 * @description Creates a new partner for an organization
 * @returns {Object}
 */
export const addPartner = async (req: ValidatedRequest, res: Response) => {
  try {
    const parentOrgId: String = req?.body?.parentOrgId;
    if (!parentOrgId || typeof parentOrgId !== "string") {
      return sendResponse(res, false, 400, "'parentOrgId' in request body is required and must be a string");
    }

    const name: String = req?.body?.name;
    if (!name || typeof name !== "string") {
      return sendResponse(res, false, 400, "'name' in request body is required and must be a string");
    }

    const relatedOrgId: String = req?.body?.relatedOrgId ?? "";
    if (typeof relatedOrgId !== "string") {
      return sendResponse(res, false, 400, "'relatedOrgId' in request body must be a string");
    }

    const contactName: String = req?.body?.contactName ?? "";
    if (typeof contactName !== "string") {
      return sendResponse(res, false, 400, "'contactName' in request body must be a string");
    }

    const contactPhone: String = req?.body?.contactPhone ?? "";
    if (typeof contactPhone !== "string") {
      return sendResponse(res, false, 400, "'contactPhone' in request body must be a string");
    }

    const contactEmail: String = req?.body?.contactEmail ?? "";
    if (typeof contactEmail !== "string") {
      return sendResponse(res, false, 400, "'contactEmail' in request body must be a string");
    }

    const contactAddress: String = req?.body?.contactAddress ?? "";
    if (typeof contactAddress !== "string") {
      return sendResponse(res, false, 400, "'contactAddress' in request body must be a string");
    }

    const newPartner = await new PartnerModel({
      parentOrgId: parentOrgId,
      relatedOrgId: relatedOrgId || null,
      name: name,
      contactName: contactName,
      contactPhone: contactPhone,
      contactEmail: contactEmail,
      contactAddress: contactAddress
    });

    const savedPartner = await newPartner.save();

    return sendResponse(
      res,
      true,
      200,
      "Partner added successfully",
      savedPartner
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

/**
 * @method updatePartner
 * @description Updates an existing partner
 * @returns {Object}
 */
export const updatePartner = async (req: ValidatedRequest, res: Response) => {
  try {
    const partnerId: String = req?.body?.partnerId;
    if (!partnerId || typeof partnerId !== "string") {
      return sendResponse(res, false, 400, "'partnerId' in request body is required and must be a string");
    }

    let fieldUpdates: {
      parentOrgId?: string,
      name?: string,
      contactName?: string,
      contactPhone?: string,
      contactEmail?: string,
      contactAddress?: string,
      type?: string,
    } = {};

    if ("orgId" in req.body) {
      if (typeof req.body.orgId !== "string") {
        return sendResponse(res, false, 400, "'orgId' in request body must be a string");
      }
      fieldUpdates.parentOrgId = req.body.orgId;
    }

    if ("name" in req.body) {
      if (typeof req.body.name !== "string") {
        return sendResponse(res, false, 400, "'name' in request body must be a string");
      }
      fieldUpdates.name = req.body.name;
    }

    if ("contactName" in req.body) {
      if (typeof req.body.contactName !== "string") {
        return sendResponse(res, false, 400, "'contactName' in request body must be a string");
      }
      fieldUpdates.contactName = req.body.contactName;
    }

    if ("contactPhone" in req.body) {
      if (typeof req.body.contactPhone !== "string") {
        return sendResponse(res, false, 400, "'contactPhone' in request body must be a string");
      }
      fieldUpdates.contactPhone = req.body.contactPhone;
    }

    if ("contactEmail" in req.body) {
      if (typeof req.body.contactEmail !== "string") {
        return sendResponse(res, false, 400, "'contactEmail' in request body must be a string");
      }
      fieldUpdates.contactEmail = req.body.contactEmail;
    }

    if ("contactAddress" in req.body) {
      if (typeof req.body.contactAddress !== "string") {
        return sendResponse(res, false, 400, "'contactAddress' in request body must be a string");
      }
      fieldUpdates.contactAddress = req.body.contactAddress;
    }

    const updatedPartner = await PartnerModel.findByIdAndUpdate(partnerId, fieldUpdates, { new: true });

    return sendResponse(
      res,
      true,
      200,
      "Partner updated successfully",
      updatedPartner
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

/**
 * @method getPartnerEvents
 * @description Gets events that are either related to the given partner or are active and related to the partner's relatedOrgId
 * @returns {Object}
 */
export const getPartnerEvents = async (req: ValidatedRequest, res: Response) => {
  try {
    const partnerId: String = req?.body?.partnerId;
    if (!partnerId || typeof partnerId !== "string") {
      return sendResponse(res, false, 400, "'partnerId' in request body is required and must be a string");
    }

    let searchDate: String = req?.body?.searchDate;
    if (!searchDate || typeof searchDate !== "string") {
      return sendResponse(res, false, 400, "'searchDate' in request body is required and must be a string formatted 'YYYY-MM-DD'");
    }
    searchDate = new Date(searchDate + "T00:00:00Z").toISOString();
    console.log(searchDate);

    // First, try to get the partner's relatedOrgId
    const partner = await PartnerModel.findById(partnerId)
      .select(["relatedOrgId"])
      .lean();

    if (!partner) {
      return sendResponse(res, false, 400, "Provided 'partnerId' does not match a known partner");
    }

    // Only return requested fields
    const fields: String[] = req?.body?.fields || [
      "_id",
      "name",
      "eventType",
      "startDate",
      "endDate"
    ];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'fields' in request body must be an array of strings");
    }

    // Query for events that are related directly to the partner 
    const partnerEvents = await EventModel.find({
      relatedPartner: new mongoose.Types.ObjectId(partnerId),
      isDeleted: false
    })
      .select([...fields, "relatedEvent"])
      .lean();
    
    // Query for events related to the partner events and extract the related events' invite codes
    const relatedEvents = await EventModel.find({
      _id: {$in: partnerEvents.map(event => event.relatedEvent)}
    })
      .select(["_id", "inviteCode"])
      .lean();

     // Attach related events' invite codes to partner events
    partnerEvents.forEach(partnerEvent => {
      if (partnerEvent.relatedEvent) {
        const relatedEvent = relatedEvents.find(thisEvent => thisEvent._id.toString() === partnerEvent.relatedEvent.toString());
        partnerEvent.relatedEventCode = relatedEvent?.inviteCode || null;
      }
    })

    let eventsRelatedToPartner = [...partnerEvents];

    let eventsRelatedToPartnerOrg: any[] = [];

    // If the partner has a related org, query for events associated with that org
    if (partner.relatedOrgId) {
      // Return active events that have not yet ended and are not related to one of the existing partner events
      const events = await EventModel.find({
        organizationid: partner.relatedOrgId,
        isDeleted: false,
        status: "active",
        endDate: {$gte: searchDate},
        _id: {$nin: eventsRelatedToPartner.map(event => event.relatedEvent)}
      })
        .select(fields)
        .lean();

      eventsRelatedToPartnerOrg = [...events];
    }

    return sendResponse(
      res,
      true,
      200,
      "Related partner events returned",
      {
        partnerEvents: eventsRelatedToPartner,
        partnerOrgEvents: eventsRelatedToPartnerOrg
      },
      eventsRelatedToPartner.length + eventsRelatedToPartnerOrg.length
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};

/**
 * @method getOrgEvents
 * @description Returns events related to the requested organization
 * @returns {Object}
 */
export const getOrgEvents = async (req: ValidatedRequest, res: Response) => {
  try {
    const orgId: String = req?.body?.orgId;
    if (!orgId || typeof orgId !== "string") {
      return sendResponse(res, false, 400, "'orgId' in request body is required and must be a string");
    }

    // Only return requested fields
    const fields: String[] = req?.body?.fields || [
      "_id",
      "name",
      "eventType",
      "startDate",
      "endDate"
    ];
    if (!Array.isArray(fields)) {
      return sendResponse(res, false, 400, "'fields' in request body must be an array of strings");
    }

    // Query for events that are related directly to the organization
    const orgEvents = await EventModel.find({
      organizationid: new mongoose.Types.ObjectId(orgId),
      isDeleted: false
    })
      .select([...fields, "relatedEvent"])
      .lean();
    
    return sendResponse(
      res,
      true,
      200,
      "Related organization events returned",
      orgEvents,
      orgEvents.length
    );
  } catch (error) {
    logger.error(error);
    return sendResponse(res, false, 500, "Something went wrong.", error);
  }
};