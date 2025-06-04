#!/bin/bash

echo "📊 ScrapeAgent 项目状态"
echo "======================="

echo ""
echo "🗂️ 项目结构:"
echo "├── src/          (核心代码)"
echo "├── scripts/      (管理脚本)"
echo "├── utils/        (工具函数)"
echo "├── debug/        (调试文件)"
echo "└── config/       (配置文件)"

echo ""
echo "🐳 Docker状态:"
if docker-compose ps | grep -q "Up"; then
    echo "✅ Docker容器运行中"
    docker-compose ps
else
    echo "❌ Docker容器未启动"
fi

echo ""
echo "🗄️ 数据库状态:"
if docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT NOW();" > /dev/null 2>&1; then
    echo "✅ 数据库连接正常"
    docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT COUNT(*) as total_posts FROM artifacts;"
    
    echo ""
    echo "📈 最近爬取统计:"
    docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "
    SELECT 
        COALESCE(raw_data->>'extraction_method', 'basic') as method, 
        COUNT(*) as count 
    FROM artifacts 
    GROUP BY raw_data->>'extraction_method';"
else
    echo "❌ 数据库连接失败"
fi

echo ""
echo "📁 可用脚本:"
ls -la scripts/ | grep -E '\.(sh|js)$' | awk '{print "  " $9}'

echo ""
echo "🚀 快速命令:"
echo "  npm run scrape:linkedin:enhanced  # 运行增强版爬虫"
echo "  npm run view-data                 # 查看数据概览"
echo "  npm run view-detail               # 查看详细内容"
echo "  ./scripts/quick-start.sh          # 交互式菜单"

echo ""
echo "======================="
echo "项目状态检查完成！" 