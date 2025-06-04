#  🕷️  ScrapeAgent - LinkedIn Data Crawling Tool

ScrapeAgent is a professional LinkedIn data crawling tool used for data collection and analysis by the Terradot real estate team.

##  🏗️  Project Architecture

```
[LinkedIn, RSS, MLS] → ScrapeAgent → Sandbox DB → Review UI → Promoter → {GG AI, Terratone}
```

##  📁  Project Structure

```
scraper/
∝ - src/# Core Source Code
│∝ - linkedin.exe # Basic LinkedIn Crawler
│∝ - cookie-helper.exe # Cookie Management Tool
│∝ - config. js # Configuration Management
│∝ - logger.js # Logging System
│└ - db.exe # Database Connection
∝ - Scripts/# Management and Tool Scripts
│∝ - enhanced linkedinjs # Enhanced version crawler
│∝ - selectors updater. js # Smart selector update
│∝ - ComprehensiveDebug.js # Debugging Tool
│∝ - view-data.sh # Data Viewing Script
│└ - view-detail.sh # View detailed content
∝ - Utilities/# utility functions
∝ - Debug/# Debug Files
└ - config/# configuration file
└ - selectors. yml # selector configuration
```

##  🚀  Quick start

### 1. Environmental preparation
```bash
#Start database
docker-compose up -d

#Install dependencies
npm install
```

### 2. Get cookies
```bash
npm run get-cookies
```

### 3. Start crawling
```bash
#Basic version crawler
npm run scrape:linkedin

#Enhanced version crawler (recommended)
npm run scrape:linkedin:enhanced
```

### 4. view data
```bash
#Quick Overview
npm run view-data

#View detailed content
npm run view-detail
```

##  📊  Data management commands

|Command | Description|
|------|------|
|Npm run scraper: linkedin | Run a basic LinkedIn crawler|
|Npm run scraper: linkedin: enhanced | Run an enhanced version crawler (recommended)|
|Npm run update selectors | Update selector configuration|
|Npm run debug: comprehensive | Run debugging analysis|
|Npm run view data | View database overview|
|Npm run view detail | Interactive view of detailed content|
|Npm run get cookies | Get LinkedIn cookies|

##  🔧  technology stack

-* * Database * *: PostgreSQL+pgvector
-Crawler Engine: Playwright (Node.js)
-Front end interface: React UI
-* * Deployment * *: Docker
-* * Data Processing * *: JSON+YAML Configuration

##  📈  data flow

1. * * Cookie Authentication * *: Obtain LinkedIn authentication using cookie-helper.exe
2. * * Data Crawling * *: Crawling post data through enhanced-linkedin.exe
3. * * Data Storage * *: Save to PostgreSQL database
4. * * Data Viewing * *: Use view-data.sh to view an overview
5. * * Detailed Analysis * *: Use view-detail.sh to view specific content

##  🛠️  Troubleshooting

###Crawling failed
```bash
#Update selector
npm run update-selectors

#Retrieve cookies again
npm run get-cookies
```

###Database issues
```bash
#Check database connection
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT NOW();"
```

###Clean up data
```bash
#Clear all data
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "DELETE FROM artifacts;"
```

##  📝  configuration file

-. env: Environment variable configuration
-` config/selectors. yml `: LinkedIn selector configuration
-Docker-compose. yml: Database configuration

##  🎯  Best practices

1. * * Regular updates * *: Run 'npm run update lecturers' weekly`
2. * * Data Backup * *: Regularly export database data
3. * * Monitoring log * *: Check crawling success rate
4. * * Chooser Maintenance * *: Update the selector promptly when updating the LinkedIn page

---

**Development Team * *: Terradot Real Estate Data Team
**Last update * *: June 4, 2025