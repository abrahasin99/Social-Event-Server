
import express from "express";
import dotenv from "dotenv";
dotenv.config();

import { MongoClient, ObjectId } from "mongodb";
import cors from "cors";
import { createRemoteJWKSet, jwtVerify } from "jose";

const app = express();
app.use(cors());
app.use(express.json());

const port = process.env.PORT || 8000;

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

    return {
      eventCollection,
      subscriberCollection,
      joinCollection,
    };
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
    console.error("Database middleware error:", error);

    res.status(500).json({
      message: "Database connection failed",
    });
  }
});

// ================= JWT MIDDLEWARE =================

// CLIENT_URL must point to your deployed Next.js frontend.
const clientUrl = process.env.CLIENT_URL;

if (!clientUrl) {
  console.error(
    "CLIENT_URL is missing from backend environment variables"
  );
}

const JWKS = clientUrl
  ? createRemoteJWKSet(
      new URL("/api/auth/jwks", clientUrl)
    )
  : null;

// Extract Bearer token
const getBearerToken = (req) => {
  const authHeader = req.headers.authorization;

  if (!authHeader) return null;

  const [scheme, token] = authHeader.trim().split(/\s+/);

  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
};

// Verify JWT
const verifyToken = async (req, res, next) => {
  const token = getBearerToken(req);

  if (!token) {
    return res.status(401).json({
      message: "Missing or invalid Authorization Bearer token",
    });
  }

  if (!JWKS) {
    return res.status(500).json({
      message: "Authentication server URL is not configured",
    });
  }

  try {
    const { payload } = await jwtVerify(token, JWKS);

    if (!payload.sub) {
      return res.status(401).json({
        message: "Invalid token: user ID is missing",
      });
    }

    req.user = payload;

    next();
  } catch (error) {
    console.error("JWT verification failed:", {
      code: error.code,
      message: error.message,
    });

    return res.status(401).json({
      message: "Invalid or expired authentication token",
    });
  }
};

// Optional authentication
const optionalAuth = async (req, res, next) => {
  const token = getBearerToken(req);

  if (!token || !JWKS) {
    return next();
  }

  try {
    const { payload } = await jwtVerify(token, JWKS);
    req.user = payload;
  } catch (error) {
    console.error(
      "Optional JWT verification failed:",
      error.message
    );
  }

  next();
};

// ================= ROUTES =================

// ---------- HOME ----------

app.get("/", (req, res) => {
  res.send(
    "Social Development Event Platform API is running..."
  );
});

// ================= EVENTS =================

// ---------- CREATE EVENT ----------
// Protected route

