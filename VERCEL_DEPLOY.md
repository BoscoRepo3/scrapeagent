# 🚀 Vercel 部署指南

## ✅ 已完成的准备工作
- [x] Supabase 项目创建完成
- [x] 数据库迁移已运行
- [x] TypeScript 类型已生成
- [x] 环境变量已配置

## 📋 Vercel 部署步骤

### 步骤 1：前往 Vercel
1. 访问 [vercel.com](https://vercel.com)
2. 使用 GitHub 账号登录
3. 点击 "Import Project"

### 步骤 2：导入项目
1. 选择您的 GitHub 仓库 `scrapeagent-main`
2. 点击 "Import"
3. 项目名称可以保持默认或修改为 `scrapeagent`

### 步骤 3：配置环境变量

在 Vercel 项目设置中，添加以下环境变量：

#### 🔑 必需的环境变量

```env
# Supabase 配置
SUPABASE_URL=https://vmegfllwbyxkscxvsebf.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtZWdmbGx3Ynl4a3NjeHZzZWJmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTMyODc2MzcsImV4cCI6MjA2ODg2MzYzN30.gh_BKAZpPF7lQsVXjjt8NXGbhZ_cdHHuQXIQGGoAzWQ
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtZWdmbGx3Ynl4a3NjeHZzZWJmIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1MzI4NzYzNywiZXhwIjoyMDY4ODYzNjM3fQ.co-U_5Sq809JK_uNMmubnIetf1tTHK-_XE5q_5uyn1Q

# 认证配置
NEXTAUTH_URL=https://您的域名.vercel.app
NEXTAUTH_SECRET=lgK58VDdvtJGPT9uMJe8kub95SyY/sAf4aJVvaasiBs=

# LinkedIn 配置 (可选，用于爬虫功能)
LI_USERNAME=windsoralax@gmail.com
LI_PASSWORD=AlexanderWindsor1028
```

#### 📝 添加环境变量的步骤：
1. 在 Vercel 项目页面，点击 "Settings"
2. 点击左侧菜单中的 "Environment Variables"
3. 逐一添加上述环境变量
4. 每个变量：
   - Name: 变量名 (如 `SUPABASE_URL`)
   - Value: 对应的值
   - Environment: 选择 `Production`, `Preview`, `Development` (全选)

### 步骤 4：部署
1. 添加完所有环境变量后，点击 "Deploy"
2. 等待构建完成 (通常需要 2-5 分钟)

### 步骤 5：验证部署
部署完成后：
1. 点击 "Visit" 访问您的应用
2. 应该会自动重定向到 `/dashboard`
3. 如果看到登录页面，说明部署成功！

## 🎯 下一步配置

### 1. 更新 Supabase 认证设置
回到 Supabase 控制台：
1. 进入 "Authentication" > "Settings"
2. 在 "Site URL" 中输入您的 Vercel 域名：`https://您的项目名.vercel.app`
3. 在 "Redirect URLs" 中添加：`https://您的项目名.vercel.app/auth/callback`

### 2. 更新 NEXTAUTH_URL
部署完成后，更新 Vercel 中的 `NEXTAUTH_URL` 环境变量：
- 将 `https://您的域名.vercel.app` 替换为实际的 Vercel 域名

### 3. 自定义域名 (可选)
如果您有自己的域名：
1. 在 Vercel 项目设置中点击 "Domains"
2. 添加您的自定义域名
3. 根据提示配置 DNS 记录

## 🎉 完成！

您的 ScrapeAgent 应用现在已经成功部署到云端！

### 功能特性：
- ✅ 用户注册/登录
- ✅ LinkedIn 内容爬取
- ✅ 内容分析和评分
- ✅ 数据存储和管理
- ✅ 响应式仪表板

### 访问地址：
- **Next.js 前端**：`https://您的项目名.vercel.app`
- **Express.js 仪表板**：需要单独部署（见下方说明）

## 🔧 Express.js 仪表板部署

您的项目包含两个应用：
1. **Next.js 前端** - 已部署到 Vercel
2. **Express.js 仪表板** - 需要单独部署

### 部署仪表板的选项：

#### 选项 1：Railway (推荐)
1. 前往 [Railway.app](https://railway.app)
2. 连接 GitHub 并选择您的仓库
3. 选择 `dashboard` 目录作为根目录
4. 添加环境变量：
   ```
   DATABASE_URL=你的Supabase数据库URL
   EMAIL_USER=你的邮箱
   EMAIL_PASS=你的邮箱密码
   ```

#### 选项 2：Render
1. 前往 [Render.com](https://render.com)
2. 创建新的 Web Service
3. 连接 GitHub 仓库
4. 设置：
   - Root Directory: `dashboard`
   - Build Command: `npm install`
   - Start Command: `npm start`

#### 选项 3：本地运行
在项目根目录运行：
```bash
cd dashboard
npm install
npm start
```
仪表板将在 `http://localhost:3001` 运行。

如有问题，请检查 Vercel 的构建日志或联系技术支持。 