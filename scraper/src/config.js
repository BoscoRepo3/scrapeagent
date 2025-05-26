const fs = require('fs');
const path = require('path');
const YAML = require('yaml');
const dotenv = require('dotenv');

// 加载环境变量
dotenv.config();

// 加载选择器配置
const selectorsPath = path.join(__dirname, '..', '..', 'config', 'selectors.yml');
const selectorsFile = fs.readFileSync(selectorsPath, 'utf8');
const selectors = YAML.parse(selectorsFile);

// LinkedIn配置
const linkedinConfig = {
  username: process.env.LINKEDIN_USERNAME,
  password: process.env.LINKEDIN_PASSWORD,
  cookie: process.env.LI_COOKIE_DEV, // 可选，如果有Cookie可以直接使用
  selectors: selectors.linkedin
};

// 数据库配置
const dbConfig = {
  connectionString: process.env.DATABASE_URL
};

module.exports = {
  linkedinConfig,
  dbConfig,
  selectors
}; 