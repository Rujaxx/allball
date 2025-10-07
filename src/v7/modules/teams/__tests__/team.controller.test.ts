import mongoose from "mongoose"
import { Response } from "express"
import {
    mockDbInsertEventAndDivision,
    mockDbInsertTeams,
    mockDbInsertProfile,
} from "../../../../common/testDb/mockDb";
import { ValidatedRequest } from "../../../routes";
import {
    deactivateTeam,
    reactivateTeam
} from "../teamActivation"
import TeamModel from "../team.model"

let conn: any;

beforeAll(async () => {
    conn = await mongoose.connect(`${process.env.MONGO_URI}/test`);
});

afterAll(async () => {
    await conn.connection.db.dropDatabase();
    await mongoose.disconnect();
});

describe("deactivateTeam", () => {
    test("it should be deactivated", async() => {
        const { event, division } = await mockDbInsertEventAndDivision("test");
        const eventId = event._id;
        const divisionId = division._id;
        const teams = await mockDbInsertTeams(1, { eventId, divisionId})
        const team = teams[0]
        const user = await mockDbInsertProfile("test user")
        const mockRequest = {
            user: {
                id: user._id
            },
            params: {
                id: team._id
            }
        } as any as ValidatedRequest
        const mockResponse = {
            send: () => {},
            status: () => {
                return {
                    json: () => {}
                }
            }
        } as any as Response
        await deactivateTeam(mockRequest, mockResponse, () => {})
        const updatedTeam = await TeamModel.findById(team._id)
        expect(updatedTeam.deactivatedAt).not.toBeNull()
        expect(updatedTeam.deactivatedAt).not.toBeUndefined()
        const d = new Date(updatedTeam.deactivatedAt)
        expect(d).toBeInstanceOf(Date)
    })
})

describe("reactivateTeam", () => {
    test("it should be reactivated", async() => {
        const { event, division } = await mockDbInsertEventAndDivision("test");
        const eventId = event._id;
        const divisionId = division._id;
        const teams = await mockDbInsertTeams(1, { eventId, divisionId})
        const team = teams[0]
        const user = await mockDbInsertProfile("test user")
        const mockRequest = {
            user: {
                id: user._id
            },
            params: {
                id: team._id
            }
        } as any as ValidatedRequest
        const mockResponse = {
            send: () => {},
            status: () => {
                return {
                    json: () => {}
                }
            }
        } as any as Response
        await deactivateTeam(mockRequest, mockResponse, () => {})
        await reactivateTeam(mockRequest, mockResponse, () => {})
        const updatedTeam = await TeamModel.findById(team._id)
        expect(updatedTeam.deactivatedAt).toBeUndefined()
    })
})