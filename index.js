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

  // ================= JWT MIDDLEWARE =================

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).send({ msg: "Unauthorized!" });
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).send({ msg: "Unauthorized!" });
  }

  const JWKS = createRemoteJWKSet(
    new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
  );

  try {
    const { payload } = await jwtVerify(token, JWKS);
    req.user = payload;
    next();
  } catch (error) {
    return res.status(401).send({ msg: "Invalid token!" });
  }
};

// Optional auth
const optionalAuth = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) return next();

  const token = authHeader.split(" ")[1];

  if (!token) return next();

  try {
    const JWKS = createRemoteJWKSet(
      new URL(`${process.env.CLIENT_URL}/api/auth/jwks`)
    );

    const { payload } = await jwtVerify(token, JWKS);
    req.user = payload;
  } catch {
    // Ignore invalid token
  }

  next();
};

// ================= ROUTES =================

app.get("/", (req, res) => {
  res.send("Social Development Event Platform API is running...");
});

// Create event (protected)
app.post("/events", verifyToken, async (req, res) => {
  try {
    const data = req.body;

    if (!data.title || !data.description || !data.location || !data.date) {
      return res.status(400).send({ message: "Missing required fields" });
    }

    const eventDoc = {
      title: data.title,
      description: data.description,
      location: data.location,
      area: data.area || "",
      city: data.city || "",
      date: new Date(data.date),
      imageUrl: data.imageUrl || "",
      capacity: data.capacity || null,
      organizerId: req.user.sub,
      organizerEmail: req.user.email,
      organizerName: req.user.name || "",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await eventCollection.insertOne(eventDoc);
    res.status(201).send(result);
  } catch (err) {
    res.status(500).send({
      message: "Failed to create event",
      error: err.message,
    });
  }
});

});

export default app;