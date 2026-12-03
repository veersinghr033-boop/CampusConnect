# CampusConnect Backend

Backend REST API for **CampusConnect**, a campus lost-and-found platform built with **Node.js**, **Express**, **MongoDB (Mongoose)**, and **Cloudinary**.

## Features

- **User Accounts & Roles**: Registration and JWT authentication for `student`, `faculty`, and `admin` roles.
- **Lost & Found Reporting**: Report lost or found items with up to 5 images uploaded directly to Cloudinary, item details (`itemName`, `description`, `category`, `location`, `date`, `pickupLocation`, `contactInfo`), and status tracking.
- **Search & Filtering**: Keyword search (`q`/`search`), filter by `reportType` (`lost`/`found`), `category`, `location`, `status`, and date range (`dateFrom`/`dateTo`), with sorting and pagination.
- **Claims Workflow**: Submit ownership claims with proof description and up to 3 proof images (Cloudinary), track submitted claims, or withdraw pending claims.
- **Admin Moderation & Verification**: Admin dashboard stats, verify/approve/reject claims (auto-updates item status and rejects competing pending claims), soft-remove or permanently delete inappropriate listings (cleaning up Cloudinary assets), restore listings, and manage user accounts.

## Project Structure

```
src/
  config/
    env.js            # Environment variables configuration
    db.js             # MongoDB connection & graceful disconnect
    cloudinary.js     # Cloudinary v2 upload & delete helpers
  models/
    User.js           # Student, faculty, and admin accounts
    Item.js           # Lost & found item reports
    Claim.js          # Ownership claims on reported items
  middleware/
    auth.js           # JWT protect, optionalAuth, role authorize
    upload.js         # Multer memory storage & image validation
    errorHandler.js   # ApiError, asyncHandler, 404 & error formatter
  controllers/
    authController.js
    itemController.js
    claimController.js
    adminController.js
  routes/
    authRoutes.js
    itemRoutes.js
    claimRoutes.js
    adminRoutes.js
  scripts/
    seedAdmin.js      # Seed initial admin user
  app.js              # Express app setup
  server.js           # Server bootstrap & graceful shutdown
tests/
  api.test.js         # Automated API & integration tests
```

## Setup

1. Copy `.env.example` to `.env` and fill in your MongoDB URI, JWT secret, and Cloudinary credentials:
   ```bash
   cp .env.example .env
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. (Optional) Seed an admin user:
   ```bash
   npm run seed:admin
   ```

4. Start the server:
   ```bash
   npm run dev   # development with nodemon
   npm start     # production
   ```

5. Run tests:
   ```bash
   npm test
   ```

## API Endpoints

### Health
- `GET /api/health` — Service health and Cloudinary config status

### Auth (`/api/auth`)
- `POST /api/auth/register` — Register (`name`, `email`, `password`, `role` [`student`|`faculty`], `campusId`, `department`, `phone`)
- `POST /api/auth/login` — Login (`email`, `password`) -> returns JWT
- `GET /api/auth/me` — Get current user profile (Bearer token)
- `PATCH /api/auth/me` — Update profile + optional `avatar` file upload (`multipart/form-data`)

### Items (`/api/items`)
- `GET /api/items` — Search & filter items (`q`, `reportType`, `category`, `location`, `status`, `dateFrom`, `dateTo`, `sortBy`, `page`, `limit`)
- `GET /api/items/my` — List current user's reported items with claim counts (Auth)
- `GET /api/items/:id` — Get item details and pending claims count
- `POST /api/items` — Create lost/found report with up to 5 `images` files (`multipart/form-data`, Auth)
- `PATCH /api/items/:id` — Update report, add `images`, or remove by `removePublicIds` (Owner/Admin)
- `PATCH /api/items/:id/status` — Update status (`open`, `claim_pending`, `claimed`, `resolved`) (Owner/Admin)
- `DELETE /api/items/:id` — Delete item report & Cloudinary assets (Owner/Admin)
- `POST /api/items/:itemId/claims` — Submit claim on item with up to 3 `proofImages` (Auth)
- `GET /api/items/:itemId/claims` — View claims for an item (Item Owner/Admin)

### Claims (`/api/claims`)
- `POST /api/claims` — Submit claim (`itemId`, `proofDescription`, `contactPhone`, optional `proofImages`) (Auth)
- `GET /api/claims/my` — Track claims submitted by current user (Auth)
- `PATCH /api/claims/:id/withdraw` — Withdraw own pending claim (Auth)

### Admin (`/api/admin`) — Requires `admin` role
- `GET /api/admin/stats` — Dashboard overview counts
- `GET /api/admin/items` — All item reports including removed listings
- `PATCH /api/admin/items/:id/remove` — Soft-remove inappropriate listing (`reason`)
- `PATCH /api/admin/items/:id/restore` — Restore removed listing
- `DELETE /api/admin/items/:id` — Permanently delete listing & Cloudinary assets
- `GET /api/admin/claims` — View all claims (`status`, `itemId`, pagination)
- `PATCH /api/admin/claims/:id/review` — Verify claim (`decision`: `'approved'` | `'rejected'`, `adminNotes`)
- `GET /api/admin/users` — List users
- `PATCH /api/admin/users/:id` — Activate/deactivate user or change role
