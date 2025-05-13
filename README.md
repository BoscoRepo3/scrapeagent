# ScrapeAgent
<div>
<img src="https://readme-typing-svg.demolab.com/?pause=1&size=50&color=f75c7e&center=True&width=1200&height=120&vCenter=True&lines=ScrapeAgent+AI+Analysis+Agent;Power+By+Terradots" />
</div>

## Project Overview
ScrapeAgent is a tool that collects data for Terradot’s real estate team. It gets information from LinkedIn posts, RSS feeds, and listing databases. It saves that data in the GoldenGai (GG AI) knowledge engine and the Terratone map app. It helps brokers find off-market deals faster and on a larger scale.

## Table of Contents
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
### Prerequisites
- Docker and Docker Compose
- Node.js version 14 or higher or Python 3.9 or higher
- Postgres with pgvector or Qdrant

### Installation
1. Clone the repo:
   ```bash
   git clone git@github.com:Terradot/ScrapeAgent.git
   cd ScrapeAgent
   ```  
2. Copy `.env.example` to `.env` and add your info.

## Configuration
In `.env`, set:
```
LINKEDIN_USERNAME=your_user
LINKEDIN_PASSWORD=your_pass
DATABASE_URL=postgres://...
GG_API_KEY=xxx
TERRATONE_URL=https://...
```
You can find selectors and rate limits in `config/selectors.yml`.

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

