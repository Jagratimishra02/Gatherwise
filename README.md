# Gatherwise – AI-Powered Event Management Platform

Full-stack Event Management System built for the Wipro COE .NET Capstone.
It replaces Excel/e-mail/Teams based registrations with a secure web application.

*Live demo:* [https://gatherwise-jagrati-fsh5hrh5e7hdc4g5.centralindia-01.azurewebsites.net](https://gatherwise-jagrati-fsh5hrh5e7hdc4g5.centralindia-01.azurewebsites.net) &nbsp;|&nbsp; *Swagger:* [/swagger](https://gatherwise-jagrati-fsh5hrh5e7hdc4g5.centralindia-01.azurewebsites.net/swagger)

## ✨ AI features (what makes Gatherwise different)

| Feature | Who | Endpoint |
|---|---|---|
| **Gatherwise AI chat assistant** – floating chatbot that answers questions about upcoming events, seats left and recommendations, grounded only in published events | Everyone | `POST /api/ai/chat` |
| **Write with AI** – generates an event description from the title/venue inside the event form | Organiser, SuperAdmin | `POST /api/ai/describe` |
| **AI insights** – plain-English summary of report numbers (what is going well, what needs attention, one action) | Organiser, SuperAdmin | `GET /api/ai/insights` |

Design notes
- LLM: **Google Gemini** (free tier) behind an `ILlmClient` interface, so the provider can be swapped or faked in tests.
- **Offline fallback:** if no API key is set or the call fails, a rule-based answer is returned (`source: "offline"`), so the demo never breaks.
- **Safe by design:** only *published* events are sent to the model (drafts never leak); user input is length-limited; model output is rendered with `textContent` (no HTML injection); `/api/ai/*` is rate-limited (20 req/min); the API key lives only in server config / Azure App Settings.
- Get a free key at https://aistudio.google.com/apikey and set `Ai__ApiKey` (locally: `dotnet user-secrets` or an environment variable; on Azure: App Settings).

## Problems solved

| Problem at Gatherwise Pvt Ltd | How the system solves it |
|---|---|
| Duplicate registrations | Unique DB index on `(EventId, UserId)` + service-level check |
| No seat / capacity control | Capacity checked inside a *serializable* transaction on every booking |
| No secure login or roles | JWT authentication, BCrypt password hashing, 3 roles |
| Hard to track participants / reports | Organiser dashboard, participant lists, CSV export |

## Features

**Roles**

| Role | Can do |
|---|---|
| **Participant** | Browse published events, book a seat, cancel, view booking history |
| **Event Organiser** | Create / edit / publish / cancel / delete *own* events, see participants (+CSV), view reports for own events |
| **Super Admin** | Everything an organiser can do for *all* events, plus manage users (change role, enable/disable) and see global reports |

**Business rules**
- Only `Published` events with a future start time can be booked.
- A user cannot book the same event twice; a cancelled booking can be re-booked (same row is re-activated).
- A booking is rejected when `confirmed bookings >= capacity`; cancelling frees the seat.
- Capacity cannot be reduced below the number of confirmed bookings.
- Cancelling an event cancels all of its confirmed bookings. Events with bookings cannot be deleted.
- Organisers can only touch their own events; Super Admin can touch all.
- Disabled users cannot log in. Self-registration is only for Participant / Organiser.

## Tech stack

- **Backend:** ASP.NET Core 8 Web API, Entity Framework Core 8
- **Database:** SQLite for local development, Azure SQL (SQL Server) in the cloud (switch with one setting)
- **Auth:** JWT Bearer + role-based authorization, BCrypt hashing
- **Frontend:** lightweight single-page UI (`wwwroot`, plain HTML/CSS/JS) served by the same app
- **AI:** Google Gemini (REST) with an offline rule-based fallback
- **Docs:** Swagger UI with a Bearer “Authorize” button
- **Tests:** xUnit (service layer against an in-memory SQLite database)
- **CI/CD:** GitHub Actions -> Azure App Service

## Architecture

```
Browser (wwwroot SPA) ──HTTP/JSON──▶ Controllers ──▶ Services ──▶ AppDbContext (EF Core) ──▶ SQLite / Azure SQL
                                      (thin, auth)   (business rules)
```

```
src/Gatherwise.Api
  Controllers/   Auth, Events, Bookings, Reports, Users   (HTTP + authorization only)
  Services/      Auth, Token, Event, Booking, Report, UserAdmin  (all business rules)
  Models/        User, Event, Booking, enums, Roles
  DTOs/          request / response contracts (entities are never exposed)
  Data/          AppDbContext, DbSeeder (demo data)
  Services/Ai/   ILlmClient, GeminiLlmClient, AiAssistantService  (chat, description writer, insights)
  Middleware/    ExceptionMiddleware  -> consistent { "error": "..." } responses
  wwwroot/       index.html, app.js, styles.css
tests/Gatherwise.Tests   xUnit tests
.github/workflows/ci-cd.yml   build -> test -> publish -> deploy
```

## Run locally

Prerequisite: [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0)

```bash
dotnet restore
dotnet run --project src/Gatherwise.Api
```

Open the URL printed in the console (e.g. `http://localhost:5000`). The SQLite database and demo data are created automatically on first start.

**Demo accounts**

| Role | Email | Password |
|---|---|---|
| Super Admin | admin@gatherwise.com | Admin@123 |
| Organiser | organiser@gatherwise.com | Org@123 |
| Participant | participant@gatherwise.com | Part@123 |

Run the tests: `dotnet test`

> To reset local data, stop the app and delete `gatherwise.db` in `src/Gatherwise.Api`.

## API overview

All endpoints are under `/api`. Errors are returned as `{ "error": "message" }`.

| Method | Endpoint | Access |
|---|---|---|
| POST | `/auth/register`, `/auth/login` | Public |
| GET | `/auth/me` | Logged in |
| GET | `/events?search=` | Public (published, upcoming) |
| GET | `/events/{id}` | Public if published, otherwise owner/admin |
| GET | `/events/manage` | Organiser, SuperAdmin |
| POST | `/events` | Organiser, SuperAdmin |
| PUT | `/events/{id}` | Owner organiser, SuperAdmin |
| POST | `/events/{id}/publish` | Owner organiser, SuperAdmin |
| POST | `/events/{id}/cancel` | Owner organiser, SuperAdmin |
| DELETE | `/events/{id}` | Owner organiser, SuperAdmin |
| POST | `/bookings` | Participant |
| DELETE | `/bookings/{id}` | Booking owner (or SuperAdmin) |
| GET | `/bookings/my` | Logged in |
| GET | `/reports/summary` | Organiser (own), SuperAdmin (all) |
| GET | `/reports/events/{id}/participants` (+ `/export` for CSV) | Owner organiser, SuperAdmin |
| GET | `/users` | SuperAdmin |
| PUT | `/users/{id}/role`, `/users/{id}/active` | SuperAdmin |

## Configuration

| Setting (env var form) | Purpose | Default |
|---|---|---|
| `Database__Provider` | `Sqlite` or `SqlServer` | `Sqlite` |
| `ConnectionStrings__Default` | DB connection string | `Data Source=gatherwise.db` |
| `Jwt__Key` | JWT signing secret (**min 32 chars, change in production**) | dev key in `appsettings.json` |
| `Jwt__Issuer`, `Jwt__Audience`, `Jwt__ExpiryMinutes` | Token settings | see `appsettings.json` |
| `Ai__ApiKey` | Gemini API key (optional – offline fallback is used when empty) | empty |
| `Ai__Model` | Gemini model name | `gemini-2.5-flash` |
| `SeedDemoData` | Create demo users/events on an empty DB | `true` |

## CI/CD (GitHub Actions)

`.github/workflows/ci-cd.yml`

1. **build-and-test** (every push / PR to `main`): restore -> build -> `dotnet test` -> publish -> upload artifact
2. **deploy** (push to `main` only, after tests pass): deploy the artifact to Azure App Service

## Deploy to Azure (free tier)

1. **Resource group + Web App**
   - Azure Portal -> *Create a resource* -> **Web App**
   - Publish: *Code*, Runtime stack: **.NET 8 (LTS)**, OS: **Linux**, Pricing plan: **Free F1**
2. **Database (Azure SQL)**
   - Create an **Azure SQL Database** (use the *free offer* if shown, otherwise the cheapest serverless/Basic tier)
   - SQL server -> *Networking* -> enable **Allow Azure services and resources to access this server**
3. **App settings** (Web App -> *Settings* -> *Environment variables* -> *App settings*)
   - `Database__Provider` = `SqlServer`
   - `ConnectionStrings__Default` = `Server=tcp:<server>.database.windows.net,1433;Initial Catalog=<db>;User ID=<user>;Password=<password>;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;`
   - `Jwt__Key` = any random string of 32+ characters
   - `SeedDemoData` = `true`
   - `Ai__ApiKey` = your Gemini API key (optional)
4. **Publish profile**
   - Web App -> *Settings* -> *Configuration* -> *General settings* -> turn **SCM Basic Auth Publishing Credentials = On** and save
   - Web App *Overview* -> **Download publish profile**
   - GitHub repo -> *Settings* -> *Secrets and variables* -> *Actions* -> new secret **`AZURE_WEBAPP_PUBLISH_PROFILE`** (paste the whole XML)
5. **Workflow name:** edit `AZURE_WEBAPP_NAME` in `.github/workflows/ci-cd.yml` to your Web App name.
6. **Deploy:** push to `main`. Watch the *Actions* tab; when it turns green open `https://<app>.azurewebsites.net`.

The database tables are created automatically on first start.

## Screenshots

Add your screenshots here (login, events, booking, organiser dashboard, reports, GitHub Actions run, Azure portal).
## Screenshots
## Screenshots

| | |
|---|---|
| **Login** | ![Events](docs/screenshots/screenshot-01.png) |
| **AI chat assistant** | ![Chatbot](docs/screenshots/screenshot-02.png) |
| **Events page** | ![Login](docs/screenshots/screenshot-03.png) |
| **Participant: My bookings** | ![My bookings](docs/screenshots/screenshot-04.png) |
| **Organiser: Manage events** | ![Manage events](docs/screenshots/screenshot-05.png) |
| **Write with AI** | ![Write with AI](docs/screenshots/screenshot-06.png) |
| **Participants list** | ![Participants](docs/screenshots/screenshot-07.png) |
| **AI insights (Reports)** | ![AI insights](docs/screenshots/screenshot-08.png) |
| **Admin: Users** | ![Users](docs/screenshots/screenshot-09.png) |
| **Swagger API docs** | ![Swagger](docs/screenshots/screenshot-10.png) |
## Azure deployment

Hosted on **Azure App Service (Linux)** and deployed automatically by **GitHub Actions** on every push to `main`.

| | |
|---|---|
| **Live app on Azure** | ![Live events](docs/screenshots/azure-01-live-events.png) |
| **AI chatbot (live)** | ![Chatbot](docs/screenshots/azure-02-live-chatbot.png) |
| **Participant: My bookings (live)** | ![My bookings](docs/screenshots/azure-03-live-my-bookings.png) |
| **Organiser: Write with AI (live)** | ![Write with AI](docs/screenshots/azure-04-live-write-with-ai.png) |
| **AI insights (live)** | ![AI insights](docs/screenshots/azure-05-live-ai-insights.png) |
| **Azure Web App (Running)** | ![Web App overview](docs/screenshots/azure-06-webapp-overview.png) |
| **Azure resource group** | ![Resource group](docs/screenshots/azure-07-resource-group.png) |
| **GitHub Actions: build, test, deploy** | ![Actions](docs/screenshots/azure-08-github-actions-success.png) |

