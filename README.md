# MediTrack

MediTrack is a full-stack medicine discovery and pharmacy inventory platform. It helps users search nearby medicine prices and helps pharmacy owners manage their own medicine catalog securely.

## Project Overview

MediTrack solves two core workflows:

- **Patient/User workflow**: Search medicines by name, compare price + distance, and get best option recommendations.
- **Pharmacy workflow**: Login as pharmacy, manage owned inventory, and update stock/price from a dashboard.

The platform uses a role-based backend with JWT authentication and ownership checks so pharmacy data remains isolated and secure.

## Features

### Core

- JWT-based authentication (`register`, `login`)
- Role-based authorization (`user`, `pharmacy`)
- Ownership-based medicine CRUD (only creator pharmacy can update/delete)
- Standardized API responses:
  - `success`
  - `message`
  - `data`

### Search & Recommendation

- Medicine search with optional geolocation
- Haversine distance calculation for nearby stores
- Weighted recommendation scoring:
  - price = 70%
  - distance = 30%
- Best option auto-marking in response

### Pharmacy Dashboard

- Protected pharmacy-only dashboard
- Add/Edit/Delete medicines
- My medicines inventory endpoint
- Responsive design for desktop and mobile
- UX enhancements:
  - loading spinners
  - toast notifications
  - empty-state components
  - animated cards

## Architecture

```text
Frontend (Vanilla HTML/CSS/JS)
  - index.html      -> Medicine search UI
  - login.html      -> Auth UI
  - dashboard.html  -> Pharmacy inventory UI

Backend (Node.js + Express)
  - routes/         -> API route definitions
  - controllers/    -> Request handling/business logic
  - middleware/     -> Auth + global error handling
  - models/         -> Mongoose schemas

Database
  - MongoDB (Mongoose ODM)
```

### Backend Layers

- **Models**: `User`, `Medicine`, `Store`
- **Controllers**: Auth and medicine business logic
- **Middleware**:
  - JWT authentication (`authenticateUser`)
  - role guard (`requirePharmacy`)
  - centralized error handling

## Setup Instructions

### 1) Clone and install

```bash
git clone <your-repo-url>
cd meditrack
npm install
```

### 2) Configure environment

Create `.env` in project root:

```env
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=your_secure_jwt_secret
PORT=5000
```

### 3) Run the app

```bash
npm start
```

Server will start on `http://localhost:5000`.

## Screenshots

Add screenshots to a folder like `docs/screenshots` and reference them here.

Example:

```md
![Search Page](docs/screenshots/search-page.png)
![Pharmacy Dashboard](docs/screenshots/dashboard.png)
![Login](docs/screenshots/login.png)
```

Suggested captures:

- User search page with ranked results
- Pharmacy dashboard inventory table
- Add/Edit medicine form
- Mobile responsive layout

## API Documentation

Base URL: `http://localhost:5000/api`

### Response Format

All APIs follow:

```json
{
  "success": true,
  "message": "Human-readable message",
  "data": {}
}
```

### Auth APIs

#### `POST /auth/register`

Create user account.

Request:

```json
{
  "name": "Pharmacy Admin",
  "email": "pharmacy@example.com",
  "password": "secret123",
  "role": "pharmacy"
}
```

#### `POST /auth/login`

Login and receive token + user profile.

Request:

```json
{
  "email": "pharmacy@example.com",
  "password": "secret123"
}
```

### Medicine APIs

#### `GET /medicines`

Public list of medicines.

#### `GET /medicines/search?name=paracetamol&lat=12.90&lng=77.59`

Search medicines and return ranked options with score.

#### `POST /medicines` *(pharmacy only)*

Create medicine under authenticated pharmacy (`createdBy` auto-filled).

#### `GET /medicines/my-medicines` *(pharmacy only)*

Returns medicines owned by authenticated pharmacy.

#### `PUT /medicines/:id` *(owner pharmacy only)*

Update medicine name, stock, and price.

#### `DELETE /medicines/:id` *(owner pharmacy only)*

Delete medicine by ID.

### Authorization Header

For protected endpoints:

```http
Authorization: Bearer <JWT_TOKEN>
```

## Future Enhancements

- Pagination, filtering, and sorting on inventory lists
- Multi-store price editing UI per medicine
- Advanced analytics for pharmacy sales and stock movement
- OTP/email verification and password reset flows
- Docker + CI/CD pipeline for deployment
- Unit/integration test suite with coverage reports
- Admin panel for store onboarding and moderation

## Tech Stack

- Node.js + Express
- MongoDB + Mongoose
- JSON Web Tokens (`jsonwebtoken`)
- Password hashing (`bcryptjs`)
- Vanilla HTML/CSS/JavaScript frontend
