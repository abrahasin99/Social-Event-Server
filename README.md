# GoodGround Backend 🌱

The backend API for **GoodGround** — a community-driven platform that brings people together to organize local initiatives, participate in social activities, and make a positive impact.

## 🌐 Live Project

- **Frontend:** https://good-ground-frontend.vercel.app/
- **Backend:** Express.js REST API

## ✨ Features

- **Event Management:** Create, retrieve, update, and delete community events.
- **Event Participation:** Join or leave community events.
- **My Events:** Retrieve events created by a specific user.
- **Joined Events:** Track events that users have joined.
- **Newsletter Subscription:** Subscribe users to community updates.
- **Authentication & Authorization:** Verify authenticated requests using Better Auth JWT.
- **Secure API:** Validate JWT tokens using the Better Auth JWKS endpoint.

## 🛠️ Technologies Used

- Node.js
- Express.js
- MongoDB Atlas
- MongoDB Native Driver
- JOSE
- Better Auth (JWT / JWKS)
- JSON Web Tokens (JWT)
- CORS
- dotenv

## 📁 Project Structure

```text
backend/
├── index.js
├── .env
├── .gitignore
├── package.json
└── package-lock.json
```

## ⚙️ Installation & Setup

### 1. Clone the repository

```bash
git clone YOUR_BACKEND_REPOSITORY_URL
```

### 2. Navigate to the project directory

```bash
cd backend
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the root directory.

```env
PORT=8000
MONGODB_URI=your_mongodb_connection_string
CLIENT_URL=https://good-ground-frontend.vercel.app
```

For local development:

```env
CLIENT_URL=http://localhost:3000
```

### 5. Start the development server

```bash
node index.js
```

The backend server will run at:

```text
http://localhost:8000
```

## 🔗 API Endpoints

### Events

| Method | Endpoint | Description |
|---|---|---|
| GET | `/events` | Retrieve all events |
| POST | `/events` | Create a new event |
| GET | `/events/:id` | Retrieve a specific event |
| PUT | `/events/:id` | Update an event |
| DELETE | `/events/:id` | Delete an event |

### Event Participation

| Method | Endpoint | Description |
|---|---|---|
| POST | `/events/:id/join` | Join an event |
| DELETE | `/events/:id/join` | Leave an event |

### User Events

| Method | Endpoint | Description |
|---|---|---|
| GET | `/my-events/:email` | Retrieve events created by a user |
| GET | `/joined-events/:email` | Retrieve events joined by a user |

### Newsletter

| Method | Endpoint | Description |
|---|---|---|
| POST | `/subscribe` | Subscribe to community updates |

## 🔐 Authentication

GoodGround uses **Better Auth** on the frontend for user authentication.

The backend verifies authenticated requests using JWT tokens.

Authentication flow:

1. Users sign in through Better Auth.
2. The frontend retrieves the authentication JWT.
3. The JWT is sent to the backend through the Authorization header.
4. The backend verifies the token using the frontend's JWKS endpoint.
5. Authorized requests are processed by the API.

Example request header:

```http
Authorization: Bearer YOUR_JWT_TOKEN
```

JWKS endpoint:

```text
${CLIENT_URL}/api/auth/jwks
```

The backend uses JOSE to verify JWT signatures and validate authenticated requests.

## 🌍 Deployment

The frontend is deployed on Vercel.

The backend can be deployed separately using a Node.js-compatible hosting platform.

Configure the following environment variables in your backend hosting provider:

- `PORT`
- `MONGODB_URI`
- `CLIENT_URL`

Make sure `CLIENT_URL` points to the deployed frontend URL so the backend can access the correct JWKS endpoint.

## 🔒 Security

- Environment variables are used for sensitive configuration.
- MongoDB credentials are kept out of source control.
- Protected API routes require valid authentication tokens.
- JWT signatures are verified using the Better Auth JWKS endpoint.
- CORS is configured for frontend-backend communication.

## 🤝 Related Project

**GoodGround — Make Local Change Happen**

A platform built to encourage community participation, support local initiatives, and turn good intentions into meaningful action.

---

**Built with ❤️ for stronger communities.**
