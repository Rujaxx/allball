import { MongoMemoryServer } from 'mongodb-memory-server';
import * as mongoose from 'mongoose';

export async function setup() {
    console.log("SETUP")
    // it's needed in global space, because we don't want to create a new instance every test-suite
    const instance = await MongoMemoryServer.create();
    const uri = instance.getUri();
    (global as any).__MONGOINSTANCE = instance;
    process.env.MONGO_URI = uri.slice(0, uri.lastIndexOf('/'));
    // The following is to make sure the database is clean before an test starts
    const conn = await mongoose.connect(`${process.env.MONGO_URI}/test`);
    await conn.connection.db.dropDatabase();
    await mongoose.disconnect();
};


export async function teardown() {
    const instance: MongoMemoryServer = (global as any).__MONGOINSTANCE;
    await instance.stop();
};