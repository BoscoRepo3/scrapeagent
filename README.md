# ScrapeAgent
<div>
<img src="https://readme-typing-svg.demolab.com/?pause=1&size=50&color=f75c7e&center=True&width=1200&height=120&vCenter=True&lines=ScrapeAgent+AI+Analysis+Agent;Power+By+Terradots" />
</div>

## Project Overview
ScrapeAgent is a tool that collects data for Terradot’s real estate team. It gets information from LinkedIn posts, RSS feeds, and listing databases. It saves that data in the GoldenGai (GG AI) knowledge engine and the Terratone map app. It helps brokers find off-market deals faster and on a larger scale.

## Table of Contents
- [Linkedin](#Linkedin-Quick-Guide)
- [RSS](#rss-quick-guide)
- [Dashboard](#dashboard-quick-guide)
- [Key Features](#Key-Features)
- [Architecture](#Architecture)
- [End-to-End Flow](#end-to-end-flow)
- [Tech-stack Decision Matrix](#tech-stack-decision-matrix)
- [First-run Checklist](#first-run-checklist)
- [Directory Structure](#directory-structure)
- [Getting Started](#Getting-Started)
- [Configuration](#Configuration)
- [Usage](#Usage)
- [Data Sources](#Data-Sources)
- [Success Criteria](#Success-Criteria)
- [Scraper Design](#scraper-design)
- [CI/CD Pipeline](#cicd-pipeline)
- [Environments](#Environments)
- [Development Workflow](#Development-Workflow)
- [Contributing](#Contributing)
- [License](#License)


## Linkedin Quick Guide
Please Check Installation & Configuration for first time use

### Quick Start
```bash
cd scraper
npm run scrape:linkedin:enhanced  # Run enhanced LinkedIn scraper
npm run get-cookies              # Get new login cookies
npm run quick-start              # Quick start script
```

### Configuration Requirements
- Set `LINKEDIN_USERNAME` and `LINKEDIN_PASSWORD` in `.env` file
- Optional: Set `LI_COOKIE_DEV` to use saved cookies for login
- Scraper automatically fetches LinkedIn posts and saves to database

## RSS Quick Guide  
### Quick Start
```bash
cd scraper
npm run scrape:rss               # Run RSS scraper
npm run test:rss                 # Test RSS feeds
```

### Supported RSS Sources
- Daily Hive Vancouver - Vancouver news (automatically filters real estate content)
- Storeys - Canadian real estate professional website
- ConnectCRE - Commercial real estate news
- Automatically identifies and scores real estate related articles

## Dashboard Quick Guide
### Quick Start
```bash
cd dashboard
npm start                        # Start web dashboard
```

### Features
- Visit `http://localhost:3001` to view all scraped data
- Filter data by source, status, and score
- Mark articles as read, saved, or favorite
- View statistics and data overview

## Key Features
- Playwright scraper that runs a headless browser for LinkedIn and news sites
- Geotagging module that adds latitude and longitude using Nominatim or Google Maps API
- Relevance score function called score_v0 that ranks items with simple rules
- Review dashboard built with React or Streamlit for manual approval or rejection
- Promotion script that sends approved items to GG AI and Terratone and retries on errors

## Architecture
```
[LinkedIn, RSS, MLS] -> ScrapeAgent -> Sandbox DB -> Review UI -> Promoter -> {GG AI, Terratone}
```

## End-to-End Flow
- Scrape raw items from each source  
- Geotag items with coordinates  
- Compute relevance score  
- Review items by hand  
- Promote approved items to production

## Tech-stack Decision Matrix
Current decision
| Component    | Option 1               | Option 2        | Suggesting     |
|--------------|------------------------|-----------------|----------------|
| Database     | Postgres + pgvector    | Qdrant          | Postgres       |
| Scraper      | Playwright             | Axios + Cheerio | Playwright     |
| UI           | React                  | Streamlit       | React          |
| CI/CD        | GitHub Actions         | GitLab CI       | GitHub Actions |

- For Database, We are likely running Postgres already in other team and pgvector adds fast vector search without a separate service. (Strong joins and transactions using SQL)
- For Scraper, It works on pages that load data with JavaScript (Most pages sent from Alfred looks JS). And it has built-in waits, so we don’t write our own delays.
- For UI, react allows us to control layout and state easily and share components accorss the dashboards feature easily
- Since we are already using github, no extra step is needed if we directly use github actions.


## First-run Checklist 
A sample running list, will keep updating later on
- Clone the repo and enter its folder  
- Copy `.env.example` to `.env` and fill in values  
- Run `docker-compose up --build`  
- Check `db` is ready and tables exist  
- Run one scrape job to confirm setup

## Directory Structure
A ideal Directory Structure, will keep updating base on later decisions
.
├── config
│ └── selectors.yml
├── scraper
├── dashboard
├── promoter
├── migrations
├── tests
└── README.md

## Getting Started
### System Requirements
- Docker and Docker Compose
- Node.js version 16 or higher
- PostgreSQL database (automatically installed via Docker)

### Installation Steps
1. **Clone the project**
   ```bash
   git clone git@github.com:Terradot/ScrapeAgent.git
   cd ScrapeAgent
   ```

2. **Configure environment variables**
   ```bash
   cp .env.example .env
   # Edit .env file and fill in necessary configuration
   ```

3. **Start database**
   ```bash
   docker-compose up -d db
   # Wait for database to start up
   ```

4. **Install dependencies**
   ```bash
   # Install scraper dependencies
   cd scraper && npm install
   
   # Install dashboard dependencies  
   cd ../dashboard && npm install
   ```

5. **Verify installation**
   ```bash
   cd ../scraper
   npm run status  # Check project status
   ```

## Configuration
### Environment Variables Configuration
Set the following variables in the `.env` file:

#### Required Configuration
```bash
# Database configuration
DB_USER=scrapeagent
DB_PASS=scrapeagent123  
DB_NAME=scrapeagent_db
DATABASE_URL=postgresql://scrapeagent:scrapeagent123@localhost:5433/scrapeagent_db

# LinkedIn login credentials
LINKEDIN_USERNAME=your_linkedin_email
LINKEDIN_PASSWORD=your_linkedin_password
```

#### Optional Configuration
```bash
# LinkedIn Cookie (optional, to avoid frequent login)
LI_COOKIE_DEV=your_saved_cookie_json

# External APIs (not currently used)
GG_API_KEY=your_golden_gai_api_key
TERRATONE_URL=https://your-terratone-url

# Browser mode (for development)
BROWSER_HEADLESS=true  # Set to false to show browser window
```

### Scraper Selector Configuration
Scraper selectors and rate limit configuration are in `config/selectors.yml` file:
- LinkedIn CSS selectors
- RSS feed configuration  
- Scraping frequency settings
- Data filtering rules

### Port Configuration
- Database: `localhost:5433` (PostgreSQL)
- Dashboard: `localhost:3001` (Web interface)
- Scraper: Runs in background, no port

## Usage
### Run all services
```
docker-compose up --build
```
This starts scraper, dashboard, and promoter.

### One-off scrape
```
npm run scrape:linkedin -- --account broker1
```

## Data Sources
- LinkedIn posts from top brokers in Vancouver
- RSS feeds from real estate news sites
- MLS CSV loader for listings
- Local board data exports

## Success Criteria
- Collect at least 50 LinkedIn posts per day
- Get at least 70% of items marked useful by reviewers
- Move data to search in 2 hours or less
- Keep selectors and docs up to date

## Scraper Design
Session TBD

## CI/CD Pipeline
Session TBD

## Environment
LINKEDIN_USERNAME
LINKEDIN_PASSWORD
LI_COOKIE_DEV
DATABASE_URL
GG_API_KEY
TERRATONE_URL
(keep updating)

## Development Workflow
1. Make a branch from `develop` named `feature/...`
2. Add tests in `tests/`
3. Open a pull request for review

## Contributing
Read `CONTRIBUTING.md` for rules.

## License
MIT © Terradot

