# 归档文件说明

这个 `archived` 目录包含了项目中的非必要文件，这些文件已经从主要工作目录中移动过来以保持项目整洁。

## 目录结构

### 📁 tests/
包含所有测试文件：
- `test-ggai-integration.js` - GGAI 集成测试
- `test-time-parsing.js` - 时间解析测试
- `test-rss.js` - RSS 功能测试
- `test-db.js` - 数据库连接测试
- `test-email.js` - 邮件功能测试
- `test-csv-api.js` - CSV API 测试
- `create-temp-email-test.js` - 临时邮件测试

### 📁 debug/
包含调试和开发工具文件：
- `debug-timestamp-improved.js` - 时间戳调试（改进版）
- `debug-timestamp.js` - 时间戳调试（原版）
- `debug-selectors.js` - 选择器调试
- `comprehensive-debug.js` - 综合调试工具

### 📁 old-versions/
包含历史版本的 LinkedIn 爬虫实现：
- `mark2-linkedin-normal.js` - LinkedIn 爬虫 v2
- `mark3-linkedin-improved.js` - LinkedIn 爬虫 v3（改进版）
- `mark4-linkedin-relationship.js` - LinkedIn 爬虫 v4（关系版）
- `enhanced-linkedin-with-relationships.js` - 增强版关系爬虫
- `improved-linkedin-with-relationships.js` - 改进版关系爬虫

### 📁 utils/
包含工具和管理脚本：
- `cleanup-self-mentions.js` - 清理自我提及脚本
- `reset-linkedin-data.js` - 重置 LinkedIn 数据
- `view-relationships.js` - 查看关系数据
- `view-detail.sh` - 查看详细信息
- `view-data.sh` - 查看数据脚本

## 使用说明

这些文件已经被移动到这里是因为：
1. 它们不是项目日常运行所必需的
2. 它们是测试、调试或历史版本文件
3. 保留它们是为了调试或参考目的

如果您需要使用这些文件，可以从相应的子目录中找到它们。

## 当前活跃的脚本

项目中仍在使用的脚本位于：
- `scraper/scripts/promotion-script.js` - 推广脚本
- `scraper/scripts/start-rss-scheduler.sh` - RSS 调度器启动脚本
- `scraper/scripts/selector-updater.js` - 选择器更新工具
- `scraper/scripts/project-status.sh` - 项目状态检查
- `scraper/scripts/quick-start.sh` - 快速启动脚本 