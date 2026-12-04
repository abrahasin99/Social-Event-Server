import express from "express";
import dotenv from "dotenv";
import { MongoClient, ObjectId } from "mongodb";
import cors from "cors";
import { createRemoteJWKSet, jwtVerify } from "jose";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const port = process.env.PORT || 8000;

if (process.env.NODE_ENV !== "production") {
  app.listen(port, () => {
    console.log(`amar server chole ${port}`);
  });
}

const client = new MongoClient(process.env.MONGODB_URI);

let eventCollection;
let subscriberCollection;
let joinCollection;

// ================= DATABASE =================
async function connectToMongoDB() {
  try {
    if (!eventCollection) {
      await client.connect();
      console.log("You successfully connected to MongoDB!");

      const db = client.db("socialservice");

      eventCollection = db.collection("events");
      subscriberCollection = db.collection("subscribers");
      joinCollection = db.collection("joins");

      // Indexes
      await eventCollection.createIndex({ date: 1 });
      await eventCollection.createIndex({ organizerEmail: 1 });

      await joinCollection.createIndex(
        { eventId: 1, userEmail: 1 },
        { unique: true }
      );

      await subscriberCollection.createIndex(
        { email: 1 },
        { unique: true }
      );
    }

    return { eventCollection, subscriberCollection, joinCollection };
  } catch (err) {
    console.error("MongoDB Connection Error:", err);
    throw err;
  }
}

// Ensure DB is connected before every request
app.use(async (req, res, next) => {
  try {
    await connectToMongoDB();
    next();
  } catch (error) {
    res.status(500).json({ error: "Database connection failed" });
  }
});

export default app;