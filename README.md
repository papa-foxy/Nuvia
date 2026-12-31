# Nuvia

A mobile-first app for tracking meals and workouts, with AI to do most of the typing. Take a photo of your food or describe it, and Nuvia estimates the calories and macros.

Try it here: https://nuvia-ai-fitness.vercel.app

## Features

- Log meals from a photo or a short description
- Log exercise in plain language
- Paste a workout plan and turn it into a routine
- Set calorie and macro targets from your goal
- Get suggestions from an AI coach based on your day
- See daily summaries, streaks and weekly progress
- Install it on your phone as an app (PWA)

If Gemini isn't available, the app uses its own rules to estimate meals and read exercise text. Those results are rougher than the AI ones. Calorie numbers are estimates in both cases, not medical advice.

## Built with

Next.js, React, TypeScript, Tailwind CSS, Supabase (PostgreSQL and login) and the Google Gemini API.

## Run it

```bash
npm install
npm run dev
```

Create a `.env.local` file first:

| Variable | What it's for |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-side account actions. Keep it secret |
| `GEMINI_API_KEY` | AI features |
| `RESEND_API_KEY`, `EMAIL_FROM` | Sending sign-up and password reset codes |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Another way to send those emails |

Run `fitness_app_schema.sql` in the Supabase SQL editor to create the tables. Then open http://localhost:3000.

## Folders

| Path | What it has |
|---|---|
| `src/app/api` | Server routes for AI and login codes |
| `src/components` | Screens and dialogs |
| `src/lib` | Data access, calculators and the training engine |
| `supabase/functions` | Supabase Edge Functions for AI |
| `scripts` | Test scripts for the training engine and text logging |

`NUVIA_SYSTEM_AUDIT.md` explains the system in more detail.
