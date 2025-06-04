#!/bin/bash

echo "🚀 ScrapeAgent 快速启动脚本"
echo "============================"

# 检查数据库状态
echo "🔍 检查数据库状态..."
if docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT NOW();" > /dev/null 2>&1; then
    echo "✅ 数据库连接正常"
else
    echo "❌ 数据库未启动，正在启动..."
    cd .. && docker-compose up -d
    echo "⏳ 等待数据库启动..."
    sleep 5
fi

echo ""
echo "📊 当前数据库状态:"
docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "SELECT COUNT(*) as total_posts FROM artifacts;"

echo ""
echo "🎯 选择操作:"
echo "1) 运行增强版爬虫（推荐）"
echo "2) 查看现有数据"
echo "3) 清理所有数据"
echo "4) 更新选择器"
echo "5) 获取新Cookie"
echo "6) 退出"

read -p "请选择 (1-6): " choice

case $choice in
    1)
        echo "🔥 启动增强版LinkedIn爬虫..."
        cd .. && npm run scrape:linkedin:enhanced
        ;;
    2)
        echo "📈 显示数据概览..."
        ./view-data.sh
        ;;
    3)
        echo "🗑️ 清理数据库..."
        docker exec scrapeagent-db-1 psql -U scrapeagent -d scrapeagent_db -c "DELETE FROM artifacts;"
        echo "✅ 数据已清理"
        ;;
    4)
        echo "🔄 更新选择器..."
        cd .. && npm run update-selectors
        ;;
    5)
        echo "🍪 获取新Cookie..."
        cd .. && npm run get-cookies
        ;;
    6)
        echo "👋 再见！"
        exit 0
        ;;
    *)
        echo "❌ 无效选择"
        ;;
esac

echo ""
echo "✅ 操作完成！" 