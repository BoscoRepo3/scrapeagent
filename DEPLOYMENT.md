# 🚀 ScrapeAgent 云部署指南

## 📋 部署清单

### 1. 域名设置 (5分钟)
- [ ] 在 **Spaceship/Sav/Registry** 购买域名
- [ ] 将域名DNS指向 **Cloudflare**
- [ ] 在Cloudflare添加A记录指向Vercel

### 2. 数据库设置 (10分钟)
- [ ] 注册 **Supabase** 账号
- [ ] 创建新项目
- [ ] 获取项目URL和API密钥
- [ ] 运行数据库迁移脚本

### 3. 认证设置 (5分钟)
- [ ] 在Supabase启用Email认证
- [ ] 配置重定向URL
- [ ] 设置用户角色和权限

### 4. 存储设置 (10分钟)
- [ ] 注册 **Cloudflare** 账号
- [ ] 创建R2存储桶
- [ ] 获取访问密钥
- [ ] 配置CORS策略

### 5. 监控设置 (5分钟)
- [ ] 注册 **Sentry** 账号
- [ ] 创建项目
- [ ] 获取DSN密钥

### 6. 邮件设置 (5分钟)
- [ ] 注册 **Resend** 账号
- [ ] 获取API密钥
- [ ] 在Cloudflare设置邮件转发

### 7. 部署设置 (10分钟)
- [ ] 连接GitHub到 **Vercel**
- [ ] 配置环境变量
- [ ] 部署应用

## 🔧 详细步骤

### Step 1: Supabase数据库设置

```bash
# 1. 安装Supabase CLI
npm install -g supabase

# 2. 登录Supabase
supabase login

# 3. 初始化项目
supabase init

# 4. 创建迁移文件
supabase migration new create_artifacts_table

# 5. 运行迁移
supabase db push
```

### Step 2: 环境变量配置

在Vercel项目设置中添加以下环境变量：

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
NEXTAUTH_URL=https://your-domain.com
NEXTAUTH_SECRET=your_random_secret
LI_USERNAME=your_linkedin_email
LI_PASSWORD=your_linkedin_password
R2_ACCOUNT_ID=your_r2_account_id
R2_ACCESS_KEY_ID=your_r2_access_key
R2_SECRET_ACCESS_KEY=your_r2_secret_key
R2_BUCKET_NAME=scrapeagent-storage
SENTRY_DSN=your_sentry_dsn
RESEND_API_KEY=your_resend_api_key
```

### Step 3: 域名和DNS设置

1. **购买域名**：在Spaceship购买域名
2. **DNS设置**：将域名NS记录指向Cloudflare
3. **A记录**：添加A记录指向Vercel IP
4. **SSL证书**：Cloudflare自动提供免费SSL

### Step 4: 部署命令

```bash
# 1. 克隆仓库
git clone your-repo
cd scrapeagent

# 2. 安装依赖
npm install

# 3. 构建项目
npm run build

# 4. 部署到Vercel
vercel --prod
```

## 💰 成本估算

| 服务 | 免费额度 | 超出后费用 |
|------|----------|------------|
| Spaceship域名 | - | $10-15/年 |
| Cloudflare DNS | 免费 | 免费 |
| Supabase数据库 | 500MB + 2GB带宽 | $25/月 |
| Supabase Auth | 50,000用户 | $25/月 |
| Vercel部署 | 100GB带宽 | $20/月 |
| Cloudflare R2 | 10GB存储 | $0.015/GB |
| Sentry监控 | 5,000错误/月 | $26/月 |
| Resend邮件 | 3,000邮件/月 | $20/月 |

**总计**：域名费用约 $10-15/年，其他服务在免费额度内可以支持中小规模使用。

## 🔍 监控和维护

- **Sentry**：错误监控和性能追踪
- **Vercel Analytics**：访问量和性能分析
- **Supabase Dashboard**：数据库监控
- **Cloudflare Analytics**：CDN和安全分析

## 🚨 安全考虑

- 所有API密钥存储在Vercel环境变量中
- 数据库使用Row Level Security (RLS)
- Cloudflare提供DDoS保护
- HTTPS强制加密
- 定期备份数据库

## 📞 支持

如果遇到问题，可以检查：
1. Vercel部署日志
2. Sentry错误报告
3. Supabase日志
4. Cloudflare分析 