#!/bin/bash

echo "🚀 ScrapeAgent 云部署助手"
echo "========================="

# 检查必要文件
if [ ! -f ".env" ]; then
    echo "❌ .env 文件不存在"
    exit 1
fi

# 检查 Supabase CLI
if ! command -v supabase &> /dev/null; then
    echo "❌ Supabase CLI 未安装"
    echo "请运行: brew install supabase/tap/supabase"
    exit 1
fi

echo "✅ 环境检查通过"
echo ""

# 读取环境变量
source .env

# 检查 Supabase 配置
if [[ "$SUPABASE_URL" == "your_supabase_project_url" ]]; then
    echo "⚠️  请先配置 Supabase 环境变量："
    echo "1. 在 https://supabase.com 创建项目"
    echo "2. 获取 Project URL, anon key, service_role key"
    echo "3. 更新 .env 文件中的 SUPABASE_* 变量"
    echo ""
    echo "需要配置的变量："
    echo "- SUPABASE_URL"
    echo "- SUPABASE_ANON_KEY" 
    echo "- SUPABASE_SERVICE_ROLE_KEY"
    echo ""
    exit 1
fi

echo "📊 连接到 Supabase 项目..."

# 登录 Supabase (如果需要)
echo "🔑 登录 Supabase..."
supabase login

# 链接到远程项目
echo "🔗 链接到远程项目..."
echo "请从项目 URL 中提取项目 ID (格式: https://[项目ID].supabase.co)"
read -p "请输入您的 Supabase 项目 ID: " PROJECT_ID

if [ -z "$PROJECT_ID" ]; then
    echo "❌ 项目 ID 不能为空"
    exit 1
fi

# 链接项目
supabase link --project-ref $PROJECT_ID

echo "📝 运行数据库迁移..."
supabase db push

echo "🎯 生成 TypeScript 类型..."
npm run db:generate 2>/dev/null || echo "⚠️ 无法生成类型文件，请手动运行 npm run db:generate"

echo ""
echo "✅ 数据库设置完成！"
echo ""
echo "🔄 下一步：部署到 Vercel"
echo "========================="
echo "1. 前往 https://vercel.com 并连接您的 GitHub 仓库"
echo "2. 在 Vercel 项目设置中添加以下环境变量："
echo ""
echo "必需的环境变量："
echo "SUPABASE_URL=$SUPABASE_URL"
echo "SUPABASE_ANON_KEY=(从 Supabase 设置中获取)"
echo "SUPABASE_SERVICE_ROLE_KEY=(从 Supabase 设置中获取)"
echo "NEXTAUTH_URL=https://你的域名.com"
echo "NEXTAUTH_SECRET=$NEXTAUTH_SECRET"
echo ""
echo "可选的环境变量（如果需要）："
echo "LI_USERNAME=$LI_USERNAME"
echo "LI_PASSWORD=(您的 LinkedIn 密码)"
echo "LI_COOKIE_DEV=(LinkedIn Cookie，如果有)"
echo ""
echo "3. 点击 Deploy 开始部署"
echo ""
echo "🎉 完成！您的应用将在几分钟内部署完成。" 