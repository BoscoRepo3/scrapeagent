# 🚀 ScrapeAgent 快速使用指南

## ⚡ 5分钟快速开始

### 步骤1：启动系统
```bash
npm run quick-start
```
*这会启动交互式菜单，包含所有常用功能*

### 步骤2：获取数据
选择菜单中的 `1) 运行增强版爬虫（推荐）`

### 步骤3：查看结果
```bash
npm run view-data        # 查看概览
npm run view-detail      # 查看详细内容
```

## 📋 常用命令一览表

| 命令 | 功能 | 使用场景 |
|------|------|----------|
| `npm run quick-start` | 交互式菜单 | 🌟 **推荐新手使用** |
| `npm run status` | 检查项目状态 | 排查问题时 |
| `npm run scrape:linkedin:enhanced` | 爬取LinkedIn数据 | 获取新数据 |
| `npm run view-data` | 查看数据概览 | 快速了解数据情况 |
| `npm run view-detail` | 查看详细内容 | 深入分析单条记录 |
| `npm run get-cookies` | 更新Cookie | 登录失效时 |

## 🔧 故障排除

### 问题1：爬取不到数据
```bash
npm run get-cookies      # 重新获取Cookie
npm run update-selectors # 更新选择器
```

### 问题2：数据库连接错误
```bash
docker-compose up -d     # 启动数据库
npm run status           # 检查状态
```

### 问题3：想要重新开始
```bash
npm run quick-start      # 选择"3) 清理所有数据"
```

## 💡 使用技巧

1. **首次使用**：直接运行 `npm run quick-start`
2. **定期维护**：每周运行一次 `npm run update-selectors`
3. **查看数据**：先用 `npm run view-data` 看概览，再用 `npm run view-detail` 看详情
4. **故障排除**：使用 `npm run status` 检查系统状态

---
*更多详细信息请查看 README.md* 