app.post("/events", verifyToken, async (req, res) => {
  try {
    const data = req.body;

    // Validate required fields
    if (
      !data.title?.trim() ||
      !data.description?.trim() ||
      !data.category?.trim() ||
      !data.location?.trim() ||
      !data.date
    ) {
      return res.status(400).send({
        message: "Missing required fields",
      });
    }

    // Validate date
    const eventDate = new Date(data.date);

    if (Number.isNaN(eventDate.getTime())) {
      return res.status(400).send({
        message: "Invalid event date",
      });
    }

    // Validate capacity
    const capacity =
      data.capacity === null ||
      data.capacity === undefined ||
      data.capacity === ""
        ? null
        : Number(data.capacity);

    if (
      capacity !== null &&
      (!Number.isInteger(capacity) || capacity < 1)
    ) {
      return res.status(400).send({
        message: "Capacity must be a positive integer",
      });
    }

    // MongoDB document
    const eventDoc = {
      title: data.title.trim(),
      description: data.description.trim(),

      // Category is now stored in MongoDB
      category: data.category.trim(),

      location: data.location.trim(),
      area: data.area?.trim() || "",
      city: data.city?.trim() || "",

      date: eventDate,

      imageUrl: data.imageUrl?.trim() || "",
      capacity,

      organizerId: req.user.sub,
      organizerEmail: req.user.email,
      organizerName: req.user.name || "",

      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await eventCollection.insertOne(eventDoc);

    res.status(201).send({
      success: true,
      message: "Event created successfully",
      insertedId: result.insertedId,
      event: {
        ...eventDoc,
        _id: result.insertedId,
      },
    });
  } catch (err) {
    console.error("Create event error:", err);

    res.status(500).send({
      message: "Failed to create event",
      error: err.message,
    });
  }
});

// ---------- GET ALL EVENTS ----------
// Public route with optional ?status=upcoming|past

app.get("/events", optionalAuth, async (req, res) => {
  try {
    const { status } = req.query;
    const now = new Date();

    let filter = {};

    if (status === "upcoming") {
      filter = { date: { $gte: now } };
    } else if (status === "past") {
      filter = { date: { $lt: now } };
    }

    const events = await eventCollection
      .find(filter)
      .sort({ date: status === "past" ? -1 : 1 })
      .toArray();

    // Attach isJoined and joinedCount
    const userEmail = req.user?.email;

    const joins = await joinCollection.find({}).toArray();

    const enriched = events.map((event) => {
      const eventJoins = joins.filter(
        (join) =>
          join.eventId.toString() === event._id.toString()
      );

      return {
        ...event,
        joinedCount: eventJoins.length,
        isJoined: userEmail
          ? eventJoins.some(
              (join) => join.userEmail === userEmail
            )
          : false,
      };
    });

    res.send(enriched);
  } catch (err) {
    console.error("Fetch events error:", err);

    res.status(500).send({
      message: "Failed to fetch events",
      error: err.message,
    });
  }
});

// ---------- GET SINGLE EVENT ----------
// Public route

app.get("/events/:id", optionalAuth, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const eventId = new ObjectId(req.params.id);

    const event = await eventCollection.findOne({
      _id: eventId,
    });

    if (!event) {
      return res.status(404).send({
        message: "Event not found",
      });
    }

    const joins = await joinCollection
      .find({ eventId })
      .toArray();

    res.send({
      ...event,
      joinedCount: joins.length,

      isJoined: req.user?.email
        ? joins.some(
            (join) => join.userEmail === req.user.email
          )
        : false,

      members: joins.map((join) => ({
        email: join.userEmail,
        name: join.userName,
        joinedAt: join.joinedAt,
      })),
    });
  } catch (err) {
    console.error("Fetch single event error:", err);

    res.status(500).send({
      message: "Failed to fetch event",
      error: err.message,
    });
  }
});

// ---------- UPDATE EVENT ----------
// Protected route, owner only

app.put("/events/:id", verifyToken, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const eventId = new ObjectId(req.params.id);

    const event = await eventCollection.findOne({
      _id: eventId,
    });

    if (!event) {
      return res.status(404).send({
        message: "Event not found",
      });
    }

    if (
      event.organizerId !== req.user.sub &&
      event.organizerEmail !== req.user.email
    ) {
      return res.status(403).send({
        message: "You can only edit your own events",
      });
    }

    const updates = { ...req.body };

    // Prevent changing protected fields
    delete updates._id;
    delete updates.organizerId;
    delete updates.organizerEmail;
    delete updates.organizerName;
    delete updates.createdAt;

    // Validate category if provided
    if (
      updates.category !== undefined &&
      (typeof updates.category !== "string" ||
        !updates.category.trim())
    ) {
      return res.status(400).send({
        message: "Invalid event category",
      });
    }

    if (updates.category !== undefined) {
      updates.category = updates.category.trim();
    }

    if (updates.title !== undefined) {
      updates.title = updates.title.trim();
    }

    if (updates.description !== undefined) {
      updates.description = updates.description.trim();
    }

    if (updates.location !== undefined) {
      updates.location = updates.location.trim();
    }

    if (updates.date) {
      const eventDate = new Date(updates.date);

      if (Number.isNaN(eventDate.getTime())) {
        return res.status(400).send({
          message: "Invalid event date",
        });
      }

      updates.date = eventDate;
    }

    if (updates.capacity !== undefined) {
      if (
        updates.capacity === null ||
        updates.capacity === ""
      ) {
        updates.capacity = null;
      } else {
        updates.capacity = Number(updates.capacity);

        if (
          !Number.isInteger(updates.capacity) ||
          updates.capacity < 1
        ) {
          return res.status(400).send({
            message: "Capacity must be a positive integer",
          });
        }
      }
    }

    updates.updatedAt = new Date();

    const result = await eventCollection.updateOne(
      { _id: eventId },
      { $set: updates }
    );

    res.send({
      success: true,
      message: "Event updated successfully",
      result,
    });
  } catch (err) {
    console.error("Update event error:", err);

    res.status(500).send({
      message: "Failed to update event",
      error: err.message,
    });
  }
});

