const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
require("dotenv").config();
const prisma = require("./prisma");

const app = express();
const server = http.createServer(app);

const allowedStatuses = ["Picked Up", "Out for Delivery", "Delivered"];
const defaultDrivers = [
  {
    id: "drv-001",
    name: "Afiq",
    lat: 3.139,
    lng: 101.6869,
    speed: 35,
    orderId: "ORD-1001",
    status: "Out for Delivery",
  },
  {
    id: "drv-002",
    name: "Siti",
    lat: 3.0738,
    lng: 101.5183,
    speed: 30,
    orderId: "ORD-1002",
    status: "Picked Up",
  },
];

function randomShift() {
  return (Math.random() - 0.5) * 0.002;
}

function randomStatus(current) {
  const idx = allowedStatuses.indexOf(current);
  if (idx === -1 || idx === allowedStatuses.length - 1) return current;
  return Math.random() > 0.8 ? allowedStatuses[idx + 1] : current;
}

function clampNumber(value, fallback) {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function createDriverPayload(payload) {
  const name = String(payload.name || "").trim();
  const orderId = String(payload.orderId || "").trim();
  const status = allowedStatuses.includes(payload.status)
    ? payload.status
    : "Picked Up";

  const baseLat = 3.139;
  const baseLng = 101.6869;
  const lat = clampNumber(payload.lat, baseLat + (Math.random() - 0.5) * 0.06);
  const lng = clampNumber(payload.lng, baseLng + (Math.random() - 0.5) * 0.06);

  if (!name || !orderId) {
    return null;
  }

  return {
    name,
    orderId,
    status,
    lat,
    lng,
    speed: Math.floor(20 + Math.random() * 15),
  };
}

async function seedDefaultDrivers() {
  const count = await prisma.driver.count();

  if (count === 0) {
    await prisma.driver.createMany({
      data: defaultDrivers,
    });
  }
}

async function listDrivers() {
  return prisma.driver.findMany({
    orderBy: {
      createdAt: "asc",
    },
  });
}

const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_ORIGIN || "*",
    methods: ["GET", "POST"],
  },
});

app.use(cors());
app.use(express.json());

app.get("/health", (req, res) => {
  res.json({ status: "ok", service: "swiftlogix-api" });
});

app.get("/api/drivers", async (req, res) => {
  try {
    const drivers = await listDrivers();
    res.json(drivers);
  } catch (error) {
    res.status(500).json({ message: "Failed to fetch drivers" });
  }
});

app.post("/api/drivers", async (req, res) => {
  const createdDriverPayload = createDriverPayload(req.body);

  if (!createdDriverPayload) {
    return res.status(400).json({
      message: "name and orderId are required to create a driver",
    });
  }

  try {
    const createdDriver = await prisma.driver.create({
      data: createdDriverPayload,
    });

    io.emit("driver:created", createdDriver);

    return res.status(201).json(createdDriver);
  } catch (error) {
    return res.status(500).json({ message: "Failed to create driver" });
  }
});

app.patch("/api/drivers/:id/status", async (req, res) => {
  const status = req.body?.status;

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({
      message: "valid status is required",
    });
  }

  try {
    const updatedDriver = await prisma.driver.update({
      where: { id: req.params.id },
      data: { status },
    });

    io.emit("driver:updated", updatedDriver);

    return res.json(updatedDriver);
  } catch (error) {
    return res.status(404).json({ message: "Driver not found" });
  }
});

io.on("connection", (socket) => {
  console.log(`Socket connected: ${socket.id}`);

  listDrivers()
    .then((drivers) => {
      socket.emit("drivers:init", drivers);
    })
    .catch(() => {
      socket.emit("drivers:init", []);
    });

  socket.on("disconnect", () => {
    console.log(`Socket disconnected: ${socket.id}`);
  });
});

setInterval(async () => {
  try {
    const drivers = await listDrivers();
    const updates = [];

    for (const driver of drivers) {
      const nextLat = driver.lat + randomShift();
      const nextLng = driver.lng + randomShift();
      const nextSpeed = Math.floor(25 + Math.random() * 20);
      const nextStatus = randomStatus(driver.status);

      const updated = await prisma.driver.update({
        where: { id: driver.id },
        data: {
          lat: nextLat,
          lng: nextLng,
          speed: nextSpeed,
          status: nextStatus,
        },
      });

      updates.push({
        id: updated.id,
        lat: updated.lat,
        lng: updated.lng,
        speed: updated.speed,
        status: updated.status,
        orderId: updated.orderId,
        timestamp: Date.now(),
      });
    }

    io.emit("drivers:update", updates);
  } catch (error) {
    console.error("Failed to process live updates", error.message);
  }
}, 3000);

const PORT = process.env.PORT || 4000;

seedDefaultDrivers()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`API + Socket server running at http://localhost:${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to initialize database", error.message);
    process.exit(1);
  });
