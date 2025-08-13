    1. Amazon ECS/Fargate - For containerized application hosting
    2. Amazon RDS PostgreSQL - For database
    3. Application Load Balancer (ALB) - For load balancing
    4. Amazon ECR - For Docker image registry
    5. VPC with subnets - For network isolation
    6. CloudWatch - For logging and monitoring
    7. Systems Manager Parameter Store - For environment variables

    Prep Work Needed:

    1. AWS Account Setup

    - Create IAM user with deployment permissions (ECS, RDS, ECR, ALB, VPC)
    - Generate access keys for deployment

    2. Database Setup

    - Create RDS PostgreSQL instance (recommend t3.micro for testing)
    - Configure security groups to allow connections from ECS
    - Note down database endpoint, username, password

    3. Container Registry

    - Create ECR repositories for:
      - scrapeagent-dashboard
      - scrapeagent-scraper

    4. Network Infrastructure

    - Create VPC with public/private subnets across 2 AZs
    - Configure security groups for ALB and ECS tasks
    - Set up NAT Gateway for private subnet internet access

    5. Environment Variables

    Store these in Parameter Store:
    - DB_HOST, DB_USER, DB_PASS, DB_NAME
    - LinkedIn credentials and API keys
    - Email configuration (if used)


-------
 AWS Services Required

  1. Amazon ECS/Fargate

  - Purpose: Containerized application hosting for dashboard and scraper services
  - Configuration:
    - 2 ECS services (dashboard on port 3000, scraper as background task)
    - Fargate launch type (serverless containers)
    - Auto-scaling enabled (1-3 tasks per service)
    - Task definitions with 1GB RAM, 0.5 vCPU each
  - Cost: ~$30-50/month for 2 services

  2. Amazon RDS PostgreSQL

  - Purpose: Primary database for storing scraped data, user settings, and relationships
  - Configuration:
    - Engine: PostgreSQL 13+
    - Instance: t3.micro (1 vCPU, 1GB RAM) for testing, t3.small for production
    - Storage: 20GB GP2 with auto-scaling enabled
    - Multi-AZ: No (for cost savings initially)
    - Backup retention: 7 days
  - Cost: ~$15-20/month (t3.micro), ~$25-30/month (t3.small)

  3. Application Load Balancer (ALB)

  - Purpose: Route traffic to dashboard service and provide SSL termination
  - Configuration:
    - Internet-facing ALB in public subnets
    - Target group pointing to ECS dashboard tasks
    - Health checks on / endpoint
    - SSL certificate via AWS Certificate Manager
  - Cost: ~$20/month + data processing charges

  4. Amazon ECR

  - Purpose: Private Docker registry for application images
  - Configuration:
    - 2 repositories: scrapeagent-dashboard and scrapeagent-scraper
    - Image scanning enabled for security
    - Lifecycle policies to cleanup old images
  - Cost: ~$1-5/month depending on storage

  5. VPC with Subnets

  - Purpose: Network isolation and security
  - Configuration:
    - 1 VPC with CIDR 10.0.0.0/16
    - 2 public subnets (10.0.1.0/24, 10.0.2.0/24) for ALB
    - 2 private subnets (10.0.10.0/24, 10.0.20.0/24) for ECS tasks
    - 2 database subnets (10.0.100.0/24, 10.0.200.0/24) for RDS
    - Internet Gateway for public subnet access
    - Route tables configured appropriately

  6. CloudWatch

  - Purpose: Centralized logging, monitoring, and alerting
  - Configuration:
    - Log groups for ECS services (/ecs/scrapeagent-dashboard, /ecs/scrapeagent-scraper)
    - Custom metrics for scraping success rates
    - Alarms for high error rates or resource utilization
  - Cost: ~$5-10/month for log retention and metrics

  7. Systems Manager Parameter Store

  - Purpose: Secure storage of environment variables and secrets
  - Configuration:
    - Standard parameters for non-sensitive config
    - SecureString parameters for passwords and API keys
    - Organized with /scrapeagent/ prefix
  - Cost: Free for standard parameters, minimal cost for SecureString

  Manager Prep Work (Step-by-Step)

  1. AWS Account Setup

  A. Billing Configuration
  - Verify payment method is attached to AWS account
  - Set up billing alerts for cost monitoring
  - Enable detailed billing reports
  - Consider setting up AWS Budgets with $150/month limit

  B. IAM User Creation
  # Required permissions policy (attach to user/role):
  {
      "Version": "2012-10-17",
      "Statement": [
          {
              "Effect": "Allow",
              "Action": [
                  "ecs:*",
                  "ecr:*",
                  "rds:*",
                  "ec2:*",
                  "elasticloadbalancing:*",
                  "logs:*",
                  "ssm:*",
                  "iam:PassRole"
              ],
              "Resource": "*"
          }
      ]
  }
  - Create IAM user named scrapeagent-deployer
  - Attach custom policy above
  - Generate access keys and store securely
  - Enable MFA for additional security

  2. Database Setup

  A. RDS Instance Creation
  - Navigate to RDS → Create database
  - Engine: PostgreSQL 13.7 or later
  - Template: Free tier (if eligible) or Dev/Test
  - Instance: db.t3.micro (1 vCPU, 1 GiB RAM)
  - Storage: 20 GiB GP2, enable auto-scaling
  - Database name: scrapeagent_db
  - Master username: scrapeagent_admin
  - Auto-generate password and note it down

  B. Security Group Configuration
  - Create security group rds-scrapeagent-sg
  - Inbound rule: PostgreSQL (5432) from ECS security group
  - Outbound rule: All traffic (default)

  C. Database Initialization
  - Connect using pgAdmin or psql client
  - Run initialization scripts from /scraper/init.sql
  - Verify tables are created correctly

  3. Container Registry Setup

  A. Create ECR Repositories
  # Create repositories
  aws ecr create-repository --repository-name scrapeagent-dashboard
  aws ecr create-repository --repository-name scrapeagent-scraper

  B. Repository Configuration
  - Enable image scanning for both repositories
  - Set lifecycle policy to keep only 5 most recent images
  - Note down repository URIs for deployment

  4. Network Infrastructure

  A. VPC Creation
  - Name: scrapeagent-vpc
  - IPv4 CIDR: 10.0.0.0/16
  - DNS hostnames: Enabled
  - DNS resolution: Enabled

  B. Subnet Configuration
  Public Subnets (for ALB):
  - scrapeagent-public-1a: 10.0.1.0/24 (us-east-1a)
  - scrapeagent-public-1b: 10.0.2.0/24 (us-east-1b)

  Private Subnets (for ECS):
  - scrapeagent-private-1a: 10.0.10.0/24 (us-east-1a)
  - scrapeagent-private-1b: 10.0.20.0/24 (us-east-1b)

  Database Subnets:
  - scrapeagent-db-1a: 10.0.100.0/24 (us-east-1a)
  - scrapeagent-db-1b: 10.0.200.0/24 (us-east-1b)

  C. Gateway and Routing
  - Create Internet Gateway: scrapeagent-igw
  - Create NAT Gateway in public subnet 1a
  - Route tables:
    - Public: Route 0.0.0.0/0 → Internet Gateway
    - Private: Route 0.0.0.0/0 → NAT Gateway
    - Database: Local routes only

  D. Security Groups
  ALB Security Group (scrapeagent-alb-sg):
  - Inbound: HTTP (80), HTTPS (443) from 0.0.0.0/0
  - Outbound: All traffic

  ECS Security Group (scrapeagent-ecs-sg):
  - Inbound: Port 3000 from ALB security group
  - Outbound: All traffic

  RDS Security Group (scrapeagent-rds-sg):
  - Inbound: PostgreSQL (5432) from ECS security group
  - Outbound: None required

  5. Environment Variables Setup

  A. Parameter Store Configuration
  Navigate to Systems Manager → Parameter Store and create:

  Standard Parameters:
  /scrapeagent/NODE_ENV = production
  /scrapeagent/PORT = 3000
  /scrapeagent/DB_HOST = [RDS_ENDPOINT]
  /scrapeagent/DB_NAME = scrapeagent_db
  /scrapeagent/DB_PORT = 5432

  SecureString Parameters:
  /scrapeagent/DB_USER = scrapeagent_admin
  /scrapeagent/DB_PASS = [AUTO_GENERATED_PASSWORD]
  /scrapeagent/LINKEDIN_EMAIL = [LINKEDIN_ACCOUNT_EMAIL]
  /scrapeagent/LINKEDIN_PASSWORD = [LINKEDIN_ACCOUNT_PASSWORD]
  /scrapeagent/EMAIL_HOST = [SMTP_HOST_IF_USED]
  /scrapeagent/EMAIL_USER = [SMTP_USERNAME_IF_USED]  
  /scrapeagent/EMAIL_PASS = [SMTP_PASSWORD_IF_USED]

  B. Additional Configuration
  - Ensure all parameters use /scrapeagent/ prefix for organization
  - SecureString parameters are encrypted with default KMS key
  - Grant ECS task role permission to read these parameters

  Cost Breakdown (Monthly Estimates)

  | Service       | Configuration            | Monthly Cost |
  |---------------|--------------------------|--------------|
  | RDS t3.micro  | 1 instance, 20GB storage | $15-20       |
  | ECS Fargate   | 2 services, 1GB RAM each | $30-50       |
  | ALB           | Internet-facing          | $20          |
  | ECR           | Image storage            | $1-5         |
  | NAT Gateway   | 1 instance               | $45          |
  | Data Transfer | Moderate usage           | $10-20       |
  | CloudWatch    | Logs + metrics           | $5-10        |
  | Total         |                          | $126-170     |

  Next Steps After Manager Completes Setup

  1. Deployment Pipeline: Create ECS task definitions and services
  2. CI/CD Setup: Configure automated builds and deployments
  3. Domain Setup: Point custom domain to ALB
  4. SSL Certificate: Request and configure SSL via ACM
  5. Monitoring: Set up detailed CloudWatch dashboards
  6. Backup Strategy: Configure automated database backups