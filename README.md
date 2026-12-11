# Touchline — Multi-Format Grassroots Football Team Hub

A multi-club, multi-format (`11-a-side`, `9s`, `7s`, `6s`, `5s`) Progressive Web App built with **Next.js (App Router) + TypeScript + Tailwind CSS + Prisma ORM**.

## Local Development

```bash
npm install
npm run db:setup
npm run dev
```

Open `http://localhost:3000`.

### Demo Accounts (Seeded)
- **Manager (`11s` & `5s`)**: `manager@oakwoodfc.co.uk` / `password123`
- **Claimed Player**: `player@oakwoodfc.co.uk` / `password123`
- **Sample WhatsApp Claim Link**: `http://localhost:3000/join/oakwood-11s-join`

## Architecture & Engineering Rules
1. **Integer Pence Currency (`Int`)**: Every monetary column and calculation (`amountPence`, `starterFeePence`, `defaultPitchCostPence`, etc.) uses exact integer pence — never floats or decimals.
2. **Position-Aware Match Stats**: `AppearanceStat` stores finalized `startingSlot` (`GK`, `CB`, `CM`, `ST`, etc.) and `positionGroup` (`GK`, `DEF`, `MID`, `FWD`), plus direct relation to `LedgerEntry` for automatic match-fee voiding/reassignment when swapping a matchday no-show.
3. **Vercel + Supabase PostgreSQL Ready**: `prisma/schema.prisma` uses 100% portable Prisma types and enums. To deploy to Vercel with Supabase Postgres:
   - Change `provider = "sqlite"` to `provider = "postgresql"` in `prisma/schema.prisma`.
   - Set `DATABASE_URL` in Vercel to your Supabase Postgres connection string.
