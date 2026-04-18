# SwiftLogix

SwiftLogix is a full-stack delivery tracking dashboard with a live map, real-time driver updates, and PostgreSQL persistence.

The app is split into two parts:

- Frontend: React + Vite dashboard in this folder
- Backend: Express + Socket.IO + Prisma API in [swiftlogix-api](../swiftlogix-api)

## Features

- Live driver map powered by Leaflet and OpenStreetMap
- Real-time socket updates for driver creation and status changes
- Search and status filtering across the fleet
- Driver detail focus and manual status advancement
- Add-driver form connected to the backend API
- PostgreSQL storage via Prisma ORM
- Dockerized local database setup
- Simulated location/status updates for demo purposes

## Tech Stack

- React 19
- Vite
- Leaflet / react-leaflet
- Socket.IO client
- Lucide icons
- Express 5
- Socket.IO server
- Prisma 7
- PostgreSQL 16
- Docker Compose

## Project Structure

- [SwiftLogix/](.) - frontend app
- [swiftlogix-api](../swiftlogix-api) - backend API, Prisma schema, and database config

## Prerequisites

- Node.js 18 or newer
- Docker Desktop or Docker Engine
- npm

## Setup

### 1. Start the database

```bash
cd ../swiftlogix-api
docker compose up -d
```

### 2. Install backend dependencies

```bash
cd ../swiftlogix-api
npm install
```

### 3. Prepare Prisma

```bash
npx prisma generate
npx prisma migrate dev
```

### 4. Start the backend

```bash
npm run dev
```

### 5. Install frontend dependencies

```bash
cd ../SwiftLogix
npm install
```

### 6. Start the frontend

```bash
npm run dev
```

## Environment Variables

### Backend: `swiftlogix-api/.env`

```bash
DATABASE_URL=postgresql://swiftlogix_user:swiftlogix_pass@localhost:5432/swiftlogix?schema=public
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
```

### Frontend: optional Vite env values

```bash
VITE_API_URL=http://localhost:4000
VITE_SOCKET_URL=http://localhost:4000
```

If these are not set, the frontend defaults to `http://localhost:4000`.

## Available Scripts

### Frontend

```bash
npm run dev
npm run build
npm run lint
npm run preview
```

### Backend

```bash
npm run dev
npm start
```

## API Overview

- `GET /health` - health check
- `GET /api/drivers` - list all drivers
- `POST /api/drivers` - create a driver
- `PATCH /api/drivers/:id/status` - update driver status

## Real-Time Events

- `drivers:init` - initial driver list on socket connect
- `driver:created` - broadcast after a new driver is added
- `driver:updated` - broadcast after a manual status update
- `drivers:update` - periodic simulated live updates

## Notes

- The live feed includes simulated movement and status changes every few seconds so the dashboard feels active in demos.
- Default drivers are seeded automatically when the database is empty.
- Prisma Studio is available from the backend folder with `npx prisma studio`.

## Resume Value

This project shows:

- Full-stack React and Node development
- Real-time Socket.IO communication
- PostgreSQL and Prisma data modeling
- Docker-based local infrastructure
- UI state management, filtering, and interactive map behavior

## License

No license has been added yet.
