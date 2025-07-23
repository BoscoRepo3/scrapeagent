import React from 'react'

export default function HomePage() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="max-w-4xl mx-auto text-center">
        <h1 className="text-5xl font-bold text-gray-900 mb-6">
          ScrapeAgent
        </h1>
        <p className="text-xl text-gray-600 mb-8">
          AI-Powered LinkedIn Content Scraper & Analyzer
        </p>
        
        <div className="grid md:grid-cols-2 gap-6 mt-12">
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-2xl font-semibold text-gray-800 mb-4">管理仪表板</h2>
            <p className="text-gray-600 mb-4">
              访问完整的数据管理和分析界面
            </p>
            <a 
              href="http://localhost:3001" 
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
            >
              打开仪表板
            </a>
          </div>
          
          <div className="bg-white rounded-lg shadow-lg p-6">
            <h2 className="text-2xl font-semibold text-gray-800 mb-4">用户界面</h2>
            <p className="text-gray-600 mb-4">
              现代化的 React 前端界面 (开发中)
            </p>
            <button 
              className="inline-block bg-gray-400 text-white px-6 py-3 rounded-lg cursor-not-allowed"
              disabled
            >
              即将推出
            </button>
          </div>
        </div>
        
        <div className="mt-12 text-sm text-gray-500">
          <p>✅ 数据库: Supabase 已连接</p>
          <p>✅ 爬虫: LinkedIn 配置完成</p>
          <p>✅ 仪表板: Express.js 服务运行中</p>
        </div>
      </div>
    </div>
  )
} 