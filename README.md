# Maths Mania 2 (School Edition)

Full-stack version of **Maths Mania** featuring Admission No. + PIN student accounts, a hidden URL-only Admin Panel, live Feature Flags, a toggleable Champions Leaderboard, and a SQL database (`@libsql/client`) that runs locally on SQLite and connects to Turso Cloud DB with zero code changes.

## Features
- **Student Sign-In (Admission No. + PIN)**: Per-student progress, stars, daily streaks, unlocked qualifiers, buddies, dark mode, and history.
- **Hidden Admin Portal (`/?admin=1` or `/#admin`)**: No visible admin buttons anywhere in the student interface. Default login: `admin` / `1234`.
- **Admin Dashboard**:
  - **Flags & Rules**: Toggle Leaderboard for students, default sort (`Stars` / `Rank`), default stage & level, self-select onboarding toggle, Standard & Preparatory Advanced qualifier timers, Practice unlock %, Qualifier pass %, Earned-Level Protection, Grandmaster Summit vibe, default Dark Mode, and enabled math worlds.
  - **Students & PINs**: Create single accounts or bulk CSV import, view & change PINs, update stage/level, reset progress, enable/disable, or delete accounts.
  - **Leaderboard**: Sortable by Stars (`★`) or Rank (`Preparatory Advanced` → `Foundational Beginner`).
  - **Security & Backup**: Change admin password, export Class CSV report & full JSON backup.

## Run Locally
```bash
npm install
npm start
```
Open `http://localhost:3000` (Student Portal) or `http://localhost:3000/?admin=1` (Hidden Admin Console).

### Starter Demo Accounts (auto-seeded on first boot)
- **Students**: Adm No. `1001` (Aarav), `1002` (Simran), `1003` (Kabir), `1004` (Meera) — PIN: `1234`
- **Admin** (`/?admin=1`): Username `admin`, Password `1234`

## Switch to Cloud Database (Turso / libSQL) — Zero Code Changes
1. Create a free database at [turso.tech](https://turso.tech) and copy its `libsql://...` URL and Auth Token.
2. Add these Environment Variables in Vercel (or `.env` locally):
   ```env
   DATABASE_URL=libsql://your-db-name.turso.io
   DATABASE_AUTH_TOKEN=your-turso-token
   AUTH_SECRET=a-strong-random-secret
   ```
3. Redeploy — all tables and seed data initialize automatically on first request.
