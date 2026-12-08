<<<<<<< HEAD
# Online Voting App (Express + JSON file storage)

A simple educational online voting demo. The existing HTML/CSS/JavaScript frontend is served by an Express backend. Data is stored locally in `backend/db.json`; MongoDB is not required.

## Requirements
- Node.js 18 or newer
- npm

## Run locally

1. Open a terminal in the `backend` folder:
   ```bash
   cd backend
   npm install
   npm start
   ```
2. Open **http://localhost:3000**.

The backend serves the frontend and API from the same port. Keep the terminal running while using the app.

## Admin login
The local demo PIN is `1234`. You can change it in `backend/.env` using `ADMIN_PIN=your-new-pin` and restart the server.

## JSON storage
`backend/db.json` stores:
- `election`: voting start and end dates
- `candidates`: candidate details
- `voters`: voter IDs that have already voted
- `votes`: recorded votes

The file is created automatically on first startup if it does not exist. Use the Admin > Reset Demo Election option to reset demo data.

## Main API routes
- `GET /api/health`
- `GET /api/candidates`
- `GET /api/election`
- `POST /api/votes`
- `GET /api/results` (available after voting ends)
- `POST /api/admin/login`
- `GET /api/admin/dashboard`
- `GET /api/admin/results`
- `POST /api/admin/candidates`
- `DELETE /api/admin/candidates/:id`
- `PUT /api/admin/election`
- `POST /api/admin/reset`

Admin routes require the `x-admin-pin` request header.

## Important limitations
This JSON-file backend is for local demos and learning, not real elections or public production deployment. It has no robust identity verification, and simultaneous requests/processes can cause data consistency problems. Do not store real voter personal information in this demo. A production voting system needs a properly designed database, authentication, authorization, auditing, security review, and concurrency protections.

heheheheh
=======
# OnlineVotingApp
An Online Voting System built using HTML, CSS, JavaScript, Node.js, and Express.js. The application provides a simple and user-friendly platform for conducting digital elections, managing candidates, and securely recording votes.

