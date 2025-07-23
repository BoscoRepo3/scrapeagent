// 测试时间解析功能
function parseRelativeTime(timeText) {
  if (!timeText) return null;

  const now = new Date();
  const text = timeText.toLowerCase().trim();
  
  console.log(`⏰ 解析时间: "${timeText}"`);

  // 匹配各种时间格式，包括简短格式（如"7h"）和完整格式（如"7 hours ago"）
  const patterns = [
    // 简短格式
    { regex: /^(\d+)\s*m$/i, unit: 'minutes' },
    { regex: /^(\d+)\s*h$/i, unit: 'hours' },
    { regex: /^(\d+)\s*d$/i, unit: 'days' },
    { regex: /^(\d+)\s*w$/i, unit: 'weeks' },
    { regex: /^(\d+)\s*mo$/i, unit: 'months' },
    // 带ago的格式
    { regex: /(\d+)\s*m(?:in)?(?:ute)?s?\s*ago/i, unit: 'minutes' },
    { regex: /(\d+)\s*h(?:our)?s?\s*ago/i, unit: 'hours' },
    { regex: /(\d+)\s*d(?:ay)?s?\s*ago/i, unit: 'days' },
    { regex: /(\d+)\s*w(?:eek)?s?\s*ago/i, unit: 'weeks' },
    { regex: /(\d+)\s*mo(?:nth)?s?\s*ago/i, unit: 'months' },
    { regex: /(\d+)\s*y(?:ear)?s?\s*ago/i, unit: 'years' }
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern.regex);
    if (match) {
      const value = parseInt(match[1]);
      const result = new Date(now);
      
      switch (pattern.unit) {
        case 'minutes':
          result.setMinutes(result.getMinutes() - value);
          break;
        case 'hours':
          result.setHours(result.getHours() - value);
          break;
        case 'days':
          result.setDate(result.getDate() - value);
          break;
        case 'weeks':
          result.setDate(result.getDate() - (value * 7));
          break;
        case 'months':
          result.setMonth(result.getMonth() - value);
          break;
        case 'years':
          result.setFullYear(result.getFullYear() - value);
          break;
      }
      
      console.log(`✅ 时间解析成功: "${timeText}" -> ${result.toISOString()}`);
      return result;
    }
  }

  console.log(`❌ 无法解析时间格式: "${timeText}"`);
  return null;
}

// 测试各种时间格式
const testCases = [
  "7h",
  "2d",
  "30m",
  "1w",
  "7 hours ago",
  "2 days ago", 
  "30 minutes ago",
  "1 week ago",
  "1 day ago • Visible to anyone on or off LinkedIn",
  "\n            7h\n          "
];

console.log("🧪 测试时间解析功能:\n");

testCases.forEach((testCase, index) => {
  console.log(`测试 ${index + 1}: "${testCase}"`);
  const result = parseRelativeTime(testCase);
  if (result) {
    const hoursAgo = (new Date() - result) / (1000 * 60 * 60);
    console.log(`   距离现在: ${hoursAgo.toFixed(2)} 小时`);
  }
  console.log("");
}); 