// ---------- DELETE EVENT ----------
// Protected route, owner only

app.delete("/events/:id", verifyToken, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const eventId = new ObjectId(req.params.id);

    const event = await eventCollection.findOne({
      _id: eventId,
    });

    if (!event) {
      return res.status(404).send({
        message: "Event not found",
      });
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
      _id: eventId,
    });

    await joinCollection.deleteMany({
      eventId,
    });

    res.send({
      success: true,
      message: "Event deleted",
    });
  } catch (err) {
    console.error("Delete event error:", err);

    res.status(500).send({
      message: "Failed to delete event",
      error: err.message,
    });
  }
});

// ---------- JOIN EVENT ----------
// Protected route

app.post("/events/:id/join", verifyToken, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

    const eventId = new ObjectId(req.params.id);

    const event = await eventCollection.findOne({
      _id: eventId,
    });

    if (!event) {
      return res.status(404).send({
        message: "Event not found",
      });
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
      const count = await joinCollection.countDocuments({
        eventId,
      });

      if (count >= event.capacity) {
        return res.status(400).send({
          message: "Event is full",
        });
      }
    }

    await joinCollection.insertOne({
      eventId,
      userId: req.user.sub,
      userEmail: req.user.email,
      userName: req.user.name || "",
      joinedAt: new Date(),
    });

    res.send({
      success: true,
      message: "Joined successfully",
    });
  } catch (err) {
    console.error("Join event error:", err);

    res.status(500).send({
      message: "Failed to join event",
      error: err.message,
    });
  }
});

// ---------- LEAVE EVENT ----------
// Protected route

app.delete("/events/:id/join", verifyToken, async (req, res) => {
  try {
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).send({
        message: "Invalid event ID",
      });
    }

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
    console.error("Leave event error:", err);

    res.status(500).send({
      message: "Failed to leave event",
      error: err.message,
    });
  }
});

// ---------- MY EVENTS ----------
// Events created by a user (manage page)

app.get("/my-events/:email", async (req, res) => {
  try {
    const events = await eventCollection
      .find({
        organizerEmail: req.params.email,
      })
      .sort({ createdAt: -1 })
      .toArray();

    res.send(events);
  } catch (err) {
    console.error("Fetch my events error:", err);

    res.status(500).send({
      message: "Failed to fetch your events",
      error: err.message,
    });
  }
});

// ---------- JOINED EVENTS ----------
// Events joined by a user (joined page)

app.get("/joined-events/:email", async (req, res) => {
  try {
    const joins = await joinCollection
      .find({
        userEmail: req.params.email,
      })
      .toArray();

    const eventIds = joins.map((join) => join.eventId);

    if (eventIds.length === 0) {
      return res.send([]);
    }

    const events = await eventCollection
      .find({
        _id: { $in: eventIds },
      })
      .sort({ date: 1 })
      .toArray();

    res.send(events);
  } catch (err) {
    console.error("Fetch joined events error:", err);

    res.status(500).send({
      message: "Failed to fetch joined events",
      error: err.message,
    });
  }
});

// ================= SUBSCRIBERS =================

// ---------- SUBSCRIBE ----------

app.post("/subscribe", async (req, res) => {
  try {
    const { email } = req.body;

    if (
      !email ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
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
    console.error("Subscribe error:", err);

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
