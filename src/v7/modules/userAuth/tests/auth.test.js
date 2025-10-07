const supertest = require("supertest");
let app;
const {
  initDatabase,
  clearDatabase,
} = require("../../../../common/testDb/db.init");
const { Types } = require("mongoose");

describe("Authentication", () => {
  let mongoDbUrl = "";
  let dbName = "";
  const apiVersion = "/api/v7";

  beforeAll(async () => {
    // try {
    //   const dbSetup = await initDatabase();
    //   if (!dbSetup || !dbSetup.mongoDbUrl || !dbSetup.dbName) {
    //     console.error(
    //       "MongoDB URL or DB name not available. Cancelling tests."
    //     );
    //     return; // Cancelling further execution of beforeAll and tests.
    //   }
    //   mongoDbUrl = dbSetup.mongoDbUrl;
    //   dbName = dbSetup.dbName;
    //   app = require("../../../../../index"); //App should be import here otherwise It'll not use new Database.
    // } catch (error) {
    //   console.error("Error setting up test environment:", error);
    // }
  });

  afterAll(async () => {
    try {
      await clearDatabase(mongoDbUrl, dbName);
    } catch (error) {
      console.error("Error deleting test database:", error);
    }
  });

  test("GET /health should return status 200", async () => {
    // const response = await supertest(app).get("/health");

    // expect(response.status).toBe(200);
    // expect(response.body).toEqual({
    //   status: true,
    //   statusCode: 200,
    //   statusMessage: "Alive!!!",
    // });
  });

  // Test for register API
  test("E2E: Register", async () => {
    // const data = {
    //   firstName: "Amit",
    //   lastName: "Thakur",
    //   email: "amit-allball-test@yopmail.com",
    //   phone: "",
    //   phoneVerified: true,
    //   address: "Ahmednagar",
    //   city: "Ahmednagar",
    //   state: "Maharashtra",
    //   zip: "414004",
    //   password: "Test@123",
    //   repeat_password: "Test@123",
    //   loginType: "email",
    // };

    // const response = await supertest(app)
    //   .post(`${apiVersion}/auth/register`)
    //   .send(data);
    // expect(response.body.status).toBeTruthy();
    // expect(response.body.statusCode).toEqual(200);
    // expect(response.body.data.token).toBeDefined();
    // expect(typeof response.body.data.token).toBe("string");
    // expect(response.body.data.refreshToken).toBeDefined();
    // expect(typeof response.body.data.refreshToken).toBe("string");
    // expect(Types.ObjectId.isValid(response.body.data.user._id)).toBeTruthy();
    // expect(response.body.data.user.firstName).toMatch(
    //   new RegExp(data.firstName, "i")
    // );
    // expect(response.body.data.user.lastName).toMatch(
    //   new RegExp(data.lastName, "i")
    // );
  }, 1000000000);
});
