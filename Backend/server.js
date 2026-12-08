import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

import { connectDB } from './src/config/db.js';
import { seed } from './src/seed.js';
import User from './src/models/User.js';
import publicRoutes from './src/routes/public.routes.js';
import authRoutes from './src/routes/auth.routes.js';
import privateRoutes from './src/routes/private.routes.js';
import notificationRoutes from './src/routes/notification.routes.js';
import compression from 'compression';
import path from "path";
const app = express();
const server = createServer(app);

// Exact origins, no trailing slash

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://192.168.1.142:5173',
  'http://192.168.1.142:5174',
  process.env.CLIENT_URL,
]
  .filter(Boolean)
  .map((url) => url.trim().replace(/\/+$/, ''));


app.set('trust proxy', 1);


app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      console.error('Blocked CORS Origin:', origin);
      return callback(new Error(`CORS blocked: ${origin}`));
    },
    credentials: true,
  })
);

app.use(
  compression({
    filter: (req, res) =>
      req.originalUrl.includes('/export') ? false : compression.filter(req, res),
  })
);


const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    credentials: true,
  },
});


// Make io available to controllers through req.app.get('io').
app.set('io', io);

io.use(async (socket, next) => {
  try {
    const cookieToken = String(socket.handshake.headers.cookie || "")
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("token="))
      ?.slice("token=".length);
    const token = socket.handshake.auth?.token || cookieToken;
    if (!token) return next(new Error("Authentication required."));

    const decoded = jwt.verify(decodeURIComponent(token), process.env.JWT_SECRET);
    if (!decoded.id) return next(new Error("Authentication required."));

    const user = await User.findById(decoded.id).select("_id").lean();
    if (!user) return next(new Error("Authentication required."));

    socket.data.userId = String(user._id);
    return next();
  } catch {
    return next(new Error("Socket authentication failed."));
  }
});

io.on('connection', (socket) => {
  socket.join(`user:${socket.data.userId}`);
  console.log('Socket connected:', socket.id);

  socket.on('disconnect', () => {
    console.log('Socket disconnected:', socket.id);
  });
});

app.use(express.json());
app.use(cookieParser());

app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
// More specific path first
app.use('/api/private/notifications', notificationRoutes);
app.use('/api/private', privateRoutes);
app.use(
  "/uploads/profiles",
  express.static(path.resolve("uploads/profiles"), {
    dotfiles: "deny",
    index: false,
    setHeaders(res) {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
    },
  })
);
app.use((req, res) =>
  res.status(404).json({ message: 'Route not found' })
);

app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({
    message: err.message || 'Server error',
  });
});



const PORT = process.env.PORT || 7000;

async function startServer() {
  try {
    console.log("STEP 1: Connecting to MongoDB...");
    await connectDB();

    console.log("STEP 2: MongoDB connected successfully.");

    console.log("STEP 3: Running seed...");
    await seed();

    console.log("STEP 4: Seed completed.");

    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Backend running on port ${PORT}`);
    });

  } catch (error) {
    console.error("BACKEND STARTUP ERROR:");
    console.error(error.stack || error);
    process.exit(1);
  }
}

startServer();
