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

// Get all events (public)
app.get("/events", optionalAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const now = new Date();
    let filter = {};

    if (status === "upcoming") filter = { date: { $gte: now } };
    else if (status === "past") filter = { date: { $lt: now } };

    const events = await eventCollection
      .find(filter)
      .sort({ date: status === "past" ? -1 : 1 })
      .toArray();

    const userEmail = req.user?.email;
    const joins = await joinCollection.find({}).toArray();

    const enriched = events.map((e) => {
      const eventJoins = joins.filter(
        (j) => j.eventId.toString() === e._id.toString()
      );

      return {
        ...e,
        joinedCount: eventJoins.length,
        isJoined: userEmail
          ? eventJoins.some((j) => j.userEmail === userEmail)
          : false,
      };
    });

    res.send(enriched);
  } catch (err) {
    res.status(500).send({
      message: "Failed to fetch events",
      error: err.message,
    });
  }
});

// Get single event (public)
app.get("/events/:id", optionalAuth, async (req, res) => {
  try {
    const event = await eventCollection.findOne({
      _id: new ObjectId(req.params.id),
    });

    if (!event) {
      return res.status(404).send({ message: "Event not found" });
    }

    const joins = await joinCollection
      .find({ eventId: new ObjectId(req.params.id) })
      .toArray();

    res.send({
      ...event,
      joinedCount: joins.length,
      isJoined: req.user?.email
        ? joins.some((j) => j.userEmail === req.user.email)
        : false,
      members: joins.map((j) => ({
        email: j.userEmail,
        name: j.userName,
        joinedAt: j.joinedAt,
      })),
    });
  } catch (err) {
    res.status(500).send({
      message: "Failed to fetch event",
      error: err.message,
    });
  }
});
// Update event (protected, owner only)
app.put("/events/:id", verifyToken, async (req, res) => {
  try {
    const event = await eventCollection.findOne({
      _id: new ObjectId(req.params.id),
    });

    if (!event) {
      return res.status(404).send({ message: "Event not found" });
    }

    if (
      event.organizerId !== req.user.sub &&
      event.organizerEmail !== req.user.email
    ) {
      return res.status(403).send({
        message: "You can only edit your own events",
      });
    }

    const updates = { ...req.body, updatedAt: new Date() };

    if (updates.date) updates.date = new Date(updates.date);

    delete updates._id;
    delete updates.organizerId;
    delete updates.organizerEmail;

    const result = await eventCollection.updateOne(
      { _id: new ObjectId(req.params.id) },
      { $set: updates }
    );

    res.send(result);
  } catch (err) {
    res.status(500).send({
      message: "Failed to update event",
      error: err.message,
    });
  }
});

// Delete event (protected, owner only)
app.delete("/events/:id", verifyToken, async (req, res) => {
  try {
    const event = await eventCollection.findOne({
      _id: new ObjectId(req.params.id),
    });

    if (!event) {
      return res.status(404).send({ message: "Event not found" });
    }

    if (
      event.organizerId !== req.user.sub &&
      event.organizerEmail !== req.user.email
    ) {
      return res.status(403).send({
        message: "You can only delete your own events",
      });
    }

    await eventCollection.deleteOne({
      _id: new ObjectId(req.params.id),
    });

    await joinCollection.deleteMany({
      eventId: new ObjectId(req.params.id),
    });

    res.send({ success: true, message: "Event deleted" });
  } catch (err) {
    res.status(500).send({
      message: "Failed to delete event",
      error: err.message,
    });
  }
});
// Join event (protected)
app.post("/events/:id/join", verifyToken, async (req, res) => {
  try {
    const eventId = new ObjectId(req.params.id);
    const event = await eventCollection.findOne({ _id: eventId });

    if (!event) {
      return res.status(404).send({ message: "Event not found" });
    }

    if (event.organizerEmail === req.user.email) {
      return res.status(400).send({
        message: "You are the organizer of this event",
      });
    }

    const existing = await joinCollection.findOne({
      eventId,
      userEmail: req.user.email,
    });

    if (existing) {
      return res.status(400).send({
        message: "You have already joined this event",
      });
    }

    if (event.capacity) {
      const count = await joinCollection.countDocuments({ eventId });

      if (count >= event.capacity) {
        return res.status(400).send({ message: "Event is full" });
      }
    }

    await joinCollection.insertOne({
      eventId,
      userId: req.user.sub,
      userEmail: req.user.email,
      userName: req.user.name || "",
      joinedAt: new Date(),
    });

    res.send({ success: true, message: "Joined successfully" });
  } catch (err) {
    res.status(500).send({
      message: "Failed to join event",
      error: err.message,
    });
  }
});

// Leave event (protected)
app.delete("/events/:id/join", verifyToken, async (req, res) => {
  try {
    const result = await joinCollection.deleteOne({
      eventId: new ObjectId(req.params.id),
      userEmail: req.user.email,
    });

    res.send({
      success: true,
      message: "Left the event",
      result,
    });
  } catch (err) {
    res.status(500).send({
      message: "Failed to leave event",
      error: err.message,
    });
  }
});
// Events created by a user
app.get("/my-events/:email", async (req, res) => {
  try {
    const events = await eventCollection
      .find({ organizerEmail: req.params.email })
      .sort({ createdAt: -1 })
      .toArray();

    res.send(events);
  } catch (err) {
    res.status(500).send({
      message: "Failed to fetch your events",
      error: err.message,
    });
  }
});

// Events joined by a user
app.get("/joined-events/:email", async (req, res) => {
  try {
    const joins = await joinCollection
      .find({ userEmail: req.params.email })
      .toArray();

    const eventIds = joins.map((j) => j.eventId);

    if (eventIds.length === 0) return res.send([]);

    const events = await eventCollection
      .find({ _id: { $in: eventIds } })
      .sort({ date: 1 })
      .toArray();

    res.send(events);
  } catch (err) {
    res.status(500).send({
      message: "Failed to fetch joined events",
      error: err.message,
    });
  }
});
// ================= SUBSCRIBERS =================

app.post("/subscribe", async (req, res) => {
  try {
    const { email } = req.body;

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).send({
        message: "Valid email is required",
      });
    }

    const normalized = email.toLowerCase();

    const existing = await subscriberCollection.findOne({
      email: normalized,
    });

    if (existing) {
      return res.status(400).send({
        message: "You are already subscribed",
      });
    }

    await subscriberCollection.insertOne({
      email: normalized,
      subscribedAt: new Date(),
    });

    res.send({
      success: true,
      message: "Subscribed successfully",
    });
  } catch (err) {
    res.status(500).send({
      message: "Failed to subscribe",
      error: err.message,
    });
  }
});
// ================= VERCEL EXPORT =================

if (process.env.NODE_ENV !== "production") {
  app.listen(port, () => {
    console.log(`amar server chole ${port}`);
  });
}

export default app;





