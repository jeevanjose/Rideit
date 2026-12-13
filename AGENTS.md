# RideMate AI project requirements

**Tagline** Share the Ride. Split the Cost. Travel Smarter.

This is a solo 15-hour Agentic AI hackathon project for intercity carpooling. Verified drivers publish trips with empty seats. Passengers find affordable rides, including intermediate pickups. Fuel and toll expenses are shared fairly.

## Architecture

- Private npm workspaces monorepo.
- Expo, React Native, TypeScript, and Expo Router for responsive web, Android, and iOS. Use React Native StyleSheet and Expo vector icons.
- Ride Search, Live Trip Tracker, and Driver Wallet micro frontends and a shared UI component package.
- Dedicated Node.js and Express TypeScript backend for frontend with REST APIs and Socket.IO.
- Supabase PostgreSQL, MongoDB Atlas, and Redis for caching and Redis Streams.
- Google Gemini API with function calling.

## Product scope

- User authentication and separate driver and passenger dashboards.
- Ride publishing, ride search, intermediate pickup matching, and seat reservation.
- Automatic fuel and toll splitting and a driver wallet.
- Live trip tracking, SOS alerts, safe arrival confirmation, and route deviation detection.
- AI travel assistant and admin monitoring dashboard.
- Booking event streaming and change data capture.

## Development rules

- Keep implementation simple and reliable for one developer. Prioritize end-to-end workflows.
- Use the current compatible Expo SDK and dependencies. Initial setup must work without Docker.
- Never hardcode passwords or private API keys. Maintain .env.example and .gitignore.
- Use realistic Indian sample data, Indian rupees, and Kerala city names.
- Clearly label simulated payments and verification. Never create fake monitoring statistics.
- Preserve working functionality and run appropriate checks after each phase.
- Explain manual steps in simple language. Obtain approval before publishing anything externally.
- Keep the initial task limited to workspace setup, the welcome screen, the health endpoint, and verification.
- Track implementation and all ten 10-mark evaluation areas in PROGRESS.md.

